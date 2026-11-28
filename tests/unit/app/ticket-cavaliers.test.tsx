// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Horse, PensionContrat } from "@/lib/domain/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
window.scrollTo = (() => {}) as typeof window.scrollTo;

let params = new URLSearchParams("id=h1");
vi.mock("next/navigation", () => ({
  useSearchParams: () => params,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/ticket",
}));
vi.mock("@/lib/fonctions", async (orig) => ({ ...(await orig<typeof import("@/lib/fonctions")>()), QUATRE_PARTIES: true }));

import Ticket from "@/app/(app)/ticket/page";
import Chevaux from "@/app/(app)/chevaux/page";
import { useDataStore } from "@/stores/data-store";
import { _oublierAdresses, idDuNom } from "@/lib/adresse-client";

const TODAY = "2026-11-28";
const st = () => useDataStore.getState();
const horse = (p: Partial<Horse>): Horse => ({ id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false, ...p });
const pension = (p: Partial<PensionContrat>): PensionContrat => ({ id: "pc1", horseId: "h1", personId: "p-claire", amount: 150, startDate: "2026-09-12", endDate: null, ...p });

let racine: Root;
let boite: HTMLDivElement;
const monter = async (page: () => unknown) => {
  await act(async () => racine.render(createElement(page as never)));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
};
const bloc = (titre: string) => [...boite.querySelectorAll<HTMLElement>(".hc-blk")].find((b) => b.querySelector("h3")?.textContent === titre);

