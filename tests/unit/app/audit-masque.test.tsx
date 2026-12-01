// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }), usePathname: () => "/accueil" }));
vi.mock("@/components/bs/briques", () => ({ useBriques: () => ({ pret: true, etat: { argent: "ouverte", planning: "ouverte", trouver: "ouverte", choisir: "ouverte" } }) }));

async function barre(audit: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_QUATRE", "1");
  vi.stubEnv("NEXT_PUBLIC_AUDIT", audit);
  const { TabBar } = await import("@/components/bs/shell");
  const { PAS } = await import("@/lib/guide");
  const boite = document.body.appendChild(document.createElement("div"));
  await act(async () => createRoot(boite).render(createElement(TabBar)));
  const noms = [...boite.querySelectorAll("nav > div > *")].map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim());
  return { noms, places: PAS.places };
}

describe("l'audit masqué", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    document.body.innerHTML = "";
  });
  it("le + est au milieu, Analyse n'y est plus, le chemin n'y passe plus", async () => {
    const { noms, places } = await barre("");
    expect(noms.map((n) => n!.split(" :")[0])).toEqual(["Accueil", "Planning", "Ajouter", "Mon écurie", "Suivi"]);
    expect(places).not.toContain("audit");
  });
  it("l'interrupteur le rallume tel quel", async () => {
    const { noms, places } = await barre("1");
    expect(noms.map((n) => n!.split(" :")[0])).toEqual(["Accueil", "Planning", "Mon écurie", "Suivi", "Analyse"]);
    expect(places).toContain("audit");
  });
});
