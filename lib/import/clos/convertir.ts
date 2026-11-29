import { CARE_META, type CareEvent, type CareKind } from "@/lib/domain/care";
import type {
  Category,
  DirectExpense,
  Horse,
  HorseLink,
  LienRole,
  Objectif,
  Participant,
  Payment,
  PensionContrat,
  Person,
  Prestation,
  PrixClient,
  RecurringExpense,
  RecurringRevenue,
  Revenue,
  Seance,
  SeanceFormat,
  SeanceStatus,
  SharedExpense,
  StableData,
  TaskList,
  TeamTask,
} from "@/lib/domain/types";
import { buildDemoData } from "@/lib/data/demo-data";
import { revenuesForSeance } from "@/lib/domain/seances";
import { distribute } from "@/lib/domain/distribution";
import { cleSouple } from "@/lib/domain/proprio";
import { ensurePensionsContrats, montantDuMois, pensionCourt } from "@/lib/domain/pensions-contrats";
import { ensurePensions, moisDit, moisEntre, premierMoisARattraper } from "@/lib/domain/autopilot";
import { ensureForfaits } from "@/lib/domain/forfaits";
import { cleClient, moisPlus, notesParMois } from "@/lib/domain/billing";
import { dateDepartPresumee, migrerSejours } from "@/lib/domain/presence";
import { r2 } from "@/lib/utils/arrondi";
import { POSTES_VERSION } from "@/lib/domain/postes-communs";
import { contenuSauvegarde } from "@/lib/sauvegarde";
import { regrouperPrestations, type PrestationReprise } from "@/lib/import/clos/regrouper";
import type {
  ChevalClos,
  ClientClos,
  CoursClos,
  EcurieClos,
  ListeClos,
  MouvementClos,
  NombreClos,
  ObjectifClos,
  PensionClos,
  PrestationClos,
  RapportImport,
  SoinClos,
  SourceClos,
  TacheClos,
} from "@/lib/import/clos/types";

export type { RapportImport, SourceClos } from "@/lib/import/clos/types";

/**
 * Le convertisseur de l'ancienne app du Clos vers une sauvegarde Be Stable,
 * celle que « Reprendre une sauvegarde » (Réglages, Avancé) sait lire
 * (lib/domain/valider, lireSauvegarde). La correspondance champ par champ
 * est dans docs/superpowers/specs/2026-11-28-correspondance-clos.md
 * (sections 2 et 4). Domaine pur : même source et même instant donnent la
 * même sauvegarde, octet pour octet (identifiants `clos-<table>-<id du Clos>`).
 *
 * Ce qui n'a pas de place dans Be Stable n'est pas inventé : il est compté
 * dans le rapport (`sansPlace`), comme ce qui est laissé de côté (`laisses`,
 * avec la raison). Rien de l'app n'importe ce module (poids de l'Accueil).
 */

/** Les versions que la sauvegarde annonce : celles de l'app (VERSION_DONNEES, VERSION_REGLAGES des magasins ; l'essai le vérifie). */
export const VERSION_DONNEES_IMPORT = 7;
export const VERSION_REGLAGES_IMPORT = 8;
/** Le `stableId` que l'app écrit partout (STABLE_ID de stores/data-store). */
const STABLE_ID = "demo-stable";

/* ------------------------------------------------------------------ */
/* Lectures tolérantes                                                 */
/* ------------------------------------------------------------------ */

