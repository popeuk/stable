import { isEmptySeance } from "@/lib/domain/seances";
import type { Objectif, StableData } from "@/lib/domain/types";
import { currentPeriod, periodKey } from "@/lib/utils/period";

/**
 * Les objectifs du mois (repris des objectifs du Clos, lib/clos.ts) : un
 * chiffre d'affaires visé par mois (`ca`), des ventes par prestation
 * (`vente`) et des tâches importantes à cocher (`tache`). Le mois est un
 * texte AAAA-MM en heure locale (currentPeriod, periodKey).
 *
 * Domaine pur, testé. Les réducteurs rendent une nouvelle liste ; les
 * écrans les appellent avec `useDataStore.setState`. L'Accueil l'importe
 * (sa carte de tête lit `teteDuMois`) : il est dans son paquet, au plus court.
 */

let compteur = 0;
/** obj-<horodatage>-<n><hasard>, comme le magasin ; les essais passent leur propre générateur. */
const idParDefaut = () => `obj-${Date.now()}-${++compteur}${Math.random().toString(36).slice(2, 8)}`;

const parOrdre = (a: Objectif, b: Objectif) => (a.sort ?? 0) - (b.sort ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Les ventes d'une prestation sur le mois. Réalisé : les séances faites,
 * un par cavalier présent (un cavalier au forfait compte : la séance est
 * donnée). Prévu : les séances pas encore faites, un par inscrit. Une
 * séance sans cavalier compte un par cheval ; un créneau vide, rien ; une
 * séance annulée, rien.
 */
export function ventesDuMois(data: Pick<StableData, "seances">, mois: string, prestationId: string): { done: number; planned: number } {
  let done = 0;
  let planned = 0;
  for (const s of data.seances ?? []) {
    if (s.prestationId !== prestationId || s.date.slice(0, 7) !== mois || s.status === "cancelled" || isEmptySeance(s)) continue;
    if (s.status === "done") done += s.participants.length === 0 ? s.horseIds.length : s.participants.filter((p) => p.present !== false).length;
    else planned += s.participants.length === 0 ? s.horseIds.length : s.participants.length;
  }
  return { done, planned };
}

/** La ligne du chiffre d'affaires du mois (la première s'il y en a deux). */
const ligneCa = (list: Objectif[], mois: string) => list.filter((o) => o.mois === mois && o.kind === "ca").sort(parOrdre)[0];

/**
 * Le chiffre d'affaires visé ce mois-là : la ligne du mois, sinon `depart`
 * (le réglage), seulement pour le mois en cours (`ceMois`, l'horloge en heure
 * locale) et ceux à venir : un mois passé sans ligne rend 0. Une ligne sans
 * cible dit « pas de chiffre ce mois-ci » et l'emporte sur le départ. 0 = pas d'objectif.
 */
export function caViseDuMois(data: Pick<StableData, "objectifs">, mois: string, depart: number, ceMois = periodKey(currentPeriod())): number {
  const l = ligneCa(data.objectifs ?? [], mois);
  return l ? (l.cible ?? 0) : mois >= ceMois ? depart : 0;
}

/**
 * Les ventes et les tâches du mois, sans le chiffre d'affaires, triées.
 * Deux ventes de la même prestation (deux appareils qui l'ajoutent en même
 * temps) : seule la première est gardée.
 */
export function objectifsDuMois(data: Pick<StableData, "objectifs">, mois: string): Objectif[] {
  const vues = new Set<string>();
  const out: Objectif[] = [];
  for (const o of (data.objectifs ?? []).filter((x) => x.mois === mois && x.kind !== "ca").sort(parOrdre)) {
    if (o.kind === "vente") {
      const cle = o.prestationId ?? "";
      if (vues.has(cle)) continue;
      vues.add(cle);
    }
    out.push(o);
  }
  return out;
}

/** Tenu (les pensions se lisent avec pensionsDe, hors du paquet de l'Accueil) : une vente dont le réalisé atteint la cible, une tâche cochée. */
export function objectifFait(o: Objectif, data: Pick<StableData, "seances">): boolean {
  if (o.kind === "vente") return !!o.prestationId && typeof o.cible === "number" && ventesDuMois(data, o.mois, o.prestationId).done >= o.cible;
  if (o.kind === "tache") return !!o.doneAt;
  return false;
}

/** « {tenus} sur {total} objectifs tenus » (sans le chiffre d'affaires). */
export function tenus(data: Pick<StableData, "objectifs" | "seances">, mois: string): { tenus: number; total: number } {
  const liste = objectifsDuMois(data, mois);
  return { tenus: liste.filter((o) => objectifFait(o, data)).length, total: liste.length };
}

/* ------------------------------------------------------------------ */
/* Les réducteurs                                                       */
/* ------------------------------------------------------------------ */

/** Le rang suivant dans le mois (le chiffre d'affaires garde 0). */
const rangSuivant = (list: Objectif[], mois: string) => list.reduce((m, o) => (o.mois === mois && (o.sort ?? 0) > m ? o.sort : m), 0) + 1;

/**
 * Pose le chiffre visé du mois. Vide ou 0 : une ligne sans cible, « pas de
 * chiffre ce mois-ci », qui l'emporte sur le réglage de départ. N'écrit que ce mois.
 */
export function poserCa(list: Objectif[], mois: string, cible: number | null, nouvelId: () => string = idParDefaut): Objectif[] {
  const l = ligneCa(list, mois);
  if (cible === null || cible <= 0) {
    if (!l) return [...list, { id: nouvelId(), mois, kind: "ca", sort: 0 }];
    if (l.cible === undefined) return list;
    return list.map((o) => {
      if (o.id !== l.id) return o;
      const sans = { ...o };
      delete sans.cible;
      return sans;
    });
  }
  if (!Number.isFinite(cible)) return list;
  if (l) return list.map((o) => (o.id === l.id ? { ...o, cible } : o));
  return [...list, { id: nouvelId(), mois, kind: "ca", cible, sort: 0 }];
}

/** Une vente visée ; si la prestation en a déjà une ce mois, sa cible change. Moins de 1 : refusé (même liste). */
export function ajouterVente(list: Objectif[], mois: string, prestationId: string, cible: number, nouvelId: () => string = idParDefaut, prix?: number): Objectif[] {
  if (!Number.isFinite(cible) || cible < 1) return list;
  const deja = list.filter((o) => o.mois === mois && o.kind === "vente" && o.prestationId === prestationId).sort(parOrdre)[0];
  if (deja) return changerCible(list, deja.id, cible);
  return [...list, { id: nouvelId(), mois, kind: "vente", prestationId, cible: Math.round(cible), ...(prix ? { prix } : {}), sort: rangSuivant(list, mois) }];
}

/** Une tâche importante du mois ; un texte vide est refusé (même liste). */
export function ajouterTache(list: Objectif[], mois: string, title: string, nouvelId: () => string = idParDefaut): Objectif[] {
  const t = title.trim();
  if (!t) return list;
  return [...list, { id: nouvelId(), mois, kind: "tache", title: t, sort: rangSuivant(list, mois) }];
}

/** La nouvelle cible (valeur absolue) ; moins de 1 est refusé (même liste). */
export function changerCible(list: Objectif[], id: string, cible: number): Objectif[] {
  if (!Number.isFinite(cible) || cible < 1 || !list.some((o) => o.id === id)) return list;
  return list.map((o) => (o.id === id ? { ...o, cible: o.kind === "vente" ? Math.round(cible) : cible } : o));
}

/** Coche une tâche (à l'instant `maintenant`), ou la décoche. */
export function cocher(list: Objectif[], id: string, maintenant: string): Objectif[] {
  return list.map((o) => {
    if (o.id !== id || o.kind !== "tache") return o;
    if (!o.doneAt) return { ...o, doneAt: maintenant };
    const reste = { ...o };
    delete reste.doneAt;
    return reste;
  });
}

/** Ce que retire la croix : la ligne ; pour une vente, toutes celles de la même prestation ce mois-là (un doublon caché ne revient pas). */
export function aRetirer(list: Objectif[], id: string): Objectif[] {
  const o = list.find((x) => x.id === id);
  if (!o) return [];
  return o.kind === "vente" ? list.filter((x) => x.kind === "vente" && x.mois === o.mois && x.prestationId === o.prestationId) : [o];
}

export function retirer(list: Objectif[], id: string): Objectif[] {
  const partis = aRetirer(list, id);
  return list.filter((o) => !partis.includes(o));
}

/**
 * Reprend dans `vers` le chiffre visé et les ventes de `de`, jamais les
 * tâches, et seulement ce qui a une cible (un « pas de chiffre » ne se
 * reprend pas). Ce qui existe déjà dans `vers` (un chiffre posé, une vente
 * de la même prestation) est sauté, comme une vente dont la prestation
 * n'est plus active (`actives` : leurs identifiants ; comptée dans
 * `retirees`). Un « pas de chiffre » de `vers` prend le chiffre repris.
 * Garde la cible et le rang. Rend le nombre repris (`n`, chiffre compris) et, s'il est repris, le chiffre (`ca`).
 */
export function recopier(list: Objectif[], de: string, vers: string, actives: Iterable<string>, nouvelId: () => string = idParDefaut): { list: Objectif[]; n: number; retirees: number; ca?: number } {
  const ok = new Set(actives);
  const aCible = (o: Objectif) => typeof o.cible === "number" && o.cible > 0;
  const cle = (o: Objectif) => (o.kind === "ca" ? "ca" : `vente:${o.prestationId ?? ""}`);
  const pris = new Set(list.filter((o) => o.mois === vers && o.kind !== "tache" && (o.kind !== "ca" || aCible(o))).map(cle));
  const neufs: Objectif[] = [];
  let retirees = 0;
  let caVide: string | undefined;
  let caRepris: number | undefined;
  for (const o of list.filter((x) => x.mois === de && x.kind !== "tache" && aCible(x)).sort(parOrdre)) {
    if (pris.has(cle(o))) continue;
    pris.add(cle(o));
    // Une formule de pension (« pension:… ») n'est pas une prestation : elle se reprend toujours.
    if (o.kind === "vente" && !o.prestationId?.startsWith("pension:") && !ok.has(o.prestationId ?? "")) {
      retirees++;
      continue;
    }
    // Un « pas de chiffre » déjà posé dans `vers` : il prend la cible, pas de seconde ligne.
    const vide = o.kind === "ca" ? ligneCa(list, vers) : undefined;
    if (vide) {
      caVide = vide.id;
      caRepris = o.cible;
      continue;
    }
    const copie: Objectif = { id: nouvelId(), mois: vers, kind: o.kind, sort: o.sort };
    if (o.prestationId !== undefined) copie.prestationId = o.prestationId;
    if (o.cible !== undefined) copie.cible = o.cible;
    if (o.prix !== undefined) copie.prix = o.prix;
    neufs.push(copie);
  }
  const base = caVide ? list.map((o) => (o.id === caVide ? { ...o, cible: caRepris } : o)) : list;
  const n = neufs.length + (caVide ? 1 : 0);
  const ca = caVide ? caRepris : neufs.find((o) => o.kind === "ca")?.cible;
  return { list: n ? [...base, ...neufs] : list, n, retirees, ...(ca !== undefined ? { ca } : {}) };
}

/* ------------------------------------------------------------------ */
/* La carte de tête (Accueil et Suivi)                                  */
/* ------------------------------------------------------------------ */

/** Ce que disent les cartes de tête de l'Accueil et du Suivi pour un mois. */
export interface TeteDuMois {
  /** « Objectif de novembre », « Objectif d’avril 2027 » (l'année si ce n'est pas celle en cours). */
  titre: string;
  /** Le grand chiffre : « 2 530 € » ou « 1 sur 6 ». */
  grand: string;
  /** À côté : « réalisés sur 3 500 € », « objectifs tenus », « réalisés ». */
  petit: string;
  /** La pastille ; null quand rien n'est visé (pas de pastille). */
  pct: number | null;
  /** La largeur de la barre (0 à 100), toujours là. */
  barre: number;
  /** La ligne du bas. */
  bas: string;
  /** Le lien : « Fixer mon objectif » (rien de visé, mois en cours ou à venir) ou « Voir ». */
  lien: string;
  /** Rien de visé ce mois-là. */
  sans: boolean;
}

/** Le nom du mois : « novembre », « octobre ». */
export function nomDuMois(mois: string): string {
  const [an, m] = mois.split("-").map(Number);
  return new Date(an, m - 1, 15).toLocaleDateString("fr-FR", { month: "long" });
}

/**
 * Où situer un mois dans une phrase : « ce mois-ci » pour le mois en cours,
 * sinon « en octobre » (« en avril 2027 » si ce n'est pas l'année en cours).
 * `ceMois` : le mois en cours, AAAA-MM.
 */
export function enMois(mois: string, ceMois: string = periodKey(currentPeriod())): string {
  if (mois === ceMois) return "ce mois-ci";
  const an = mois.split("-")[0];
  return `en ${nomDuMois(mois)}${an !== ceMois.split("-")[0] ? ` ${an}` : ""}`;
}

/** La ligne « Cette prestation a déjà un objectif … » : « ce mois-ci » ou « en octobre ». */
export const dejaUnObjectif = (mois: string, ceMois?: string) => `déjà un objectif ${enMois(mois, ceMois)}`;

/**
 * Le message de « Reprendre les objectifs » : seuls les ventes et les tâches
 * comptent comme objectifs (comme la tête) ; le chiffre d'affaires repris est
 * dit à part. « 2 objectifs repris, montant visé de 4 000 € repris. »
 */
export function messageReprise(r: { n: number; ca?: number }, eur: (n: number) => string, deNom: string): string {
  const autres = r.n - (r.ca !== undefined ? 1 : 0);
  const chiffre = r.ca !== undefined ? `montant visé de ${eur(r.ca)} repris` : "";
  if (autres <= 0) return `${chiffre.charAt(0).toUpperCase()}${chiffre.slice(1)} ${deNom}.`;
  return `${autres} objectif${autres > 1 ? "s" : ""} repris ${deNom}${chiffre ? `, ${chiffre}` : ""}.`;
}

const tenusEnMots = (total: number) => `objectif${total > 1 ? "s" : ""} tenu${total > 1 ? "s" : ""}`;

/**
 * Les phrases et le pourcentage des cartes de tête, repris de l'app du Clos
 * (ObjectifDuMois, components/TeteVerte.tsx) : le chiffre d'affaires
 * réalisé (`fait`, monthBreakdown(...).revenue) face au chiffre visé du
 * mois (caViseDuMois, `depart` : le réglage), puis les objectifs tenus.
 * Pourcentage : le chiffre visé s'il existe, sinon tenus sur total, sinon 0.
 * Les deux cartes l'appellent : elles ne peuvent pas dire deux choses.
 */
export function teteDuMois(e: {
  data: Pick<StableData, "objectifs" | "seances">;
  mois: string;
  depart: number;
  fait: number;
  maintenant: Date;
  eur: (n: number) => string;
}): TeteDuMois {
  const { data, mois, maintenant, eur } = e;
  const [an, m] = mois.split("-").map(Number);
  const ceMois = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}`;
  const nom = new Date(an, m - 1, 15).toLocaleDateString("fr-FR", { month: "long" });
  const titre = `Objectif ${/^[aeiouy]/i.test(nom) ? "d’" : "de "}${nom}${an !== maintenant.getFullYear() ? ` ${an}` : ""}`;
  const cible = caViseDuMois(data, mois, e.depart, ceMois);
  const { tenus: t, total } = tenus(data, mois);
  const fait = Math.max(0, Math.round(e.fait));
  const sans = !(cible > 0) && total === 0;
  // Le vrai pourcentage (136 % si le réalisé dépasse la cible) ; seule la barre est plafonnée.
  const pct = cible > 0 ? Math.round((fait / cible) * 100) : total ? Math.round((t / total) * 100) : 0;
  const peutFixer = mois >= ceMois;
  const fin = new Date(an, m, 0).getDate();
  const reste = fin - maintenant.getDate();
  const quand = mois === ceMois ? (reste ? `Encore ${reste} jour${reste > 1 ? "s" : ""} ce mois-ci` : "Dernier jour du mois") : mois < ceMois ? "Mois terminé" : `${fin} jours ce mois-là`;
  return {
    titre,
    grand: cible > 0 || sans ? eur(fait) : `${t} sur ${total}`,
    petit: cible > 0 ? `réalisés sur ${eur(cible)}` : sans ? "réalisés" : tenusEnMots(total),
    pct: sans ? null : pct,
    barre: Math.max(0, Math.min(100, pct)),
    bas: cible > 0 && total ? `${t} sur ${total} ${tenusEnMots(total)}` : !(cible > 0) && total ? `${eur(fait)} réalisés` : sans ? (peutFixer ? "Pas encore d’objectif" : "Pas d’objectif ce mois-là") : quand,
    lien: sans && peutFixer ? "Fixer mon objectif" : "Voir",
    sans,
  };
}
