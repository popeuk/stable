import type { Participant, Prestation, PrixClient, Seance } from "@/lib/domain/types";
import { cleSouple } from "@/lib/domain/proprio";
import { prixDe } from "@/lib/domain/prix-client";
import type { RegroupementRapport } from "@/lib/import/clos/types";

/**
 * Le regroupement des prestations du Clos à l'import (29 novembre 2026).
 * Au Clos, chaque façon de monter est une prestation à part, avec son prix
 * (« Cours collectif » 20 €, « Cours cheval perso - COLLECTIF » 30 €…). Dans
 * Be Stable, c'est une seule prestation et un prix propre par client
 * (lib/domain/prix-client). Domaine pur : rien de l'app n'importe ce module.
 */

/** Un groupe : son libellé dans Be Stable, son membre de base (prix et identifiant), ses membres au Clos. */
export interface Regroupement {
  libelle: string;
  base: string;
  membres: string[];
}

/** Les libellés exacts du Clos. « Transport » couvre aussi les deux « transport » inactifs (même clé). */
export const REGROUPEMENTS: Regroupement[] = [
  { libelle: "Cours collectif", base: "Cours collectif", membres: ["Cours collectif", "Cours cheval perso - COLLECTIF", "Cours + loc cheval - COLLECTIF"] },
  { libelle: "Cours particulier", base: "Cours Particulier", membres: ["Cours Particulier", "Cours cheval perso - PARTICULIER", "Cours + loc cheval - PARTICULIER"] },
  { libelle: "Transport", base: "Transport", membres: ["Transport"] },
];

