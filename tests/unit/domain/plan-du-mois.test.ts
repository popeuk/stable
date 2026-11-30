import { describe, expect, it } from "vitest";
import { planDuMois } from "@/lib/domain/plan-du-mois";
import type { Objectif, Revenue } from "@/lib/domain/types";

const vente = (id: string, prestationId: string, cible: number, mois = "2026-11"): Objectif => ({ id, mois, kind: "vente", prestationId, cible, sort: 1 });
const rev = (p: Partial<Revenue>): Revenue => ({ id: "r", stableId: "s", horseId: "h1", amount: 0, date: "2026-11-05", source: "manual", ...p }) as Revenue;
const base = {
  horses: [{ id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false, pension: 450 }],
  revenueCategories: [{ id: "c-p", name: "Pension" }],
  prestations: [
    { id: "cours", label: "Cours", price: 25, active: true },
    { id: "stage", label: "Stage", price: 60, active: true },
    { id: "vieux", label: "Balade", price: 40, active: false },
  ],
  seances: [{ id: "s1", prestationId: "cours" }],
  abonnements: [{ id: "a1", prestationId: "cours" }],
  revenues: [],
  objectifs: [],
  pensions: [],
  people: [],
  horseLinks: [],
};
const plan = (d: Record<string, unknown>, e: { mois?: string; fait?: number; cible?: number; retirees?: string[] } = {}) =>
  planDuMois({ data: { ...base, ...d } as never, mois: e.mois ?? "2026-11", ceMois: "2026-11", fait: e.fait ?? 0, cible: e.cible ?? 0, retirees: e.retirees });
const pension = rev({ id: "rev-pension-h1-2026-11", categoryId: "c-p", amount: 450, date: "2026-11-01", source: "recurring" });

describe("les sous-objectifs remplissent l'objectif du mois (30 novembre 2026)", () => {
  it("quantité × prix, pension comprise : 450 + 100 × 25 + 10 × 60 = 3 550 sur 12 000", () => {
    const p = plan({ revenues: [pension], objectifs: [vente("v1", "cours", 100), vente("v2", "stage", 10)] }, { fait: 450, cible: 12000 });
    expect([p.pensions, p.autres, p.sousObjectifs, p.total, p.manque, p.marge]).toEqual([450, 0, 3100, 3550, 8450, 0]);
  });

  it("l'argent déjà rentré d'une prestation visée (séance, forfait) n'est pas compté deux fois ; le reste est dans « autres »", () => {
    const revenues = [pension, rev({ id: "a", amount: 100, seanceId: "s1" }), rev({ id: "b", amount: 80, abonnementId: "a1" }), rev({ id: "c", amount: 70 })];
    const p = plan({ revenues, objectifs: [vente("v1", "cours", 10)] }, { fait: 700, cible: 700 });
    expect([p.ventes[0].encaisse, p.ventes[0].vise, p.autres, p.total]).toEqual([180, 250, 70, 770]);
    expect([p.manque, p.marge]).toEqual([0, 70]);
    // Non visée : son argent est une autre rentrée.
    expect(plan({ revenues }, { fait: 700 }).autres).toBe(250);
  });

  it("une prestation qui dépasse son sous-objectif apporte ce qu'elle a rapporté ; le plan n'est jamais sous le réalisé", () => {
    const p = plan({ revenues: [pension, rev({ amount: 300, seanceId: "s1" })], objectifs: [vente("v1", "cours", 10)] }, { fait: 750, cible: 1000 });
    expect([p.ventes[0].apport, p.total]).toEqual([300, 750]);
  });

  it("mois à venir : la pension attendue compte, sauf retirée par le gérant ; prestation retirée : 0 €", () => {
    const d = { objectifs: [vente("v1", "cours", 4, "2026-12"), vente("v2", "vieux", 3, "2026-12")] };
    const p = plan(d, { mois: "2026-12", cible: 1000 });
    expect([p.pensions, p.sousObjectifs, p.total, p.manque]).toEqual([450, 100, 550, 450]);
    expect(p.ventes[1]).toMatchObject({ libelle: "Prestation retirée", apport: 0 });
    expect(plan(d, { mois: "2026-12", retirees: ["rev-pension-h1-2026-12"] }).pensions).toBe(0);
  });

  it("une pension saisie (contrat) à venir compte une fois, sans celle de la fiche du cheval ; sans objectif, rien à couvrir", () => {
    const p = plan({ pensions: [{ id: "p1", horseId: "h1", amount: 500, startDate: "2026-06-01" }] }, { mois: "2026-12" });
    expect([p.pensions, p.manque, p.marge]).toEqual([500, 0, 0]);
  });
});
