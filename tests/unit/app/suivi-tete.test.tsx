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
const monterSuivi = async () => act(async () => racine.render(createElement(SuiviTete)));
const monterAccueil = async () => act(async () => racine.render(createElement(Rentabilite)));
const clic = (b: HTMLElement) => act(async () => b.click());
const fait = () => net(eur(monthBreakdown(st() as never, { year: 2026, month: 11 }).revenue));

/** Ce que dit la tête du Suivi : grand chiffre, petit texte, pastille, ligne du bas, lien. */
const suivi = () => {
  const c = boite.querySelector<HTMLElement>(".da-ob")!;
  return {
    titre: net(c.querySelector(".da-ob-nav span")?.textContent),
    grand: net(c.querySelector(".da-ob-fig b")?.textContent),
    petit: net(c.querySelector(".da-ob-fig small")?.textContent),
    pct: c.querySelector(".da-ob-fig em") ? net(c.querySelector(".da-ob-fig em")!.textContent) : null,
    barre: c.querySelector<HTMLElement>(".da-ob-barre i")!.style.width,
    bas: net(c.querySelector(".da-ob-bas > span")?.textContent),
    lien: net(c.querySelector(".da-ob-voir")?.textContent),
    href: c.querySelector("a")!.getAttribute("href"),
  };
};
/** L'encart de l'Accueil (encre, 29 novembre 2026) : titre, grand chiffre, ligne du bas, montants à toucher, lien. */
const accueil = () => {
  const c = boite.querySelector<HTMLElement>(".oe")!;
  return {
    titre: net(c.querySelector("h2")?.textContent),
    grand: net(c.querySelector(".oe-grand")?.textContent),
    bas: net(c.querySelector(".oe-bas > span")?.textContent),
    paliers: [...c.querySelectorAll<HTMLButtonElement>(".oe-paliers button")].map((b) => net(b.textContent)),
    href: c.querySelector("a")?.getAttribute("href") ?? null,
  };
};
/** Monte la tête du Suivi pour le mois en cours, puis l'encart de l'Accueil : les mêmes chiffres, chacun dans sa forme. */
const lesDeux = async () => {
  await monterSuivi();
  const s = suivi();
  act(() => racine.unmount());
  racine = createRoot(boite);
  await monterAccueil();
  return { ...s, a: accueil() };
};
const revenu = () => monthBreakdown(st() as never, { year: 2026, month: 11 }).revenue;

