// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Objectif, Seance } from "@/lib/domain/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/argent",
}));
// Toutes les briques ouvertes : la carte de l'Accueil montre l'objectif.
vi.mock("@/components/bs/briques", () => ({
  useBriques: () => ({ pret: true, etat: { argent: "ouverte", planning: "ouverte", trouver: "ouverte" }, ouvert: true, jourEssai: null, essaiPossible: false, commencerEssai() {}, alertes: {}, basculerAlerte() {} }),
}));

import { SuiviTete } from "@/components/da/suivi-tete";
import { Rentabilite } from "@/components/bs/accueil-quatre";
import { eur } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { usePeriodStore } from "@/stores/period-store";
import { monthBreakdown } from "@/lib/domain/ticket";

const TODAY = "2026-11-28";
const st = () => useDataStore.getState();
const net = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ").replace(/’/g, "'").replace(/\s+/g, " ").trim();
const obj = (p: Partial<Objectif>): Objectif => ({ id: "o1", mois: "2026-11", kind: "tache", sort: 1, ...p });
const seance = (p: Partial<Seance>): Seance => ({ id: "s1", prestationId: "pr-cours", title: "Cours", participants: [], horseIds: ["h1"], date: "2026-11-10", start: "10:00", end: "11:00", status: "done", unitPrice: 30, rev: 1, ...p }) as Seance;

let racine: Root;
let boite: HTMLDivElement;
const clic = (b: HTMLElement) => act(async () => b.click());
/** Sans chiffre, l'encart propose le programme ; « Je connais déjà mon objectif » rend les montants à toucher. */
const jAiMonChiffre = async () => {
  const b = boite.querySelector<HTMLButtonElement>(".oe-seul");
  if (b) await clic(b);
};
const monterSuivi = async (seul = true) => {
  await act(async () => racine.render(createElement(SuiviTete)));
  if (seul) await jAiMonChiffre();
};
const monterAccueil = async (seul = true) => {
  await act(async () => racine.render(createElement(Rentabilite)));
  if (seul) await jAiMonChiffre();
};
const fait = () => net(eur(monthBreakdown(st() as never, { year: 2026, month: 11 }).revenue));

/** Ce que dit l'encart à l'encre (29 novembre 2026) : titre, quand, grand chiffre, ligne du bas, montants à toucher, lien. */
const encart = (c: HTMLElement) => ({
  haut: net(c.querySelector(".oe-haut > span:first-child")?.textContent),
  h2: c.querySelector("h2") ? net(c.querySelector("h2")!.textContent) : null,
  quand: net(c.querySelector(".oe-haut > span:last-child")?.textContent),
  grand: net(c.querySelector(".oe-grand")?.textContent),
  bas: net(c.querySelector(".oe-bas > span")?.textContent),
  paliers: [...c.querySelectorAll<HTMLButtonElement>(".oe-paliers button")].map((b) => net(b.textContent)),
  href: c.querySelector("a")?.getAttribute("href") ?? null,
});
/** La tête du Suivi : le mois des flèches, puis l'encart. */
const suivi = () => ({ titre: net(boite.querySelector(".da-ob-nav span")?.textContent), ...encart(boite.querySelector<HTMLElement>(".da-ob .oe")!) });
/** L'encart de l'Accueil. */
const accueil = () => encart(boite.querySelector<HTMLElement>(".oe")!);
/** Monte la tête du Suivi pour le mois en cours, puis l'Accueil : mêmes chiffres, toujours « fait sur objectif » en euros. */
const lesDeux = async () => {
  await monterSuivi();
  const s = suivi();
  act(() => racine.unmount());
  racine = createRoot(boite);
  await monterAccueil();
  const a = accueil();
  expect([a.quand, a.href]).toEqual([s.quand, s.href]);
  // Toujours des euros, les mêmes sur les deux écrans ; le Suivi dit le mois dans ses flèches.
  expect([a.h2, s.h2]).toEqual([s.titre, null]);
  expect([a.grand, a.paliers]).toEqual([s.grand, s.paliers]);
  expect(a.grand).toContain(fait());
  expect(a.grand).not.toMatch(/tenu/);
  return { ...s, a };
};
const revenu = () => monthBreakdown(st() as never, { year: 2026, month: 11 }).revenue;

