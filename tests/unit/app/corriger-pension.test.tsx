// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
window.scrollTo = (() => {}) as typeof window.scrollTo;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
}));

import { NoterSheet } from "@/components/bs/noter-sheet";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";

const TODAY = "2026-11-28";
const st = () => useDataStore.getState();

/** Corriger une ligne de pension : sa date reste dans son mois (sinon le mois se reposte en double). */
describe("corriger la date d'une ligne de pension (28 novembre 2026)", () => {
  let racine: Root;
  let boite: HTMLDivElement;
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  });
  afterAll(() => vi.useRealTimers());
  beforeEach(() => {
    st().startEmpty();
    useDataStore.setState({
      horses: [{ id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false }],
      revenueCategories: [{ id: "cat-pension", name: "Pension" }],
      pensions: [{ id: "pc1", horseId: "h1", amount: 300, startDate: "2026-09-01" }],
      revenues: [
        { id: "rev-pc-pc1-2026-10", stableId: "s", horseId: "h1", categoryId: "cat-pension", amount: 300, date: "2026-10-01", source: "recurring", pensionId: "pc1" },
        { id: "r-cours", stableId: "s", horseId: "h1", categoryId: "cat-pension", amount: 40, date: "2026-10-03", source: "manual" },
      ],
    });
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
    useUiStore.setState({ noterOpen: false });
  });
  const ouvrir = async (id: string) => {
    useUiStore.getState().openNoter({ edit: { t: "rev", id } });
    await act(async () => racine.render(createElement(NoterSheet)));
  };
  const feuille = () => document.querySelector<HTMLElement>('.sheet[role="dialog"]')!;
  const taperDate = (el: HTMLInputElement, v: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const enregistrer = () => act(async () => [...feuille().querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Enregistrer")!.click());

  it("le jour se choisit dans son mois seulement, avec une phrase qui le dit", async () => {
    await ouvrir("rev-pc-pc1-2026-10");
    const f = feuille();
    expect(f.textContent).toContain("Une ligne de pension reste dans son mois.");
    expect([...f.querySelectorAll("button")].some((b) => b.textContent === "Hier")).toBe(false);
    const champ = f.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect([champ.min, champ.max, champ.value]).toEqual(["2026-10-01", "2026-10-31", "2026-10-01"]);
    await taperDate(champ, "2026-09-30");
    await taperDate(champ, "2026-10-05");
    await enregistrer();
    expect(st().revenues.find((r) => r.id === "rev-pc-pc1-2026-10")?.date).toBe("2026-10-05");
    // Aucun mois reposté en double.
    expect(st().revenues.filter((r) => r.pensionId === "pc1" && r.date.startsWith("2026-10"))).toHaveLength(1);
  });

  it("une autre recette garde le choix du jour habituel", async () => {
    await ouvrir("r-cours");
    expect(feuille().textContent).not.toContain("Une ligne de pension reste dans son mois.");
    expect([...feuille().querySelectorAll("button")].some((b) => b.textContent === "Hier")).toBe(true);
  });
});
