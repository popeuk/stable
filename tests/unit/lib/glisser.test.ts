import { describe, expect, it } from "vitest";
import { APPUI_LONG_MS, BORD_PX, TOLERANCE_PX, pas, type EtatGlisser } from "@/lib/glisser";

const repos: EtatGlisser = { phase: "repos" };
const appui = () => pas(repos, { k: "bas", id: "t1", x: 100, y: 200, t: 1000 });

describe("pas : l'automate du glisser au doigt", () => {
  it("garde les valeurs du plan", () => {
    expect(APPUI_LONG_MS).toBe(350);
    expect(TOLERANCE_PX).toBe(8);
    expect(BORD_PX).toBe(40);
  });

  it("un appui met en attente, l'appui long (350 ms) fait glisser", () => {
    const a = appui();
    expect(a).toEqual({ phase: "attente", id: "t1", x0: 100, y0: 200, t0: 1000 });
    expect(pas(a, { k: "temps", t: 1349 }).phase).toBe("attente");
    expect(pas(a, { k: "temps", t: 1350 })).toEqual({ phase: "glisse", id: "t1", x: 100, y: 200, col: null });
  });

  it("bouger de 9 px avant 350 ms, c'est un défilement : retour au repos", () => {
    expect(pas(appui(), { k: "bouge", x: 109, y: 200, t: 1100, col: "l1" })).toEqual(repos);
    expect(pas(appui(), { k: "bouge", x: 100, y: 191, t: 1100, col: "l1" })).toEqual(repos);
  });

  it("bouger de 5 px puis attendre 350 ms fait quand même glisser", () => {
    const a = pas(appui(), { k: "bouge", x: 105, y: 200, t: 1100, col: "l1" });
    expect(a.phase).toBe("attente");
    expect(pas(a, { k: "temps", t: 1350 }).phase).toBe("glisse");
  });

  it("en glisse, bouger met à jour la position et la colonne", () => {
    const g = pas(appui(), { k: "temps", t: 1400 });
    expect(pas(g, { k: "bouge", x: 300, y: 220, t: 1500, col: "l2" })).toEqual({ phase: "glisse", id: "t1", x: 300, y: 220, col: "l2" });
    expect(pas(g, { k: "bouge", x: 5, y: 5, t: 1500, col: null })).toEqual({ phase: "glisse", id: "t1", x: 5, y: 5, col: null });
  });

  it("lever le doigt en attente est un simple toucher : retour au repos", () => {
    expect(pas(appui(), { k: "haut" })).toEqual(repos);
  });

  it("annuler pendant le glisser ramène au repos", () => {
    const g = pas(appui(), { k: "temps", t: 1400 });
    expect(pas(g, { k: "annule" })).toEqual(repos);
    expect(pas(g, { k: "haut" })).toEqual(repos);
  });

  it("au repos, seul un appui compte", () => {
    expect(pas(repos, { k: "temps", t: 5000 })).toEqual(repos);
    expect(pas(repos, { k: "bouge", x: 1, y: 1, t: 1, col: "l1" })).toEqual(repos);
    expect(pas(repos, { k: "haut" })).toEqual(repos);
  });

  it("un second appui pendant un glisser est ignoré", () => {
    const g = pas(appui(), { k: "temps", t: 1400 });
    expect(pas(g, { k: "bas", id: "t2", x: 0, y: 0, t: 1500 })).toBe(g);
  });
});