describe("Accueil et Suivi : le chiffre d'affaires du mois et les objectifs tenus (28 novembre 2026, encart à l'encre le 29)", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  });
  afterAll(() => vi.useRealTimers());
  beforeEach(() => {
    st().startEmpty();
    useDataStore.setState({
      hydrated: true,
      horses: [{ id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false }],
      prestations: [{ id: "pr-cours", label: "Cours particulier", price: 35, active: true }],
      revenues: [{ id: "r1", stableId: "s", horseId: "h1", amount: 420, date: "2026-11-05", source: "manual" } as never],
      seances: [],
      objectifs: [],
    });
    useSettingsStore.setState({ objectiveCa: 0, objective: 0, programme: null });
    usePeriodStore.setState({ active: { year: 2026, month: 11 }, preset: "month" });
    boite = document.createElement("div");
    boite.className = "carnet";
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("avec un chiffre visé : « {fait} sur {cible} », « plus que {reste} » et le pourcentage", async () => {
    useDataStore.setState({
      seances: [seance({})],
      objectifs: [
        obj({ id: "ca", kind: "ca", cible: 3500, sort: 0 }),
        obj({ id: "t1", title: "Commander le foin", doneAt: "2026-11-02T10:00:00" }),
        obj({ id: "t2", title: "Réparer la clôture", sort: 2 }),
        obj({ id: "v1", kind: "vente", prestationId: "pr-cours", cible: 4, sort: 3 }),
      ],
    });
    const s = await lesDeux();
    const pct = Math.round((revenu() / 3500) * 100);
    expect(s.titre).toBe("Objectif de novembre");
    expect(s.grand).toBe(`${fait()} sur 3 500 €`);
    expect(s.haut).toBe(`plus que ${net(eur(3500 - Math.round(revenu())))}`);
    expect(s.bas).toBe(`${pct} % de l'objectif`);
    expect(s.quand).toBe("encore 2 jours");
    expect(s.a.bas).toBe(`${pct} % · plus que ${net(eur(3500 - Math.round(revenu())))}`);
    expect(s.paliers).toEqual([]);
    expect(s.href).toBe("/argent#objectifs");
  });

  it("le réglage de départ sert de chiffre visé quand le mois n'en a pas", async () => {
    useSettingsStore.setState({ objectiveCa: 3000, objective: 900 });
    const s = await lesDeux();
    expect(s.grand).toBe(`${fait()} sur 3 000 €`);
  });

  it("objectif dépassé : « objectif atteint, +{au-dessus} »", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "ca", kind: "ca", cible: 400, sort: 0 })] });
    const s = await lesDeux();
    expect(s.grand).toBe(`${fait()} sur 400 €`);
    expect(s.haut).toBe(`objectif atteint, +${net(eur(Math.round(revenu()) - 400))}`);
    expect(s.a.bas).toContain(s.haut);
  });

  it("sans chiffre mais avec des objectifs : on reste en euros et on propose un montant", async () => {
    // « Pas de chiffre ce mois-ci » l'emporte sur le réglage de départ.
    useSettingsStore.setState({ objectiveCa: 8000, objective: 1500 });
    useDataStore.setState({ objectifs: [obj({ id: "ca", kind: "ca", sort: 0 }), obj({ id: "t1", title: "Commander le foin", doneAt: "2026-11-02T10:00:00" }), obj({ id: "t2", title: "Réparer la clôture", sort: 2 })] });
    const s = await lesDeux();
    expect(s.grand).toBe(`${fait()} encaissés`);
    expect(s.paliers).toHaveLength(3);
  });

  it("rien de visé : le programme d'abord, à reprendre où il en était, rangé dans le Suivi après une semaine", async () => {
    await monterAccueil(false);
    expect(boite.querySelector(".oe-go")?.getAttribute("href")).toBe("/programme");
    expect(net(boite.querySelector(".oe-go")?.textContent)).toBe("Calculer mon objectif");
    expect(boite.querySelector(".oe-paliers")).toBeNull();
    await act(async () => useSettingsStore.getState().setProgramme({ etape: "rentre", at: "2026-11-27", besoin: 4920 }));
    expect(net(boite.querySelector(".oe-go")?.textContent)).toBe("Reprendre");
    expect(net(boite.querySelector(".oe")!.textContent)).toContain("À suivre : combien rentre déjà ?Il te faut4 920 €Il rentre déjà?");
    await act(async () => useSettingsStore.getState().setProgramme({ at: "2026-11-20" }));
    expect(boite.querySelector(".oe-go")).toBeNull();
    act(() => racine.unmount());
    racine = createRoot(boite);
    await monterSuivi(false);
    expect(net(boite.querySelector(".oe-go")?.textContent)).toBe("Reprendre");
  });

  it("un objectif posé d'avance pour le mois qui vient est dit, sans rien redemander", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "ca12", mois: "2026-12", kind: "ca", cible: 4920, sort: 0 })] });
    useSettingsStore.getState().setProgramme({ fini: "2026-12", at: TODAY });
    await monterAccueil(false);
    expect(net(boite.querySelector(".oe")!.textContent)).toContain("Ton objectif de décembre est prêt : 4 920 €.");
    expect(boite.querySelector(".oe-go")).toBeNull();
  });

  it("rien de visé : « {fait} encaissés » et trois montants ronds ; en toucher un pose le chiffre du mois", async () => {
    useSettingsStore.setState({ objective: 1500 });
    const s = await lesDeux();
    expect(s.a.h2).toBe("Objectif de novembre");
    expect(s.h2).toBeNull();
    expect(s.grand).toBe(`${fait()} encaissés`);
    const base = Math.ceil((Math.round(revenu()) + 1) / 1000) * 1000;
    expect(s.paliers).toEqual([base, base + 1000, base + 2000].map((v) => net(eur(v))));
    expect(boite.textContent).not.toMatch(/restent|manquent/);
    await clic(boite.querySelector<HTMLButtonElement>(".oe-paliers button")!);
    expect(st().objectifs?.find((o) => o.kind === "ca" && o.mois === "2026-11")?.cible).toBe(base);
    expect(accueil().grand).toBe(`${fait()} sur ${net(eur(base))}`);
  });

  it("mois passé : « mois terminé », pas de montants ; mois à venir : montants pris sur le mois en cours, « d'octobre » élidé", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "ca10", mois: "2026-10", kind: "ca", cible: 2000, sort: 0 })] });
    await monterSuivi();
    const prec = boite.querySelector<HTMLButtonElement>('button[aria-label="Mois précédent"]')!;
    const suiv = boite.querySelector<HTMLButtonElement>('button[aria-label="Mois suivant"]')!;
    await clic(prec);
    expect(suivi().titre).toBe("Objectif d'octobre");
    expect(suivi().grand).toMatch(/sur 2 000 €$/);
    expect(suivi().quand).toBe("mois terminé");
    await clic(prec);
    expect(suivi().bas).toBe("Pas d'objectif ce mois-là");
    expect(suivi().paliers).toEqual([]);
    await clic(suiv);
    await clic(suiv);
    await clic(suiv);
    expect(usePeriodStore.getState().active).toEqual({ year: 2026, month: 12 });
    expect(suivi().titre).toBe("Objectif de décembre");
    // « Un autre montant » reste sur décembre (il ne ramène pas au mois en cours).
    await act(async () => boite.querySelector<HTMLAnchorElement>(".oe-q a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    expect(usePeriodStore.getState().active).toEqual({ year: 2026, month: 12 });
    expect(suivi().quand).toBe("à venir");
    const base = Math.ceil((Math.round(revenu()) + 1) / 1000) * 1000;
    expect(suivi().paliers[0]).toBe(net(eur(base)));
    await clic(boite.querySelector<HTMLButtonElement>(".oe-paliers button")!);
    expect(st().objectifs?.find((o) => o.kind === "ca" && o.mois === "2026-12")?.cible).toBe(base);
    await clic(suiv);
    expect(suivi().titre).toBe("Objectif de janvier 2027");
    expect(boite.querySelector(".da-ob-auj")).toBeTruthy();
  });

  it("le réglage de départ ne vaut pas pour un mois passé ; ce mois-ci et à venir, il compte", async () => {
    useSettingsStore.setState({ objectiveCa: 3000 });
    await monterSuivi();
    expect(suivi().grand).toMatch(/sur 3 000 €$/);
    await clic(boite.querySelector<HTMLButtonElement>('button[aria-label="Mois précédent"]')!);
    expect(suivi().titre).toBe("Objectif d'octobre");
    expect(suivi().bas).toBe("Pas d'objectif ce mois-là");
    const suiv = boite.querySelector<HTMLButtonElement>('button[aria-label="Mois suivant"]')!;
    await clic(suiv);
    await clic(suiv);
    expect(suivi().grand).toMatch(/sur 3 000 €$/);
    act(() => racine.unmount());
    racine = createRoot(boite);
    usePeriodStore.setState({ active: { year: 2026, month: 10 }, preset: "month" });
    await monterAccueil();
    expect(accueil().grand).toBe(`${fait()} sur 3 000 €`);
  });

  it("l'encart de l'Accueil lit toujours le mois en cours, et son lien ramène le Suivi sur ce mois-ci", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "ca12", mois: "2026-12", kind: "ca", cible: 5000, sort: 0 })] });
    usePeriodStore.setState({ active: { year: 2026, month: 12 }, preset: "month" });
    await monterAccueil();
    expect(accueil().h2).toBe("Objectif de novembre");
    expect(accueil().grand).toBe(`${fait()} encaissés`);
    await act(async () => boite.querySelector<HTMLAnchorElement>(".oe a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    expect(usePeriodStore.getState().active).toEqual({ year: 2026, month: 11 });
  });
});
