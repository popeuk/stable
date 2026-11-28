// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// Téléphone par défaut : l'écran large ne répond pas. `large` simule l'iPad en paysage.
let large = false;
window.matchMedia = ((q: string) => ({ matches: large, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/equipe",
}));
vi.mock("@/components/ui/client-gate", () => ({ ClientGate: ({ children }: { children: unknown }) => children }));
vi.mock("@/lib/account/session", async (orig) => {
  const vrai = await orig<typeof import("@/lib/account/session")>();
  return { ...vrai, getSession: () => null };
});

import Page from "@/app/(app)/equipe/page";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { TeamTask } from "@/lib/domain/types";

const tache = (p: Partial<TeamTask> = {}): TeamTask => ({ id: "t1", title: "Ferrer", listId: "l-afaire", labels: [], forWho: [], checklist: [], comments: [], sort: 1, ...p }) as TeamTask;
const net = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ").replace(/\s+/g, " ").trim();

let racine: Root;
let boite: HTMLDivElement;
let sousLeDoigt: Element | null = null;
const taches = () => useDataStore.getState().tasks ?? [];
const carte = () => boite.querySelector<HTMLButtonElement>("button.jr-t")!;
const colonne = (id: string) => boite.querySelector<HTMLElement>(`[data-col="${id}"]`)!;
const ficheOuverte = () => !!document.querySelector(".sheet");

function pointeur(cible: EventTarget, type: string, x: number, y: number) {
  cible.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 1, isPrimary: true, clientX: x, clientY: y }));
}
const bas = (x = 50, y = 50) => act(async () => pointeur(carte(), "pointerdown", x, y));
const bouge = (x: number, y: number) => act(async () => pointeur(carte(), "pointermove", x, y));
const haut = (x: number, y: number) => act(async () => pointeur(carte(), "pointerup", x, y));
const attendre = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
const clic = () => act(async () => carte().click());

