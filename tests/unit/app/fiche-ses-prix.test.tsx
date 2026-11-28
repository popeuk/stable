// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Prestation, Seance } from "@/lib/domain/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/client",
}));

import { SesPrix } from "@/components/bs/fiche-ses-prix";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { localToday } from "@/lib/utils/local-date";

const st = () => useDataStore.getState();
const presta = (p: Partial<Prestation>): Prestation => ({ id: "p-cours", label: "Cours", price: 25, active: true, ...p });
const jour = (n: number) => {
  const d = new Date(`${localToday()}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const seance = (p: Partial<Seance>): Seance => ({
  id: "s1", prestationId: "p-cours", title: "Cours", participants: [{ personId: "p-claire", name: "Claire" } as never], horseIds: [], date: jour(3), start: "10:00", end: "11:00", status: "planned", unitPrice: 25, rev: 0, ...p,
});

let racine: Root;
let boite: HTMLDivElement;
const monter = async (nom: string) => {
  qui = nom;
  const pid = () => st().people?.find((p) => p.name === nom)?.id ?? st().ensurePerson(nom, "cavalier");
  await act(async () => racine.render(createElement(SesPrix, { nom, pid })));
};
let qui = "Claire";
const champ = (label: string) => boite.querySelector<HTMLInputElement>(`input[aria-label="Prix propre de ${qui} pour ${label}"]`)!;
const ligne = (label: string) => champ(label).closest<HTMLElement>(".sp-ln")!;
const sous = (label: string) => ligne(label).querySelector("small")?.textContent?.replace(/[\u00a0\u202f]/g, " ");
const taper = async (label: string, v: string, fin: "blur" | "enter" = "blur") => {
  const el = champ(label);
  await act(async () => {
    el.focus();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    if (fin === "enter") el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    else el.blur();
  });
};
const propre = (pid = "p-claire", pr = "p-cours") => st().prixClients?.find((x) => x.personId === pid && x.prestationId === pr)?.price;

describe("Fiche client : ses prix (28 novembre 2026)", () => {
  beforeEach(() => {
    st().startEmpty();
    useDataStore.setState({
      prestations: [presta({}), presta({ id: "p-carriere", label: "Carrière", price: 0 }), presta({ id: "p-vieux", label: "Ancien cours", active: false })],
      people: [{ id: "p-claire", name: "Claire", role: "cavalier", active: true }],
      prixClients: [],
      seances: [],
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

  it("liste une ligne par prestation active, avec son prix habituel", async () => {
    await monter("Claire");
    expect([...boite.querySelectorAll(".sp-t b")].map((b) => b.textContent)).toEqual(["Cours", "Carrière"]);
    expect(sous("Cours")).toBe("prix habituel");
    expect(champ("Cours").placeholder).toBe("25");
    expect(champ("Carrière").placeholder).toBe("");
    expect(boite.querySelector(".cl-auto")?.textContent).toBe("Laisse vide pour le prix habituel. Un prix propre compte dans tous ses cours, même collectifs.");
  });

  it("« 22,5 » puis la sortie du champ pose le prix propre, la ligne passe en rose, avec Annuler", async () => {
    await monter("Claire");
    await taper("Cours", "22,5");
    expect(propre()).toBe(22.5);
    expect(sous("Cours")).toBe("prix propre · habituel 25 €");
    expect(ligne("Cours").classList.contains("propre")).toBe(true);
    expect(useUiStore.getState().toast?.html).toContain("22,50");
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(propre()).toBeUndefined();
    expect(champ("Cours").value).toBe("");
    expect(ligne("Cours").classList.contains("propre")).toBe(false);
  });

  it("Entrée enregistre aussi, et un prix non fixé se dit « non fixé »", async () => {
    await monter("Claire");
    await taper("Carrière", "10", "enter");
    expect(propre("p-claire", "p-carriere")).toBe(10);
    expect(sous("Carrière")).toBe("prix propre · habituel non fixé");
  });

  it("un champ vidé retire le prix propre", async () => {
    useDataStore.setState({ prixClients: [{ id: "p-claire|p-cours", personId: "p-claire", prestationId: "p-cours", price: 20 }] });
    await monter("Claire");
    expect(champ("Cours").value).toBe("20");
    await taper("Cours", "");
    expect(propre()).toBeUndefined();
    expect(sous("Cours")).toBe("prix habituel");
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(propre()).toBe(20);
    expect(champ("Cours").value).toBe("20");
  });

  it("0 est accepté : la séance est offerte", async () => {
    await monter("Claire");
    await taper("Cours", "0");
    expect(propre()).toBe(0);
    expect(sous("Cours")).toBe("prix propre · offert · habituel 25 €");
    expect(champ("Cours").value).toBe("0");
  });

  it("une valeur illisible remet l'ancienne valeur sans rien écrire ni dire", async () => {
    useDataStore.setState({ prixClients: [{ id: "p-claire|p-cours", personId: "p-claire", prestationId: "p-cours", price: 20 }] });
    await monter("Claire");
    await taper("Cours", "abc");
    expect(champ("Cours").value).toBe("20");
    expect(propre()).toBe(20);
    expect(useUiStore.getState().toast).toBeNull();
  });

  it("le signe moins est avalé à la frappe : « -5 » pose 5", async () => {
    await monter("Claire");
    await taper("Cours", "-5");
    expect(propre()).toBe(5);
  });

  it("deux saisies de suite, Annuler rend la précédente", async () => {
    await monter("Claire");
    await taper("Cours", "20");
    await taper("Cours", "18");
    expect(propre()).toBe(18);
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(propre()).toBe(20);
    expect(champ("Cours").value).toBe("20");
  });

  it("une saisie inchangée n'écrit rien et n'affiche rien", async () => {
    useDataStore.setState({ prixClients: [{ id: "p-claire|p-cours", personId: "p-claire", prestationId: "p-cours", price: 20 }] });
    await monter("Claire");
    await taper("Cours", "20,00");
    expect(useUiStore.getState().toast).toBeNull();
    expect(propre()).toBe(20);
    await taper("Carrière", "");
    expect(useUiStore.getState().toast).toBeNull();
    expect(st().prixClients).toHaveLength(1);
  });

  it("un client sans fiche en reçoit une au premier prix", async () => {
    await monter("Nouvelle");
    await taper("Cours", "18");
    const id = st().people?.find((p) => p.name === "Nouvelle")?.id;
    expect(id).toBeTruthy();
    expect(propre(id!)).toBe(18);
  });

  it("une séance à venir prend le nouveau prix, une séance validée garde l'ancien", async () => {
    useDataStore.setState({
      seances: [seance({ id: "avenir" }), seance({ id: "validee", date: jour(-5), status: "done" as never, participants: [{ personId: "p-claire", name: "Claire", unitPrice: 25 } as never] })],
    });
    await monter("Claire");
    await taper("Cours", "22,5");
    const prix = (id: string) => st().seances!.find((s) => s.id === id)!.participants[0].unitPrice;
    expect(prix("avenir")).toBe(22.5);
    expect(prix("validee")).toBe(25);
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(prix("avenir")).toBeUndefined();
    expect(prix("validee")).toBe(25);
  });
});
