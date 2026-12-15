// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDemoData } from "@/lib/data/demo-data";
import { draftFor, habitudes } from "@/lib/domain/ajouter";
import { defaire, enregistrer, poser } from "@/components/bs/noter-enregistrer";
import { useDataStore } from "@/stores/data-store";

/** Le + écrit, refait et défait un ajout : rien ne reste en trop, rien d'autre ne part. */
const T = "2026-11-30";
const st = () => useDataStore.getState();
const ctx = () => ({ h: habitudes(st(), T), horses: st().horses.filter((h) => !h.isArchived), prenom: "Claire" });
const compte = () => Object.fromEntries((["seances", "careEvents", "revenues", "directExpenses", "sharedExpenses", "recurringExpenses", "tasks", "prestations", "people"] as const).map((k) => [k, (st()[k] ?? []).length]));

// Le test se passe le 30 novembre : un soin du 2 décembre est à venir, pas déjà payé.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T + "T12:00:00"));
  useDataStore.setState({ ...buildDemoData(new Date(T + "T12:00:00")), recurringExpenses: [] });
});

afterEach(() => vi.useRealTimers());

describe("le + enregistre et défait", () => {
  it("un stage de trois jours avec un nouveau client : une séance, une prestation, une personne", () => {
    const avant = compte();
    const d = { ...draftFor("seance", ctx().h, T, { date: "2026-12-05" }), coursKey: null, custom: "Stage d’écriture", price: 120, places: null, journee: true, duree: "jours" as const, dateFin: "2026-12-07", rep: "weekly" as const, cav: ["Zoé Nouvelle"] };
    const { r, pose } = poser(() => enregistrer(d, ctx()));
    expect(r.ou).toBe("planning");
    expect(compte()).toEqual({ ...avant, seances: avant.seances + 1, prestations: avant.prestations + 1, people: avant.people + 1 });
    const s = st().seances!.find((x) => x.id === pose.seances![0])!;
    expect(s).toMatchObject({ date: "2026-12-05", dateFin: "2026-12-07", journee: true, unitPrice: 120, title: "Stage d’écriture" });
    expect(st().prestations!.find((p) => p.id === s.prestationId)).toMatchObject({ duree: "jours", choisie: true, price: 120 });
    // Déplacé, il garde ses trois jours.
    st().updateSeance(s.id, { date: "2026-12-12" }, "one");
    expect(st().seances!.find((x) => x.id === s.id)!.dateFin).toBe("2026-12-14");
    defaire(pose);
    expect(compte()).toEqual(avant);
  });
  it("chaque semaine : la série entière se défait, et ce qu'un autre appareil a écrit reste", () => {
    const avant = compte();
    const d = { ...draftFor("seance", ctx().h, T, { date: "2026-12-01" }), rep: "weekly" as const };
    const { pose } = poser(() => enregistrer(d, ctx()));
    expect(pose.seances!.length).toBeGreaterThan(10);
    st().ensurePerson("Arrivée d’ailleurs", "cavalier");
    defaire(pose);
    expect(compte()).toEqual({ ...avant, people: avant.people + 1 });
  });
  it("un soin à son nom, qui revient : l'échéance est notée, pas un faux rendez-vous", () => {
    const avant = compte();
    const horse = ctx().horses[0].id;
    const d = { ...draftFor("soin", ctx().h, T), care: "soin" as const, custom: "Parage", horseIds: [horse], price: 45, provider: "Élise", date: "2026-12-02", revientJours: 42 };
    const { pose } = poser(() => enregistrer(d, ctx()));
    expect(compte()).toEqual({ ...avant, careEvents: avant.careEvents + 1 });
    expect(st().careEvents!.find((e) => e.id === pose.careEvents![0])).toMatchObject({ label: "Parage", provider: "Élise", nextDue: "2027-01-13" });
    defaire(pose);
    expect(compte()).toEqual(avant);
  });
  it("une dépense d'un poste déjà estimé demande « dedans ? » sans rien écrire", () => {
    const cat = st().expenseCategories.find((c) => c.name === "Foin")!;
    useDataStore.setState({ recurringExpenses: [{ id: "r", stableId: "s", label: "Foin", amount: 300, categoryId: cat.id, isShared: true, distributionMode: "equal", frequency: "monthly", startDate: "2026-01-01", endDate: null, source: "manual" }] as never });
    const avant = compte();
    const d = { ...draftFor("argent", ctx().h, T), label: "Foin", amount: 350, pour: "ecurie" as const };
    const { r, pose } = poser(() => enregistrer(d, ctx()));
    expect(r.question).toMatchObject({ nom: "Foin", montant: 300 });
    expect(pose).toEqual({});
    expect(compte()).toEqual(avant);
    const b = poser(() => enregistrer(d, { ...ctx(), dedans: true, dansMois: 2 }));
    expect(st().sharedExpenses.find((x) => x.id === b.pose.sharedExpenses![0])).toMatchObject({ totalAmount: 350, dansEstimation: true, dansMois: 2 });
  });
});
