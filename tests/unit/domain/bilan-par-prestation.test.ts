import { describe, expect, it } from "vitest";
import { buildDemoData } from "@/lib/data/demo-data";
import { monthBreakdown } from "@/lib/domain/ticket";
import type { StableData } from "@/lib/domain/types";

const NOW = new Date("2026-11-27T15:00:00");
const P = { year: 2026, month: 11 };

describe("le bilan range l'argent des séances par prestation", () => {
  it("deux séances de titres différents, même prestation : une seule ligne, au nom de la prestation", () => {
    const base = buildDemoData(NOW);
    const presta = { id: "pr-part", label: "Cours particulier", price: 30, active: true };
    const seance = (id: string, title: string) => ({
      id, prestationId: presta.id, title, participants: [], horseIds: [], date: "2026-11-10", start: "10:00", end: "11:00", status: "done" as const, unitPrice: 30, rev: 1,
    });
    const recette = (id: string, sid: string, note: string, amount: number) => ({
      id, stableId: "st", horseId: null, categoryId: null, amount, date: "2026-11-10", note, source: "manual" as const, seanceId: sid,
    });
    const data = {
      ...base,
      prestations: [...(base.prestations ?? []), presta],
      seances: [...(base.seances ?? []), seance("s-a", "Cours + loc cheval - PARTICULIER · Léa"), seance("s-b", "Cours cheval perso - PARTICULIER · Noa")],
      revenues: [...base.revenues, recette("r-a", "s-a", "Cours + loc cheval - PARTICULIER · Léa", 50), recette("r-b", "s-b", "Cours cheval perso - PARTICULIER · Noa", 40)],
    } as unknown as StableData;
    const m = monthBreakdown(data, P);
    const labels = m.ins.map((l) => l.label);
    expect(labels).not.toContain("Cours + loc cheval - PARTICULIER · Léa");
    expect(labels).not.toContain("Cours cheval perso - PARTICULIER · Noa");
    const ligne = m.ins.find((l) => l.label === "Cours particulier");
    expect(ligne?.amount).toBeGreaterThanOrEqual(90);
  });

  it("une rentrée sans séance garde son nom", () => {
    const base = buildDemoData(NOW);
    const data = {
      ...base,
      revenues: [...base.revenues, { id: "r-pac", stableId: "st", horseId: null, categoryId: null, amount: 200, date: "2026-11-05", note: "PAC", source: "manual" }],
    } as unknown as StableData;
    expect(monthBreakdown(data, P).ins.find((l) => l.label === "PAC")?.amount).toBe(200);
  });
});
