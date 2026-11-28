// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Horse } from "@/lib/domain/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/client",
}));

import { SesChevaux } from "@/components/bs/fiche-ses-chevaux";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";

const st = () => useDataStore.getState();
const horse = (p: Partial<Horse>): Horse => ({ id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false, ...p });
const owner = (id: string) => st().horses.find((h) => h.id === id)?.ownerName;

let racine: Root;
let boite: HTMLDivElement;
const monter = async (nom: string) => {
  const pid = () => st().people?.find((p) => p.name === nom)?.id ?? st().ensurePerson(nom, "cavalier");
  await act(async () => racine.render(createElement(SesChevaux, { nom, pid })));
};
const lignes = () => [...boite.querySelectorAll<HTMLElement>(".sc-li")].map((li) => [li.querySelector(".pp-rt b")?.textContent, li.querySelector('[role="radio"][aria-checked="true"]')?.textContent]);
const bouton = (root: ParentNode, re: RegExp) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => re.test(b.textContent ?? "") || re.test(b.getAttribute("aria-label") ?? ""))!;
const clic = (b: HTMLElement) => act(async () => b.click());
const feuille = () => document.querySelector<HTMLElement>('.sheet[role="dialog"]');

describe("Fiche client : ses chevaux (28 novembre 2026)", () => {
  beforeEach(() => {
    st().startEmpty();
    useDataStore.setState({
      horses: [horse({ ownerName: "Margot" }), horse({ id: "h2", name: "Sirius" }), horse({ id: "h3", name: "Bijou" }), horse({ id: "h4", name: "Ancien", isArchived: true })],
      people: [
        { id: "p-claire", name: "Claire", role: "cavalier", active: true },
        { id: "p-margot", name: "Margot", role: "proprietaire", active: true },
      ],
      horseLinks: [{ id: "p-claire|h2", personId: "p-claire", horseId: "h2", role: "demi-pension" }],
      revenues: [],
      pensions: [],
    });
    useUiStore.setState({ toast: null });
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("montre chaque cheval relié avec son lien, le propriétaire noté sur le cheval compris", async () => {
    await monter("Margot");
    expect(lignes()).toEqual([["Tornade", "Propriétaire"]]);
    await monter("Claire");
    expect(lignes()).toEqual([["Sirius", "Demi-pension"]]);
    expect(boite.querySelector<HTMLAnchorElement>('a[aria-label="Ouvrir le ticket de Sirius"]')?.getAttribute("href")).toBe("/ticket?id=h2");
    expect(boite.querySelector('a[aria-label="Ouvrir le ticket de Sirius"] .face')).not.toBeNull();
  });

  it("toucher un autre lien le change, avec Annuler", async () => {
    await monter("Claire");
    await clic(bouton(boite.querySelector('[aria-label="Lien avec Sirius"]')!, /Cavali/));
    expect(lignes()).toEqual([["Sirius", "Cavalier"]]);
    expect(useUiStore.getState().toast?.html).toBe("Claire monte <strong>Sirius</strong>.");
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(lignes()).toEqual([["Sirius", "Demi-pension"]]);
  });

  it("devenir propriétaire se confirme, puis écrit le propriétaire du cheval", async () => {
    await monter("Claire");
    await clic(bouton(boite.querySelector('[aria-label="Lien avec Sirius"]')!, /Propriétaire/));
    expect(owner("h2")).toBeUndefined();
    expect(boite.querySelector(".pp-conf")?.textContent).toContain("Claire en sera propriétaire à partir d’aujourd’hui.");
    await clic(bouton(boite, /Oui, à Claire/));
    expect(owner("h2")).toBe("Claire");
    expect(lignes()).toEqual([["Sirius", "Propriétaire"]]);
    expect(useUiStore.getState().toast?.html).toMatch(/^<strong>Sirius<\/strong>\s:\sClaire en est propriétaire\.$/);
  });

  it("la croix délie un propriétaire après confirmation, avec Annuler", async () => {
    await monter("Margot");
    await clic(bouton(boite, /Délier Tornade/));
    expect(owner("h1")).toBe("Margot");
    expect(boite.querySelector(".pp-conf")?.textContent).toContain("Margot n’en sera plus propriétaire à partir d’aujourd’hui. Les mois déjà comptés restent à son nom.");
    await clic(bouton(boite.querySelector(".pp-conf")!, /^Oui$/));
    expect(lignes()).toEqual([]);
    expect(owner("h1")).toBeUndefined();
    expect(useUiStore.getState().toast?.html).toBe("Le lien entre <strong>Tornade</strong> et Margot est retiré.");
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(owner("h1")).toBe("Margot");
    expect(lignes()).toEqual([["Tornade", "Propriétaire"]]);
  });

  it("Relier un cheval propose les chevaux présents et pas déjà reliés, en cavalier par défaut", async () => {
    await monter("Claire");
    await clic(bouton(boite, /Relier un cheval/));
    const f = feuille()!;
    expect([...f.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Bijou", "Tornade"]);
    expect(f.querySelector('[aria-label="Lien"] [aria-checked="true"]')?.textContent).toBe("Cavalier");
    await clic(bouton(f, /^Relier$/));
    expect(feuille()).toBeNull();
    expect(lignes()).toEqual([["Bijou", "Cavalier"], ["Sirius", "Demi-pension"]]);
    expect(st().horseLinks).toContainEqual({ id: "p-claire|h3", personId: "p-claire", horseId: "h3", role: "cavalier" });
  });

  it("prendre un cheval à son propriétaire se confirme dans la feuille", async () => {
    await monter("Claire");
    await clic(bouton(boite, /Relier un cheval/));
    const f = feuille()!;
    const select = f.querySelector("select")!;
    await act(async () => {
      select.value = "h1";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await clic(bouton(f.querySelector('[aria-label="Lien"]')!, /Propriétaire/));
    await clic(bouton(f, /^Relier$/));
    expect(owner("h1")).toBe("Margot");
    expect(f.querySelector(".pp-conf")?.textContent).toContain("Margot en est propriétaire aujourd’hui ; ce ne sera plus le cas.");
    await clic(bouton(f, /Oui, à Claire/));
    expect(owner("h1")).toBe("Claire");
    expect(feuille()).toBeNull();
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(owner("h1")).toBe("Margot");
  });

  it("un client qui n'existe que par son nom est créé au premier geste", async () => {
    useDataStore.setState({ horses: [horse({ ownerName: "Paul Martin" }), horse({ id: "h2", name: "Sirius" })] });
    await monter("Paul Martin");
    expect(lignes()).toEqual([["Tornade", "Propriétaire"]]);
    await clic(bouton(boite.querySelector('[aria-label="Lien avec Tornade"]')!, /Cavalier/));
    await clic(bouton(boite.querySelector(".pp-conf")!, /^Oui$/));
    const p = st().people?.find((x) => x.name === "Paul Martin");
    expect(p).toBeDefined();
    expect(st().horseLinks).toContainEqual({ id: `${p!.id}|h1`, personId: p!.id, horseId: "h1", role: "cavalier" });
    expect(owner("h1")).toBeUndefined();
  });

  it("les flèches du clavier déplacent le choix sans écrire le propriétaire ; Annuler le remet", async () => {
    await monter("Claire");
    const seg = boite.querySelector<HTMLElement>('[aria-label="Lien avec Sirius"]')!;
    const fleche = (key: string) => act(async () => void seg.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
    // Demi-pension, flèche à gauche : Propriétaire est choisi, rien n'est écrit.
    await fleche("ArrowLeft");
    expect(owner("h2")).toBeUndefined();
    expect(lignes()).toEqual([["Sirius", "Propriétaire"]]);
    expect(boite.querySelector(".pp-conf")).not.toBeNull();
    // Revenir sur Demi-pension : plus rien à confirmer.
    await fleche("ArrowRight");
    expect(boite.querySelector(".pp-conf")).toBeNull();
    expect(st().horseLinks).toContainEqual({ id: "p-claire|h2", personId: "p-claire", horseId: "h2", role: "demi-pension" });
    await fleche("ArrowLeft");
    await clic(bouton(boite.querySelector(".pp-conf")!, /Annuler/));
    expect(lignes()).toEqual([["Sirius", "Demi-pension"]]);
    expect(owner("h2")).toBeUndefined();
  });

  it("quitter le rôle de propriétaire se confirme ; reçu le jour même, le passé ne bouge pas", async () => {
    useDataStore.setState({ revenues: [{ id: "rev-pension-h3-2026-10", stableId: "s", horseId: "h3", categoryId: "cat", amount: 300, date: "2026-10-01", source: "recurring" }] });
    await monter("Margot");
    await clic(bouton(boite, /Relier un cheval/));
    const f = feuille()!;
    await clic(bouton(f.querySelector('[aria-label="Lien"]')!, /Propriétaire/));
    await clic(bouton(f, /^Relier$/));
    expect(owner("h3")).toBe("Margot");
    await clic(bouton(boite.querySelector('[aria-label="Lien avec Bijou"]')!, /Demi-pension/));
    expect(owner("h3")).toBe("Margot");
    expect(boite.querySelector(".pp-conf")?.textContent).toContain("Margot n’en sera plus propriétaire : le changement d’aujourd’hui est défait, les mois passés ne bougent pas.");
    await clic(bouton(boite.querySelector(".pp-conf")!, /^Oui$/));
    expect(owner("h3")).toBeUndefined();
    expect(st().revenues.map((r) => [r.id, r.amount, r.payer])).toEqual([["rev-pension-h3-2026-10", 300, undefined]]);
  });

  it("sans cheval libre : la phrase du Clos", async () => {
    useDataStore.setState({ horses: [horse({ isArchived: true })] });
    await monter("Claire");
    expect(boite.textContent).toContain("Ajoute d’abord tes chevaux dans Mon écurie, Chevaux.");
    expect(bouton(boite, /Relier un cheval/)).toBeUndefined();
  });
});
