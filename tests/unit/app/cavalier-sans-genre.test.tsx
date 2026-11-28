// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
window.scrollTo = (() => {}) as typeof window.scrollTo;

let params = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useSearchParams: () => params,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/client",
}));

import Client from "@/app/(app)/client/page";
import { ChoisirProprio } from "@/components/bs/choisir-proprio";
import { useDataStore } from "@/stores/data-store";
import { adresseClient } from "@/lib/adresse-client";

/** Le libellé « cavalier » ne se devine pas d'après le prénom (28 novembre 2026). */
describe("« cavalier », jamais accordé au prénom", () => {
  let racine: Root;
  let boite: HTMLDivElement;
  beforeEach(() => {
    useDataStore.getState().startEmpty();
    useDataStore.setState({ people: [{ id: "p-claire", name: "Claire Martin", role: "cavalier", active: true }], horses: [] });
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("sur la fiche du client", async () => {
    params = new URLSearchParams(adresseClient("Claire Martin").split("?")[1]);
    await act(async () => racine.render(createElement(Client)));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(boite.textContent).toContain("cavalier");
    expect(boite.textContent).not.toContain("cavalière");
  });

  it("dans le choix du propriétaire", async () => {
    await act(async () => racine.render(createElement(ChoisirProprio, { value: "", onChange: () => {} })));
    const champ = boite.querySelector<HTMLInputElement>("input")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(champ, "Cla");
      champ.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(boite.querySelector(".pp-list")?.textContent).toContain("Claire Martincavalier");
  });
});
