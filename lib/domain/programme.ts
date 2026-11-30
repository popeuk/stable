/**
 * Le calcul du programme « ton objectif » (30 novembre 2026). Trois questions :
 * il te faut (les frais de l'écurie + ce que tu gardes), il rentre (pensions et
 * prestations d'un mois normal), il manque (la différence, comblée en ajoutant
 * aux mêmes lignes, qui deviennent les sous-objectifs du mois). Rien n'est
 * recopié : les frais, les chevaux et les prestations sont lus où ils sont.
 * Domaine pur, testé.
 */
import type { Horse, ISODate, Objectif, Period, Prestation, StableData } from "@/lib/domain/types";
import type { Etape, Programme } from "@/lib/domain/programme-etat";
import { ETAPES } from "@/lib/domain/programme-etat";
import { formulesDuMois, idFormule, libelleFormule, nomFormule } from "@/lib/domain/pensions-objectif";
import { ajouterVente, poserCa, retirer } from "@/lib/domain/objectifs";
import { couvreMois, forfaitDe, moisPlus, SAISON_MOIS } from "@/lib/domain/forfaits";
import { isEmptySeance } from "@/lib/domain/seances";
import { prixDe } from "@/lib/domain/ajouter";
import { norm } from "@/lib/domain/interpret";
import { periodEnd, periodStart } from "@/lib/utils/period";
import { r2 } from "@/lib/utils/arrondi";

type Donnees = StableData & { autopilotDismissed?: string[] };

/** Le mois visé : celui en cours, ou le suivant quand il est presque fini (après le 20). */
export const moisVise = (today: ISODate) => (Number(today.slice(8, 10)) > 20 ? moisPlus(today.slice(0, 7), 1) : today.slice(0, 7));

const parMois = (montant: number, frequence: "monthly" | "quarterly" | "yearly") => montant / { monthly: 1, quarterly: 3, yearly: 12 }[frequence];
const court = (r: { startDate: ISODate; endDate?: ISODate | null }, p: Period) => r.startDate <= periodEnd(p) && (!r.endDate || r.endDate >= periodStart(p));
const parti = (horses: Horse[], id?: string) => !!id && !!horses.find((h) => h.id === id)?.isArchived;

/** Les frais qui reviennent, ramenés au mois : ceux de l'écurie, et ceux attachés à un cheval. */
export function fraisParMois(data: Pick<StableData, "recurringExpenses" | "horses">, p: Period): { ecurie: number; chevaux: number; total: number } {
  let ecurie = 0;
  let chevaux = 0;
  for (const r of data.recurringExpenses ?? []) {
    if (!court(r, p) || (!r.isShared && parti(data.horses, r.horseId))) continue;
    if (r.isShared) ecurie += parMois(r.amount, r.frequency);
    else chevaux += parMois(r.amount, r.frequency);
  }
  return { ecurie: r2(ecurie), chevaux: r2(chevaux), total: r2(ecurie + chevaux) };
}

/** Ce qui rentre déjà tout seul chaque mois hors pensions : les forfaits des cavaliers et les recettes qui reviennent. */
export function regulierParMois(data: Pick<StableData, "abonnements" | "recurringRevenues" | "horses">, p: Period): number {
  const mk = `${p.year}-${String(p.month).padStart(2, "0")}`;
  const forfaits = (data.abonnements ?? []).filter((a) => couvreMois(a, mk)).reduce((t, a) => t + (a.kind === "mois" ? a.amount : a.amount / Math.max(1, a.mois ?? SAISON_MOIS)), 0);
  const recettes = (data.recurringRevenues ?? []).filter((r) => court(r, p) && !parti(data.horses, r.horseId)).reduce((t, r) => t + parMois(r.amount, r.frequency), 0);
  return r2(forfaits + recettes);
}

/** Le prix d'une prestation : le sien, sinon celui de la grille. */
export const prixPrestation = (p: Prestation, data: Pick<StableData, "tariffs">) => (Number.isFinite(p.price) && p.price > 0 ? p.price : (prixDe(p, p.hasFormat ? "collectif" : undefined, data.tariffs) ?? 0));

/**
 * Ce qu'elle vend dans un mois normal, lu dans le planning : la moyenne des
 * trois derniers mois finis, sans les cavaliers au forfait (comptés à part).
 */
export function habituelDuPlanning(data: Pick<StableData, "seances" | "prestations" | "abonnements">, ceMois: string): Record<string, number> {
  const mois = [1, 2, 3].map((i) => moisPlus(ceMois, -i));
  const actives = new Set((data.prestations ?? []).filter((p) => p.active).map((p) => p.id));
  const vus = new Set<string>();
  const n: Record<string, number> = {};
  for (const s of data.seances ?? []) {
    const m = s.date.slice(0, 7);
    if (s.status !== "done" || !actives.has(s.prestationId) || !mois.includes(m) || isEmptySeance(s)) continue;
    vus.add(m);
    const k = s.participants.length ? s.participants.filter((x) => x.present !== false && !forfaitDe(data.abonnements, x.personId, s.prestationId, s.date)).length : s.horseIds.length;
    n[s.prestationId] = (n[s.prestationId] ?? 0) + k;
  }
  return Object.fromEntries(Object.entries(n).map(([id, k]) => [id, Math.round(k / Math.max(1, vus.size))] as const).filter(([, k]) => k > 0));
}