describe("Équipe : glisser une tâche au doigt (I-043)", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    sousLeDoigt = null;
    document.elementFromPoint = () => sousLeDoigt;
    useSettingsStore.setState({ gerant: "Samuel" });
    useUiStore.setState({ toast: null } as never);
    useDataStore.setState({
      taskLists: [
        { id: "l-afaire", title: "À faire" },
        { id: "l-encours", title: "En cours" },
        { id: "l-fait", title: "Fait", isDone: true },
      ],
      tasks: [tache()],
      team: [],
      sharedExpenses: [],
    });
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
    await act(async () => racine.render(createElement(Page)));
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("au téléphone, le texte d'aide parle de l'appui long", () => {
    expect(net(boite.textContent)).toContain("Appuie longuement sur une tâche pour la glisser d’une colonne à l’autre.");
  });

  it("appui long, glisser au-dessus de « En cours », lâcher : la tâche y passe, avec « Annuler »", async () => {
    await bas();
    await attendre(350);
    expect(document.querySelector(".jr-t.doigt")).toBeTruthy();
    sousLeDoigt = colonne("l-encours").querySelector("h3");
    await bouge(300, 60);
    expect(colonne("l-encours").classList.contains("over")).toBe(true);
    await haut(300, 60);
    await clic();
    expect(taches()[0].listId).toBe("l-encours");
    expect(net(useUiStore.getState().toast?.html)).toContain("En cours");
    expect(useUiStore.getState().toast?.undo).toBeTypeOf("function");
    expect(ficheOuverte()).toBe(false);
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(taches()[0].listId).toBe("l-afaire");
  });

  it("lâcher dans sa propre colonne ne change rien et n'ouvre pas la fiche", async () => {
    await bas();
    await attendre(350);
    sousLeDoigt = colonne("l-afaire");
    await bouge(60, 80);
    await haut(60, 80);
    await clic();
    expect(taches()[0].listId).toBe("l-afaire");
    expect(useUiStore.getState().toast).toBeFalsy();
    expect(ficheOuverte()).toBe(false);
  });

  it("lâcher hors de toute colonne ne change rien", async () => {
    await bas();
    await attendre(350);
    sousLeDoigt = document.body;
    await bouge(60, 600);
    await haut(60, 600);
    await clic();
    expect(taches()[0].listId).toBe("l-afaire");
    expect(ficheOuverte()).toBe(false);
  });

  it("bouger de 20 px avant 350 ms, c'est défiler : rien ne bouge", async () => {
    await bas();
    sousLeDoigt = colonne("l-encours");
    await bouge(70, 50);
    await attendre(400);
    expect(document.querySelector(".jr-t.doigt")).toBeNull();
    await bouge(300, 60);
    await haut(300, 60);
    expect(taches()[0].listId).toBe("l-afaire");
    expect(colonne("l-encours").classList.contains("over")).toBe(false);
  });

  it("un toucher bref ouvre la fiche", async () => {
    await bas();
    await attendre(100);
    await haut(50, 50);
    await clic();
    expect(ficheOuverte()).toBe(true);
  });

  it("lâcher en « Fait » une tâche qui a un coût le met dans les frais", async () => {
    useDataStore.setState({ tasks: [tache({ cost: 40 })] });
    await bas();
    await attendre(350);
    sousLeDoigt = colonne("l-fait");
    await bouge(500, 60);
    await haut(500, 60);
    expect(taches()[0].listId).toBe("l-fait");
    expect(useDataStore.getState().sharedExpenses ?? []).toHaveLength(1);
    expect(net(useUiStore.getState().toast?.html)).toContain("frais");
  });

  it("une interruption (pointercancel) annule le glisser", async () => {
    await bas();
    await attendre(350);
    sousLeDoigt = colonne("l-encours");
    await bouge(300, 60);
    await act(async () => pointeur(carte(), "pointercancel", 300, 60));
    expect(document.querySelector(".jr-t.doigt")).toBeNull();
    expect(taches()[0].listId).toBe("l-afaire");
  });

  it("doigt maintenu au bord droit : le tableau s'arrête au bout, la colonne reste « Fait »", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "requestAnimationFrame", "cancelAnimationFrame"] });
    const plateau = boite.querySelector<HTMLElement>(".jr-board")!;
    let sl = 0;
    let plusLoin = 0;
    Object.defineProperty(plateau, "scrollWidth", { configurable: true, get: () => 800 });
    Object.defineProperty(plateau, "clientWidth", { configurable: true, get: () => 375 });
    Object.defineProperty(plateau, "scrollLeft", {
      configurable: true,
      get: () => sl,
      set: (v: number) => {
        sl = v;
        plusLoin = Math.max(plusLoin, v);
      },
    });
    plateau.getBoundingClientRect = () => ({ left: 0, right: 375, top: 0, bottom: 500, width: 375, height: 500, x: 0, y: 0, toJSON() {} }) as DOMRect;
    await bas(50, 50);
    await attendre(350);
    sousLeDoigt = colonne("l-fait");
    await bouge(370, 60);
    await attendre(16 * 200);
    expect(sl).toBe(425);
    expect(plusLoin).toBeLessThanOrEqual(425);
    expect(colonne("l-fait").classList.contains("over")).toBe(true);
    await haut(370, 60);
    expect(taches()[0].listId).toBe("l-fait");
  });

  it("doigt tout au bord droit, à droite de la dernière colonne : la colonne la plus proche, « Fait », est prise", async () => {
    const rect = (left: number, right: number, top = 0, bottom = 500) => () => ({ left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON() {} }) as DOMRect;
    boite.querySelector<HTMLElement>(".jr-board")!.getBoundingClientRect = rect(0, 375);
    colonne("l-afaire").getBoundingClientRect = rect(-500, -250);
    colonne("l-encours").getBoundingClientRect = rect(-240, 100);
    colonne("l-fait").getBoundingClientRect = rect(110, 360);
    await bas(50, 50);
    await attendre(350);
    sousLeDoigt = boite.querySelector(".jr-board");
    await bouge(370, 60);
    expect(colonne("l-fait").classList.contains("over")).toBe(true);
    // Hors du tableau (en dessous), aucune colonne.
    await bouge(370, 700);
    expect(boite.querySelector(".jr-col.over")).toBeNull();
    await bouge(370, 60);
    await haut(370, 60);
    expect(taches()[0].listId).toBe("l-fait");
  });

  it("la carte suivie est une copie hors du tableau, l'originale reste à sa place en fantôme", async () => {
    await bas();
    await attendre(350);
    expect(carte().classList.contains("drag")).toBe(true);
    const copie = document.querySelector<HTMLElement>(".jr-t.doigt")!;
    expect(copie).toBeTruthy();
    expect(boite.contains(copie)).toBe(false);
    expect(copie.style.position).toBe("fixed");
    expect(net(copie.textContent)).toContain("Ferrer");
    await haut(50, 50);
    expect(document.querySelector(".jr-t.doigt")).toBeNull();
  });

  it("la souris ne déclenche pas le glisser au doigt", async () => {
    await act(async () => carte().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse", pointerId: 2, clientX: 50, clientY: 50 })));
    await attendre(400);
    expect(document.querySelector(".jr-t.doigt")).toBeNull();
  });
});

describe("Équipe : sur grand écran tactile (iPad en paysage)", () => {
  beforeEach(async () => {
    large = true;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    sousLeDoigt = null;
    document.elementFromPoint = () => sousLeDoigt;
    useSettingsStore.setState({ gerant: "Samuel" });
    useUiStore.setState({ toast: null } as never);
    useDataStore.setState({
      taskLists: [
        { id: "l-afaire", title: "À faire" },
        { id: "l-encours", title: "En cours" },
      ],
      tasks: [tache()],
      team: [],
      sharedExpenses: [],
    });
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
    await act(async () => racine.render(createElement(Page)));
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
    document.body.innerHTML = "";
    vi.useRealTimers();
    large = false;
  });

  it("le texte d'aide parle de la souris et du doigt ; la carte reste glissable à la souris", () => {
    expect(net(boite.textContent)).toContain("Glisse une tâche d’une colonne à l’autre (au doigt : appui long).");
    expect(carte().getAttribute("draggable")).toBe("true");
  });

  it("appui long au doigt, glisser, lâcher : la tâche change de colonne", async () => {
    await bas();
    await attendre(350);
    expect(document.querySelector(".jr-t.doigt")).toBeTruthy();
    sousLeDoigt = colonne("l-encours").querySelector("h3");
    await bouge(300, 60);
    await haut(300, 60);
    expect(taches()[0].listId).toBe("l-encours");
  });
});
