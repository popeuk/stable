// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/planning",
}));

import { SeanceSheet } from "@/components/bs/seance-sheet";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import type { Seance } from "@/lib/domain/types";

const net = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ").replace(/\s+/g, " ").trim();

let racine: Root;
let boite: HTMLDivElement;

describe("Feuille d'une séance : qui l'a créée, en tête", () => {
  beforeEach(() => {
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("la signature est dans l'en-tête de la feuille, plus en bas", async () => {
    const s: Seance = { id: "s1", prestationId: "p1", title: "Cours collectif", participants: [], horseIds: [], date: "2026-12-03", start: "10:00", end: "11:00", status: "planned", unitPrice: 30, createdBy: "Vérane", updatedBy: "Samuel", rev: 1 } as Seance;
    useDataStore.setState({ seances: [s], horses: [], owners: [] } as never);
    useUiStore.setState({ seanceId: "s1" } as never);
    await act(async () => racine.render(createElement(SeanceSheet)));
    const tete = document.querySelector(".sheet .shd")!;
    expect(net(tete.textContent)).toContain("Créée par Vérane · modifiée par Samuel");
    expect(net(document.querySelector(".sheet .pad")!.textContent)).not.toContain("Créée par");
  });
  it("inscrire quelqu'un : le message ne s'accorde pas d'après le prénom", async () => {
    const s: Seance = { id: "s1", prestationId: "p1", title: "Cours collectif", participants: [], horseIds: [], date: "2099-12-03", start: "10:00", end: "11:00", status: "planned", unitPrice: 30, rev: 1 } as Seance;
    useDataStore.setState({ seances: [s], horses: [], owners: [], people: [] } as never);
    useUiStore.setState({ seanceId: "s1", toast: null } as never);
    await act(async () => racine.render(createElement(SeanceSheet)));
    const champ = document.querySelector<HTMLInputElement>('input[placeholder="Tape un nom"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(champ, "Léa");
      champ.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => champ.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    const msg = net(useUiStore.getState().toast?.html).replace(/<[^>]+>/g, "");
    expect(msg).toBe("Léa a sa place dans Cours collectif.");
    expect(msg).not.toMatch(/inscrit|ajouté/);
  });
  it("la pastille de prix dit qu'il y a des prix propres, comme le total de l'appel", async () => {
    const people = [
      { id: "a", name: "Alix", role: "cavalier", active: true },
      { id: "b", name: "Basile", role: "cavalier", active: true },
    ];
    const s: Seance = { id: "s1", prestationId: "p1", title: "Cours particulier", participants: [{ personId: "a", unitPrice: 45 }, { personId: "b" }], horseIds: [], date: "2099-12-03", start: "10:00", end: "11:00", status: "planned", unitPrice: 30, rev: 1 } as Seance;
    useDataStore.setState({ seances: [s], horses: [], owners: [], people } as never);
    useUiStore.setState({ seanceId: "s1" } as never);
    await act(async () => racine.render(createElement(SeanceSheet)));
    const pastilles = [...document.querySelectorAll(".jr-pills .pill")].map((x) => net(x.textContent));
    expect(pastilles).toContain("30 € par cavalier, prix personnalisés");
    // Sans prix propre : la pastille d'avant.
    useDataStore.setState({ seances: [{ ...s, participants: [{ personId: "a" }, { personId: "b" }] }] } as never);
    await act(async () => {});
    expect([...document.querySelectorAll(".jr-pills .pill")].map((x) => net(x.textContent))).toContain("30 € par cavalier");
  });
});
