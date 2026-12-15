import { describe, expect, it } from "vitest";
import { PAS, pasDeLEcran, pasFait, pasIci, visiteDeBienvenue, type Sait } from "@/lib/guide";
import { BUTS, TEXTES_PAS, TOUS_LES_LIEUX, VISITE, lieuDuGuide } from "@/lib/guide-textes";

const RIEN: Sait = { chevaux: 0, clients: 0, validees: 0, notees: 0, objectif: false, fiche: false, prix: false };

describe("Le chemin : un pas à la fois", () => {
  it("chaque pas a ses mots", () => {
    for (const b of BUTS) for (const id of PAS[b.k]) expect(TEXTES_PAS[id], id).toBeTruthy();
  });
  it("commence au premier pas, saute ce que l'app sait déjà, finit au bout", () => {
    expect(pasIci("reste", RIEN, [])).toBe(0);
    expect(pasIci("reste", { ...RIEN, chevaux: 9, objectif: true }, [])).toBe(2);
    expect(pasIci("reste", { ...RIEN, chevaux: 9, objectif: true, validees: 1 }, ["bilan"])).toBe(4);
  });
  it("chaque pas peut se faire : reconnu par l'app, ou par l'écran ouvert", () => {
    const tout: Sait = { chevaux: 1, clients: 1, validees: 1, notees: 1, objectif: true, fiche: true, prix: true };
    const ecrans = ["/argent", "/te-trouver", "/demandes", "/equipe"].map((p) => pasDeLEcran(p)!);
    for (const b of BUTS) for (const id of PAS[b.k]) expect(pasFait(id, tout, []) || ecrans.includes(id), id).toBe(true);
  });
  it("un écran ouvert avec sa barre finale compte aussi", () => {
    expect(pasDeLEcran("/argent/")).toBe("bilan");
    expect(pasDeLEcran("/accueil")).toBeNull();
  });
});

describe("La visite ne s'impose qu'à une écurie vide, une fois", () => {
  const neuf = { vue: false, path: "/accueil", vide: true, argent: true, lu: true, membre: false };
  it("s'ouvre au premier accueil", () => expect(visiteDeBienvenue(neuf)).toBe(true));
  it.each([
    ["déjà vue", { vue: true }],
    ["écurie remplie", { vide: false }],
    ["copie en ligne pas encore lue (nouvel appareil)", { lu: false }],
    ["membre de l'équipe", { membre: true }],
    ["app pas ouverte", { argent: false }],
    ["ailleurs que l'accueil", { path: "/planning" }],
  ])("pas si %s", (_, x) => expect(visiteDeBienvenue({ ...neuf, ...x })).toBe(false));
});

describe("À côté de toi", () => {
  it("répond sur chaque écran, selon la vue ouverte", () => {
    for (const [a, id] of [["/accueil", "accueil"], ["/chevaux?vue=clients", "clients"], ["/chevaux?vue=chevaux", "chevaux"], ["/argent", "argent"], ["/argent?vue=mouvements", "mouvements"], ["/ticket?id=x", "ticket"], ["/client?nom=x", "client"], ["/ma-fiche", "vitrine"], ["/moi?s=compte", "reglages"]])
      expect(lieuDuGuide(a)?.id, a).toBe(id);
    expect(lieuDuGuide("/programme")).toBeNull();
  });
  it("dit une phrase la première fois sur les cinq onglets seulement", () => expect(TOUS_LES_LIEUX.filter((l) => l.bulle)).toHaveLength(5));
  it("trois gestes, jamais plus, et jamais de tiret cadratin", () => {
    for (const l of TOUS_LES_LIEUX) {
      expect(l.gestes, l.id).toHaveLength(3);
      expect(JSON.stringify(l)).not.toContain("—");
    }
    expect(JSON.stringify([VISITE, BUTS, TEXTES_PAS])).not.toContain("—");
  });
});

describe("le sommaire de l'écurie (de A à Z)", () => {
  it("commence par la fiche, et tient la troisième partie à part sans l'argent", async () => {
    const { ouJenSuis, SOMMAIRE } = await import("@/lib/guide");
    const o = ouJenSuis(RIEN, []);
    expect(o.ici).toEqual({ id: "fiche", partie: "trouve" });
    expect(o.faits).toBe(0);
    expect(o.total).toBe(SOMMAIRE.flatMap((p) => p.pas).length);
    expect(ouJenSuis(RIEN, [], false).parties.map((p) => p.k)).toEqual(["trouve", "choisisse"]);
  });
  it("coche tout seul ce que l'app sait, et garde l'ordre pour la suite", async () => {
    const { ouJenSuis } = await import("@/lib/guide");
    const o = ouJenSuis({ ...RIEN, fiche: true, photos: true, chevaux: 9 }, ["enveloppe"]);
    expect(o.faits).toBe(4);
    expect(o.ici).toEqual({ id: "propose", partie: "trouve" });
    expect(o.parties[0].faits).toBe(2);
  });
  it("chaque pas a ses mots, et chaque partie son titre", async () => {
    const { SOMMAIRE } = await import("@/lib/guide");
    const { PARTIES, TEXTES_PAS } = await import("@/lib/guide-textes");
    for (const p of SOMMAIRE) {
      expect(PARTIES[p.k].titre).toBeTruthy();
      for (const id of p.pas) expect(TEXTES_PAS[id], id).toBeDefined();
    }
  });
});