export interface Ligne {
  /** La prestation, ou « pension:<formule> » : l'identifiant de son sous-objectif. */
  id: string;
  nom: string;
  pension: boolean;
  prix: number;
  /** Aujourd'hui, dans un mois normal. */
  n: number;
  /** Ce que ça rapporte aujourd'hui (les pensions à leur vrai prix). */
  montant: number;
  /** Ce qu'elle ajoute. */
  plus: number;
}

export interface Calcul {
  frais: number;
  fraisChevaux: number;
  toi: number;
  besoin: number;
  lignes: Ligne[];
  regulier: number;
  rentre: number;
  plan: number;
  /** besoin - rentre - plan : positif, il manque ; négatif, il y a en plus. */
  manque: number;
}

export function calculer(data: Donnees, pg: Programme, toi: number, today: ISODate): Calcul {
  const ceMois = today.slice(0, 7);
  const p: Period = { year: Number(ceMois.slice(0, 4)), month: Number(ceMois.slice(5, 7)) };
  const f = fraisParMois(data, p);
  // Un mois normal : le prochain, entier (une arrivée en cours de mois n'y est plus au prorata).
  const formules = formulesDuMois(data, moisPlus(ceMois, 1), ceMois);
  const lignes: Ligne[] = formules.map((x) => ({ id: x.id, nom: x.nom, pension: true, prix: x.prix, n: x.n, montant: x.montant, plus: pg.plan[x.id] ?? 0 }));
  for (const [id, plus] of Object.entries(pg.plan)) {
    if (plus > 0 && id.startsWith("pension:") && !lignes.some((l) => l.id === id)) lignes.push({ id, nom: libelleFormule(id), pension: true, prix: pg.planPrix[id] ?? 0, n: 0, montant: 0, plus });
  }
  for (const pr of data.prestations ?? []) {
    const n = pg.habituel[pr.id] ?? 0;
    const plus = pg.plan[pr.id] ?? 0;
    if (!pr.active || (!n && !plus)) continue;
    const prix = prixPrestation(pr, data);
    lignes.push({ id: pr.id, nom: pr.label, pension: false, prix, n, montant: r2(n * prix), plus });
  }
  const regulier = regulierParMois(data, p);
  const rentre = r2(lignes.reduce((t, l) => t + l.montant, 0) + regulier);
  const plan = r2(lignes.reduce((t, l) => t + l.plus * l.prix, 0));
  const besoin = r2(f.total + toi);
  return { frais: f.total, fraisChevaux: f.chevaux, toi, besoin, lignes, regulier, rentre, plan, manque: r2(besoin - rentre - plan) };
}

/** Un cheval posé par un nombre, pas encore nommé. */
export const sansNom = (h: Pick<Horse, "name" | "isArchived">) => !h.isArchived && /^Cheval \d+$/.test(h.name.trim());
/** Les chevaux d'une formule qui paient leur pension eux-mêmes (pas par une pension saisie à part). */
export function chevauxDeFormule(data: Pick<StableData, "horses" | "pensions">, nom: string): Horse[] {
  const contrats = new Set((data.pensions ?? []).map((c) => c.horseId));
  return data.horses.filter((h) => !h.isArchived && (h.pension ?? 0) > 0 && !contrats.has(h.id) && nomFormule(h.pensionType) === nom);
}

/** Les écrans, dans l'ordre : sans cheval à nommer, ou sans manque, l'écran ne se montre pas. */
export function etapesUtiles(c: Pick<Calcul, "besoin" | "rentre">, aNommer: boolean): Etape[] {
  return ETAPES.filter((e) => (e === "noms" ? aNommer : e === "ajouter" ? c.besoin - c.rentre > 0 : true));
}

/** Les pensions proposées quand elles n'existent pas encore, par leur formule. */
export const PENSIONS_IDEES = ["Pension au pré", "Pension box", "Pension écurie active"];
/** Les prestations proposées quand elles n'existent pas encore. */
export const PRESTATIONS_IDEES = ["Cours collectif", "Cours particulier", "Balade", "Stage", "Travail du cheval"];
export const dejaLa = (noms: string[], nom: string) => noms.some((x) => norm(x) === norm(nom));

/**
 * « C'est mon plan » : le chiffre du mois, et un sous-objectif par ligne
 * (ce qu'il y a aujourd'hui + ce qu'elle ajoute). Les autres sous-objectifs et
 * les tâches du mois restent.
 */
export function poserPlan(list: Objectif[], mois: string, c: Calcul, nouvelId?: () => string): Objectif[] {
  let out = poserCa(list, mois, Math.round(c.besoin), nouvelId);
  for (const l of c.lignes) {
    const tot = Math.round(l.n + l.plus);
    for (const o of out.filter((x) => x.mois === mois && x.kind === "vente" && x.prestationId === l.id)) out = retirer(out, o.id);
    if (tot > 0) out = ajouterVente(out, mois, l.id, tot, nouvelId, l.pension ? l.prix : undefined);
  }
  return out;
}
export { idFormule };
