/**
 * Comment les sous-objectifs remplissent l'objectif du mois (demande de
 * Samuel, 30 novembre 2026) : chaque vente visée vaut quantité × prix de la
 * prestation. Le chiffre d'affaires comprend aussi les pensions et les autres
 * rentrées : elles comptent d'abord, les sous-objectifs couvrent la suite.
 * Rien n'est compté deux fois : l'argent déjà rentré d'une prestation visée
 * (séances, forfaits) est dans sa ligne, pas dans « autres ».
 */
import type { StableData } from "@/lib/domain/types";
import { objectifsDuMois } from "@/lib/domain/objectifs";
import { estPension, formulesDuMois, libelleFormule } from "@/lib/domain/pensions-objectif";
import { r2 } from "@/lib/utils/arrondi";

export interface LignePlan {
  id: string;
  libelle: string;
  quantite: number;
  prix: number;
  /** quantité × prix ; pensions : celles qui courent, plus les manquantes × prix. */
  vise: number;
  /** Ce que la prestation a déjà rapporté ce mois-là. */
  encaisse: number;
  /** Ce qu'elle apporte au plan : le visé, ou l'encaissé s'il le dépasse. */
  apport: number;
  /** Pensions : combien courent déjà (absent pour une prestation). */
  dejaLa?: number;
}

export interface PlanDuMois {
  /** Les pensions du mois qui ne sont pas visées. */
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
  const formules = formulesDuMois({ ...data, autopilotDismissed: e.retirees }, mois, ceMois);
  const catPension = data.revenueCategories.find((c) => c.name.toLowerCase() === "pension")?.id;
  const postees = data.revenues.filter((r) => r.date.slice(0, 7) === mois && (r.pensionId || (catPension !== undefined && r.categoryId === catPension))).reduce((t, r) => t + r.amount, 0);

  const parPrestation = encaisseParPrestation(data, mois);

  const ventes = objectifsDuMois(data, mois)
    .filter((o) => o.kind === "vente" && (o.cible ?? 0) > 0)
    .map((o): LignePlan => {
      if (estPension(o)) {
        // Les pensions déjà là comptent à leur vrai prix ; seules celles en plus, au prix choisi.
        const f = formules.find((x) => x.id === o.prestationId);
        const quantite = o.cible ?? 0;
        const prix = Math.max(0, o.prix ?? f?.prix ?? 0);
        const dejaLa = f?.n ?? 0;
        const montant = f?.montant ?? 0;
        const vise = r2(montant + Math.max(0, quantite - dejaLa) * prix);
        return { id: o.id, libelle: libelleFormule(o.prestationId!), quantite, prix, vise, encaisse: montant, apport: vise, dejaLa };
      }
      const p = o.prestationId ? prests.get(o.prestationId) : undefined;
      const prix = p?.active && Number.isFinite(p.price) ? Math.max(0, p.price) : 0;
      const quantite = o.cible ?? 0;
      const vise = r2(quantite * prix);
      const encaisse = r2(parPrestation.get(o.prestationId ?? "") ?? 0);
      return { id: o.id, libelle: p?.active ? p.label : "Prestation retirée", quantite, prix, vise, encaisse, apport: Math.max(vise, encaisse) };
    });

  const encaisseVise = ventes.filter((v) => v.dejaLa === undefined).reduce((t, v) => t + v.encaisse, 0);
  const visees = ventes.filter((v) => v.dejaLa !== undefined).reduce((t, v) => t + v.encaisse, 0);
  const pensions = r2(formules.reduce((t, f) => t + f.montant, 0) - visees);
  const autres = Math.max(0, r2(e.fait - postees - encaisseVise));
  const sousObjectifs = r2(ventes.reduce((t, v) => t + v.apport, 0));
  const total = r2(pensions + autres + sousObjectifs);
  return { pensions, autres, ventes, sousObjectifs, total, cible: e.cible, manque: e.cible > 0 ? Math.max(0, r2(e.cible - total)) : 0, marge: e.cible > 0 ? Math.max(0, r2(total - e.cible)) : 0 };
}
