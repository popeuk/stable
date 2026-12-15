import { AUDIT_VISIBLE } from "@/lib/fonctions";
import { getSession, scopeOf } from "@/lib/account/session";

/**
 * L'accompagnement (30 novembre 2026, choix de Samuel : les trois ensemble).
 * La visite le premier jour, le chemin la première semaine (un pas à la fois),
 * et quelqu'un à côté, toujours. Ici : les règles et la mémoire ; les mots
 * sont dans lib/guide-textes.ts, chargés à part.
 */
export type But = "reste" | "places" | "semaine";

/** Le chemin choisi, rangé dans les réglages : il suit l'écurie d'un appareil à l'autre. */
export interface Chemin {
  but: But | null;
  /** Les pas cochés à la main, ou les écrans ouverts qui les valident. */
  passes: string[];
  /** Chemin fini ou refermé : la carte ne revient pas toute seule. */
  ferme?: boolean;
}
export const CHEMIN_NEUF: Chemin = { but: null, passes: [] };

/** Les pas de chaque chemin (quatre ; trois sans l'audit). */
export const PAS: Record<But, string[]> = {
  reste: ["chevaux", "objectif", "seance", "bilan"],
  places: ["fiche", "prix", ...(AUDIT_VISIBLE ? ["audit"] : []), "enveloppe"],
  semaine: ["client", "note", "seance", "equipe"],
};

/** Ce que l'app sait déjà : un pas fait ne se redemande pas. */
export interface Sait {
  chevaux: number;
  clients: number;
  validees: number;
  notees: number;
  objectif: boolean;
  fiche: boolean;
  prix: boolean;
  /** Les points de la fiche (lib/presence.ts) : vrais quand ils sont « ok ». Absents : pas encore lus. */
  photos?: boolean;
  propose?: boolean;
  presentation?: boolean;
  email?: boolean;
}
export function pasFait(id: string, sait: Sait, passes: string[]): boolean {
  if (passes.includes(id)) return true;
  switch (id) {
    case "chevaux":
      return sait.chevaux > 0;
    case "client":
      return sait.clients > 0;
    case "seance":
      return sait.validees > 0;
    case "note":
      return sait.notees > 0;
    case "objectif":
      return sait.objectif;
    case "fiche":
      return sait.fiche;
    case "prix":
      return sait.prix;
    case "photos":
    case "propose":
    case "presentation":
    case "email":
      return !!sait[id];
    default:
      return false;
  }
}
/** Le premier pas qui reste ; la longueur du chemin quand tout est fait. */
export function pasIci(but: But, sait: Sait, passes: string[]): number {
  const i = PAS[but].findIndex((id) => !pasFait(id, sait, passes));
  return i < 0 ? PAS[but].length : i;
}

/**
 * Le sommaire de l'écurie (15 décembre 2026, Samuel : « que ce soit utilisé pour
 * améliorer l'app ») : comme la formation, une seule liste dans l'ordre, rangée
 * sous les trois mots de l'entrée, et un seul bouton pour continuer. Remplace le
 * choix « Par quoi veux-tu commencer ? » quand les quatre parties sont allumées.
 */
export type Partie = "trouve" | "choisisse" | "vives";
export const SOMMAIRE: { k: Partie; pas: string[] }[] = [
  { k: "trouve", pas: ["fiche", "photos", "propose"] },
  { k: "choisisse", pas: ["prix", "presentation", "email", "enveloppe"] },
  { k: "vives", pas: ["chevaux", "client", "objectif", "seance", "bilan"] },
];

export interface OuJenSuis {
  parties: { k: Partie; pas: { id: string; fait: boolean }[]; faits: number }[];
  faits: number;
  total: number;
  /** Le premier pas qui reste, dans l'ordre ; null quand tout est fait. */
  ici: { id: string; partie: Partie } | null;
}
/** Où en est l'écurie dans son sommaire. `argent` : sans la partie argent, la troisième partie n'est pas montrée. */
export function ouJenSuis(sait: Sait, passes: string[], argent = true): OuJenSuis {
  const parties = SOMMAIRE.filter((p) => argent || p.k !== "vives").map((p) => {
    const pas = p.pas.map((id) => ({ id, fait: pasFait(id, sait, passes) }));
    return { k: p.k, pas, faits: pas.filter((x) => x.fait).length };
  });
  const tous = parties.flatMap((p) => p.pas.map((x) => ({ ...x, partie: p.k })));
  const reste = tous.find((x) => !x.fait);
  return { parties, faits: tous.filter((x) => x.fait).length, total: tous.length, ici: reste ? { id: reste.id, partie: reste.partie } : null };
}

/** Les pas qui se font en ouvrant l'écran. */
const PAR_ECRAN: [RegExp, string][] = [
  [/^\/argent\/?$/, "bilan"],
  [/^\/te-trouver\/?$/, "audit"],
  [/^\/demandes\/?$/, "enveloppe"],
  [/^\/equipe\/?$/, "equipe"],
];
export const pasDeLEcran = (path: string) => PAR_ECRAN.find(([re]) => re.test(path))?.[1] ?? null;

/** La visite s'ouvre seule une fois, au premier accueil d'une écurie encore vide, jamais chez un membre de l'équipe. */
export function visiteDeBienvenue(o: { vue: boolean; path: string; vide: boolean; argent: boolean; lu: boolean; membre: boolean }): boolean {
  return !o.vue && !o.membre && o.lu && o.argent && o.vide && /^\/accueil\/?$/.test(o.path);
}

/* ---------- La mémoire de cet appareil : ce qui a été vu, par personne ---------- */
export interface Vu {
  visite?: boolean;
  /** Les écrans où la phrase de la première fois a été dite. */
  dits?: string[];
  /** « Masquer » : plus personne à côté. */
  cache?: boolean;
}
const cle = () => `bs-guide-${scopeOf() ?? "personne"}`;
export function lireVu(): Vu {
  try {
    return (JSON.parse(localStorage.getItem(cle()) ?? "{}") as Vu) ?? {};
  } catch {
    return {};
  }
}
export function noterVu(p: Vu) {
  try {
    localStorage.setItem(cle(), JSON.stringify({ ...lireVu(), ...p }));
    window.dispatchEvent(new Event("bs-guide"));
  } catch {}
}
export const estMembre = () => {
  const s = getSession();
  return s?.kind === "compte" && !!s.espace;
};

/** La visite demandée à la main (À côté de toi, Réglages). */
export const ouvrirVisite = (auChoix = false) => window.dispatchEvent(new CustomEvent("bs-visite", { detail: auChoix }));
