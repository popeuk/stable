// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createElement } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom n'a pas matchMedia : on simule un téléphone.
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
window.scrollTo = (() => {}) as typeof window.scrollTo;

// L'adresse que « lit » l'écran, changée par l'essai ; replace est espionné.
let params = new URLSearchParams("vue=clients");
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useSearchParams: () => params,
  useRouter: () => ({ replace, push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/chevaux",
}));

// L'app en ligne a les quatre parties : les onglets de l'en-tête (EcurieTete) font la bascule.
vi.mock("@/lib/fonctions", async (orig) => ({ ...(await orig<typeof import("@/lib/fonctions")>()), QUATRE_PARTIES: true }));

import Vues from "@/app/(app)/chevaux/page";

let racine: Root;
let boite: HTMLDivElement;
// Next n'autorise pas d'autre export que la page : on monte la page entière (ClientGate comprise).
const monter = async () => {
  await act(async () => racine.render(createElement(Vues)));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
};
const onglet = (nom: RegExp) => Array.from(boite.querySelectorAll<HTMLElement>('[role="tab"]')).find((b) => nom.test(b.textContent ?? ""))!;

describe("Mon écurie : la vue suit l'adresse", () => {
  beforeEach(() => {
    replace.mockClear();
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("toucher Chevaux demande l'adresse ?vue=chevaux", async () => {
    params = new URLSearchParams("vue=clients");
    await monter();
    await act(async () => onglet(/Chevaux/).click());
    expect(replace).toHaveBeenCalledWith("/chevaux?vue=chevaux", { scroll: false });
  });

  it("la vue suit l'adresse, même changée par un lien ou Retour", async () => {
    params = new URLSearchParams("vue=clients");
    await monter();
    const coche = (nom: RegExp) => onglet(nom).getAttribute("aria-selected");
    expect(coche(/Clients/)).toBe("true");
    params = new URLSearchParams("vue=chevaux");
    await monter();
    expect(coche(/Chevaux/)).toBe("true");
    expect(coche(/Clients/)).toBe("false");
    params = new URLSearchParams("vue=clients");
    await monter();
    expect(coche(/Clients/)).toBe("true");
  });

  it("l'onglet Chevaux de l'en-tête (qui ne change que l'adresse) change la liste", async () => {
    params = new URLSearchParams("vue=clients");
    // Comme Next : replace change l'adresse, l'écran est relu avec la nouvelle.
    replace.mockImplementationOnce((url: string) => {
      params = new URLSearchParams(url.split("?")[1]);
    });
    await monter();
    expect(onglet(/Chevaux/).getAttribute("aria-selected")).toBe("false");
    await act(async () => onglet(/Chevaux/).click());
    await monter();
    expect(onglet(/Chevaux/).getAttribute("aria-selected")).toBe("true");
    expect(boite.textContent).not.toMatch(/Ajouter un client/);
  });
});
