/**
 * L'état des lieux des objectifs du mois (Bilan du Suivi, 30 novembre 2026,
 * demande de Samuel : « savoir où l'utilisateur en est sur son mois »).
 * Une ligne par objectif : le chiffre d'affaires visé, ce qu'il doit rester,
 * chaque vente par prestation, chaque tâche importante. Pour le mois en cours,
 * chaque ligne chiffrée se compare au rythme du mois (le jour où l'on est sur
 * le nombre de jours) : en avance, dans le rythme, en retard. Un mois passé
 * dit atteint ou pas ; un mois à venir n'a pas encore de rythme.
 * Règles des objectifs : lib/domain/objectifs.ts.
 */
import type { Objectif, StableData } from "@/lib/domain/types";
import { estPension, libelleFormule, pensionsDe, type DonneesPensions } from "@/lib/domain/pensions-objectif";
import { caViseDuMois, objectifsDuMois, ventesDuMois } from "@/lib/domain/objectifs";

export type Statut = "atteint" | "avance" | "rythme" | "retard" | "manque" | "avenir" | "fait" | "afaire";

export interface LigneEtat {
  id: string;
  kind: "ca" | "net" | "vente" | "tache";
  libelle: string;
  /** Ce qui est fait : « 5 475 € », « 4 », vide pour une tâche. */
  fait: string;
  /** La cible : « 7 000 € », « 6 », vide pour une tâche. */
  sur: string;
  /** Le chemin parcouru, 0 à 100 (plafonné), null pour une tâche. */
  pct: number | null;
  /** Où il faudrait en être aujourd'hui, 0 à 100 ; null hors du mois en cours ou pour une tâche. */
  attendu: number | null;
  statut: Statut;
  /** La phrase sous la ligne : « encore 1 525 €, soit 1 525 € par jour », « 2 prévues dans le planning ». */
  detail: string;
}

export interface EtatDuMois {
  quand: "passe" | "encours" | "avenir";
  /** Le jour du mois (mois en cours) et le nombre de jours. */
  jour: number;
  jours: number;
  lignes: LigneEtat[];
  /** Le résumé sous le titre : « 2 sur 4 objectifs tenus, 1 en retard sur le rythme. » */
  phrase: string;
  /** Lignes tenues (atteint ou fait) sur le total. */
  tenues: number;
}

/** Marge autour du rythme : à 5 points près, on est « dans le rythme ». */
const MARGE = 5;

const plafond = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

function statutChiffre(fait: number, cible: number, quand: EtatDuMois["quand"], attendu: number | null): Statut {
  if (cible > 0 && fait >= cible) return "atteint";
  if (quand === "passe") return "manque";
  if (quand === "avenir" || attendu === null) return "avenir";
  const pct = cible > 0 ? (fait / cible) * 100 : 0;
  if (pct >= attendu + MARGE) return "avance";
  if (pct >= attendu - MARGE) return "rythme";
  return "retard";
}

