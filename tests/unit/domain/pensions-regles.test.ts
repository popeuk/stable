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

  it("une pension dont le cheval a disparu ne poste rien", () => {
    const d = base({ pensions: [{ ...pe, horseId: "h-parti" }] });
    expect(ensurePensionsContrats(d, "2026-11-28")).toEqual([]);
  });
});