describe("Accueil et Suivi : le chiffre d'affaires du mois et les objectifs tenus (28 novembre 2026)", () => {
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
    useSettingsStore.setState({ objectiveCa: 0, objective: 0 });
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

  it("avec un chiffre visé : « {fait} » « réalisés sur {cible} », la pastille, puis « {tenus} sur {total} objectifs tenus »", async () => {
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
    const revenu = monthBreakdown(st() as never, { year: 2026, month: 11 }).revenue;
    expect(s.titre).toBe("Objectif de novembre");
    expect(s.grand).toBe(fait());
    expect(s.petit).toBe("réalisés sur 3 500 €");
    expect(s.pct).toBe(`${Math.round((revenu / 3500) * 100)} %`);
    expect(s.barre).toBe(`${Math.round((revenu / 3500) * 100)}%`);
    expect(s.bas).toBe("1 sur 3 objectifs tenus");
    expect(s.lien).toBe("Voir");
    expect(s.href).toBe("/argent#objectifs");
    const pct = Math.round((revenu / 3500) * 100);
    expect(s.a.titre).toBe("Pour tes 3 500 € de novembre");
    expect(s.a.grand).toBe(`plus que ${net(eur(3500 - Math.round(revenu)))}`);
    expect(s.a.bas).toBe(`${fait()} réalisés · ${pct} % · 1 sur 3 tenus`);
    expect(s.a.href).toBe("/argent#objectifs");
  });

  it("le réglage de départ sert de chiffre visé quand le mois n'en a pas ; seul le chiffre : « Encore N jours ce mois-ci »", async () => {
    useSettingsStore.setState({ objectiveCa: 3000, objective: 900 });
    const s = await lesDeux();
    expect(s.petit).toBe("réalisés sur 3 000 €");
    expect(s.bas).toBe("Encore 2 jours ce mois-ci");
    expect(s.a.titre).toBe("Pour tes 3 000 € de novembre");
  });

  it("sans chiffre mais avec des objectifs : « {tenus} sur {total} » « objectif(s) tenu(s) », pourcentage des tenus, « {fait} réalisés »", async () => {
    // « Pas de chiffre ce mois-ci » l'emporte sur le réglage de départ ; le net n'est plus sur la carte.
    useSettingsStore.setState({ objectiveCa: 8000, objective: 1500 });
    useDataStore.setState({ objectifs: [obj({ id: "ca", kind: "ca", sort: 0 }), obj({ id: "t1", title: "Commander le foin", doneAt: "2026-11-02T10:00:00" }), obj({ id: "t2", title: "Réparer la clôture", sort: 2 })] });
    const s = await lesDeux();
    expect(s.grand).toBe("1 sur 2");
    expect(s.petit).toBe("objectifs tenus");
    expect(s.pct).toBe("50 %");
    expect(s.bas).toBe(`${fait()} réalisés`);
    expect(s.a.grand).toBe("1 sur 2 objectifs tenus");
    expect(s.a.bas).toBe(`${fait()} encaissés`);
    act(() => racine.unmount());
    racine = createRoot(boite);
    useDataStore.setState({ objectifs: [obj({ id: "ca", kind: "ca", sort: 0 }), obj({ id: "t2", title: "Réparer la clôture" })] });
    const u = await lesDeux();
    expect([u.grand, u.petit, u.pct]).toEqual(["0 sur 1", "objectif tenu", "0 %"]);
    expect(u.a.grand).toBe("0 sur 1 objectif tenu");
  });

  it("rien de visé : « réalisés », pas de pastille, « Pas encore d'objectif » et « Fixer mon objectif » ; le net n'y est pas", async () => {
    useSettingsStore.setState({ objective: 1500 });
    const s = await lesDeux();
    expect(s.grand).toBe(fait());
    expect(s.petit).toBe("réalisés");
    expect(s.pct).toBeNull();
    expect(s.barre).toBe("0%");
    expect(s.bas).toBe("Pas encore d'objectif");
    expect(s.lien).toBe("Fixer mon objectif");
    expect(boite.textContent).not.toMatch(/restent|manquent/);
    // L'Accueil propose trois montants ronds au-dessus de ce qui est fait ; en toucher un pose le chiffre du mois.
    expect(s.a.titre).toBe("Objectif de novembre");
    expect(s.a.grand).toBe(`${fait()} encaissés`);
    const base = Math.ceil((Math.round(revenu()) + 1) / 1000) * 1000;
    expect(s.a.paliers).toEqual([base, base + 1000, base + 2000].map((v) => net(eur(v))));
    await clic(boite.querySelector<HTMLButtonElement>(".oe-paliers button")!);
    expect(st().objectifs?.find((o) => o.kind === "ca" && o.mois === "2026-11")?.cible).toBe(base);
    expect(accueil().titre).toBe(`Pour tes ${net(eur(base))} de novembre`);
  });

  it("mois passé : « Pas d'objectif ce mois-là » ou « Mois terminé », et « Voir » ; mois à venir : on y va et « Fixer mon objectif »", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "ca10", mois: "2026-10", kind: "ca", cible: 2000, sort: 0 })] });
    await monterSuivi();
    const prec = boite.querySelector<HTMLButtonElement>('button[aria-label="Mois précédent"]')!;
    const suiv = boite.querySelector<HTMLButtonElement>('button[aria-label="Mois suivant"]')!;
    await clic(prec);
    expect(suivi().titre).toBe("Objectif d'octobre");
    expect(suivi().petit).toBe("réalisés sur 2 000 €");
    expect(suivi().bas).toBe("Mois terminé");
    await clic(prec);
    expect(suivi().bas).toBe("Pas d'objectif ce mois-là");
    expect(suivi().lien).toBe("Voir");
    await clic(suiv);
    await clic(suiv);
    expect(suiv.disabled).toBe(false);
    await clic(suiv);
    expect(usePeriodStore.getState().active).toEqual({ year: 2026, month: 12 });
    expect(suivi().titre).toBe("Objectif de décembre");
    expect(suivi().bas).toBe("Pas encore d'objectif");
    expect(suivi().lien).toBe("Fixer mon objectif");
    await clic(suiv);
    expect(suivi().titre).toBe("Objectif de janvier 2027");
    expect(boite.querySelector(".da-ob-auj")).toBeTruthy();
  });

  it("le réglage de départ ne vaut pas pour un mois passé : « Pas d'objectif ce mois-là » ; ce mois-ci et à venir, il compte", async () => {
    useSettingsStore.setState({ objectiveCa: 3000 });
    await monterSuivi();
    expect(suivi().petit).toBe("réalisés sur 3 000 €");
    await clic(boite.querySelector<HTMLButtonElement>('button[aria-label="Mois précédent"]')!);
    expect(suivi().titre).toBe("Objectif d'octobre");
    expect([suivi().petit, suivi().pct, suivi().barre, suivi().bas, suivi().lien]).toEqual(["réalisés", null, "0%", "Pas d'objectif ce mois-là", "Voir"]);
    const suiv = boite.querySelector<HTMLButtonElement>('button[aria-label="Mois suivant"]')!;
    await clic(suiv);
    await clic(suiv);
    expect(suivi().titre).toBe("Objectif de décembre");
    expect(suivi().petit).toBe("réalisés sur 3 000 €");
    act(() => racine.unmount());
    racine = createRoot(boite);
    usePeriodStore.setState({ active: { year: 2026, month: 10 }, preset: "month" });
    await monterAccueil();
    expect(accueil().titre).toBe("Pour tes 3 000 € de novembre");
  });

  it("la carte de l'Accueil lit toujours le mois en cours, et son lien ramène le Suivi sur ce mois-ci", async () => {
    useDataStore.setState({ objectifs: [obj({ id: "ca12", mois: "2026-12", kind: "ca", cible: 5000, sort: 0 })] });
    usePeriodStore.setState({ active: { year: 2026, month: 12 }, preset: "month" });
    await monterAccueil();
    expect(accueil().titre).toBe("Objectif de novembre");
    expect(accueil().grand).toBe(`${fait()} encaissés`);
    await act(async () => boite.querySelector<HTMLAnchorElement>(".oe a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    expect(usePeriodStore.getState().active).toEqual({ year: 2026, month: 11 });
  });
});