export function etatDuMois(e: {
  data: Pick<StableData, "objectifs" | "seances" | "prestations"> & DonneesPensions;
  mois: string;
  /** Le chiffre d'affaires visé par défaut (réglage). */
  depart: number;
  /** Ce qu'il doit rester chaque mois (réglage), 0 sans. */
  objectifNet: number;
  /** Le chiffre d'affaires réalisé et ce qu'il reste ce mois-là. */
  fait: number;
  reste: number;
  maintenant: Date;
  eur: (n: number) => string;
}): EtatDuMois {
  const { data, mois, maintenant, eur } = e;
  const [an, m] = mois.split("-").map(Number);
  const ceMois = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}`;
  const quand: EtatDuMois["quand"] = mois < ceMois ? "passe" : mois > ceMois ? "avenir" : "encours";
  const jours = new Date(an, m, 0).getDate();
  const jour = quand === "encours" ? maintenant.getDate() : quand === "passe" ? jours : 0;
  // Le rythme du mois : la part des jours passés, aujourd'hui compris.
  const attendu = quand === "encours" ? plafond((jour / jours) * 100) : null;
  const restants = quand === "encours" ? jours - jour + 1 : 0;
  const parJour = (manque: number) => (restants > 1 ? `, soit ${eur(Math.ceil(manque / restants))} par jour` : restants === 1 ? ", à faire aujourd’hui" : "");

  const lignes: LigneEtat[] = [];

  const cible = caViseDuMois(data, mois, e.depart, ceMois);
  if (cible > 0) {
    const fait = Math.max(0, Math.round(e.fait));
    const statut = statutChiffre(fait, cible, quand, attendu);
    const manque = cible - fait;
    lignes.push({
      id: "ca",
      kind: "ca",
      libelle: "Chiffre d’affaires",
      fait: eur(fait),
      sur: eur(cible),
      pct: plafond((fait / cible) * 100),
      attendu,
      statut,
      detail: statut === "atteint" ? (fait > cible ? `${eur(fait - cible)} au-dessus` : "pile l’objectif") : quand === "passe" ? `il a manqué ${eur(manque)}` : `encore ${eur(manque)}${statut === "retard" ? parJour(manque) : ""}`,
    });
  }

  if (e.objectifNet > 0) {
    const reste = Math.round(e.reste);
    const ok = reste >= e.objectifNet;
    lignes.push({
      id: "net",
      kind: "net",
      libelle: "Ce qu’il doit te rester",
      fait: eur(reste),
      sur: eur(e.objectifNet),
      pct: plafond((Math.max(0, reste) / e.objectifNet) * 100),
      // Les frais tombent par à-coups (foin, loyer) : pas de rythme au jour près pour ce qu'il reste.
      attendu: null,
      statut: ok ? "atteint" : quand === "passe" ? "manque" : quand === "avenir" ? "avenir" : "afaire",
      detail: ok ? "c’est tenu" : quand === "passe" ? `il a manqué ${eur(e.objectifNet - reste)}` : `encore ${eur(e.objectifNet - reste)}`,
    });
  }

  const prests = new Map((data.prestations ?? []).map((p) => [p.id, p]));
  const liste = objectifsDuMois(data, mois);
  for (const v of liste.filter((o) => o.kind === "vente")) {
    const c = v.cible ?? 0;
    if (!(c > 0)) continue;
    if (estPension(v)) {
      const f = pensionsDe(data, v, ceMois);
      const manque = c - f.n;
      const prix = v.prix ?? f.prix;
      lignes.push({
        id: v.id,
        kind: "vente",
        libelle: libelleFormule(v.prestationId!),
        fait: String(f.n),
        sur: String(c),
        pct: plafond((f.n / c) * 100),
        // Une pension commence quand un cheval arrive : pas de rythme au jour près.
        attendu: null,
        statut: manque <= 0 ? "atteint" : quand === "passe" ? "manque" : "afaire",
        detail: manque < 0 ? `${-manque} de plus` : manque === 0 ? "pile l’objectif" : quand === "passe" ? `il en a manqué ${manque}` : `encore ${manque}${prix > 0 ? `, soit ${eur(manque * prix)} par mois` : ""}`,
      });
      continue;
    }
    const p = v.prestationId ? prests.get(v.prestationId) : undefined;
    const { done, planned } = ventesDuMois(data, mois, v.prestationId ?? "");
    const statut = statutChiffre(done, c, quand, attendu);
    const manque = c - done;
    lignes.push({
      id: v.id,
      kind: "vente",
      libelle: p && p.active ? p.label : "Prestation retirée",
      fait: String(done),
      sur: String(c),
      pct: plafond((done / c) * 100),
      attendu,
      statut,
      detail:
        statut === "atteint"
          ? done > c
            ? `${done - c} de plus`
            : "pile l’objectif"
          : quand === "passe"
            ? `il en a manqué ${manque}`
            : `encore ${manque}${planned > 0 ? ` · ${planned} prévue${planned > 1 ? "s" : ""} dans le planning` : ""}`,
    });
  }

  for (const t of liste.filter((o: Objectif) => o.kind === "tache")) {
    lignes.push({
      id: t.id,
      kind: "tache",
      libelle: t.title ?? "Tâche",
      fait: "",
      sur: "",
      pct: null,
      attendu: null,
      statut: t.doneAt ? "fait" : quand === "passe" ? "manque" : "afaire",
      detail: "",
    });
  }

  const tenues = lignes.filter((l) => l.statut === "atteint" || l.statut === "fait").length;
  const retard = lignes.filter((l) => l.statut === "retard").length;
  const nom = new Date(an, m - 1, 15).toLocaleDateString("fr-FR", { month: "long" });
  const n = lignes.length;
  const sur = `${tenues} sur ${n} objectif${n > 1 ? "s" : ""} tenu${n > 1 ? "s" : ""}`;
  const phrase =
    n === 0
      ? `Pas encore d’objectif pour ${nom}.`
      : quand === "passe"
        ? `Mois terminé : ${sur}.`
        : quand === "avenir"
          ? `${n} objectif${n > 1 ? "s" : ""}, rien n’est encore compté.`
          : `${sur}${retard ? `, ${retard} en retard sur le rythme` : ""}.`;

  return { quand, jour, jours, lignes, phrase, tenues };
}
