import { describe, expect, it } from "vitest";
import { estNuit, lieuDe, PIED, placesAuPre, VUE } from "@/lib/voyage";

describe("Le chemin : un lieu par onglet", () => {
  it.each([
    ["/accueil", 0],
    ["/reglages", 0],
    ["/planning", 1],
    ["/valider", 1],
    ["/equipe", 1],
    ["/chevaux", 2],
    ["/client", 2],
    ["/prestations", 2],
    ["/argent", 3],
    ["/tva", 3],
    ["/te-trouver", 4],
    ["/en-vivre", 4],
    ["/ma-fiche", 4],
  ])("%s", (path, n) => expect(lieuDe(path)).toBe(n));

  it("chaque lieu a sa vue et ses pieds, de gauche à droite", () => {
    expect(PIED).toHaveLength(VUE.length);
    for (let i = 1; i < VUE.length; i++) {
      expect(VUE[i]).toBeGreaterThan(VUE[i - 1]);
      expect(PIED[i][0]).toBeGreaterThan(PIED[i - 1][0]);
    }
  });
});

describe("Le pré", () => {
  const troupeau = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}` }));
  it("montre autant de chevaux que l'écurie, sept au plus", () => {
    expect(placesAuPre(troupeau(0))).toHaveLength(0);
    expect(placesAuPre(troupeau(3)).map((c) => c.id).sort()).toEqual(["c0", "c1", "c2"]);
    expect(placesAuPre(troupeau(40))).toHaveLength(7);
  });
  it("un cheval garde sa place quand un autre arrive", () => {
    const de = (n: number) => placesAuPre(troupeau(n)).find((c) => c.id === "c0")!.x;
    expect(de(2)).toBe(de(6));
  });
});

it("la nuit va de 20 h à 6 h", () => {
  expect([19, 20, 23, 0, 5, 6].map(estNuit)).toEqual([false, true, true, true, true, false]);
});