/** Un nombre lu tel quel, ou depuis un texte (« 45,5 », « 1 200,50 », « -20 ») ; sinon nul. Le signe est gardé. */
export function nombre(x: NombreClos | unknown): number | null {
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (typeof x !== "string") return null;
  const t = x.replace(/[\s  ]/g, "").replace(",", ".");
  if (!t || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Un texte non vide, sans espaces autour, ou rien. */
const texte = (x: unknown): string | undefined => (typeof x === "string" && x.trim() ? x.trim() : undefined);
/** Le jour AAAA-MM-JJ d'une date ou d'un horodatage, ou rien. */
const jour = (x: unknown): string | undefined => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : undefined);
/** L'heure HH:MM d'un `time` (« 17:00 » ou « 17:00:00 »), ou rien. */
const heureDe = (x: unknown): string | undefined => {
  if (typeof x !== "string") return undefined;
  const m = x.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : undefined;
};
/** Un jsonb qui peut revenir en texte. */
function json<T>(x: unknown): T | undefined {
  if (typeof x === "string") {
    try {
      return JSON.parse(x) as T;
    } catch {
      return undefined;
    }
  }
  return x === null || x === undefined ? undefined : (x as T);
}
const estObjet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
/** Une liste de textes : un tableau, ou l'ancien texte séparé par des virgules. */
function noms(x: unknown): string[] {
  const brut = Array.isArray(x) ? x : typeof x === "string" ? x.split(",") : [];
  return brut.map((n) => (typeof n === "string" ? n.trim() : "")).filter(Boolean);
}

/**
 * La clé d'un nom, pour rapprocher : sans casse, sans accents, espaces
 * confondus (cleSouple, lib/domain/proprio), apostrophes confondues, sans
 * ponctuation finale. « hugo l » = « Hugo L. », « Cours d'équitation » = « Cours d’équitation ».
 */
export function cleNom(n: string): string {
  return cleSouple(n.replace(/[’‘`´]/g, "'"))
    .replace(/[\s.,;:!?…]+$/u, "")
    .trim();
}

/** Les identifiants du mode démonstration du Clos (lib/demo.ts) : jamais repris. */
const DEMO = /^(demo-.*|cl-\d+|h-\d+|pe-\d+|m-\d+|s-\d+|o-\d+|d-\d+|t-\d+)$/;
export const estDemo = (id: unknown) => typeof id === "string" && DEMO.test(id);

/** La valeur parasite de l'ancien import, quand une séance n'avait pas de client. */
const SANS_NOM = cleNom("Sans nom");

/* ------------------------------------------------------------------ */
/* L'heure de Paris                                                    */
/* ------------------------------------------------------------------ */

const PARIS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
/** Un instant, à l'heure de Paris : « AAAA-MM-JJTHH:MM », quel que soit le fuseau de la machine. */
export function heureDeParis(d: Date): string {
  const p = Object.fromEntries(PARIS.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** Midi heure de Paris d'un jour (AAAA-MM-JJ), en instant ISO, quel que soit le fuseau de la machine (comme `horodatage` pour un jour passé). */
export function midiDeParis(jourIso: string): string {
  const [y, m, j] = jourIso.split("-").map(Number);
  for (const decalage of [1, 2]) {
    const d = new Date(Date.UTC(y, m - 1, j, 12 - decalage));
    if (heureDeParis(d) === `${jourIso}T12:00`) return d.toISOString();
  }
  return new Date(Date.UTC(y, m - 1, j, 11)).toISOString();
}
/** Le dernier jour (AAAA-MM-JJ) d'un mois AAAA-MM. */
const dernierJour = (mk: string) => `${mk}-${String(new Date(Date.UTC(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0")}`;
/** Un instant Supabase (« 2026-11-20T08:00:00Z », « 2026-11-20 08:00:00+00 ») en Date, ou rien. */
function instant(x: unknown): Date | undefined {
  if (typeof x !== "string" || !x.trim()) return undefined;
  let t = x.trim().replace(" ", "T");
  if (/[+-]\d{2}$/.test(t)) t += ":00";
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/* ------------------------------------------------------------------ */
/* L'écurie neuve                                                       */
/* ------------------------------------------------------------------ */

/**
 * L'état d'une écurie neuve, tel que l'app le crée (`startEmpty`,
 * stores/data-store) : les cours d'exemple sans leur prix, les colonnes
 * « À faire / En cours / Fait », les catégories par défaut. Recopié ici pour
 * ne pas tirer le magasin (et son paquet) dans l'outil ; l'essai vérifie
 * que les deux donnent la même chose.
 */
export function ecurieNeuve(maintenant: Date): StableData & { autopilotDismissed: string[]; postesCommuns: number } {
  const demo = buildDemoData(maintenant);
  return {
    horses: [],
    revenues: [],
    directExpenses: [],
    sharedExpenses: [],
    recurringExpenses: [],
    recurringRevenues: [],
    careEvents: [],
    rhythms: [],
    tariffs: {},
    holding: {},
    services: [],
    team: [],
    pros: [],
    people: [],
    prestations: (demo.prestations ?? []).map((p) => ({ ...p, price: 0 })),
    abonnements: [],
    seances: [],
    taskLists: demo.taskLists,
    tasks: [],
    actions: [],
    payments: [],
    objectifs: [],
    autopilotDismissed: [],
    postesCommuns: POSTES_VERSION,
    revenueCategories: demo.revenueCategories,
    expenseCategories: demo.expenseCategories,
  };
}

/* ------------------------------------------------------------------ */
/* Les correspondances fixes                                            */
/* ------------------------------------------------------------------ */

/** Seul « Cours d'équitation » a un format au Clos (EQUITATION, lib/clos.ts). */
const EQUITATION = "equitation";
/** Les étiquettes du Clos : clé vers libellé (TASK_LABELS, lib/clos.ts). */
const ETIQUETTES: Record<string, string> = { urgent: "Urgent", chevaux: "Chevaux", ecurie: "Écurie", clients: "Clients", travaux: "Travaux", admin: "Admin" };
/** Les catégories de frais du Clos vers celles de Be Stable (« materiel » dépend du cheval). */
const FRAIS: Record<string, string> = { foin: "Foin", aliment: "Granulés", litiere: "Paille et litière", marechal: "Maréchal-ferrant", veto: "Vétérinaire", pres: "Entretien", assurance: "Assurance" };
/** Les catégories de recettes du Clos vers celles de Be Stable. */
const RECETTES: Record<string, string> = { pension: "Pension", "demi-pension": "Demi-pension", travail: "Sport", concours: "Sport" };
/** Les soins dont le type existe tel quel dans Be Stable (CareKind) ; « autre » devient « soin ». */
const SOINS = new Set(["vaccin", "vermifuge", "ferrure", "dentiste", "osteo", "veto", "soin"]);
/** Les robes de Be Stable ; le Clos écrit librement (« alezane », « grise »). */
const ROBES: Record<string, string> = { alezan: "alezan", alezane: "alezan", bai: "bai", baie: "bai", noir: "noir", noire: "noir", gris: "gris", grise: "gris", isabelle: "isabelle", pie: "pie" };
const LIENS: LienRole[] = ["proprietaire", "demi-pension", "cavalier"];

/** Les identifiants de Be Stable : `clos-<table>-<id du Clos>`, les mêmes à chaque import. */
const ID = {
  client: (id: string) => `clos-clients-${id}`,
  cheval: (id: string) => `clos-chevaux-${id}`,
  prestation: (id: string) => `clos-prestations-${id}`,
  cours: (id: string) => `clos-cours-${id}`,
  serie: (id: string) => `clos-series-${id}`,
  pension: (id: string) => `clos-pensions-${id}`,
  mouvement: (id: string) => `clos-mouvements-${id}`,
  soin: (id: string) => `clos-soins-${id}`,
  liste: (id: string) => `clos-listes-${id}`,
  tache: (id: string) => `clos-taches-${id}`,
  objectif: (id: string) => `clos-objectifs-${id}`,
};
/** Une clé lisible pour un identifiant tiré d'un nom (« Hugo L. » vers « hugo-l »). */
const slug = (n: string) => cleNom(n).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";

/* ------------------------------------------------------------------ */
/* Le rapport                                                          */
/* ------------------------------------------------------------------ */

class Carnet {
  repris: Record<string, number> = {};
  private l = new Map<string, { table: string; raison: string; nombre: number; exemples: string[] }>();
  sansPlace: { table: string; nombre: number }[] = [];
  remarques: string[] = [];
  regroupements?: RapportImport["regroupements"];
  prixAVerifier?: number;
  compter(cle: string, n = 1) {
    this.repris[cle] = (this.repris[cle] ?? 0) + n;
  }
  laisser(table: string, raison: string, exemple: unknown) {
    const k = `${table}|${raison}`;
    const e = this.l.get(k) ?? { table, raison, nombre: 0, exemples: [] };
    e.nombre++;
    // Des identifiants seulement : ni nom ni montant de client dans le rapport.
    if (e.exemples.length < 3 && typeof exemple === "string") e.exemples.push(exemple);
    this.l.set(k, e);
  }
  rapport(): RapportImport {
    const r: RapportImport = { repris: this.repris, laisses: [...this.l.values()], sansPlace: this.sansPlace, remarques: this.remarques };
    if (this.regroupements) r.regroupements = this.regroupements;
    if (this.prixAVerifier !== undefined) r.prixAVerifier = this.prixAVerifier;
    return r;
  }
}

/* ------------------------------------------------------------------ */
/* La conversion                                                        */
/* ------------------------------------------------------------------ */

/**
 * Convertit les tables du Clos en une sauvegarde Be Stable (format 3,
 * données version 6, réglages version 8) et dit ce qui a été repris,
 * laissé de côté ou n'a pas de place. `maintenant` fixe l'heure de la
 * sauvegarde, le mois de l'objectif et le jour par défaut. `regrouper`
 * (vrai par défaut) regroupe les prestations du Clos (lib/import/clos/regrouper) ;
 * faux sert aux essais, pour comparer avant et après.
 */
export function convertirClos(src: SourceClos, maintenant: Date, options: { regrouper?: boolean } = {}): { sauvegarde: unknown; rapport: RapportImport } {
  const c = new Carnet();
  const aujourdhui = heureDeParis(maintenant).slice(0, 10);
  const moisCourant = aujourdhui.slice(0, 7);
  const base = ecurieNeuve(maintenant);
  /**
   * Les identifiants déjà donnés : deux noms différents qui donnent la même
   * clé lisible (« Marie-Anne », « Marie Anne ») reçoivent -2, -3… dans
   * l'ordre des lignes, toujours le même d'un import à l'autre.
   */
  const pris = new Set<string>();
  const idLibre = (voulu: string) => {
    let id = voulu;
    for (let i = 2; pris.has(id); i++) id = `${voulu}-${i}`;
    pris.add(id);
    return id;
  };

  /** Les lignes d'une table, sans celles de démonstration (comptées). */
  function lignes<T>(table: string, rows: T[] | null | undefined, ids: (r: T) => unknown[]): T[] {
    const out: T[] = [];
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!estObjet(r)) {
        c.laisser(table, "ligne illisible", undefined);
        continue;
      }
      const demo = ids(r).find(estDemo);
      if (demo !== undefined) c.laisser(table, "ligne de démonstration", demo);
      else out.push(r);
    }
    return out;
  }

  const clients = lignes("clos_clients", src.clients, (r: ClientClos) => [r.id]);
  const fiches = lignes("clos_client_fiches", src.fiches, (r) => [r.client_id]);
  const prestationsClos = lignes("clos_prestations", src.prestations, (r: PrestationClos) => [r.id]);
  const chevaux = lignes("clos_chevaux", src.chevaux, (r: ChevalClos) => [r.id]);
  const liens = lignes("clos_client_chevaux", src.clientChevaux, (r) => [r.client_id, r.cheval_id]);
  const prix = lignes("clos_client_prix", src.clientPrix, (r) => [r.client_id]);
  const pensionsClos = lignes("clos_pensions", src.pensions, (r: PensionClos) => [r.id, r.client_id, r.cheval_id]);
  const mouvements = lignes("clos_mouvements", src.mouvements, (r: MouvementClos) => [r.id, r.cheval_id]);
  const soins = lignes("clos_soins", src.soins, (r: SoinClos) => [r.id, r.cheval_id]);
  const listes = lignes("clos_task_lists", src.listes, (r: ListeClos) => [r.id]);
  const taches = lignes("clos_tasks", src.taches, (r: TacheClos) => [r.id]);
  const cours = lignes("clos_cours", src.cours, (r: CoursClos) => [r.id]);
  const ecurie: EcurieClos | null = estObjet(src.ecurie) ? src.ecurie : null;

  /* ---- Les prestations (rapprochées des cours d'exemple par libellé) ---- */
  const tvaPrest = estObjet(json(ecurie?.tva)) ? (json(ecurie?.tva) as Record<string, unknown>) : {};
  const ordre = [...prestationsClos].sort((a, b) => (nombre(a.sort) ?? 0) - (nombre(b.sort) ?? 0));
  const prestations: Prestation[] = [];
  const prestaDe = new Map<string, string>(); // id du Clos vers id de Be Stable
  const reprises: PrestationReprise[] = [];
  const exemples = base.prestations ?? [];
  let sansPrix = 0;
  for (const p of ordre) {
    const label = texte(p.label);
    if (!label) {
      c.laisser("clos_prestations", "sans libellé", p.id);
      continue;
    }
    const exemple = exemples.find((x) => cleNom(x.label) === cleNom(label) && !prestations.some((y) => y.id === x.id));
    const tva = nombre(tvaPrest[p.id]);
    const prest: Prestation = {
      ...(exemple ?? {}),
      id: exemple?.id ?? ID.prestation(p.id),
      label,
      price: nombre(p.prix) ?? 0,
      active: p.active !== false,
    };
    if (p.id === EQUITATION) prest.hasFormat = true;
    if (tva !== null) prest.vatRate = tva;
    else delete prest.vatRate;
    if (nombre(p.prix) === null) sansPrix++;
    prestations.push(prest);
    pris.add(prest.id);
    prestaDe.set(p.id, prest.id);
    reprises.push({ closId: p.id, id: prest.id, label, price: prest.price, active: prest.active });
  }
  if (sansPrix) c.remarques.push(`${sansPrix} ${sansPrix > 1 ? "prestations n'ont" : "prestation n'a"} pas de prix au Clos : reprise${sansPrix > 1 ? "s" : ""} à 0 €, ${sansPrix > 1 ? "leurs" : "ses"} séances faites ne font pas de recette.`);
  // Un Clos sans aucune prestation garde les cours d'exemple de l'écurie neuve.
  if (!prestations.length) prestations.push(...exemples);
  c.compter("prestations", prestationsClos.length ? prestations.length : 0);
  /** La prestation d'une séance : par son identifiant, sinon par son libellé ; créée en dernier recours. */
  function prestationDeCours(k: CoursClos): Prestation {
    const parId = k.prestation_id ? prestaDe.get(k.prestation_id) : undefined;
    if (parId) return prestations.find((p) => p.id === parId)!;
    const lib = texte(k.prestation) ?? texte(k.title) ?? "Séance";
    const parLibelle = prestations.find((p) => cleNom(p.label) === cleNom(lib));
    if (parLibelle) return parLibelle;
    // Un identifiant numéroté, jamais tiré du titre (il peut porter un nom de client).
    const neuve: Prestation = { id: idLibre(ID.prestation(`titre-${(c.repris.prestationsDesSeances ?? 0) + 1}`)), label: lib, price: 0, active: true };
    prestations.push(neuve);
    c.compter("prestationsDesSeances");
    return neuve;
  }

  /* ---- Les clients ---- */
  const people: Person[] = [];
  // Deux index : le nom exact sans casse ni espaces en trop (la règle du Clos, sameName), puis la clé souple (cleNom).
  const parExact = new Map<string, Person>();
  const parCle = new Map<string, Person>();
  /** Les noms exacts de chaque clé souple : deux noms distincts sous une même clé sont à signaler. */
  const exactsDeCle = new Map<string, Set<string>>();
  const garder = (m: Map<string, Person>, k: string, p: Person) => {
    // Deux clients sous la même clé : le premier actif l'emporte.
    const deja = m.get(k);
    if (!deja || (!deja.active && p.active)) m.set(k, p);
  };
  const personneDe = new Map<string, Person>(); // id du Clos vers personne
  for (const k of clients) {
    const name = texte(k.name);
    if (!name) {
      c.laisser("clos_clients", "sans nom", k.id);
      continue;
    }
    if (cleNom(name) === SANS_NOM) {
      c.laisser("clos_clients", "« Sans nom », valeur de l'ancien import", k.id);
      continue;
    }
    const p: Person = { id: ID.client(k.id), name, role: "cavalier", active: k.active !== false };
    people.push(p);
    pris.add(p.id);
    personneDe.set(k.id, p);
    garder(parExact, cleClient(name), p);
    garder(parCle, cleNom(name), p);
    const exacts = exactsDeCle.get(cleNom(name)) ?? new Set<string>();
    exacts.add(cleClient(name));
    exactsDeCle.set(cleNom(name), exacts);
  }
  const presquePareils = [...exactsDeCle.values()].filter((x) => x.size > 1).length;
  if (presquePareils)
    c.remarques.push(
      `${presquePareils} groupe${presquePareils > 1 ? "s" : ""} de clients du Clos aux noms presque pareils (accents, ponctuation) : un nom de séance écrit exactement pareil va à son client, un nom écrit autrement au premier client actif. À vérifier dans les fiches.`,
    );
  /** Le client d'un nom : le nom exact d'abord (sans casse ni espaces en trop), sinon la clé souple. */
  const personneConnue = (nom: string) => parExact.get(cleClient(nom)) ?? parCle.get(cleNom(nom));
  for (const f of fiches) {
    const p = personneDe.get(f.client_id);
    if (!p) {
      c.laisser("clos_client_fiches", "client inconnu", f.client_id);
      continue;
    }
    const tel = texte(f.telephone);
    const mail = texte(f.email);
    const note = texte(f.notes);
    if (tel) p.phone = tel;
    if (mail) p.email = mail;
    if (note) p.notes = [{ id: `clos-fiches-${f.client_id}`, at: jour(f.updated_at) ?? aujourdhui, text: note }];
    c.compter("fiches");
  }
  /** La personne d'un nom de séance ; créée si aucun client ne porte ce nom (le Clos fait pareil, ensureClients). */
  function personneDuNom(nom: string): Person {
    const connue = personneConnue(nom);
    if (connue) return connue;
    const p: Person = { id: idLibre(ID.client(`nom-${slug(nom)}`)), name: nom.trim().replace(/\s+/g, " "), role: "cavalier", active: true };
    people.push(p);
    parExact.set(cleClient(nom), p);
    parCle.set(cleNom(nom), p);
    c.compter("clientsDesSeances");
    return p;
  }

  /* ---- Les chevaux ---- */
  const horses: Horse[] = [];
  const chevalDe = new Map<string, Horse>();
  /** Le jour (heure de Paris) où un cheval inactif a été modifié pour la dernière fois au Clos : sa date d'archive. */
  const archiveDe = new Map<string, string>();
  // La plus ancienne date connue de chaque cheval : sa date d'arrivée (le Clos n'en a pas).
  const premiere = new Map<string, string>();
  const vu = (chevalId: unknown, d: string | undefined) => {
    if (typeof chevalId !== "string" || !d) return;
    const avant = premiere.get(chevalId);
    if (!avant || d < avant) premiere.set(chevalId, d);
  };
  for (const p of pensionsClos) vu(p.cheval_id, jour(p.debut));
  for (const m of mouvements) vu(m.cheval_id, jour(m.date));
  for (const s of soins) vu(s.cheval_id, jour(s.date));
  for (const h of chevaux) {
    const name = texte(h.name);
    if (!name) {
      c.laisser("clos_chevaux", "sans nom", h.id);
      continue;
    }
    const proprio = liens.find((l) => l.cheval_id === h.id && l.lien === "proprietaire");
    // Une seule règle dans l'app : ownerName. Le lien propriétaire du Clos l'emporte sur le nom écrit du cheval.
    const owner = (proprio ? personneDe.get(proprio.client_id)?.name : undefined) ?? texte(h.client);
    const robe = texte(h.robe);
    const coat = robe ? ROBES[cleNom(robe)] : undefined;
    const notes = [texte(h.notes), robe && !coat ? `Robe : ${robe}` : undefined].filter(Boolean).join("\n");
    const annee = nombre(h.annee);
    const role = texte(h.role);
    const pensionType = role === "club" ? "À moi" : role === "demi-pension" ? "Demi-pension" : texte(h.formule);
    const horse: Horse = {
      id: ID.cheval(h.id),
      stableId: STABLE_ID,
      name,
      entryDate: premiere.get(h.id) ?? aujourdhui,
      exitDate: null,
      isArchived: h.active === false,
    };
    if (annee !== null) horse.birthYear = Math.round(annee);
    if (owner) horse.ownerName = owner;
    if (pensionType) horse.pensionType = pensionType;
    if (coat) horse.coat = coat;
    if (notes) horse.notes = notes;
    horses.push(horse);
    chevalDe.set(h.id, horse);
    const archive = instant(h.updated_at);
    if (horse.isArchived && archive) archiveDe.set(horse.id, heureDeParis(archive).slice(0, 10));
  }
  c.compter("horses", horses.length);

  /* ---- Les liens client et cheval ---- */
  const horseLinks: HorseLink[] = [];
  for (const l of liens) {
    const p = personneDe.get(l.client_id);
    const h = chevalDe.get(l.cheval_id);
    const role = LIENS.find((x) => x === l.lien);
    if (!p || !h) {
      c.laisser("clos_client_chevaux", "client ou cheval inconnu", `${l.client_id}|${l.cheval_id}`);
      continue;
    }
    if (!role) {
      c.laisser("clos_client_chevaux", "lien inconnu", `${l.client_id}|${l.cheval_id}`);
      continue;
    }
    const id = `${p.id}|${h.id}`;
    if (horseLinks.some((x) => x.id === id)) continue;
    // Un lien propriétaire qui contredit ownerName (un second propriétaire) n'est pas noté.
    if (role === "proprietaire" && cleClient(p.name) !== cleClient(h.ownerName ?? "")) {
      c.laisser("clos_client_chevaux", "second propriétaire", id);
      continue;
    }
    horseLinks.push({ id, personId: p.id, horseId: h.id, role });
  }
  c.compter("horseLinks", horseLinks.length);

  /* ---- Les prix propres ---- */
  const prixClients: PrixClient[] = [];
  for (const x of prix) {
    const p = personneDe.get(x.client_id);
    const prestationId = prestaDe.get(x.prestation_id);
    const price = nombre(x.prix);
    if (!p || !prestationId) {
      c.laisser("clos_client_prix", "client ou prestation inconnu", `${x.client_id}|${x.prestation_id}`);
      continue;
    }
    if (price === null) {
      c.laisser("clos_client_prix", "prix vide", `${x.client_id}|${x.prestation_id}`);
      continue;
    }
    const id = `${p.id}|${prestationId}`;
    if (prixClients.some((y) => y.id === id)) continue;
    prixClients.push({ id, personId: p.id, prestationId, price });
  }
  c.compter("prixClients", prixClients.length);

  /* ---- Les pensions (l'app poste seule leurs recettes chaque mois) ---- */
  const pensions: PensionContrat[] = [];
  const pensionsPerdues: Pick<PensionContrat, "amount" | "startDate" | "endDate">[] = [];
  for (const p of pensionsClos) {
    const h = typeof p.cheval_id === "string" ? chevalDe.get(p.cheval_id) : undefined;
    const amount = nombre(p.prix);
    const debut = jour(p.debut);
    if (!h) {
      c.laisser("clos_pensions", p.cheval_id ? "cheval inconnu" : "pension sans cheval (Be Stable la rattache à un cheval)", p.id);
      if (amount !== null && amount > 0 && debut) pensionsPerdues.push({ amount, startDate: debut, endDate: jour(p.fin) ?? null });
      continue;
    }
    if (amount === null || !debut) {
      c.laisser("clos_pensions", "prix ou début vide", p.id);
      continue;
    }
    const pc: PensionContrat = { id: ID.pension(p.id), horseId: h.id, amount, startDate: debut, endDate: jour(p.fin) ?? null };
    const payeur = typeof p.client_id === "string" ? personneDe.get(p.client_id) : undefined;
    if (payeur) pc.personId = payeur.id;
    // Un payeur que l'import ne connaît pas : la pension est gardée, payée par le propriétaire du cheval (règle de l'app).
    else if (texte(p.client_id)) c.laisser("clos_pensions", "payeur inconnu (la pension est gardée, payée par le propriétaire du cheval)", p.id);
    const label = texte(p.label);
    if (label) pc.label = label;
    const tva = nombre(p.tva);
    if (tva !== null) pc.vatRate = tva;
    pensions.push(pc);
  }
  c.compter("pensions", pensions.length);
  /* ---- Le rôle des clients : propriétaire s'il a un cheval ou une pension ---- */
  for (const p of people) {
    const proprio =
      horseLinks.some((l) => l.personId === p.id && l.role === "proprietaire") ||
      horses.some((h) => h.ownerName && personneConnue(h.ownerName) === p) ||
      // Une pension, même laissée de côté faute de cheval, dit qu'il en a un.
      pensionsClos.some((x) => typeof x.client_id === "string" && personneDe.get(x.client_id) === p);
    if (proprio) p.role = "proprietaire";
  }

  /* ---- Les séances, et les recettes de celles qui sont faites ---- */
  const seances: Seance[] = [];
  const revenues: Revenue[] = [];
  const revenueCategories: Category[] = [...base.revenueCategories];
  const expenseCategories: Category[] = [...base.expenseCategories];
  let faitesSansRecette = 0;
  let faitesSansNom = 0;
  for (const k of cours) {
    const date = jour(k.date);
    if (!date) {
      c.laisser("clos_cours", "date illisible", k.id);
      continue;
    }
    const prest = prestationDeCours(k);
    const statut: SeanceStatus = k.status === "done" ? "done" : k.status === "cancelled" ? "cancelled" : "planned";
    const participants: Participant[] = [];
    let sansNom = 0;
    for (const nom of noms(k.clients)) {
      if (cleNom(nom) === SANS_NOM) {
        sansNom++;
        c.laisser("clos_cours", "« Sans nom » retiré des participants (la séance est gardée)", k.id);
        continue;
      }
      const p = personneDuNom(nom);
      if (participants.some((x) => x.personId === p.id)) continue;
      const part: Participant = { personId: p.id };
      const propre = prixClients.find((x) => x.personId === p.id && x.prestationId === prest.id);
      if (propre) part.unitPrice = propre.price;
      if (statut === "done") part.present = true;
      participants.push(part);
    }
    const start = heureDe(k.start_time) ?? "00:00";
    const s: Seance = {
      id: ID.cours(k.id),
      prestationId: prest.id,
      title: texte(k.title) ?? prest.label,
      participants,
      horseIds: [],
      date,
      start,
      end: heureDe(k.end_time) ?? start,
      status: statut,
      unitPrice: prest.price,
      chargeAbsent: false,
      rev: Math.max(1, Math.round(nombre(k.rev) ?? 1)),
    };
    const format = k.format === "particulier" || k.format === "collectif" ? (k.format as SeanceFormat) : undefined;
    if (format) s.format = format;
    const places = nombre(k.places);
    if (places !== null) s.places = Math.round(places);
    const lieu = texte(k.lieu);
    if (lieu) s.lieu = lieu;
    const notes = texte(k.notes);
    if (notes) s.notes = notes;
    const serie = texte(k.series_id);
    if (serie) s.seriesId = ID.serie(serie);
    const cree = texte(k.created_by);
    const modifie = texte(k.updated_by);
    if (cree) s.createdBy = cree;
    if (modifie && modifie !== cree) s.updatedBy = modifie;
    seances.push(s);
    // La même fonction que l'app à la validation, avec des identifiants qui ne changent pas d'un import à l'autre.
    let n = 0;
    const recettes = revenuesForSeance(s, { people, revenueCategories, prestations }, () => `rev-${s.id}-${++n}`, STABLE_ID);
    if (statut === "done" && participants.length && !recettes.length) faitesSansRecette++;
    revenues.push(...recettes);
    // Le Clos compte chaque nom listé, « Sans nom » compris, au prix de la prestation :
    // une recette sans payeur par « Sans nom », rattachée à la séance, pour garder le même montant.
    if (statut === "done" && sansNom && prest.price > 0) {
      faitesSansNom++;
      const cat = revenueCategories.find((x) => x.name === "Cours")?.id;
      for (let i = 1; i <= sansNom; i++) {
        revenues.push({ id: `rev-${s.id}-sans-nom-${i}`, stableId: STABLE_ID, horseId: "", categoryId: cat, amount: prest.price, date, note: s.title, source: "manual", seanceId: s.id, ...(prest.vatRate != null ? { vatRate: prest.vatRate } : {}) });
      }
    }
  }
  if (faitesSansNom) c.remarques.push(`${faitesSansNom} séance(s) faite(s) avec « Sans nom » : une recette sans payeur par « Sans nom », au prix de la prestation, comme le Clos les comptait.`);
  if (faitesSansRecette) c.remarques.push(`${faitesSansRecette} séance(s) faite(s) à 0 € (prestation sans prix) : aucune recette créée.`);
  c.compter("seances", seances.length);
  c.compter("recettesDesSeances", revenues.length);
  c.compter("people", people.length);

  /* ---- Les prestations regroupées (une prestation, un prix propre par client) ---- */
  // Après les recettes des séances : elles restent telles quelles, même montant, même date.
  /** Les prestations regroupées : deux objectifs de ventes du même mois y fusionnent. */
  let groupes = new Set<string>();
  if (options.regrouper !== false) {
    const g = regrouperPrestations(reprises, { prestations, seances, prixClients, aujourdhui });
    const retirees = prestations.length - g.prestations.length;
    prestations.splice(0, prestations.length, ...g.prestations);
    seances.splice(0, seances.length, ...g.seances);
    prixClients.splice(0, prixClients.length, ...g.prixClients);
    for (const [closId, id] of prestaDe) prestaDe.set(closId, g.versGroupe.get(id) ?? id);
    groupes = g.groupes;
    if (c.repris.prestations) c.repris.prestations -= retirees;
    c.repris.prixClients = prixClients.length;
    c.regroupements = g.bilan;
    c.prixAVerifier = g.prixAVerifier;
    c.remarques.push(...g.remarques);
  }

  /* ---- Les catégories (rapprochées par nom, « Autre » créée au besoin) ---- */
  let categoriesInconnues = 0;
  const parNom = (liste: Category[], nom: string) => liste.find((x) => cleNom(x.name) === cleNom(nom));
  function categorie(sens: "frais" | "recette", cle: string | undefined, avecCheval: boolean): string {
    const liste = sens === "frais" ? expenseCategories : revenueCategories;
    const k = cle ?? "";
    const nom = sens === "frais" ? (k === "materiel" ? (avecCheval ? "Équipement" : "Fournitures") : FRAIS[k]) : RECETTES[k];
    if (nom) {
      const trouvee = parNom(liste, nom);
      if (trouvee) return trouvee.id;
      const neuve: Category = sens === "frais" ? { id: `clos-cat-frais-${slug(nom)}`, name: nom, isDirect: avecCheval } : { id: `clos-cat-recette-${slug(nom)}`, name: nom };
      liste.push(neuve);
      return neuve.id;
    }
    // Le texte de la clé n'est pas cité dans le rapport (texte libre) : il est compté.
    if (k && k !== "autre") categoriesInconnues++;
    const autre = parNom(liste, "Autre");
    if (autre) return autre.id;
    const neuve: Category = sens === "frais" ? { id: `clos-cat-${sens}-autre`, name: "Autre", isDirect: avecCheval } : { id: `clos-cat-${sens}-autre`, name: "Autre" };
    liste.push(neuve);
    return neuve.id;
  }
  const nomCategorie = (liste: Category[], id: string) => liste.find((x) => x.id === id)?.name ?? "Autre";

  /* ---- Les frais et recettes ---- */
  const directExpenses: DirectExpense[] = [];
  const sharedExpenses: SharedExpense[] = [];
  const recurringExpenses: RecurringExpense[] = [];
  const recurringRevenues: RecurringRevenue[] = [];
  const actifs = horses.filter((h) => !h.isArchived);
  let sportAValider = 0;
  /** Les mois (cheval|mois) où une recette « Pension » notée à la main s'ajoute à la pension saisie. */
  const pensionSautee = new Set<string>();
  for (const m of mouvements) {
    const date = jour(m.date);
    const montant = nombre(m.montant);
    if (montant === null) {
      c.laisser("clos_mouvements", "montant vide", m.id);
      continue;
    }
    if (!date) {
      c.laisser("clos_mouvements", "date illisible", m.id);
      continue;
    }
    if (m.sens !== "frais" && m.sens !== "recette") {
      c.laisser("clos_mouvements", "ni frais ni recette", m.id);
      continue;
    }
    const chevalId = texte(m.cheval_id);
    const h = chevalId ? chevalDe.get(chevalId) : undefined;
    if (chevalId && !h) {
      c.laisser("clos_mouvements", "cheval inconnu", m.id);
      continue;
    }
    const cle = texte(m.categorie);
    const categoryId = categorie(m.sens, cle, !!h);
    const label = texte(m.label) ?? nomCategorie(m.sens === "frais" ? expenseCategories : revenueCategories, categoryId);
    const tva = nombre(m.tva);
    const avecTva = tva !== null ? { vatRate: tva } : {};
    const id = ID.mouvement(m.id);
    const fin = jour(m.fin) ?? null;
    if (m.sens === "recette" && (cle === "travail" || cle === "concours")) sportAValider++;
    if (m.sens === "frais") {
      if (m.mensuel) {
        const r: RecurringExpense = { id, stableId: STABLE_ID, label, amount: montant, categoryId, isShared: !h, frequency: "monthly", startDate: date, endDate: fin, source: "manual", ...avecTva };
        if (h) r.horseId = h.id;
        else r.distributionMode = "equal";
        recurringExpenses.push(r);
        c.compter("recurringExpenses");
      } else if (h) {
        directExpenses.push({ id, stableId: STABLE_ID, horseId: h.id, categoryId, label, amount: montant, date, source: "manual", ...avecTva });
        c.compter("directExpenses");
      } else {
        const periodYear = Number(date.slice(0, 4));
        const periodMonth = Number(date.slice(5, 7));
        // À parts égales entre les chevaux actifs, comme le Clos.
        const allocations = distribute(montant, actifs, "equal", { year: periodYear, month: periodMonth });
        sharedExpenses.push({ id, stableId: STABLE_ID, categoryId, label, totalAmount: montant, periodMonth, periodYear, date, distributionMode: "equal", source: "manual", allocations, ...avecTva });
        c.compter("sharedExpenses");
      }
      continue;
    }
    if (m.mensuel) {
      if (!h) {
        c.laisser("clos_mouvements", "recette de chaque mois sans cheval (Be Stable la rattache à un cheval)", m.id);
        continue;
      }
      recurringRevenues.push({ id, stableId: STABLE_ID, horseId: h.id, categoryId, label, amount: montant, frequency: "monthly", startDate: date, endDate: fin, source: "manual", ...avecTva });
      c.compter("recurringRevenues");
      continue;
    }
    if (cle === "pension" && h) {
      // La règle de l'app (ensurePensionsContrats) : une recette notée à la main s'ajoute aux pensions saisies du mois.
      const mk = date.slice(0, 7);
      if (pensions.some((p) => p.horseId === h.id && p.amount > 0 && pensionCourt(p, mk))) pensionSautee.add(`${h.id}|${mk}`);
    }
    revenues.push({ id, stableId: STABLE_ID, horseId: h?.id ?? "", categoryId, amount: montant, date, note: label, source: "manual", ...avecTva });
    c.compter("recettes");
  }
  if (categoriesInconnues) c.remarques.push(`${categoriesInconnues} ${categoriesInconnues > 1 ? "frais ou recettes d'une catégorie inconnue au Clos : rangés" : "frais ou recette d'une catégorie inconnue au Clos : rangé"} en « Autre ».`);
  if (sportAValider) c.remarques.push(`${sportAValider} recette(s) « travail » ou « concours » rangée(s) en « Sport » : à valider.`);
  if (pensionSautee.size) c.remarques.push(`Une recette de pension notée à la main existe un mois où le cheval a aussi sa pension saisie : les deux comptent, comme au Clos (${pensionSautee.size} mois concerné(s)) ; doublon possible, à vérifier.`);

  /* ---- Le carnet de soins (un soin payé a sa dépense liée) ---- */
  const careEvents: CareEvent[] = [];
  let soinsInconnus = 0;
  for (const s of soins) {
    const h = chevalDe.get(s.cheval_id);
    const date = jour(s.date);
    if (!h) {
      c.laisser("clos_soins", "cheval inconnu", s.id);
      continue;
    }
    if (!date) {
      c.laisser("clos_soins", "date illisible", s.id);
      continue;
    }
    const k = texte(s.kind) ?? "soin";
    const kind = (SOINS.has(k) ? k : "soin") as CareKind;
    if (k !== "autre" && !SOINS.has(k)) soinsInconnus++;
    const e: CareEvent = { id: ID.soin(s.id), stableId: STABLE_ID, horseId: h.id, kind, date };
    const note = texte(s.note);
    if (note) e.note = note;
    const cost = nombre(s.montant);
    if (cost !== null) e.cost = cost;
    // Comme l’app (logCareMany) : un soin à venir attend sa date ; un soin fait et payé a sa dépense, au nom du soin.
    if (date > aujourdhui) e.pending = true;
    else if (cost !== null && cost > 0) {
      const cat = parNom(expenseCategories, kind === "ferrure" ? "Maréchal-ferrant" : "Vétérinaire");
      const expenseId = `${e.id}-frais`;
      directExpenses.push({ id: expenseId, stableId: STABLE_ID, horseId: h.id, ...(cat ? { categoryId: cat.id } : {}), label: CARE_META[kind].label, amount: cost, date, source: "manual" });
      e.expenseId = expenseId;
      c.compter("fraisDesSoins");
    }
    careEvents.push(e);
  }
  c.compter("careEvents", careEvents.length);
  if (soinsInconnus) c.remarques.push(`${soinsInconnus} ${soinsInconnus > 1 ? "soins d'un type inconnu au Clos : repris" : "soin d'un type inconnu au Clos : repris"} en « Soin ».`);
  const titres = c.repris.prestationsDesSeances ?? 0;
  if (titres) c.remarques.push(`${titres} ${titres > 1 ? "prestations créées" : "prestation créée"} depuis des titres de séance, à 0 € : à compléter.`);

  /* ---- Une pension sans fin sur un cheval archivé : arrêtée à son départ ---- */
  // Sinon l'app la posterait chaque mois jusqu'à aujourd'hui. Le départ : la date d'archive au Clos,
  // sinon celui que pose la migration des séjours (dateDepartPresumee : sa dernière ligne d'argent, sinon son arrivée).
  let pensionsArretees = 0;
  const avantPensions = { ...base, horses, revenues, directExpenses, sharedExpenses } as StableData;
  for (const h of horses) {
    if (!h.isArchived) continue;
    const sansFin = pensions.filter((p) => p.horseId === h.id && p.endDate == null);
    if (!sansFin.length) continue;
    const presumee = dateDepartPresumee(avantPensions, h.id);
    const archive = archiveDe.get(h.id);
    let depart = archive && archive > presumee ? archive : presumee;
    if (depart > aujourdhui) depart = aujourdhui;
    for (const p of sansFin) if (p.startDate > depart) depart = p.startDate;
    h.exitDate = depart;
    for (const p of sansFin) p.endDate = depart;
    pensionsArretees += sansFin.length;
  }
  if (pensionsArretees)
    c.remarques.push(
      `${pensionsArretees} ${pensionsArretees > 1 ? "pensions sans fin sur un cheval archivé au Clos : arrêtées" : "pension sans fin sur un cheval archivé au Clos : arrêtée"} au départ du cheval (sa date d'archive, sinon sa dernière ligne d'argent), pour que l'app ne ${pensionsArretees > 1 ? "les" : "la"} compte pas jusqu'à aujourd'hui. À corriger dans la fiche du cheval si la date est fausse.`,
    );

  // Les mois de chaque pension, de son début au mois en cours (le Clos les compte jusqu'à aujourd'hui).
  const moisDe = (p: Pick<PensionContrat, "startDate" | "endDate">) => (p.startDate.slice(0, 7) > moisCourant ? [] : moisEntre(p.startDate.slice(0, 7), moisCourant).filter((mk) => pensionCourt(p, mk)));
  // Le Clos compte le mois entier dès qu'une pension en couvre un jour ; l'app, au prorata des jours (règle gardée).
  let auProrata = 0;
  let ecartProrata = 0;
  for (const p of pensions) {
    let e = 0;
    for (const mk of moisDe(p)) e += p.amount - (montantDuMois(p, mk)?.amount ?? 0);
    if (e > 0.004) {
      auProrata++;
      ecartProrata += e;
    }
  }
  if (auProrata) c.remarques.push(`${auProrata} pension(s) commencée(s) ou finie(s) en cours de mois : l'app compte ces mois au prorata des jours, le Clos en entier. Le chiffre d'affaires de Be Stable sera plus bas de ${r2(ecartProrata)} € au total sur ces mois.`);
  for (const p of pensionsPerdues) {
    const mois = moisDe(p);
    if (mois.length) c.remarques.push(`Une pension sans cheval laissée de côté : le chiffre d'affaires de Be Stable sera plus bas de ${r2(p.amount)} € chaque mois qu'elle couvre (${mois.length} mois de ${mois[0]} à ${mois[mois.length - 1]}, ${r2(p.amount * mois.length)} € en tout).`);
  }


  /* ---- Le tableau d'équipe ---- */
  const colonnes = [...listes].sort((a, b) => (nombre(a.sort) ?? 0) - (nombre(b.sort) ?? 0));
  // Les colonnes « à faire » d'abord, la colonne faite en dernier, quel que soit son `sort` :
  // l'app range un rendez-vous sans cheval dans la première (noter-sheet).
  const rangees = [...colonnes.filter((l) => !l.is_done), ...colonnes.filter((l) => l.is_done)];
  const taskLists: TaskList[] = rangees.length
    ? rangees.map((l) => ({ id: ID.liste(l.id), title: texte(l.title) ?? "Colonne", ...(l.is_done ? { isDone: true } : {}) }))
    : (base.taskLists ?? []);
  c.compter("taskLists", colonnes.length);
  const ouverte = taskLists.find((l) => !l.isDone) ?? taskLists[0];
  const faite = taskLists.find((l) => l.isDone);
  const tasks: TeamTask[] = [];
  for (const t of taches) {
    const title = texte(t.title);
    if (!title) {
      c.laisser("clos_tasks", "sans titre", t.id);
      continue;
    }
    // La colonne effective, comme le Clos (listOf) : la sienne, sinon « fait » si elle l'est, sinon la première ouverte.
    const sienne = t.list_id && colonnes.some((l) => l.id === t.list_id) ? ID.liste(t.list_id) : undefined;
    const listId = sienne ?? (t.done_at ? (faite ?? ouverte)?.id : ouverte?.id) ?? "";
    const checklist = (json<unknown[]>(t.checklist) ?? [])
      .filter(estObjet)
      .map((x, i) => ({ id: texte(x.id) ?? `c${i + 1}`, text: typeof x.text === "string" ? x.text : "", done: x.done === true }));
    const comments = (json<unknown[]>(t.comments) ?? [])
      .filter(estObjet)
      .map((x) => ({ by: typeof x.by === "string" ? x.by : "", at: typeof x.at === "string" ? x.at : "", text: typeof x.text === "string" ? x.text : "" }));
    const task: TeamTask = {
      id: ID.tache(t.id),
      title,
      listId,
      labels: (Array.isArray(t.labels) ? t.labels : []).filter((x): x is string => typeof x === "string").map((x) => ETIQUETTES[x] ?? x),
      forWho: noms(t.for_who),
      checklist,
      comments,
      sort: nombre(t.sort) ?? 0,
    };
    const notes = texte(t.notes);
    if (notes) task.notes = notes;
    const par = texte(t.created_by);
    if (par) task.createdBy = par;
    // L'échéance : un instant UTC au Clos, l'heure de Paris dans Be Stable ; un jour seul reste un jour.
    const due = texte(t.due_at);
    if (due) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(due)) task.due = due;
      else {
        const d = instant(due);
        if (d) task.due = heureDeParis(d);
        else c.remarques.push(`L'échéance de la carte ${t.id} est illisible : carte reprise sans échéance.`);
      }
    }
    tasks.push(task);
  }
  c.compter("tasks", tasks.length);

  /* ---- L'écurie, les objectifs, les demandes ---- */
  const settings: Record<string, unknown> = {};
  const data: StableData & Record<string, unknown> = {
    ...base,
    horses,
    revenues,
    directExpenses,
    sharedExpenses,
    recurringExpenses,
    recurringRevenues,
    careEvents,
    people,
    prestations,
    seances,
    taskLists,
    tasks,
    horseLinks,
    pensions,
    prixClients,
    revenueCategories,
    expenseCategories,
  };
  // Les pensions de tous les mois depuis la première : l'app les poste seule
  // en rattrapant depuis ce mois (pensionsAu), au lieu du seul mois en cours.
  const premierMois = pensions.map((p) => p.startDate.slice(0, 7)).sort()[0];
  if (premierMois) data.pensionsAu = premierMois < moisCourant ? premierMois : moisCourant;
  if (ecurie) {
    const capacite = nombre(ecurie.capacite);
    if (capacite !== null && capacite > 0) {
      // La même borne que le réglage de l'app (setCapacity).
      settings.capacity = Math.max(1, Math.min(60, Math.round(capacite)));
      c.compter("capacity");
    }
    const reponses = json<Record<string, unknown>>(ecurie.reponses);
    if (estObjet(reponses)) {
      const r: Record<string, string> = {};
      for (const [k, v] of Object.entries(reponses)) {
        const t = typeof v === "number" || typeof v === "boolean" ? String(v) : texte(v);
        if (t) r[k] = t;
      }
      if (Object.keys(r).length) {
        data.reponsesAudit = r;
        c.compter("reponsesAudit", Object.keys(r).length);
      }
    }
    const tarifs = json<Record<string, unknown>>(ecurie.tarifs);
    const sans = (estObjet(tarifs) ? Object.keys(tarifs).length : 0) + (nombre(ecurie.places_libres) !== null ? 1 : 0) + (texte(ecurie.prochaine_arrivee) ? 1 : 0);
    if (sans) c.sansPlace.push({ table: "clos_ecurie", nombre: sans });
  }
  /* ---- Les objectifs du mois (lib/domain/objectifs) ---- */
  // Dans l'ordre du Clos (sort, puis id) : un doublon garde la première ligne.
  const objectifsClos = lignes("clos_objectifs", src.objectifs as ObjectifClos[], (r) => [r.id]).sort(
    (a, b) => (nombre(a.sort) ?? 0) - (nombre(b.sort) ?? 0) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0),
  );
  const objectifs: Objectif[] = [];
  const dejaVus = new Set<string>();
  const parSorte = { ca: 0, vente: 0, tache: 0 };
  /** Les ventes gardées qui visent une prestation en pause (l'écran dit « Prestation retirée »). */
  let ventesEnPause = 0;
  /** Les ventes d'un membre d'une prestation regroupée, ajoutées à celle du groupe. */
  let objectifsFusionnes = 0;
  for (const o of objectifsClos) {
    // Le rapport ne porte que l'identifiant : jamais le titre d'une tâche.
    const laisser = (raison: string) => c.laisser("clos_objectifs", raison, o.id);
    const mois = texte(o.mois);
    if (!mois || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) {
      laisser("mois illisible");
      continue;
    }
    const kind = texte(o.kind);
    const obj: Objectif = { id: ID.objectif(o.id), mois, kind: "tache", sort: nombre(o.sort) ?? 0 };
    if (kind === "ca") {
      // Le chiffre visé, arrondi à l'euro (au moins 1) ; au Clos, une ligne sans cible n'existe pas.
      const brut = nombre(o.cible) ?? 0;
      if (brut <= 0) {
        laisser("chiffre d'affaires sans cible");
        continue;
      }
      const cible = Math.max(1, Math.round(brut));
      if (dejaVus.has(`ca|${mois}`)) {
        laisser("doublon");
        continue;
      }
      dejaVus.add(`ca|${mois}`);
      Object.assign(obj, { kind: "ca", cible });
    } else if (kind === "vente") {
      const prestationId = texte(o.prestation_id) ? prestaDe.get(texte(o.prestation_id)!) : undefined;
      if (!prestationId) {
        laisser("prestation non reprise");
        continue;
      }
      // Un nombre de ventes : un entier, au moins 1 (comparé avant l'arrondi : 0,4 vise une vente).
      const brut = nombre(o.cible) ?? 0;
      if (brut <= 0) {
        laisser("cible nulle ou négative");
        continue;
      }
      const cible = Math.max(1, Math.round(brut));
      const cle = `vente|${mois}|${prestationId}`;
      // Une prestation regroupée : les ventes de ses membres du même mois fusionnent, cibles additionnées.
      // La même prestation du Clos deux fois le même mois reste un doublon.
      const membre = `${cle}|${texte(o.prestation_id)}`;
      if (dejaVus.has(membre) || (dejaVus.has(cle) && !groupes.has(prestationId))) {
        laisser("doublon");
        continue;
      }
      dejaVus.add(membre);
      if (dejaVus.has(cle)) {
        const deja = objectifs.find((x) => x.kind === "vente" && x.mois === mois && x.prestationId === prestationId)!;
        deja.cible = (deja.cible ?? 0) + cible;
        objectifsFusionnes++;
        continue;
      }
      dejaVus.add(cle);
      Object.assign(obj, { kind: "vente", prestationId, cible });
      if (prestations.find((p) => p.id === prestationId)?.active === false) ventesEnPause++;
    } else if (kind === "tache") {
      const title = texte(o.title);
      if (!title) {
        laisser("tâche sans titre");
        continue;
      }
      obj.title = title;
      // L'instant où elle a été cochée, tel que le Clos l'a écrit.
      const fait = texte(o.done_at);
      if (fait) obj.doneAt = fait;
    } else {
      laisser("sorte inconnue");
      continue;
    }
    const par = texte(o.created_by);
    if (par) obj.createdBy = par;
    objectifs.push(obj);
    parSorte[obj.kind]++;
  }
  data.objectifs = objectifs;
  if (ventesEnPause) c.remarques.push(`${ventesEnPause} ${ventesEnPause > 1 ? "objectifs de ventes visent" : "objectif de ventes vise"} une prestation en pause ou retirée : ${ventesEnPause > 1 ? "ils comptent" : "il compte"} dans le total du mois.`);
  if (objectifsFusionnes) c.remarques.push(`${objectifsFusionnes} ${objectifsFusionnes > 1 ? "objectifs de ventes d'une prestation regroupée ajoutés" : "objectif de ventes d'une prestation regroupée ajouté"} à celui du groupe le même mois (cibles additionnées).`);
  if (parSorte.ca) c.compter("objectifsCa", parSorte.ca);
  if (parSorte.vente) c.compter("objectifsVentes", parSorte.vente);
  if (parSorte.tache) c.compter("objectifsTaches", parSorte.tache);
  // Le chiffre du mois en cours reste aussi le réglage de départ (objectiveCa), comme avant la liste.
  // Toujours écrit (0 sans chiffre) : la reprise remplace celui déjà réglé sur le compte.
  const caCourant = objectifs.find((o) => o.kind === "ca" && o.mois === moisCourant);
  settings.objectiveCa = caCourant?.cible ?? 0;
  if (caCourant) c.compter("objectiveCa");
  const demandes = lignes("clos_demandes", src.demandes as { id: string }[], (r) => [r.id]);
  if (demandes.length) c.sansPlace.push({ table: "clos_demandes", nombre: demandes.length });

  /* ---- Les mois clos, comptés payés ---- */
  // Ce que l'app écrirait si la gérante marquait chaque mois payé (addPayment) : un paiement par
  // payeur et par mois avant le mois de la conversion, du montant que l'app lui compte ce mois-là
  // (séances faites, pensions et forfaits postés par l'autopilote à l'ouverture, recettes notées).
  const sim = migrerSejours(data as StableData);
  const depuis = premierMoisARattraper(sim, aujourdhui, data.pensionsAu as string | undefined);
  const postees = [
    ...ensurePensions(sim, aujourdhui, [], depuis),
    ...ensurePensionsContrats(sim, aujourdhui, [], depuis),
    ...ensureForfaits(sim, aujourdhui, STABLE_ID, [], depuis),
  ];
  const apres: StableData = { ...sim, revenues: [...sim.revenues, ...postees] };
  const dernierClos = moisPlus(moisCourant, -1);
  const premierMoisArgent = apres.revenues.map((r) => r.date.slice(0, 7)).sort()[0];
  const payments: Payment[] = [];
  if (premierMoisArgent && premierMoisArgent <= dernierClos) {
    for (const [mk, bills] of notesParMois(apres, premierMoisArgent, dernierClos)) {
      bills.forEach((b, i) => {
        if (b.orphan || b.due <= 0) return;
        const p = people.find((x) => cleClient(x.name) === cleClient(b.payer));
        payments.push({ id: `clos-paiements-${mk}-${p ? p.id : `payeur-${i + 1}`}`, payer: b.payer, month: mk, amount: r2(b.due), at: midiDeParis(dernierJour(mk)) });
      });
    }
  }
  data.payments = payments;
  if (payments.length) {
    c.compter("payments", payments.length);
    const [y, m] = dernierClos.split("-").map(Number);
    c.remarques.push(`Les mois jusqu'à ${moisDit(y, m)} ${y} sont comptés payés (${payments.length} paiement${payments.length > 1 ? "s notés" : " noté"}, sans moyen de paiement) : corrige un impayé à la main dans la fiche du client. Ces paiements figurent dans le fichier du comptable, encaissés au dernier jour de chaque mois.`);
  }

  const sauvegarde = contenuSauvegarde({ data, settings, versionDonnees: VERSION_DONNEES_IMPORT, versionReglages: VERSION_REGLAGES_IMPORT, quand: maintenant });
  return { sauvegarde, rapport: c.rapport() };
}