/** La clé d'un libellé : sans casse, sans accents, espaces et tirets confondus. */
export function cleRegroupement(n: string): string {
  return cleSouple(n.replace(/[-\u2010-\u2015\u2212]/g, " "))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Une prestation du Clos reprise : son libellé et son prix au Clos, son identifiant dans Be Stable. */
export interface PrestationReprise {
  closId: string;
  id: string;
  label: string;
  price: number;
  active: boolean;
}

export type BilanGroupe = RegroupementRapport;

export interface Regroupe {
  prestations: Prestation[];
  seances: Seance[];
  prixClients: PrixClient[];
  /** L'identifiant Be Stable de chaque membre retiré vers celui de son groupe. */
  versGroupe: Map<string, string>;
  /** Les identifiants des prestations regroupées. */
  groupes: Set<string>;
  bilan: BilanGroupe[];
  /** Les clients qui ont payé plusieurs prix différents sur une même prestation regroupée. */
  prixAVerifier: number;
  remarques: string[];
}

const eur = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")} €`;
/** Ce qu'un inscrit paie à une séance faite (seanceAmount, revenuesForSeance) : présent ou absence facturée, hors forfait. */
const paie = (s: Seance, p: Participant) => s.status === "done" && !p.forfait && (p.present !== false || !!s.chargeAbsent);

/**
 * Regroupe les prestations du Clos. Une séance faite ou annulée garde son prix
 * figé (Seance.unitPrice), une séance prévue passe au prix de base ; chaque
 * inscrit d'une séance dont le prix d'origine n'est pas
 * celui de base porte ce prix sur sa place (Participant.unitPrice), pour que
 * tout calcul de l'app (prixDe) donne le même montant. Les recettes, déjà
 * créées, ne sont pas touchées. Le prix propre d'un client : celui qu'il a
 * payé le plus souvent aux séances faites du groupe (à égalité, celui des
 * plus récentes), s'il n'est pas le prix de base ; sans séance faite, son prix
 * propre du Clos sur un membre est gardé. Ses séances à venir prennent ce prix,
 * sauf celles dont le prix d'origine n'était pas le prix de base.
 */
export function regrouperPrestations(
  reprises: PrestationReprise[],
  entree: { prestations: Prestation[]; seances: Seance[]; prixClients: PrixClient[]; aujourdhui: string },
  table: Regroupement[] = REGROUPEMENTS,
): Regroupe {
  let prestations = entree.prestations;
  let seances = entree.seances;
  let prixClients = entree.prixClients;
  const versGroupe = new Map<string, string>();
  const groupes = new Set<string>();
  const bilan: BilanGroupe[] = [];
  const remarques: string[] = [];
  const aVerifier = new Set<string>();

  for (const g of table) {
    const cles = new Set(g.membres.map(cleRegroupement));
    const membres = reprises.filter((r) => cles.has(cleRegroupement(r.label)));
    if (!membres.length) continue;
    const deBase = membres.filter((r) => cleRegroupement(r.label) === cleRegroupement(g.base));
    const base = deBase.find((r) => r.active) ?? deBase[0];
    if (!base) {
      remarques.push(`« ${g.libelle} » n'est pas regroupé : sa prestation de base (« ${g.base} ») est absente du Clos. Ses ${membres.length} prestation(s) restent à part.`);
      continue;
    }
    const ids = new Set(membres.map((r) => r.id));
    const prixBase = prestations.find((p) => p.id === base.id)?.price ?? base.price;
    groupes.add(base.id);
    for (const r of membres) if (r.id !== base.id) versGroupe.set(r.id, base.id);
    prestations = prestations
      .filter((p) => !ids.has(p.id) || p.id === base.id)
      .map((p) => (p.id === base.id ? { ...p, label: g.libelle, active: membres.some((r) => r.active) } : p));

    /* Les séances : vers le groupe, chaque place hors du prix de base garde son prix. */
    /** Le prix d'origine de chaque place, avant regroupement (séance|personne). */
    const origine = new Map<string, number>();
    let nSeances = 0;
    seances = seances.map((s) => {
      if (!ids.has(s.prestationId)) return s;
      nSeances++;
      const participants = s.participants.map((p) => {
        origine.set(`${s.id}|${p.personId}`, prixDe(p, s.unitPrice));
        return p.unitPrice == null && s.unitPrice !== prixBase ? { ...p, unitPrice: s.unitPrice } : p;
      });
      // Une séance prévue (à venir, ou passée sans être validée) passe au prix de base : un cavalier
      // ajouté plus tard sans prix propre paie ce prix. Ses places hors de ce prix gardent le leur (ci-dessus),
      // le prévisionnel ne bouge pas. Sans place (un travail par cheval), le prix reste celui de la séance.
      const prevue = s.status === "planned" && participants.length > 0;
      return { ...s, prestationId: base.id, participants, ...(prevue ? { unitPrice: prixBase } : {}) };
    });

    /* Les prix payés par client, aux séances faites du groupe. */
    const payes = new Map<string, Map<number, { fois: number; dernier: string }>>();
    for (const s of seances) {
      if (s.prestationId !== base.id) continue;
      for (const p of s.participants) {
        if (!p.personId || !paie(s, p)) continue;
        const prix = prixDe(p, s.unitPrice);
        const parPrix = payes.get(p.personId) ?? new Map<number, { fois: number; dernier: string }>();
        const quand = `${s.date}T${s.start}|${s.id}`;
        const e = parPrix.get(prix) ?? { fois: 0, dernier: "" };
        e.fois++;
        if (quand > e.dernier) e.dernier = quand;
        parPrix.set(prix, e);
        payes.set(p.personId, parPrix);
      }
    }
    const propres = new Map<string, number>();
    let crees = 0;
    for (const [personId, parPrix] of payes) {
      if (parPrix.size > 1) aVerifier.add(personId);
      const [prix] = [...parPrix.entries()].sort((a, b) => b[1].fois - a[1].fois || (a[1].dernier < b[1].dernier ? 1 : a[1].dernier > b[1].dernier ? -1 : b[0] - a[0]))[0];
      if (prix !== prixBase) {
        propres.set(personId, prix);
        crees++;
      }
    }
    // Sans séance faite : le prix propre du Clos sur un membre (celui de base d'abord), reporté sur le groupe.
    const anciens = prixClients.filter((x) => ids.has(x.prestationId));
    for (const x of [...anciens].sort((a, b) => Number(b.prestationId === base.id) - Number(a.prestationId === base.id))) {
      if (!payes.has(x.personId) && !propres.has(x.personId)) propres.set(x.personId, x.price);
    }
    prixClients = [
      ...prixClients.filter((x) => !ids.has(x.prestationId)),
      ...[...propres].map(([personId, price]) => ({ id: `${personId}|${base.id}`, personId, prestationId: base.id, price })),
    ];

    /* Les séances à venir : le prix propre, sauf une place dont le prix d'origine n'était pas celui de base. */
    seances = seances.map((s) => {
      if (s.prestationId !== base.id || s.status !== "planned" || s.date < entree.aujourdhui) return s;
      let change = false;
      const participants = s.participants.map((p) => {
        const propre = propres.get(p.personId);
        if (propre == null || origine.get(`${s.id}|${p.personId}`) !== prixBase || p.unitPrice === propre) return p;
        change = true;
        return { ...p, unitPrice: propre };
      });
      return change ? { ...s, participants } : s;
    });

    bilan.push({ libelle: g.libelle, membres: membres.map((r) => `${r.label} (${eur(r.price)})`), seances: nSeances, prixPropres: crees });
  }
  return { prestations, seances, prixClients, versGroupe, groupes, bilan, prixAVerifier: aVerifier.size, remarques };
}
