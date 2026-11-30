/**
 * Comment les sous-objectifs remplissent l'objectif du mois (demande de
 * Samuel, 30 novembre 2026) : chaque vente visée vaut quantité × prix de la
 * prestation. Le chiffre d'affaires comprend aussi les pensions et les autres
 * rentrées : elles comptent d'abord, les sous-objectifs couvrent la suite.
 * Rien n'est compté deux fois : l'argent déjà rentré d'une prestation visée
 * (séances, forfaits) est dans sa ligne, pas dans « autres ».
 */
import type { StableData } from "@/lib/domain/types";
import { ensurePensions } from "@/lib/domain/autopilot";
import { ensurePensionsContrats } from "@/lib/domain/pensions-contrats";
import { objectifsDuMois } from "@/lib/domain/objectifs";
import { r2 } from "@/lib/utils/arrondi";

export interface LignePlan {
  id: string;
  libelle: string;
  quantite: number;
  prix: number;
  /** quantité × prix. */
  vise: number;
  /** Ce que la prestation a déjà rapporté ce mois-là. */
  encaisse: number;
  /** Ce qu'elle apporte au plan : le visé, ou l'encaissé s'il le dépasse. */
  apport: number;
}

export interface PlanDuMois {
  pensions: number;
  autres: number;
  ventes: LignePlan[];
  /** Ce que les sous-objectifs apportent ensemble. */
  sousObjectifs: number;
  total: number;
  cible: number;
  /** Ce qu'il reste à couvrir (0 si le plan suffit ou sans cible). */
  manque: number;
  /** Ce qui dépasse la cible (0 sinon). */
  marge: number;
}

type Donnees = Pick<StableData, "horses" | "revenues" | "revenueCategories" | "seances" | "prestations" | "objectifs" | "pensions" | "people" | "horseLinks" | "abonnements">;

/** Ce que chaque prestation a déjà rapporté ce mois-là : ses séances validées et ses forfaits. */
export function encaisseParPrestation(data: Pick<StableData, "revenues" | "seances" | "abonnements">, mois: string): Map<string, number> {
  const seances = new Map((data.seances ?? []).map((s) => [s.id, s.prestationId]));
  const forfaits = new Map((data.abonnements ?? []).map((a) => [a.id, a.prestationId]));
  const out = new Map<string, number>();
  for (const r of data.revenues) {
    if (r.date.slice(0, 7) !== mois) continue;
    const id = (r.seanceId && seances.get(r.seanceId)) || (r.abonnementId && forfaits.get(r.abonnementId));
    if (id) out.set(id, (out.get(id) ?? 0) + r.amount);
  }
  return out;
}

/** `fait` : le chiffre d'affaires réalisé du mois (monthBreakdown). `retirees` : les pensions que le gérant a supprimées (autopilotDismissed). */
export function planDuMois(e: { data: Donnees; mois: string; ceMois: string; fait: number; cible: number; retirees?: string[] }): PlanDuMois {
  const { data, mois, ceMois } = e;
  const prests = new Map((data.prestations ?? []).map((p) => [p.id, p]));
  const catPension = data.revenueCategories.find((c) => c.name.toLowerCase() === "pension")?.id;
  const duMois = data.revenues.filter((r) => r.date.slice(0, 7) === mois);

  // Les pensions déjà postées, et pour le mois en cours ou à venir celles qui le seront (la règle de l'app, jusqu'au dernier jour).
  const postees = duMois.filter((r) => r.pensionId || (catPension !== undefined && r.categoryId === catPension)).reduce((t, r) => t + r.amount, 0);
  let aVenir = 0;
  if (mois >= ceMois) {
    const [an, m] = mois.split("-").map(Number);
    const fin = `${mois}-${String(new Date(an, m, 0).getDate()).padStart(2, "0")}`;
    aVenir = [...ensurePensions(data, fin, e.retirees), ...ensurePensionsContrats(data, fin, e.retirees, mois)].filter((r) => r.date.slice(0, 7) === mois).reduce((t, r) => t + r.amount, 0);
  }

  const parPrestation = encaisseParPrestation(data, mois);

  const ventes = objectifsDuMois(data, mois)
    .filter((o) => o.kind === "vente" && (o.cible ?? 0) > 0)
    .map((o): LignePlan => {
      const p = o.prestationId ? prests.get(o.prestationId) : undefined;
      const prix = p?.active && Number.isFinite(p.price) ? Math.max(0, p.price) : 0;
      const quantite = o.cible ?? 0;
      const vise = r2(quantite * prix);
      const encaisse = r2(parPrestation.get(o.prestationId ?? "") ?? 0);
      return { id: o.id, libelle: p?.active ? p.label : "Prestation retirée", quantite, prix, vise, encaisse, apport: Math.max(vise, encaisse) };
    });

  const encaisseVise = ventes.reduce((t, v) => t + v.encaisse, 0);
  const pensions = r2(postees + aVenir);
  const autres = Math.max(0, r2(e.fait - postees - encaisseVise));
  const sousObjectifs = r2(ventes.reduce((t, v) => t + v.apport, 0));
  const total = r2(pensions + autres + sousObjectifs);
  return { pensions, autres, ventes, sousObjectifs, total, cible: e.cible, manque: e.cible > 0 ? Math.max(0, r2(e.cible - total)) : 0, marge: e.cible > 0 ? Math.max(0, r2(total - e.cible)) : 0 };
}
