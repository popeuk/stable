import { describe, it, expect } from "vitest";
import type { Category, Horse, PensionContrat, StableData } from "@/lib/domain/types";
import { ensurePensionsContrats } from "@/lib/domain/pensions-contrats";

const CATS: Category[] = [{ id: "cat-pension", name: "Pension" }];
const horse: Horse = { id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false, ownerName: "Claire" };
const base = (p: Partial<StableData> = {}): StableData => ({
  horses: [horse],
  revenues: [],
  directExpenses: [],
  sharedExpenses: [],
  revenueCategories: CATS,
  expenseCategories: [],
  people: [{ id: "p-claire", name: "Claire", role: "proprietaire", active: true }],
  ...p,
});
const pe: PensionContrat = { id: "pe1", horseId: "h1", amount: 300, startDate: "2026-09-15" };

describe("les règles des pensions saisies", () => {
  it("rattrape les mois passés d'une pension ajoutée en retard", () => {
    const d = base({ pensions: [pe] });
    const r = ensurePensionsContrats(d, "2026-11-28");
    expect(r.map((x) => [x.id, x.amount, x.date])).toEqual([
      ["rev-pc-pe1-2026-09", 160, "2026-09-15"],
      ["rev-pc-pe1-2026-10", 300, "2026-10-01"],
      ["rev-pc-pe1-2026-11", 300, "2026-11-01"],
    ]);
    // Une seule fois par mois.
    expect(ensurePensionsContrats({ ...d, revenues: r }, "2026-11-28")).toEqual([]);
    expect(ensurePensionsContrats({ ...d, revenues: r }, "2026-11-28", [], "2026-11")).toEqual([]);
  });

  it("deux payeurs ne doublent pas les mois déjà comptés par l'ancienne pension du cheval", () => {
    const anciennes = ["2026-09", "2026-10", "2026-11"].map((mk) => ({ id: `rev-pension-h1-${mk}`, stableId: "s", horseId: "h1", categoryId: "cat-pension", amount: 390, date: `${mk}-01`, source: "recurring" as const }));
    const d = base({
      horses: [{ ...horse, pension: 390 }],
      revenues: anciennes,
      pensions: [
        { id: "pe-claire", horseId: "h1", amount: 200, startDate: "2026-09-01" },
        { id: "pe-margot", horseId: "h1", amount: 190, startDate: "2026-09-01" },
      ],
    });
    expect(ensurePensionsContrats(d, "2026-11-28")).toEqual([]);
    // Le mois suivant, les deux pensions saisies se postent : 390 en tout.
    expect(ensurePensionsContrats(d, "2026-12-02").map((r) => [r.id, r.amount])).toEqual([["rev-pc-pe-claire-2026-12", 200], ["rev-pc-pe-margot-2026-12", 190]]);
  });

  it("une pension automatique de l'exemple, quel que soit son identifiant, n'est pas doublée", () => {
    const demo = { id: "rev-h1-2026-10-01", stableId: "s", horseId: "h1", categoryId: "cat-pension", amount: 590, date: "2026-10-01", source: "recurring" as const };
    const d = base({ revenues: [demo], pensions: [{ ...pe, startDate: "2026-10-01" }] });
    expect(ensurePensionsContrats(d, "2026-11-28").map((r) => r.id)).toEqual(["rev-pc-pe1-2026-11"]);
  });

  it("une recette de pension notée à la main s'ajoute à la pension saisie", () => {
    const main = { id: "r-main", stableId: "s", horseId: "h1", categoryId: "cat-pension", amount: 40, date: "2026-12-03", note: "Complément", source: "manual" as const };
    const d = base({ revenues: [main], pensions: [{ ...pe, startDate: "2026-12-01" }] });
    expect(ensurePensionsContrats(d, "2026-12-05").map((r) => [r.id, r.amount])).toEqual([["rev-pc-pe1-2026-12", 300]]);
  });

  it("un cheval parti ne paie rien après sa sortie, le mois de sortie au prorata", () => {
    const d = base({ horses: [{ ...horse, isArchived: true, exitDate: "2026-10-10" }], pensions: [{ ...pe, amount: 310, startDate: "2026-09-01" }] });
    expect(ensurePensionsContrats(d, "2026-11-28").map((r) => [r.id, r.amount])).toEqual([["rev-pc-pe1-2026-09", 310], ["rev-pc-pe1-2026-10", 100]]);
  });

  it("une pension dont le cheval a disparu ne poste rien", () => {
    const d = base({ pensions: [{ ...pe, horseId: "h-parti" }] });
    expect(ensurePensionsContrats(d, "2026-11-28")).toEqual([]);
  });
});
