// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
window.scrollTo = (() => {}) as typeof window.scrollTo;
const push = vi.fn();
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push, back: vi.fn(), prefetch: vi.fn() }), usePathname: () => "/programme" }));
vi.mock("@/lib/fonctions", async (orig) => ({ ...(await orig<typeof import("@/lib/fonctions")>()), QUATRE_PARTIES: true }));

import { Programme } from "@/components/da/programme";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";

const net = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ").replace(/’/g, "'").replace(/\s+/g, " ").trim();
const st = () => useDataStore.getState();
const pg = () => useSettingsStore.getState().programme!;
let racine: Root;
let boite: HTMLDivElement;
const monter = async () => act(async () => racine.render(createElement(Programme)));
const bouton = (re: RegExp, dans: ParentNode = document) => {
  const b = [...dans.querySelectorAll<HTMLButtonElement>("button")].filter((x) => re.test(net(x.textContent)) || re.test(net(x.getAttribute("aria-label"))));
  if (!b.length) throw new Error(`pas de bouton ${re} : ${net(document.body.textContent)}`);
  return b[b.length - 1];
};
const clic = (re: RegExp, dans?: ParentNode) => act(async () => bouton(re, dans).click());
const feuille = () => document.querySelector<HTMLElement>('.sheet[role="dialog"]')!;
const taper = (el: HTMLInputElement, v: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const quitter = (el: HTMLInputElement) => act(async () => el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
const titre = () => net(boite.querySelector("h1")?.textContent);
const pan = () => [...boite.querySelectorAll(".pg-pan b")].map((b) => net(b.textContent));

describe("le programme « ton objectif », de bout en bout", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T10:00:00"));
  });
  afterAll(() => vi.useRealTimers());
  beforeEach(() => {
    st().startEmpty();
    useDataStore.setState({ hydrated: true });
    useSettingsStore.setState({ programme: null, objective: 0, objectiveCa: 0 });
    push.mockClear();
    boite = document.createElement("div");
    document.body.append(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("trois questions, une pause au milieu, et tout est à sa place", async () => {
    await monter();
    await clic(/^Commencer$/);
    expect(titre()).toBe("Quels sont les frais de l'écurie ?");
    expect(bouton(/^Continuer$/).disabled).toBe(true);
    await clic(/^Foin/);
    await taper(feuille().querySelector<HTMLInputElement>("#pg-montant")!, "42000");
    await clic(/Par an/, feuille());
    await clic(/^Garder$/, feuille());
    expect(pan()).toEqual(["3 500 €", "?", "?"]);
    await clic(/^Continuer$/);
    expect(titre()).toBe("Combien veux-tu garder pour toi ?");
    expect(pan()[0]).toBe("4 700 €");
    await clic(/^Continuer$/);
    expect(titre()).toBe("Voici ton objectif.");
    await clic(/Voir ce qui rentre/);

    for (const [nom, prix, n] of [["Pension écurie active", "350", 8], ["Pension au pré", "255", 3]] as const) {
      await clic(new RegExp(`^${nom}`));
      await taper(feuille().querySelector<HTMLInputElement>("#pg-prix")!, prix);
      for (let i = 1; i < n; i++) await clic(/^Plus$/, feuille());
      await clic(/^Garder$/, feuille());
    }
    await clic(/^Cours collectif/);
    await taper(feuille().querySelector<HTMLInputElement>("#pg-prix")!, "25");
    await taper([...feuille().querySelectorAll("input")].at(-1)!, "10");
    await clic(/^Garder$/, feuille());
    expect(pan()).toEqual(["4 700 €", "3 815 €", "?"]);
    expect(st().horses.filter((h) => !h.isArchived)).toHaveLength(11);

    // La pause : on reprend ici, rien ne se redemande.
    await clic(/^Pause$/);
    expect(push).toHaveBeenLastCalledWith("/accueil");
    act(() => racine.unmount());
    racine = createRoot(boite);
    await monter();
    expect(titre()).toBe("Qu'est-ce qui te rapporte de l'argent ?");
    expect(pan()).toEqual(["4 700 €", "3 815 €", "?"]);

    // Une erreur se corrige : 8 chevaux deviennent 7, puis 8.
    await clic(/^Pension écurie active/);
    await clic(/^Moins$/, feuille());
    await clic(/^Garder$/, feuille());
    expect(st().horses).toHaveLength(10);
    await clic(/^Pension écurie active/);
    await clic(/^Plus$/, feuille());
    await clic(/^Garder$/, feuille());
    await clic(/^Continuer$/);

    expect(titre()).toBe("Comment s'appellent tes 11 chevaux ?");
    const [nom, qui] = boite.querySelectorAll<HTMLInputElement>(".pg-noms input");
    await taper(nom, "Jasmin");
    await quitter(nom);
    await taper(qui, "Léa");
    await quitter(qui);
    expect(st().horses.some((h) => h.name === "Jasmin" && h.ownerName === "Léa")).toBe(true);
    expect((st().people ?? []).map((p) => p.name)).toContain("Léa");
    await clic(/^Continuer$/);
    expect(titre()).toBe("Il te manque 885 €.");
    await clic(/Voir ce que je peux ajouter/);
    await clic(/Un de plus : Pension écurie active/);
    await clic(/Quelque chose de nouveau/);
    await clic(/^Stage/, feuille());
    await taper(feuille().querySelector<HTMLInputElement>("#pg-prix")!, "60");
    await taper([...feuille().querySelectorAll("input")].at(-1)!, "9");
    await clic(/^Ajouter$/, feuille());
    expect(pan()).toEqual(["4 700 €", "4 705 €", "5 €"]);
    await clic(/Garder cet objectif/);
    expect(titre()).toBe("Décembre : 4 700 €.");
    await clic(/Voir mon mois/);

    const o = (st().objectifs ?? []).filter((x) => x.mois === "2026-12");
    expect(o.find((x) => x.kind === "ca")?.cible).toBe(4700);
    const nomDe = (id?: string) => st().prestations?.find((p) => p.id === id)?.label ?? id;
    expect(o.filter((x) => x.kind === "vente").map((x) => [nomDe(x.prestationId), x.cible]).sort()).toEqual([["Cours collectif", 10], ["Stage", 9], ["pension:Pension au pré", 3], ["pension:Pension écurie active", 9]]);
    expect(pg().fini).toBe("2026-12");
    expect(push).toHaveBeenLastCalledWith("/argent#objectifs");
  });

  it("une écurie déjà remplie ne recommence rien : ses chiffres sont là", async () => {
    useDataStore.setState({ horses: [{ id: "h", stableId: "s", name: "Jasmin", pension: 400, pensionType: "Pension box", entryDate: "2026-01-01", exitDate: null, isArchived: false }], recurringExpenses: [{ id: "r", stableId: "s", label: "Foin", categoryId: "exp-s-0", amount: 200, isShared: true, frequency: "monthly", startDate: "2026-01-01", endDate: null, source: "manual" }] });
    useSettingsStore.setState({ objective: 100 });
    await monter();
    await clic(/^Commencer$/);
    expect(net(bouton(/^Foin/).textContent)).toBe("Foin200 €");
    await clic(/^Continuer$/);
    await clic(/^Continuer$/);
    await clic(/Voir ce qui rentre/);
    expect(net(bouton(/^Pension box/).textContent)).toBe("Pension box400 €");
    await clic(/^Pension box/);
    // Jasmin a un nom : on ne l'enlève pas d'ici.
    await clic(/^Moins$/, feuille());
    await clic(/^Garder$/, feuille());
    expect(st().horses).toHaveLength(1);
    await clic(/^Continuer$/);
    expect(titre()).toBe("Ton objectif est déjà atteint.");
    await clic(/^Continuer$/);
    expect(titre()).toBe("Décembre : 300 €.");
  });
});
