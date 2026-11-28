// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Horse, Invoice, PensionContrat } from "@/lib/domain/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/client",
}));

import { SesPensions } from "@/components/bs/fiche-ses-pensions";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { payeurDe } from "@/lib/domain/pensions-contrats";

const TODAY = "2026-11-28";
const NB = " ";
const st = () => useDataStore.getState();
const horse = (p: Partial<Horse>): Horse => ({ id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false, ...p });
const pension = (p: Partial<PensionContrat>): PensionContrat => ({ id: "pc1", horseId: "h1", personId: "p-claire", amount: 150, startDate: "2026-09-12", endDate: null, ...p });
const facture = (ids: string[]) => ({ id: "f1", number: "2026-0001", revenueIds: ids }) as unknown as Invoice;

let racine: Root;
let boite: HTMLDivElement;
const monter = async (nom = "Claire") => {
  const pid = () => st().people?.find((p) => p.name === nom)?.id ?? st().ensurePerson(nom, "cavalier");
  await act(async () => racine.render(createElement(SesPensions, { nom, pid })));
};
const lignes = () => [...boite.querySelectorAll<HTMLElement>(".spn-li")].map((li) => [li.querySelector(".spn-t b")?.textContent, li.querySelector(".spn-t small")?.textContent, li.querySelector(".spn-prix")?.textContent]);
const bouton = (root: ParentNode, re: RegExp) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => re.test(b.textContent ?? "") || re.test(b.getAttribute("aria-label") ?? ""))!;
const clic = (b: HTMLElement) => act(async () => b.click());
const feuille = () => document.querySelector<HTMLElement>('.sheet[role="dialog"]');
const champ = (f: HTMLElement, nom: string) => [...f.querySelectorAll<HTMLLabelElement>("label.field")].find((l) => l.querySelector("span")?.textContent === nom)!.querySelector<HTMLInputElement | HTMLSelectElement>("input, select")!;
const taper = (el: HTMLInputElement | HTMLSelectElement, v: string) =>
  act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });

