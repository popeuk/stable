// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/equipe",
}));

vi.mock("@/components/ui/client-gate", () => ({ ClientGate: ({ children }: { children: unknown }) => children }));

let prenomDuCompte = "Vérane";
vi.mock("@/lib/account/session", async (orig) => {
  const vrai = await orig<typeof import("@/lib/account/session")>();
  return {
    ...vrai,
    getSession: () => ({
      kind: "compte",
      userId: 7,
      email: "v@exemple.test",
      prenom: prenomDuCompte,
      token: "t",
      dataKey: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
      at: "",
      espace: { id: 1, nom: "Écurie de Samuel", gerant: "Samuel", dataKey: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" },
    }),
  };
});

import Page from "@/app/(app)/equipe/page";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import type { TeamTask } from "@/lib/domain/types";

const LISTE = "l-afaire";
const tache = (p: Partial<TeamTask>): TeamTask => ({ id: "t1", title: "Tâche", listId: LISTE, labels: [], forWho: [], checklist: [], comments: [], sort: 1, ...p }) as TeamTask;
const net = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ").replace(/\s+/g, " ").trim();

let racine: Root;
let boite: HTMLDivElement;
const monter = () => act(async () => racine.render(createElement(Page)));
const taches = () => useDataStore.getState().tasks ?? [];
const cartes = () => [...boite.querySelectorAll<HTMLElement>("button.jr-t")];
const saisir = (champ: HTMLInputElement, v: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(champ, v);
    champ.dispatchEvent(new Event("input", { bubbles: true }));
  });

function preparer(gerant: string, tasks: TeamTask[] = []) {
  useSettingsStore.setState({ gerant });
  useDataStore.setState({ taskLists: [{ id: LISTE, title: "À faire" }], tasks, team: [] });
}

describe("Équipe : chaque appareil signe de son prénom (I-007)", () => {
  beforeEach(() => {
    prenomDuCompte = "Vérane";
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("l'ajout rapide d'un membre signe de son prénom, pas de celui de la gérante", async () => {
    preparer("Samuel");
    await monter();
    await saisir(boite.querySelector<HTMLInputElement>('input[aria-label^="Ajouter une tâche dans"]')!, "Curer les box");
    await act(async () => boite.querySelector<HTMLButtonElement>('button[aria-label^="Ajouter la tâche dans"]')!.click());
    expect(taches()).toHaveLength(1);
    expect(taches()[0].createdBy).toBe("Vérane");
    expect(net(cartes()[0].textContent)).toContain("par Vérane");
  });

  it("« Pour moi » ne garde que les tâches de Vérane, pas celles de la gérante", async () => {
    preparer("Samuel", [
      tache({ id: "a", title: "Pour la gérante", forWho: ["Samuel"], sort: 1 }),
      tache({ id: "b", title: "Pour Vérane", forWho: ["Vérane"], sort: 2 }),
    ]);
    await monter();
    expect(cartes()).toHaveLength(2);
    await act(async () => [...boite.querySelectorAll<HTMLButtonElement>("button.chip")].find((b) => net(b.textContent) === "Pour moi")!.click());
    expect(cartes().map((c) => net(c.textContent))).toEqual([expect.stringContaining("Pour Vérane")]);
  });

  it("la carte dit pour qui et par qui, chaque morceau seulement s'il existe", async () => {
    preparer("Samuel", [tache({ id: "a", title: "Ferrer", forWho: ["Samuel"], createdBy: "Vérane", sort: 1 }), tache({ id: "b", title: "Nettoyer", forWho: [], sort: 2 })]);
    await monter();
    const textes = cartes().map((c) => net(c.querySelector(".jr-par")?.textContent));
    expect(textes).toEqual(["pour Samuel · par Vérane", ""]);
  });

  it("sans prénom nulle part, l'ajout n'écrit rien et aucune carte ne dit « par »", async () => {
    prenomDuCompte = "";
    preparer("");
    await monter();
    await saisir(boite.querySelector<HTMLInputElement>('input[aria-label^="Ajouter une tâche dans"]')!, "Curer les box");
    await act(async () => boite.querySelector<HTMLButtonElement>('button[aria-label^="Ajouter la tâche dans"]')!.click());
    expect(taches()).toHaveLength(1);
    expect(taches()[0].createdBy).toBeUndefined();
    expect(cartes().every((c) => !/\bpar\b/.test(net(c.textContent)))).toBe(true);
  });

  it("un commentaire sans prénom est signé « Équipe », et un ancien commentaire sans auteur aussi", async () => {
    prenomDuCompte = "";
    preparer("", [tache({ id: "a", title: "Ferrer", comments: [{ by: "", at: "2026-11-01T10:00:00Z", text: "Ancien" }] })]);
    await monter();
    await act(async () => cartes()[0].click());
    const champ = document.querySelector<HTMLInputElement | HTMLTextAreaElement>('input[placeholder*="ommentaire"], textarea[placeholder*="ommentaire"]')!;
    expect(net(document.body.textContent)).toContain("Équipe");
    await act(async () => {
      Object.getOwnPropertyDescriptor(champ.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(champ, "Nouveau");
      champ.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => champ.closest("div")!.querySelector("button")!.click());
    expect(taches()[0].comments.map((c) => c.by)).toEqual(["", "Équipe"]);
    expect(document.querySelectorAll(".sheet .li b").length).toBeGreaterThan(0);
    expect([...document.querySelectorAll(".sheet .li b")].every((b) => net(b.textContent) === "Équipe")).toBe(true);
  });
  it("« Pour qui ? » dans la fiche : le membre, la gérante et les noms déjà posés, qu'on peut retirer", async () => {
    preparer("Samuel", [tache({ id: "a", title: "Ferrer", forWho: ["Samuel", "Lucie"] })]);
    useDataStore.setState({ team: [{ id: "m1", name: "Paul", role: "employe" } as never] });
    await monter();
    await act(async () => cartes()[0].click());
    const puces = () => [...document.querySelectorAll<HTMLButtonElement>(".sheet button.chip")].map((b) => net(b.textContent));
    for (const n of ["Vérane", "Samuel", "Paul", "Lucie"]) expect(puces()).toContain(n);
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>(".sheet button.chip")].find((b) => net(b.textContent) === "Samuel")!.click());
    expect(taches()[0].forWho).toEqual(["Lucie"]);
  });
});
