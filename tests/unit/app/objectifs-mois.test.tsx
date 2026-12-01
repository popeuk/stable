// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Horse, Objectif, Participant, Seance } from "@/lib/domain/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/argent",
}));

import { ObjectifsMois } from "@/components/da/objectifs-mois";
import { eur } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { usePeriodStore } from "@/stores/period-store";
import { useUiStore } from "@/stores/ui-store";
import { monthBreakdown } from "@/lib/domain/ticket";

const TODAY = "2026-11-28";
const st = () => useDataStore.getState();
/** Les textes de l'app passent par la typo française : apostrophes courbes, espaces insécables. */
const net = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ").replace(/’/g, "'").replace(/\s+/g, " ").trim();
const horse = (p: Partial<Horse>): Horse => ({ id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false, ...p });
const part = (personId: string, p: Partial<Participant> = {}): Participant => ({ personId, ...p }) as Participant;
const seance = (p: Partial<Seance>): Seance => ({ id: "s1", prestationId: "pr-cours", title: "Cours", participants: [], horseIds: [], date: "2026-11-10", start: "10:00", end: "11:00", status: "done", unitPrice: 30, rev: 1, ...p }) as Seance;
const obj = (p: Partial<Objectif>): Objectif => ({ id: "o1", mois: "2026-11", kind: "vente", sort: 1, ...p });

let racine: Root;
let boite: HTMLDivElement;
const monter = async () => act(async () => racine.render(createElement(ObjectifsMois)));
const carte = () => boite.querySelector<HTMLElement>("#objectifs")!;
const texte = () => net(carte().textContent);
const bouton = (root: ParentNode, re: RegExp) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => re.test(net(b.textContent)) || re.test(net(b.getAttribute("aria-label"))))!;
const clic = (b: HTMLElement) => act(async () => b.click());
const feuille = () => document.querySelector<HTMLElement>('.sheet[role="dialog"]');
const taper = (el: HTMLInputElement | HTMLSelectElement, v: string) =>
  act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