describe("Fiche client : ses pensions (28 novembre 2026)", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  });
  afterAll(() => vi.useRealTimers());
  beforeEach(() => {
    st().startEmpty();
    useDataStore.setState({
      horses: [horse({ ownerName: "Margot" }), horse({ id: "h2", name: "Sirius" }), horse({ id: "h3", name: "Bijou" }), horse({ id: "h4", name: "Ancien", isArchived: true })],
      people: [
        { id: "p-claire", name: "Claire", role: "cavalier", active: true },
        { id: "p-margot", name: "Margot", role: "proprietaire", active: true },
      ],
      horseLinks: [{ id: "p-claire|h2", personId: "p-claire", horseId: "h2", role: "demi-pension" }],
      revenueCategories: [{ id: "cat-pension", name: "Pension" }],
      revenues: [],
      invoices: [],
      pensions: [],
      autopilotDismissed: [],
      pensionsAu: undefined,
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

  it("les pensions en cours d'abord, avec leur période, leur TVA et leur prix par mois", async () => {
    useDataStore.setState({
      pensions: [
        pension({ label: "Pension travail", vatRate: 20 }),
        pension({ id: "pc2", horseId: "h2", label: undefined, amount: 90, vatRate: undefined, startDate: "2026-01-05", endDate: "2026-06-30" }),
        pension({ id: "pc3", horseId: "h3", label: "Retraite", amount: 200, vatRate: 5.5, startDate: "2026-10-01" }),
        pension({ id: "pc4", personId: "p-margot" }),
      ],
    });
    await monter();
    expect(lignes()).toEqual([
      ["Retraite · Bijou", "depuis le 1 oct. 2026 · TVA 5,5 %", `200${NB}€/mois`],
      ["Pension travail · Tornade", "depuis le 12 sept. 2026 · TVA 20 %", `150${NB}€/mois`],
      ["Pension · Sirius", "du 5 janv. 2026 au 30 juin 2026 · TVA à renseigner", `90${NB}€/mois`],
    ]);
    expect(boite.querySelectorAll(".spn-li.finie")).toHaveLength(1);
    expect(bouton(boite, /^Arrêter$/)).toBeDefined();
  });

  it("ajouter : ses chevaux d'abord, TVA « ? » par défaut, inactif sans prix", async () => {
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    const f = feuille()!;
    expect([...f.querySelectorAll("option")].filter((o) => o.textContent).map((o) => o.textContent)).toEqual(["Sirius", "Bijou", "Tornade"]);
    expect((champ(f, "Cheval") as HTMLSelectElement).value).toBe("h2");
    expect([...f.querySelectorAll("datalist option")].map((o) => o.getAttribute("value"))).toEqual(["Pension écurie active", "Pension travail", "Retraite", "Demi-pension"]);
    expect((champ(f, "Depuis le") as HTMLInputElement).value).toBe(TODAY);
    expect(f.querySelector('[aria-label="TVA comprise"] [aria-checked="true"]')?.textContent).toBe("?");
    expect(bouton(f, /Ajouter la pension/).disabled).toBe(true);
    await taper(champ(f, "Prix par mois (TTC)"), "0");
    expect(bouton(f, /Ajouter la pension/).disabled).toBe(true);
    await taper(champ(f, "Prix par mois (TTC)"), "180,5");
    await taper(champ(f, "Formule"), "Demi-pension");
    await clic(bouton(f, /Ajouter la pension/));
    expect(feuille()).toBeNull();
    const p = st().pensions!.at(-1)!;
    expect(p).toMatchObject({ horseId: "h2", personId: "p-claire", label: "Demi-pension", amount: 180.5, startDate: TODAY, endDate: null });
    expect("vatRate" in p).toBe(false);
    expect(lignes()[0]).toEqual(["Demi-pension · Sirius", "depuis le 28 nov. 2026 · TVA à renseigner", `180,50${NB}€/mois`]);
    // Annuler retire la pension.
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(st().pensions).toEqual([]);
  });

  it("une TVA choisie est notée, 0 % compris", async () => {
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    let f = feuille()!;
    await taper(champ(f, "Prix par mois (TTC)"), "300");
    await clic(bouton(f.querySelector('[aria-label="TVA comprise"]')!, /^20 %$/));
    await clic(bouton(f, /Ajouter la pension/));
    expect(st().pensions!.at(-1)!.vatRate).toBe(20);
    await clic(bouton(boite, /Ajouter une pension/));
    f = feuille()!;
    await taper(champ(f, "Prix par mois (TTC)"), "300");
    await clic(bouton(f.querySelector('[aria-label="TVA comprise"]')!, /^0 %$/));
    await clic(bouton(f, /Ajouter la pension/));
    expect(st().pensions!.at(-1)!.vatRate).toBe(0);
    expect(lignes().map((l) => l[1])).toContain("depuis le 28 nov. 2026 · TVA 0 %");
  });

  it("le prix de pension noté sur la fiche du cheval est signalé", async () => {
    useDataStore.setState({ horses: [horse({ pension: 420 }), horse({ id: "h2", name: "Sirius" })], horseLinks: [] });
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    const f = feuille()!;
    expect((champ(f, "Cheval") as HTMLSelectElement).value).toBe("h2");
    expect(f.querySelector(".spn-ancien")).toBeNull();
    await taper(champ(f, "Cheval"), "h1");
    expect(f.querySelector(".spn-ancien")?.textContent).toBe(`Sa fiche indique déjà 420${NB}€ de pension : les mois où ce prix est déjà noté le gardent, celle-ci compte pour les autres.`);
    // Un début passé : la phrase de rattrapage n'est pas dite, ces mois gardent l'ancien prix.
    await taper(champ(f, "Depuis le"), "2026-09-10");
    expect(f.textContent).not.toContain("Les mois passés");
  });

  it("le mot sur l'ancien prix se tait si le cheval a déjà une pension saisie", async () => {
    useDataStore.setState({ horses: [horse({ pension: 420 })], horseLinks: [], pensions: [pension({ personId: "p-margot" })] });
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    expect(feuille()!.querySelector(".spn-ancien")).toBeNull();
  });

  it("sans cheval dans l'écurie : la phrase du Clos, pas de bouton", async () => {
    useDataStore.setState({ horses: [horse({ isArchived: true })] });
    await monter();
    expect(boite.textContent).toContain("Ajoute d’abord ses chevaux dans Mon écurie, Chevaux.");
    expect(bouton(boite, /Ajouter une pension/)).toBeUndefined();
  });

  it("arrêter se confirme avec la date de fin, aujourd'hui par défaut, et s'annule", async () => {
    await act(async () => void st().addPensionContrat({ horseId: "h1", personId: "p-claire", amount: 300, startDate: "2026-10-01" }, TODAY));
    const id = st().pensions![0].id;
    await monter();
    await clic(bouton(boite, /^Arrêter$/));
    const f = feuille()!;
    expect(f.getAttribute("aria-label")).toBe("Arrêter cette pension");
    expect((champ(f, "Dernier jour") as HTMLInputElement).value).toBe(TODAY);
    expect(f.textContent).toContain("Le dernier mois est compté jusqu’à ce jour.");
    expect(st().pensions![0].endDate).toBeFalsy();
    await taper(champ(f, "Dernier jour"), "2026-11-10");
    await clic(bouton(f, /^Arrêter$/));
    expect(feuille()).toBeNull();
    expect(st().pensions![0].endDate).toBe("2026-11-10");
    expect(st().revenues.filter((r) => r.pensionId === id).map((r) => [r.date.slice(0, 7), r.amount])).toEqual([["2026-10", 300], ["2026-11", 100]]);
    expect(lignes()[0][1]).toBe("du 1 oct. 2026 au 10 nov. 2026 · TVA à renseigner");
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(st().pensions![0].endDate).toBeNull();
    expect(st().revenues.find((r) => r.id === `rev-pc-${id}-2026-11`)?.amount).toBe(300);
  });

  it("une pension finie se supprime après confirmation, seulement si rien n'est facturé", async () => {
    useDataStore.setState({
      pensions: [pension({ endDate: "2026-06-30", startDate: "2026-05-01" }), pension({ id: "pc2", horseId: "h2", endDate: "2026-04-30", startDate: "2026-03-01" })],
      revenues: [
        { id: "rev-pc-pc1-2026-05", date: "2026-05-01", amount: 150, categoryId: "cat-pension", source: "recurring", pensionId: "pc1" },
        { id: "rev-pc-pc2-2026-03", date: "2026-03-01", amount: 150, categoryId: "cat-pension", source: "recurring", pensionId: "pc2" },
      ] as never,
      invoices: [facture(["rev-pc-pc2-2026-03"])],
    });
    await monter();
    const croix = [...boite.querySelectorAll('[aria-label^="Supprimer "]')];
    expect(croix).toHaveLength(1);
    await clic(croix[0] as HTMLElement);
    expect(boite.querySelector(".spn-li .pp-conf")?.textContent).toContain("Ses recettes non facturées seront retirées.");
    expect(st().pensions).toHaveLength(2);
    await clic(bouton(boite.querySelector(".pp-conf")!, /^Supprimer$/));
    expect(st().pensions!.map((p) => p.id)).toEqual(["pc2"]);
    expect(st().revenues.map((r) => r.id)).toEqual(["rev-pc-pc2-2026-03"]);
    expect(lignes().map((l) => l[0])).toEqual(["Pension · Sirius"]);
  });

  it("une pension sans payeur ne se lit que sur la fiche du propriétaire du cheval, qui la paie", async () => {
    useDataStore.setState({ pensions: [pension({ personId: "p-parti" }), pension({ id: "pc2", horseId: "h2", personId: undefined })], horseLinks: [{ id: "p-claire|h2", personId: "p-claire", horseId: "h2", role: "demi-pension" }, { id: "p-claire|h1", personId: "p-claire", horseId: "h1", role: "cavalier" }] });
    // Claire monte les deux chevaux sans en être propriétaire : rien sur sa fiche.
    await monter();
    expect(lignes()).toEqual([]);
    await monter("Margot");
    expect(lignes().map((l) => l[1])).toEqual(["depuis le 12 sept. 2026 · TVA à renseigner · payée par le propriétaire du cheval"]);
    // Ce que l'écran dit est ce que le magasin poste : la propriétaire paie.
    expect(payeurDe(st().pensions![0], st())).toBe("Margot");
    expect(payeurDe(st().pensions![1], st())).toBeUndefined();
  });

  it("le client se reconnaît sans tenir compte des majuscules ni des espaces", async () => {
    useDataStore.setState({ pensions: [pension({})] });
    await monter(" claire ");
    expect(lignes().map((l) => l[0])).toEqual(["Pension · Tornade"]);
  });

  it("une pension qui commence plus tard dit « dès le »", async () => {
    useDataStore.setState({ pensions: [pension({ startDate: "2026-12-15" })] });
    await monter();
    expect(lignes()[0][1]).toBe("dès le 15 déc. 2026 · TVA à renseigner");
  });

  it("la feuille prévient, sans bloquer, quand le client a déjà une pension en cours sur ce cheval", async () => {
    useDataStore.setState({ pensions: [pension({ horseId: "h2" })] });
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    const f = feuille()!;
    expect((champ(f, "Cheval") as HTMLSelectElement).value).toBe("h2");
    expect(f.textContent).toContain("Claire a déjà une pension en cours sur Sirius.");
    await taper(champ(f, "Cheval"), "h3");
    expect(f.textContent).not.toContain("a déjà une pension en cours");
    await taper(champ(f, "Cheval"), "h2");
    await taper(champ(f, "Prix par mois (TTC)"), "100");
    await clic(bouton(f, /Ajouter la pension/));
    expect(st().pensions).toHaveLength(2);
  });

  it("de bout en bout : une pension commencée le mois d'avant poste les deux mois", async () => {
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    const f = feuille()!;
    await taper(champ(f, "Prix par mois (TTC)"), "300");
    await taper(champ(f, "Depuis le"), "2026-10-16");
    expect(f.textContent).toContain("Les mois passés depuis cette date sont comptés aussi, le premier au prorata.");
    await clic(bouton(f, /Ajouter la pension/));
    const id = st().pensions![0].id;
    expect(st().revenues.filter((r) => r.pensionId === id).map((r) => [r.id, r.amount, r.payer])).toEqual([
      [`rev-pc-${id}-2026-10`, 154.84, "Claire"],
      [`rev-pc-${id}-2026-11`, 300, "Claire"],
    ]);
  });

  it("une fin à venir : la pension court encore, « Arrêter » propose la date posée, pas de croix", async () => {
    useDataStore.setState({ pensions: [pension({ endDate: "2026-12-31" }), pension({ id: "pc2", horseId: "h2", endDate: TODAY })] });
    await monter();
    expect(lignes().map((l) => l[1])).toEqual(["depuis le 12 sept. 2026 · jusqu’au 31 déc. 2026 · TVA à renseigner", "depuis le 12 sept. 2026 · jusqu’au 28 nov. 2026 · TVA à renseigner"]);
    expect(boite.querySelectorAll(".spn-li.finie")).toHaveLength(0);
    expect(boite.querySelectorAll('[aria-label^="Supprimer "]')).toHaveLength(0);
    await clic(boite.querySelector<HTMLElement>('[aria-label="Arrêter Pension · Tornade"]')!);
    expect((champ(feuille()!, "Dernier jour") as HTMLInputElement).value).toBe("2026-12-31");
  });

  it("arrêter avant le début est refusé", async () => {
    useDataStore.setState({ pensions: [pension({ startDate: "2026-10-01" })] });
    await monter();
    await clic(bouton(boite, /Arrêter Pension/));
    const f = feuille()!;
    await taper(champ(f, "Dernier jour"), "2026-09-15");
    expect(bouton(f, /^Arrêter$/).disabled).toBe(true);
    await taper(champ(f, "Dernier jour"), "2026-10-01");
    expect(bouton(f, /^Arrêter$/).disabled).toBe(false);
  });

  it("arrêter dans un mois passé puis Annuler rend tous les mois", async () => {
    await act(async () => void st().addPensionContrat({ horseId: "h1", personId: "p-claire", amount: 300, startDate: "2026-09-01" }, TODAY));
    const id = st().pensions![0].id;
    const mois = () => st().revenues.filter((r) => r.pensionId === id).map((r) => [r.date.slice(0, 7), r.amount]).sort();
    await monter();
    await clic(bouton(boite, /Arrêter Pension/));
    await taper(champ(feuille()!, "Dernier jour"), "2026-10-10");
    await clic(bouton(feuille()!, /^Arrêter$/));
    expect(mois()).toEqual([["2026-09", 300], ["2026-10", 96.77]]);
    expect(boite.querySelectorAll(".spn-li.finie")).toHaveLength(1);
    await act(async () => useUiStore.getState().toast!.undo!());
    expect(mois()).toEqual([["2026-09", 300], ["2026-10", 300], ["2026-11", 300]]);
    expect(boite.querySelectorAll(".spn-li.finie")).toHaveLength(0);
  });

  it("la date de début : pas plus de 24 mois en arrière, pas de phrase de rattrapage dans le mois en cours", async () => {
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    const f = feuille()!;
    expect(document.activeElement).toBe(f.querySelector("select"));
    await taper(champ(f, "Prix par mois (TTC)"), "300");
    await taper(champ(f, "Depuis le"), "2026-11-02");
    expect(f.textContent).not.toContain("Les mois passés");
    expect((champ(f, "Depuis le") as HTMLInputElement).min).toBe("2024-12-01");
    await taper(champ(f, "Depuis le"), "2024-11-30");
    expect(bouton(f, /Ajouter la pension/).disabled).toBe(true);
    await taper(champ(f, "Depuis le"), "2024-12-01");
    expect(bouton(f, /Ajouter la pension/).disabled).toBe(false);
  });

  it("de bout en bout : avec l'ancien prix de sa fiche, les mois notés le gardent, la pension compte au mois suivant", async () => {
    useDataStore.setState({ horses: [horse({ pension: 590, ownerName: "Claire" })], horseLinks: [] });
    st().runAutopilot("2026-10-05");
    st().runAutopilot("2026-11-05");
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    const f = feuille()!;
    expect(f.querySelector(".spn-ancien")).not.toBeNull();
    await taper(champ(f, "Prix par mois (TTC)"), "320");
    await taper(champ(f, "Depuis le"), "2026-10-16");
    await clic(bouton(f, /Ajouter la pension/));
    const du = () => st().revenues.filter((r) => r.horseId === "h1").map((r) => [r.date.slice(0, 7), r.amount, r.pensionId ? "saisie" : "fiche"]).sort();
    expect(du()).toEqual([["2026-10", 590, "fiche"], ["2026-11", 590, "fiche"]]);
    st().runAutopilot("2026-12-02");
    expect(du()).toEqual([["2026-10", 590, "fiche"], ["2026-11", 590, "fiche"], ["2026-12", 320, "saisie"]]);
  });

  it("de bout en bout : app ouverte en novembre seulement, les mois sans l'ancien prix prennent la pension saisie", async () => {
    useDataStore.setState({ horses: [horse({ pension: 590, ownerName: "Claire" })], horseLinks: [] });
    st().runAutopilot("2026-11-05");
    await monter();
    await clic(bouton(boite, /Ajouter une pension/));
    const f = feuille()!;
    await taper(champ(f, "Prix par mois (TTC)"), "320");
    await taper(champ(f, "Depuis le"), "2026-09-01");
    await clic(bouton(f, /Ajouter la pension/));
    const du = () => st().revenues.filter((r) => r.horseId === "h1").map((r) => [r.date.slice(0, 7), r.amount, r.pensionId ? "saisie" : "fiche"]).sort();
    expect(du()).toEqual([["2026-09", 320, "saisie"], ["2026-10", 320, "saisie"], ["2026-11", 590, "fiche"]]);
  });
});
