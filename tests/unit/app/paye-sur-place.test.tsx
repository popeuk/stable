// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
}));

import { PayeSurPlace } from "@/components/bs/day-block";
import { useDataStore } from "@/stores/data-store";
import type { Seance } from "@/lib/domain/types";

const net = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ").replace(/\s+/g, " ").trim();
let racine: Root;
let boite: HTMLDivElement;

describe("Payé sur place : le prix de chaque cavalier", () => {
  beforeEach(() => {
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("une séance à 30 € avec une place à 45 € : 45 € pour cette personne, 30 € pour l'autre ; ni forfait ni place à 0 €", async () => {
    const people = ["Alix Martin", "Basile Roux", "Camille Petit", "Dominique Faure"].map((name, i) => ({ id: `p${i}`, name, role: "cavalier", active: true, paieALaSeance: true }));
    const s: Seance = {
      id: "s1",
      prestationId: "p1",
      title: "Cours particulier",
      participants: [{ personId: "p0", unitPrice: 45 }, { personId: "p1" }, { personId: "p2", forfait: true }, { personId: "p3", unitPrice: 0 }],
      horseIds: [],
      date: "2020-01-10",
      start: "10:00",
      end: "11:00",
      status: "done",
      unitPrice: 30,
      rev: 1,
    };
    useDataStore.setState({ people, payments: [] } as never);
    await act(async () => racine.render(createElement(PayeSurPlace, { seance: s as never })));
    const lignes = [...boite.querySelectorAll(".cl-who")].map((x) => net(x.textContent));
    expect(lignes).toHaveLength(2);
    expect(lignes[0]).toMatch(/^Alix.*45/);
    expect(lignes[1]).toMatch(/^Basile.*30/);
  });
});
