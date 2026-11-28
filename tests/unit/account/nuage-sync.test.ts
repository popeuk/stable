// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";

// La copie en ligne et les données, remplacées par des faux : seul compte ici le rythme des relectures.
const etat = vi.hoisted(() => ({ session: null as unknown, lectures: 0 }));
vi.mock("@/lib/account/session", () => ({ getSession: () => etat.session }));
vi.mock("@/lib/account/nuage", () => ({
  canalDeLEcurie: () => null,
  ecouterChangements: () => () => {},
  envoyer: async () => {},
  lireDrapeau: () => {},
  signalerMorceauManquant: () => {},
  synchroniser: async () => {
    etat.lectures++;
    return new Set<string>();
  },
}));
vi.mock("@/stores/data-store", () => ({ useDataStore: { getState: () => ({ hydrated: false }), persist: { rehydrate: async () => {} } } }));
vi.mock("@/stores/settings-store", () => ({ useSettingsStore: { persist: { rehydrate: async () => {} } } }));
vi.mock("@/stores/ui-store", () => ({ useUiStore: { getState: () => ({ say: () => {} }) } }));

const { NuageSync } = await import("@/components/bs/nuage-sync");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("NuageSync : la relecture toutes les deux minutes", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("M2 : un gérant qui reçoit son premier membre sans recharger l'app a la relecture de secours", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    const compte = { kind: "compte", userId: 7, token: "t", dataKey: "k" };
    etat.session = compte;
    const racine = createRoot(document.createElement("div"));
    await act(async () => racine.render(createElement(NuageSync)));
    expect(etat.lectures).toBe(1);
    // Seul : pas de relecture toutes les deux minutes.
    await act(async () => vi.advanceTimersByTime(120_000));
    expect(etat.lectures).toBe(1);
    // Un membre arrive (la session le dit) : la relecture suivante a lieu, sans recharger.
    etat.session = { ...compte, avecEquipe: true };
    await act(async () => vi.advanceTimersByTime(120_000));
    expect(etat.lectures).toBe(2);
    await act(async () => racine.unmount());
    await act(async () => vi.advanceTimersByTime(240_000));
    expect(etat.lectures).toBe(2);
  });
});