const touche = (el: HTMLElement, key: string) => act(async () => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
const lignesVente = () => [...carte().querySelectorAll<HTMLElement>(".da-obj-vente")];
const objectifs = () => st().objectifs ?? [];

describe("Suivi : les objectifs du mois (28 novembre 2026)", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  });
  afterAll(() => vi.useRealTimers());
  beforeEach(() => {
    st().startEmpty();
    useDataStore.setState({
      horses: [horse({})],
      prestations: [
        { id: "pr-cours", label: "Cours particulier", price: 35, active: true },
        { id: "pr-balade", label: "Balade", price: 25.5, active: true },
        { id: "pr-vieux", label: "Stage d'été", price: 80, active: false },
      ],
      revenues: [{ id: "r1", stableId: "s", horseId: "h1", amount: 420, date: "2026-11-05", source: "manual" } as never],
      seances: [],
      objectifs: [],
    });
    useSettingsStore.setState({ objectiveCa: 0, objective: 0 });
    usePeriodStore.setState({ active: { year: 2026, month: 11 }, preset: "month" });
    useUiStore.setState({ toast: null });
    boite = document.createElement("div");
    boite.className = "carnet";
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
    document.querySelectorAll(".carnet-portal").forEach((n) => n.remove());
  });

  it("le bloc du chiffre : le réalisé du mois (monthBreakdown), sans cible « réalisés ce mois-ci », sans barre", async () => {
    await monter();
    const fait = monthBreakdown(st() as never, { year: 2026, month: 11 }).revenue;
    expect(fait).toBeGreaterThan(0);
    const ca = carte().querySelector(".da-obj-ca")!;
    expect(net(ca.querySelector(".da-obj-fig b")?.textContent)).toBe(net(eur(fait)));
    expect(net(ca.querySelector(".da-obj-fig small")?.textContent)).toBe("réalisés ce mois-ci");
    expect(ca.querySelector(".da-obj-barre")).toBeNull();
    expect(net(ca.textContent)).toContain("La barre avance à chaque prestation validée.");
    expect(bouton(ca, /^Fixer l'objectif du mois$/)).toBeTruthy();
  });

  it("le réglage de départ sert de cible ; « sur {cible} visés », barre plafonnée à 100 %", async () => {
    useSettingsStore.setState({ objectiveCa: 300 });
    await monter();
    const ca = carte().querySelector(".da-obj-ca")!;
    expect(net(ca.querySelector(".da-obj-fig small")?.textContent)).toBe("sur 300 € visés");
    expect(ca.querySelector<HTMLElement>(".da-obj-barre i")!.style.width).toBe("100%");
    expect(bouton(ca, /^Modifier$/)).toBeTruthy();
  });

  it("le réglage de départ ne sert pas de cible à un mois passé", async () => {
    useSettingsStore.setState({ objectiveCa: 300 });
    usePeriodStore.setState({ active: { year: 2026, month: 10 }, preset: "month" });
    await monter();
    const ca = carte().querySelector(".da-obj-ca")!;
    expect(net(ca.querySelector(".da-obj-fig small")?.textContent)).toBe("réalisés en octobre");
    expect(ca.querySelector(".da-obj-barre")).toBeNull();
    expect(bouton(ca, /^Fixer l'objectif du mois$/)).toBeTruthy();
  });

  it("fixer le chiffre n'écrit que ce mois ; Échap annule ; un texte faux ne fait rien ; vide dit « pas de chiffre », même avec un départ ; le focus revient", async () => {
    useSettingsStore.setState({ objectiveCa: 300 });
    await monter();
    await clic(bouton(carte(), /^Modifier$/));
    const champ = carte().querySelector<HTMLInputElement>('input[aria-label="Chiffre d’affaires visé"]')!;
    expect(champ.placeholder).toBe("ex. 3500");
    expect(champ.value).toBe("300");
    await taper(champ, "3 500");
    await clic(bouton(carte(), /^Enregistrer$/));
    expect(document.activeElement).toBe(bouton(carte(), /^Modifier$/));
    expect(objectifs()).toEqual([expect.objectContaining({ mois: "2026-11", kind: "ca", cible: 3500 })]);
    expect(net(carte().querySelector(".da-obj-fig small")?.textContent)).toBe("sur 3 500 € visés");
    expect(carte().querySelector<HTMLElement>(".da-obj-barre i")!.style.width).toBe("12%");

    await clic(bouton(carte(), /^Modifier$/));
    const c2 = carte().querySelector<HTMLInputElement>(".da-obj-montant")!;
    expect(c2.value).toBe("3500");
    await taper(c2, "9000");
    await touche(c2, "Escape");
    expect(objectifs()[0].cible).toBe(3500);
    expect(document.activeElement).toBe(bouton(carte(), /^Modifier$/));

    // Illisible ou négatif : rien n'est écrit, le champ reste ouvert.
    await clic(bouton(carte(), /^Modifier$/));
    const cx = carte().querySelector<HTMLInputElement>(".da-obj-montant")!;
    for (const faux of ["abc", "-200", "12,5,3x"]) {
      await taper(cx, faux);
      await touche(cx, "Enter");
      expect(objectifs()[0].cible).toBe(3500);
      expect(carte().querySelector(".da-obj-montant")).toBe(cx);
    }
    await touche(cx, "Escape");

    await clic(bouton(carte(), /^Modifier$/));
    const c3 = carte().querySelector<HTMLInputElement>(".da-obj-montant")!;
    await taper(c3, "");
    await touche(c3, "Enter");
    expect(objectifs()).toEqual([{ id: expect.any(String), mois: "2026-11", kind: "ca", sort: 0 }]);
    expect(net(carte().querySelector(".da-obj-fig small")?.textContent)).toBe("réalisés ce mois-ci");
    expect(carte().querySelector(".da-obj-barre")).toBeNull();
    expect(document.activeElement).toBe(bouton(carte(), /^Fixer l'objectif du mois$/));
  });

  it("les ventes : compteur, « {done} sur [−] {cible} [+] », reste et déjà prévues, atteint et de plus", async () => {
    useDataStore.setState({
      seances: [
        seance({ id: "a", participants: [part("p1"), part("p2"), part("p3", { present: false })] }),
        seance({ id: "b", status: "planned", date: "2026-11-30", participants: [part("p1"), part("p2"), part("p4")] }),
        seance({ id: "c", prestationId: "pr-balade", participants: [part("p1"), part("p2"), part("p5")] }),
      ],
      objectifs: [obj({ id: "v1", prestationId: "pr-cours", cible: 10 }), obj({ id: "v2", prestationId: "pr-balade", cible: 2, sort: 2 })],
    });
    await monter();
    expect(texte()).toContain("1 sur 2 atteint");
    const [cours, balade] = lignesVente();
    expect(net(cours.querySelector(".da-obj-l b")?.textContent)).toBe("Cours particulier");
    expect(net(cours.querySelector(".da-obj-n")?.textContent)).toBe("2 sur−10+");
    expect(net(cours.querySelector(".da-obj-s span")?.textContent)).toBe("encore 8 · 3 déjà prévues dans le planning");
    expect(cours.querySelector<HTMLElement>(".da-obj-vbarre i")!.style.width).toBe("20%");
    expect(net(balade.querySelector(".da-obj-s span")?.textContent)).toBe("atteint, 1 de plus");

    await clic(bouton(cours, /^Viser un de plus$/));
    expect(objectifs().find((o) => o.id === "v1")?.cible).toBe(11);
    await clic(bouton(lignesVente()[0], /^Viser un de moins$/));
    expect(objectifs().find((o) => o.id === "v1")?.cible).toBe(10);
  });

  it("le moins ne descend pas sous 1", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "v1", prestationId: "pr-cours", cible: 1 })] });
    await monter();
    const moins = bouton(lignesVente()[0], /^Viser un de moins$/);
    expect(moins.disabled).toBe(true);
    await clic(moins);
    expect(objectifs()[0].cible).toBe(1);
    expect(net(lignesVente()[0].querySelector(".da-obj-s span")?.textContent)).toBe("encore 1");
  });

  it("une prestation archivée ou supprimée : « Prestation retirée », comptée dans le total", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "v1", prestationId: "pr-vieux", cible: 3 }), obj({ id: "v2", prestationId: "pr-disparue", cible: 4, sort: 2 })] });
    await monter();
    expect(lignesVente().map((l) => net(l.querySelector(".da-obj-l b")?.textContent))).toEqual(["Prestation retirée", "Prestation retirée"]);
    expect(texte()).toContain("0 sur 2 atteint");
  });

  it("retirer une vente par la croix : message avec « Annuler » qui la remet", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "v1", prestationId: "pr-cours", cible: 10 })] });
    await monter();
    await clic(bouton(lignesVente()[0], /^Retirer l'objectif Cours particulier$/));
    expect(objectifs()).toEqual([]);
    expect(texte()).toContain("Pas encore de sous-objectif pour ce mois. Tu peux en ajouter un plus bas : un nombre de cours ou de pensions, par exemple.");
    const toast = useUiStore.getState().toast!;
    expect(net(toast.html)).toContain("Cours particulier");
    await act(async () => toast.undo!());
    expect(objectifs()).toEqual([expect.objectContaining({ id: "v1", cible: 10 })]);
  });

  it("retirer une vente retire aussi son doublon caché (deux appareils), et « Annuler » les remet toutes", async () => {
    useDataStore.setState({
      objectifs: [obj({ id: "v1", prestationId: "pr-cours", cible: 10 }), obj({ id: "v2", prestationId: "pr-cours", cible: 4, sort: 2 }), obj({ id: "v3", prestationId: "pr-balade", cible: 5, sort: 3 })],
    });
    await monter();
    expect(lignesVente()).toHaveLength(2);
    await clic(bouton(lignesVente()[0], /^Retirer l'objectif Cours particulier$/));
    expect(objectifs().map((o) => o.id)).toEqual(["v3"]);
    expect(lignesVente().map((l) => net(l.querySelector(".da-obj-l b")?.textContent))).toEqual(["Balade"]);
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(objectifs().map((o) => o.id).sort()).toEqual(["v1", "v2", "v3"]);
    expect(lignesVente().map((l) => net(l.querySelector(".da-obj-l b")?.textContent))).toEqual(["Cours particulier", "Balade"]);
  });

  it("« Annuler » ne remet pas une vente si la prestation en a déjà repris une ce mois-ci, et le dit", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
    useDataStore.setState({ objectifs: [obj({ id: "v1", prestationId: "pr-cours", cible: 10 })] });
    await monter();
    await clic(bouton(lignesVente()[0], /^Retirer l'objectif Cours particulier$/));
    const undo = useUiStore.getState().toast!.undo!;
    await act(async () => useDataStore.setState({ objectifs: [obj({ id: "v9", prestationId: "pr-cours", cible: 4 })] }));
    await act(async () => {
      undo();
      useUiStore.getState().dismiss();
      vi.advanceTimersByTime(1);
    });
    expect(objectifs().map((o) => o.id)).toEqual(["v9"]);
    expect(net(useUiStore.getState().toast?.html)).toBe("Cette prestation a déjà un objectif ce mois-ci : il est gardé.");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  });

  it("une vente sans cible n'est pas atteinte", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "v1", prestationId: "pr-cours" })] });
    await monter();
    expect(texte()).toContain("0 sur 1 atteint");
  });

  it("les tâches : phrase vide, « {faites} sur {total} », case à cocher, titre barré, retrait avec « Annuler »", async () => {
    await monter();
    expect(texte()).toContain("Aucune tâche importante pour ce mois.");
    await act(async () => useDataStore.setState({ objectifs: [obj({ id: "t1", kind: "tache", title: "Commander le foin" }), obj({ id: "t2", kind: "tache", title: "Réparer la clôture", sort: 2 })] }));
    expect(texte()).toContain("0 sur 2");
    const ligne = () => carte().querySelector<HTMLElement>(".da-obj-tache")!;
    await clic(bouton(ligne(), /^Fait$/));
    expect(objectifs()[0].doneAt).toBeTruthy();
    expect(ligne().classList.contains("fait")).toBe(true);
    expect(texte()).toContain("1 sur 2");
    await clic(bouton(ligne(), /^Rouvrir$/));
    expect(objectifs()[0].doneAt).toBeUndefined();

    await clic(bouton(ligne(), /^Retirer Commander le foin$/));
    expect(objectifs().map((o) => o.id)).toEqual(["t2"]);
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(objectifs().map((o) => o.id).sort()).toEqual(["t1", "t2"]);
  });

  it("« Reprendre les objectifs d'octobre (n) » : seulement sur un mois vide, si octobre a un chiffre ou des ventes ; jamais les tâches", async () => {
    useDataStore.setState({
      objectifs: [
        obj({ id: "c0", mois: "2026-10", kind: "ca", cible: 3000, sort: 0 }),
        obj({ id: "v0", mois: "2026-10", prestationId: "pr-cours", cible: 12 }),
        obj({ id: "t0", mois: "2026-10", kind: "tache", title: "Tondre", sort: 2 }),
      ],
    });
    await monter();
    const b = bouton(carte(), /^Reprendre les objectifs d'octobre \(1, et le montant visé\)$/);
    expect(b).toBeTruthy();
    await clic(b);
    expect(net(useUiStore.getState().toast?.html)).toBe("1 objectif repris d'octobre, montant visé de 3 000 € repris.");
    const nov = objectifs().filter((o) => o.mois === "2026-11");
    expect(nov.map((o) => [o.kind, o.cible])).toEqual([
      ["ca", 3000],
      ["vente", 12],
    ]);
    expect(bouton(carte(), /^Reprendre les objectifs/)).toBeUndefined();
  });

  it("le nombre ne compte que le chiffre posé et les ventes d'une prestation active ; à 0, pas de bouton ; un « pas de chiffre » ne remplit pas le mois", async () => {
    useDataStore.setState({
      objectifs: [
        obj({ id: "c0", mois: "2026-10", kind: "ca", sort: 0 }),
        obj({ id: "v0", mois: "2026-10", prestationId: "pr-cours", cible: 12 }),
        obj({ id: "v1", mois: "2026-10", prestationId: "pr-vieux", cible: 3, sort: 2 }),
        obj({ id: "c1", mois: "2026-11", kind: "ca", sort: 0 }),
      ],
    });
    await monter();
    expect(bouton(carte(), /^Reprendre les objectifs d'octobre \(1\)$/)).toBeTruthy();
    await act(async () => useDataStore.setState({ objectifs: [obj({ id: "c0", mois: "2026-10", kind: "ca", sort: 0 }), obj({ id: "v1", mois: "2026-10", prestationId: "pr-vieux", cible: 3 })] }));
    expect(bouton(carte(), /^Reprendre les objectifs/)).toBeUndefined();
  });

  it("pas de reprise si le mois a déjà un objectif, ou si le mois d'avant n'a que des tâches", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "t0", mois: "2026-10", kind: "tache", title: "Tondre" })] });
    await monter();
    expect(bouton(carte(), /^Reprendre les objectifs/)).toBeUndefined();
    await act(async () => useDataStore.setState({ objectifs: [obj({ id: "v0", mois: "2026-10", prestationId: "pr-cours", cible: 12 }), obj({ id: "t1", kind: "tache", title: "Tondre" })] }));
    expect(bouton(carte(), /^Reprendre les objectifs/)).toBeUndefined();
  });

  it("une vente seule se reprend sans parler de chiffre ; le chiffre seul se reprend à part", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "v0", mois: "2026-10", prestationId: "pr-cours", cible: 12 }), obj({ id: "v2", mois: "2026-10", prestationId: "pr-balade", cible: 4, sort: 2 })] });
    await monter();
    await clic(bouton(carte(), /^Reprendre les objectifs d'octobre \(2\)$/));
    expect(net(useUiStore.getState().toast?.html)).toBe("2 objectifs repris d'octobre.");
    await act(async () => useDataStore.setState({ objectifs: [obj({ id: "c0", mois: "2026-10", kind: "ca", cible: 3000, sort: 0 })] }));
    await clic(bouton(carte(), /^Reprendre le montant visé d'octobre$/));
    expect(net(useUiStore.getState().toast?.html)).toBe("Montant visé de 3 000 € repris d'octobre.");
  });

  it("sur un autre mois, la feuille et le message de reprise disent le mois, pas « ce mois-ci »", async () => {
    usePeriodStore.setState({ active: { year: 2026, month: 10 }, preset: "month" });
    useDataStore.setState({ objectifs: [obj({ id: "v1", mois: "2026-10", prestationId: "pr-cours", cible: 10 }), obj({ id: "v2", mois: "2026-10", prestationId: "pr-balade", cible: 3, sort: 2 })] });
    await monter();
    await clic(bouton(carte(), /^Nouvel objectif$/));
    expect(net(feuille()!.textContent)).toContain("Chaque prestation a déjà son objectif en octobre.");
  });

  it("le mois affiché est celui du Suivi : décembre a ses propres objectifs", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "v1", prestationId: "pr-cours", cible: 10 })] });
    usePeriodStore.setState({ active: { year: 2026, month: 12 } });
    await monter();
    expect(net(carte().querySelector(".bm-phrase")?.textContent)).toBe("Objectifs de décembre");
    expect(lignesVente()).toHaveLength(0);
    expect(bouton(carte(), /^Reprendre les objectifs de novembre \(1\)$/)).toBeTruthy();
  });

  it("la feuille « Nouvel objectif » : ventes d'une prestation active libre, 10 par mois de 1 à 999", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "v1", prestationId: "pr-cours", cible: 10 })] });
    await monter();
    await clic(bouton(carte(), /^Nouvel objectif$/));
    const f = feuille()!;
    expect(f.getAttribute("aria-label")).toBe("Nouvel objectif");
    expect([...f.querySelectorAll('[role="radio"]')].map((r) => net(r.textContent))).toEqual(["Prestation", "Pension", "Tâche"]);
    const sel = f.querySelector<HTMLSelectElement>("select")!;
    expect([...sel.options].map((o) => net(o.textContent))).toEqual(["Balade · 25,50 €"]);
    expect(net(f.querySelector(".stepper b")?.textContent)).toBe("10");
    await clic(bouton(f, /^Plus$/));
    expect(net(f.querySelector(".stepper b")?.textContent)).toBe("11");
    await clic(bouton(f, /^Ajouter l'objectif$/));
    expect(feuille()).toBeNull();
    expect(objectifs().find((o) => o.prestationId === "pr-balade")).toEqual(expect.objectContaining({ mois: "2026-11", kind: "vente", cible: 11 }));
  });

  it("la feuille : plus de prestation libre, le bouton est inactif", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "v1", prestationId: "pr-cours", cible: 10 }), obj({ id: "v2", prestationId: "pr-balade", cible: 3, sort: 2 })] });
    await monter();
    await clic(bouton(carte(), /^Nouvel objectif$/));
    const f = feuille()!;
    expect(net(f.textContent)).toContain("Chaque prestation a déjà son objectif ce mois-ci.");
    expect(f.querySelector("select")).toBeNull();
    expect(bouton(f, /^Ajouter l'objectif$/).disabled).toBe(true);
  });

  it("la feuille : des pensions visées, au prix de la formule ou à un autre, puis la ligne dans la liste", async () => {
    useDataStore.setState({ horses: [horse({ pension: 450, pensionType: "pension travail" })] });
    await monter();
    await clic(bouton(carte(), /^Nouvel objectif$/));
    await clic(bouton(feuille()!, /^Pension$/));
    const f = feuille()!;
    expect([...f.querySelector("select")!.options].map((o) => net(o.textContent))).toEqual(["Pension travail · 1 en cours"]);
    expect(net(f.querySelector(".stepper b")?.textContent)).toBe("2");
    expect(f.querySelector("input")!.value).toBe("450");
    expect(net(f.querySelector(".pm-direct")?.textContent)).toContain("1 de plus × 450 € = 450 €");
    await taper(f.querySelector("input")!, "");
    expect(bouton(f, /^Ajouter l'objectif$/).disabled).toBe(true);
    await taper(f.querySelector("input")!, "500");
    await clic(bouton(f, /^Plus$/));
    expect(net(f.querySelector(".pm-direct")?.textContent)).toContain("2 de plus × 500 € = 1 000 €");
    await clic(bouton(f, /^Ajouter l'objectif$/));
    expect(objectifs()).toEqual([expect.objectContaining({ kind: "vente", prestationId: "pension:Pension travail", cible: 3, prix: 500, mois: "2026-11" })]);
    const l = net(lignesVente()[0].textContent);
    expect(l).toContain("Pension travail");
    expect(l).toContain("1 en cours + 2 × 500 € = 1 450 €");
    expect(l).toContain("encore 2");
  });

  it("la feuille : une tâche importante, inactive sans titre, Entrée valide", async () => {
    await monter();
    await clic(bouton(carte(), /^Nouvel objectif$/));
    await clic(bouton(feuille()!, /^Tâche$/));
    const f = feuille()!;
    const champ = f.querySelector<HTMLInputElement>("input")!;
    expect(champ.placeholder).toBe("ex. Répondre aux avis Google");
    expect(net(champ.closest("label")?.querySelector("span")?.textContent)).toBe("La tâche");
    expect(bouton(f, /^Ajouter l'objectif$/).disabled).toBe(true);
    await taper(champ, "Répondre aux avis Google");
    expect(bouton(f, /^Ajouter l'objectif$/).disabled).toBe(false);
    await touche(champ, "Enter");
    expect(objectifs()).toEqual([expect.objectContaining({ mois: "2026-11", kind: "tache", title: "Répondre aux avis Google" })]);
  });

  it("ce qu'il doit te rester (le net) reste réglable ici", async () => {
    useSettingsStore.setState({ objective: 1200 });
    await monter();
    const label = [...carte().querySelectorAll("label.field")].find((l) => net(l.querySelector("span")?.textContent) === "Ce que tu veux garder chaque mois")!;
    const champ = label.querySelector<HTMLInputElement>("input")!;
    expect(champ.value).toBe("1200");
    await taper(champ, "1500");
    expect(useSettingsStore.getState().objective).toBe(1500);
  });
});