describe("Fiche cheval : ses cavaliers et ses pensions (28 novembre 2026)", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  });
  afterAll(() => vi.useRealTimers());
  beforeEach(() => {
    _oublierAdresses();
    params = new URLSearchParams("id=h1");
    st().startEmpty();
    useDataStore.setState({
      horses: [horse({ ownerName: "Margot Roy" }), horse({ id: "h2", name: "Sirius" }), horse({ id: "h3", name: "Bijou", ownerName: "Margot Roy" }), horse({ id: "h4", name: "Ancien", isArchived: true })],
      people: [
        { id: "p-claire", name: "Claire Martin", role: "cavalier", active: true },
        { id: "p-margot", name: "Margot Roy", role: "proprietaire", active: true },
        { id: "p-lea", name: "Léa Petit", role: "cavalier", active: true },
        { id: "p-parti", name: "Zoé Ancienne", role: "cavalier", active: false },
      ],
      horseLinks: [
        { id: "p-lea|h1", personId: "p-lea", horseId: "h1", role: "cavalier" },
        { id: "p-claire|h1", personId: "p-claire", horseId: "h1", role: "demi-pension" },
        { id: "p-parti|h1", personId: "p-parti", horseId: "h1", role: "cavalier" },
      ],
      pensions: [],
    });
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
  });

  it("montre ses cavaliers en puces, propriétaire d'abord, avec leur lien sauf cavalier", async () => {
    await monter(Ticket);
    const puces = [...(bloc("Ses cavaliers")?.querySelectorAll<HTMLAnchorElement>(".hc-puce") ?? [])];
    expect(puces.map((a) => a.textContent)).toEqual(["MMargotpropriétaire", "CClairedemi-pension", "LLéa"]);
    expect(puces[0].getAttribute("href")).toBe(`/client?c=${idDuNom("Margot Roy")}`);
    expect(puces[2].getAttribute("href")).toBe(`/client?c=${idDuNom("Léa Petit")}`);
  });

  it("sans cavalier, pas de bloc ni de place vide", async () => {
    params = new URLSearchParams("id=h2");
    await monter(Ticket);
    expect(bloc("Ses cavaliers")).toBeUndefined();
    expect(boite.querySelector(".hc-puces")).toBeNull();
  });

  it("liste ses pensions en cours : formule, payeur, prix par mois, fin posée, ouvre la fiche du payeur", async () => {
    useDataStore.setState({
      pensions: [
        pension({ label: "Pension écurie active" }),
        pension({ id: "pc2", personId: "p-lea", amount: 90.5, endDate: "2026-12-31" }),
        pension({ id: "pc3", personId: "p-margot", amount: 200, endDate: TODAY }),
        pension({ id: "pc4", personId: "p-margot", amount: 300, endDate: "2026-11-27" }),
        pension({ id: "pc5", horseId: "h2", amount: 77 }),
      ],
    });
    await monter(Ticket);
    const b = bloc("Ses pensions")!;
    const lignes = [...b.querySelectorAll<HTMLElement>(".hc-pn")];
    expect(lignes).toHaveLength(3);
    expect(lignes[0].querySelector("b")?.textContent).toBe("Pension écurie active");
    expect(lignes[0].querySelector(".spn-t small")?.textContent).toBe("Claire Martin");
    expect(lignes[0].querySelector(".spn-prix")?.textContent).toMatch(/150.*€.*\/mois/);
    expect(lignes[1].querySelector("b")?.textContent).toBe("Pension");
    expect(lignes[1].querySelector(".spn-t small")?.textContent).toMatch(/^Léa Petit · jusqu’au 31 déc\.? 2026$/);
    expect(lignes[2].querySelector(".spn-t small")?.textContent).toMatch(/^Margot Roy · jusqu’au 28 nov\.? 2026$/);
    expect(lignes[0].getAttribute("href")).toBe(`/client?c=${idDuNom("Claire Martin")}`);
    expect(b.textContent).not.toContain("depuis la fiche de son cavalier");
  });

  it("une pension sans payeur se lit « sans payeur » et n'ouvre rien", async () => {
    params = new URLSearchParams("id=h2");
    useDataStore.setState({ pensions: [pension({ id: "pc9", horseId: "h2", personId: undefined })] });
    await monter(Ticket);
    const l = bloc("Ses pensions")!.querySelector<HTMLElement>(".hc-pn")!;
    expect(l.querySelector(".spn-t small")?.textContent).toBe("sans payeur");
    expect(l.tagName).toBe("DIV");
  });

  it("sans pension en cours, dit où l'ajouter", async () => {
    useDataStore.setState({ pensions: [pension({ endDate: "2026-11-27" })] });
    await monter(Ticket);
    const b = bloc("Ses pensions")!;
    expect(b.querySelectorAll(".hc-pn")).toHaveLength(0);
    expect(b.textContent).toContain("Ajoute sa pension depuis la fiche de son cavalier.");
  });

  it("la liste des chevaux montre sous chaque cheval ses cavaliers, ou « Aucun cavalier lié »", async () => {
    params = new URLSearchParams("vue=chevaux");
    await monter(Chevaux);
    const textes = [...boite.querySelectorAll<HTMLElement>(".ch-cav")].map((s) => s.textContent);
    // Le propriétaire est déjà écrit sur la ligne du cheval : pas redit.
    expect(textes).toContain("Claire Martin, demi-pension · Léa Petit");
    // Sirius n'a personne ; Bijou n'a que son propriétaire (déjà dit) : aucune ligne.
    expect(textes.filter((t) => t === "Aucun cavalier lié")).toHaveLength(1);
    const ligne = (nom: string) => [...boite.querySelectorAll<HTMLElement>("a.li")].find((a) => a.querySelector("b")?.textContent === nom)!;
    expect(ligne("Sirius").querySelector(".ch-cav")?.textContent).toBe("Aucun cavalier lié");
    expect(ligne("Bijou").querySelector(".ch-cav")).toBeNull();
  });

  it("un lien propriétaire noté sans ownerName ne fait pas de propriétaire (une seule règle : ownerName)", async () => {
    useDataStore.setState({ horseLinks: [{ id: "p-margot|h2", personId: "p-margot", horseId: "h2", role: "proprietaire" }] });
    params = new URLSearchParams("vue=chevaux");
    await monter(Chevaux);
    const sirius = [...boite.querySelectorAll<HTMLElement>("a.li")].find((a) => a.querySelector("b")?.textContent === "Sirius")!;
    expect(sirius.querySelector(".ch-cav")?.textContent).toBe("Aucun cavalier lié");
  });

  it("la liste des clients dit « cavalier », sans deviner le genre d'après le prénom", async () => {
    params = new URLSearchParams("vue=clients");
    await monter(Chevaux);
    expect(boite.textContent).toContain("cavalier");
    expect(boite.textContent).not.toContain("cavalière");
  });

  it("un cheval parti n'invite pas à ajouter une pension", async () => {
    params = new URLSearchParams("id=h4");
    await monter(Ticket);
    expect(boite.textContent).not.toContain("depuis la fiche de son cavalier");
  });

  it("une pension sans payeur noté se lit au nom du propriétaire du cheval, et les puces portent le nom en entier", async () => {
    useDataStore.setState({ pensions: [pension({ personId: undefined })] });
    await monter(Ticket);
    const l = bloc("Ses pensions")!.querySelector<HTMLElement>(".hc-pn")!;
    expect(l.querySelector(".spn-t small")?.textContent).toBe("Margot Roy");
    expect(l.getAttribute("href")).toBe(`/client?c=${idDuNom("Margot Roy")}`);
    expect([...boite.querySelectorAll(".hc-puce")].map((a) => a.getAttribute("aria-label"))).toEqual(["Margot Roy, propriétaire", "Claire Martin, demi-pension", "Léa Petit"]);
  });
});
