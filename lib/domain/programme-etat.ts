import type { ISODate } from "@/lib/domain/types";

/**
 * Où en est le programme « ton objectif » (30 novembre 2026, choix de Samuel :
 * trois questions, il te faut, il rentre, il manque). Rangé dans les réglages,
 * donc gardé et copié en ligne. Les réponses, elles, vont tout de suite à leur
 * place : frais, chevaux, clients, prestations. Ici : l'étape, et ce qui n'a
 * pas d'autre place. À part de lib/domain/programme.ts : l'Accueil le lit.
 */
export const ETAPES = ["frais", "toi", "objectif", "rentre", "noms", "manque", "ajouter", "plan"] as const;
export type Etape = (typeof ETAPES)[number];

export interface Programme {
  etape: Etape;
  /** Le dernier jour où elle y a touché. */
  at: ISODate;
  /** Combien elle en vend dans un mois normal, par prestation. */
  habituel: Record<string, number>;
  /** Ce qu'elle ajoute pour combler le manque, par ligne (prestation, ou « pension:<formule> »). */
  plan: Record<string, number>;
  /** Le prix d'une pension qu'elle ne propose pas encore. */
  planPrix: Record<string, number>;
  /** Les chiffres trouvés, pour la carte de l'Accueil (null : pas encore). */
  besoin: number | null;
  rentre: number | null;
  /** Le mois dont l'objectif a été posé (AAAA-MM) ; absent tant que le programme n'est pas fini. */
  fini?: string;
}

export const PROGRAMME_NEUF: Programme = { etape: "frais", at: "", habituel: {}, plan: {}, planPrix: {}, besoin: null, rentre: null };

/** En cours : commencé, pas fini. */
export const enCours = (p: Programme | null | undefined): p is Programme => !!p && !p.fini;
/** Une semaine sans y toucher : la carte quitte l'Accueil et reste dans le Suivi, sans relance. */
export const recent = (p: Programme, today: ISODate) => !!p.at && Date.parse(today) - Date.parse(p.at) < 7 * 864e5;
/** La question de l'étape : 0 il te faut, 1 il rentre, 2 il manque. */
export const questionDe = (e: Etape): 0 | 1 | 2 => (e === "frais" || e === "toi" || e === "objectif" ? 0 : e === "rentre" || e === "noms" || e === "manque" ? 1 : 2);
/** Combien de questions ont leur réponse. */
export const repondues = (e: Etape): 0 | 1 | 2 => (e === "frais" || e === "toi" ? 0 : e === "objectif" || e === "rentre" || e === "noms" ? 1 : 2);
