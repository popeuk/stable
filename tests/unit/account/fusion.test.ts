import { describe, expect, it } from "vitest";
import { fusionner3 } from "@/lib/account/fusion";

const t = (state: Record<string, unknown>) => JSON.stringify({ state, version: 5 });
const f = (b: Record<string, unknown>, l: Record<string, unknown>, r: Record<string, unknown>, localGagne = false) => JSON.parse(fusionner3(t(b), t(l), t(r), localGagne)!).state;
const h = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, ...extra });

describe("la fusion de deux copies", () => {
  it("garde un ajout de chaque côté", () => {
    expect(f({ horses: [h("a")] }, { horses: [h("a"), h("b")] }, { horses: [h("a"), h("c")] }).horses.map((x: { id: string }) => x.id)).toEqual(["a", "c", "b"]);
  });

  it("une suppression d'un côté passe si l'autre n'a pas touché l'élément", () => {
    expect(f({ horses: [h("a"), h("b")] }, { horses: [h("a")] }, { horses: [h("a"), h("b"), h("c")] }).horses.map((x: { id: string }) => x.id)).toEqual(["a", "c"]);
  });

  it("supprimé d'un côté, modifié de l'autre : la modification reste", () => {
    expect(f({ horses: [h("a")] }, { horses: [] }, { horses: [h("a", { pension: 500 })] }).horses).toEqual([h("a", { pension: 500 })]);
  });

  it("le même cheval changé des deux côtés, sur des champs différents : les deux changements restent", () => {
    const r = f({ horses: [h("a", { pension: 400, box: 1 })] }, { horses: [h("a", { pension: 450, box: 1 })] }, { horses: [h("a", { pension: 400, box: 2 })] });
    expect(r.horses).toEqual([h("a", { pension: 450, box: 2 })]);
  });

  it("le même champ changé des deux côtés : le plus récent gagne", () => {
    expect(f({ capacity: 10 }, { capacity: 12 }, { capacity: 14 }, true).capacity).toBe(12);
    expect(f({ capacity: 10 }, { capacity: 12 }, { capacity: 14 }, false).capacity).toBe(14);
  });

  it("deux formats de données différents : pas de fusion fine", () => {
    expect(fusionner3(t({}), JSON.stringify({ state: {}, version: 4 }), t({}), false)).toBeNull();
  });
});

describe("la montée des données de 6 à 7 (28 novembre 2026)", () => {
  const v = (version: number, state: Record<string, unknown>) => JSON.stringify({ state, version });
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  const objectif = { id: "o1", mois: "2026-11", kind: "tache", title: "Foin", sort: 1 };

  it("departager fusionne une 6 et une 7 : le travail des deux côtés reste, la 7 et ses objectifs aussi", async () => {
    const { departager } = await import("@/lib/account/departager");
    const base = v(6, { horses: [h("a")], horseLinks: [] });
    // L'appareil A a ouvert la nouvelle app (migrée en 7) et ajouté un cheval et un objectif.
    const locale = v(7, { horses: [h("a"), h("b")], horseLinks: [], objectifs: [objectif] });
    // L'appareil B, resté en 6, a ajouté un autre cheval depuis.
    const distant = v(6, { horses: [h("a"), h("c")], horseLinks: [] });
    for (const [modifieL, modifieD] of [
      ["2026-11-28T10:00:00Z", "2026-11-28T09:00:00Z"],
      ["2026-11-28T09:00:00Z", "2026-11-28T10:00:00Z"],
    ]) {
      const r = departager("be-stable-data", { clair: locale, modifie: modifieL, vu: true }, { clair: distant, modifie: modifieD }, base);
      expect(r.fusion).toBe(true);
      const x = JSON.parse(r.clair);
      expect(x.version).toBe(7);
      expect(ids(x.state.horses).sort()).toEqual(["a", "b", "c"]);
      expect(x.state.objectifs).toEqual([objectif]);
    }
  });

  it("la base peut être d'une autre version : une 7 lue face à une 6 garde les objectifs que la 6 ne connaît pas", () => {
    const base = v(7, { horses: [h("a")], objectifs: [objectif] });
    const locale = v(6, { horses: [h("a"), h("b")] });
    const distant = v(7, { horses: [h("a")], objectifs: [objectif] });
    const x = JSON.parse(fusionner3(base, locale, distant, true)!);
    expect(x.version).toBe(7);
    expect(ids(x.state.horses)).toEqual(["a", "b"]);
    expect(x.state.objectifs).toEqual([objectif]);
  });

  it("une 5 contre une 7 : pas de fusion, la copie la plus récente gagne comme avant", async () => {
    const { departager } = await import("@/lib/account/departager");
    const base = v(5, { horses: [h("a")] });
    const locale = v(7, { horses: [h("a"), h("b")], objectifs: [] });
    const distant = v(5, { horses: [h("a"), h("c")] });
    expect(fusionner3(base, locale, distant, true)).toBeNull();
    const r = departager("be-stable-data", { clair: locale, modifie: "2026-11-28T10:00:00Z", vu: true }, { clair: distant, modifie: "2026-11-28T09:00:00Z" }, base);
    expect(r).toEqual({ gagnant: "locale", clair: locale, fusion: false });
  });
});
