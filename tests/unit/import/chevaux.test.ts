// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { lireChevaux, planImport } from "@/lib/import/chevaux";
import { importerChevaux } from "@/components/bs/import-chevaux";
import { useDataStore } from "@/stores/data-store";

const CSV = "﻿Cheval;Propriétaire;Formule;Pension;Arrivée\r\nTornade;Léa Roy;Pension;390;01/11/2026\r\nÉclair;Zoé Petit;Pension;390,50;2026-11-02\r\nPif;;À moi;;01/11/2026\r\n";
const cheval = (p: object) => ({ id: "h1", stableId: "s", name: "eclair", entryDate: "2026-01-01", exitDate: null, isArchived: false, ...p }) as never;

describe("importer une liste de chevaux, sans rien effacer", () => {
  it("lit le fichier d'Excel : BOM, point-virgule, dates et montants français", () => {
    expect(lireChevaux(CSV)).toEqual({
      lignes: [
        { nom: "Tornade", proprio: "Léa Roy", formule: "Pension", pension: 390, arrivee: "2026-11-01" },
        { nom: "Éclair", proprio: "Zoé Petit", formule: "Pension", pension: 390.5, arrivee: "2026-11-02" },
        { nom: "Pif", formule: "À moi", arrivee: "2026-11-01" },
      ],
      erreurs: [],
    });
  });

  it("une ligne douteuse est laissée de côté et dite, un fichier sans colonne « Cheval » est refusé", () => {
    const r = lireChevaux("Cheval,Pension,Arrivée\nA,abc,\n,390,\nB,390,31/02/2026\nC,390,\nc,400,");
    expect(r.lignes.map((l) => l.nom)).toEqual(["C"]);
    expect(r.erreurs).toHaveLength(4);
    expect(lireChevaux("a;b\n1;2").erreurs).toHaveLength(1);
  });

  it("un cheval déjà là ne reçoit que ce qui lui manque ; sa pension, ou une pension saisie, fait foi ; un cheval parti ne revient pas", () => {
    const { lignes } = lireChevaux(CSV);
    expect(planImport(lignes, { horses: [cheval({ ownerName: "Autre", pension: 500 })], pensions: [] }).completes).toEqual([{ id: "h1", nom: "eclair", patch: { pensionType: "Pension" } }]);
    expect(planImport(lignes, { horses: [cheval({ ownerName: "Autre", pensionType: "Pré" })], pensions: [{ id: "p", horseId: "h1", amount: 400, startDate: "2026-01-01" }] }).inchanges).toEqual(["eclair"]);
    const parti = planImport(lignes, { horses: [cheval({ isArchived: true })], pensions: [] });
    expect([parti.nouveaux.map((l) => l.nom), parti.inchanges]).toEqual([["Tornade", "Pif"], ["eclair"]]);
  });

  describe("dans l'écurie ouverte", () => {
    beforeEach(() => {
      useDataStore.getState().startEmpty();
      useDataStore.setState({ people: [{ id: "p1", name: "Lea roy", role: "cavalier", active: true }] as never, seances: [{ id: "s1", date: "2026-11-03" }] as never });
    });
    it("refusé : rien ne bouge ; accepté : les chevaux s'ajoutent, le client connu est repris, le reste ne bouge pas ; une seconde fois, rien à ajouter", async () => {
      const non = vi.fn(async () => false);
      expect(await importerChevaux(CSV, non)).toBeNull();
      expect(useDataStore.getState().horses).toEqual([]);
      expect(await importerChevaux(CSV, async () => true)).toBe("3 chevaux ajoutés.");
      const d = useDataStore.getState();
      expect(d.horses.map((h) => [h.name, h.ownerName, h.pension, h.pensionType])).toEqual([["Tornade", "Lea roy", 390, "Pension"], ["Éclair", "Zoé Petit", 390.5, "Pension"], ["Pif", undefined, undefined, "À moi"]]);
      expect(d.people?.map((p) => [p.name, p.role])).toEqual([["Lea roy", "proprietaire"], ["Zoé Petit", "proprietaire"]]);
      expect(d.seances).toHaveLength(1);
      expect(await importerChevaux(CSV, async () => true)).toBeNull();
      expect(useDataStore.getState().horses).toHaveLength(3);
    });
  });
});
