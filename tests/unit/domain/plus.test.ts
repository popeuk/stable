import { describe, expect, it } from "vitest";
import { buildDemoData } from "@/lib/data/demo-data";
import { aValider } from "@/lib/domain/compte-auto";
import { argentDuPlus, chevauxAPrevoir, gensPour, lundi, offresDeLaFiche, parUsage, prestationsDuPlus, proposee, soinsDuPlus, titresDuPlus } from "@/lib/domain/plus";
import { dayItems, finSeance, joursSeance, revenuesForSeance, seanceToValidate } from "@/lib/domain/seances";
import type { CareEvent } from "@/lib/domain/care";
import type { Prestation, Seance, StableData } from "@/lib/domain/types";

const T = "2026-11-30"; // un lundi
const presta = (id: string, label: string, p: Partial<Prestation> = {}): Prestation => ({ id, label, price: 0, active: true, ...p });
const seance = (p: Partial<Seance>): Seance => ({ id: "s" + Math.random(), prestationId: "a", title: "x", participants: [], horseIds: [], date: T, start: "10:00", end: "11:00", status: "planned", unitPrice: 0, rev: 1, ...p });
const soin = (p: Partial<CareEvent>): CareEvent => ({ id: "c" + Math.random(), stableId: "s", horseId: "h1", kind: "soin", date: T, ...p }) as CareEvent;
const vide = (): StableData => ({ ...buildDemoData(new Date(T + "T12:00:00")), prestations: [], seances: [], careEvents: [], tasks: [], revenues: [], directExpenses: [], sharedExpenses: [], prixClients: [], people: [], tariffs: {} }) as StableData;

describe("l'ordre : souvent et récemment, repesé le lundi", () => {
  it("le lundi de la semaine", () => {
    expect(lundi(T)).toBe(T);
    expect(lundi("2026-12-06")).toBe(T);
  });
  it("un usage récent passe devant de vieux usages plus nombreux", () => {
    const u = [...["2026-07-01", "2026-07-08", "2026-07-15"].map((date) => ({ l: "Stage été", date })), ...["2026-11-20", "2026-11-24"].map((date) => ({ l: "Location", date }))];
    expect(parUsage(u, T).map((x) => x.l)).toEqual(["Location", "Stage été"]);
  });
  it("ne bouge pas dans la semaine, mais un premier mot arrive tout de suite", () => {
    const base = [{ l: "A", date: "2026-11-20" }, { l: "A", date: "2026-11-21" }, { l: "B", date: "2026-11-22" }];
    const semaine = [...base, ...["2026-11-30", "2026-12-01", "2026-12-02"].map((date) => ({ l: "B", date })), { l: "C", date: "2026-12-02" }];
    expect(parUsage(semaine, "2026-12-03").map((x) => x.l)).toEqual(["A", "B", "C"]);
    expect(parUsage(semaine, "2026-12-08").map((x) => x.l)[0]).toBe("B");
  });
});

describe("ses prestations, et elles seules", () => {
  it("une prestation d'exemple sans prix, jamais choisie ni employée, n'est pas proposée", () => {
    const d = { ...vide(), prestations: [presta("prest-cours", "Cours d’équitation", { hasFormat: true }), presta("prest-balade", "Balade encadrée", { choisie: true }), presta("prest-travail", "Travail", { price: 30 }), presta("p9", "Location")] };
    expect(d.prestations.map((p) => proposee(p, d))).toEqual([false, true, true, true]);
    expect(prestationsDuPlus(d, T).map((c) => c.label)).toEqual(["Balade encadrée", "Travail", "Location"]);
    expect(proposee(d.prestations[0], { ...d, tariffs: { cours_collectif: 22 } })).toBe(true);
    expect(proposee(d.prestations[0], { ...d, seances: [seance({ prestationId: "prest-cours" })] })).toBe(true);
  });
  it("retirée, elle sort ; la plus employée passe devant ; la durée suit", () => {
    const d = { ...vide(), prestations: [presta("a", "Stage", { duree: "jours", price: 290 }), presta("b", "Location", { price: 15 }), presta("c", "Vieux", { active: false })], seances: ["2026-11-05", "2026-11-12"].map((date) => seance({ prestationId: "b", date, status: "done" })) };
    expect(prestationsDuPlus(d, T).map((c) => [c.label, c.duree])).toEqual([
      ["Location", "heures"],
      ["Stage", "jours"],
    ]);
  });
  it("les offres viennent des cours et des stages de la fiche ; un prix au mois n'est pas un prix de séance", () => {
    const o = offresDeLaFiche({
      cours: [
        { nom: "Cours particulier", description: "", prix: "38 €", unite: "seance" },
        { nom: "Baby poney", description: "", prix: "45", unite: "mois" },
        { nom: " ", description: "", prix: "", unite: "" },
      ],
      stages: [{ vacances: "", nom: "Stage poney", description: "", prix: "180,50", places: "" }],
    });
    expect(o).toEqual([
      { label: "Cours particulier", price: 38, duree: "heures" },
      { label: "Baby poney", price: undefined, duree: "heures" },
      { label: "Stage poney", price: 180.5, duree: "jours" },
    ]);
    expect(offresDeLaFiche(null)).toEqual([]);
  });
  it("les habitués du même créneau d'abord", () => {
    const people = ["Ana", "Bob", "Cid"].map((name, i) => ({ id: "p" + i, name, role: "cavalier" as const, active: true }));
    const seances = [seance({ date: "2026-11-24", start: "18:00", participants: [{ personId: "p2" }] }), seance({ date: "2026-11-25", start: "10:00", participants: [{ personId: "p1" }] })];
    expect(gensPour({ people, seances }, "a", "2026-12-01", "18:00")).toEqual(["Cid", "Bob", "Ana"]);
    expect(gensPour({ people, seances }, undefined, T, "")).toEqual(["Ana", "Bob", "Cid"]);
  });
});

describe("ses soins", () => {
  it("un soin tapé à la main revient, avec qui vient et le dernier prix ; les courants ensuite", () => {
    const careEvents = [soin({ label: "Parage", date: "2026-11-02", cost: 45, provider: "Élise" }), soin({ label: "parage", date: "2026-09-20", cost: 40 }), soin({ kind: "ferrure", date: "2026-10-01", cost: 85 })];
    const s = soinsDuPlus({ careEvents }, T);
    expect(s[0]).toMatchObject({ label: "Parage", kind: "soin", custom: "Parage", price: 45, provider: "Élise" });
    expect(s[1]).toMatchObject({ label: "Maréchal", kind: "ferrure", custom: "", price: 85 });
    expect(s.slice(2).every((x) => x.courant)).toBe(true);
    expect(s.filter((x) => x.kind === "ferrure")).toHaveLength(1);
    expect(s).toHaveLength(7);
  });
  it("noté sans cheval (un rendez-vous), il compte aussi ; un cours n'est pas un soin", () => {
    const tasks = [{ id: "t", kind: "rdv" as const, title: "Coprologie", listId: "l", labels: ["Chevaux"], forWho: [], due: "2026-11-10", sort: 0, checklist: [], comments: [] }];
    const s = soinsDuPlus({ careEvents: [soin({ kind: "cours_collectif" })], tasks }, T);
    expect(s[0]).toMatchObject({ label: "Coprologie", custom: "Coprologie" });
    expect(s.some((x) => x.kind === "cours_collectif")).toBe(false);
    expect(titresDuPlus({ tasks }, T)).toEqual([]);
  });
  it("à prévoir : le rythme de ce cheval-là, jamais s'il est déjà prévu ni sur une seule fois", () => {
    const mk = (horseId: string, ...ds: string[]) => ds.map((date) => soin({ kind: "ferrure", horseId, date }));
    const careEvents = [...mk("a", "2026-09-08", "2026-10-20"), ...mk("b", "2026-11-25"), ...mk("c", "2026-09-08", "2026-10-20", "2026-12-03"), ...mk("d", "2026-11-01", "2026-11-28")];
    expect([...chevauxAPrevoir({ careEvents }, { kind: "ferrure", custom: "" }, T)]).toEqual(["a"]);
  });
});

describe("son argent", () => {
  it("ses mots et le dernier montant ; ni les soins, ni les séances, ni les pensions", () => {
    const d = {
      ...vide(),
      careEvents: [soin({ expenseId: "e2" })],
      sharedExpenses: [{ id: "x", stableId: "s", label: "Foin en balles", totalAmount: 620, periodMonth: 11, periodYear: 2026, distributionMode: "equal" as const, source: "manual" as const, allocations: [], date: "2026-11-01" }],
      directExpenses: [
        { id: "e1", stableId: "s", horseId: "", label: "Réparation du tracteur", amount: 350, date: "2026-10-01", source: "manual" as const },
        { id: "e2", stableId: "s", horseId: "h1", label: "Ferrure", amount: 85, date: "2026-11-01", source: "manual" as const },
      ],
      revenues: [
        { id: "r1", stableId: "s", horseId: "", amount: 40, date: "2026-11-02", note: "Vente de fumier", source: "manual" as const },
        { id: "r2", stableId: "s", horseId: "h1", amount: 25, date: "2026-11-02", note: "Cours", source: "manual" as const, seanceId: "z" },
      ],
    };
    const o = argentDuPlus(d, "out", T);
    expect(o.slice(0, 2)).toEqual([
      { key: "foin en balles", label: "Foin en balles", montant: 620, hors: undefined },
      { key: "reparation du tracteur", label: "Réparation du tracteur", montant: 350, hors: true },
    ]);
    expect(o.some((x) => x.label === "Ferrure" || x.label === "Foin")).toBe(false);
    const i = argentDuPlus(d, "in", T);
    expect(i[0]).toMatchObject({ label: "Vente de fumier", montant: 40 });
    expect(i.some((x) => x.label === "Cours")).toBe(false);
  });
  it("un compte neuf ne voit que des mots courants", () => {
    expect(argentDuPlus(vide(), "out", T).every((x) => x.courant)).toBe(true);
    expect(soinsDuPlus(vide(), T).every((x) => x.courant)).toBe(true);
    expect(prestationsDuPlus(vide(), T)).toEqual([]);
  });
});

describe("une prestation sur plusieurs jours", () => {
  const s = seance({ id: "st", date: "2026-12-05", dateFin: "2026-12-07", journee: true, start: "09:00", end: "18:00", unitPrice: 290, participants: [{ personId: "p1" }, { personId: "p2" }] });
  const d = { ...vide(), seances: [s], people: [] } as StableData;
  it("se voit chaque jour, son prix une seule fois", () => {
    expect(joursSeance(s)).toBe(3);
    const j = ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"].map((x) => dayItems(d, x, T, "08:00"));
    expect(j.map((x) => x.length)).toEqual([0, 1, 1, 1, 0]);
    expect(j[1][0].sub).toContain("jour 1 sur 3");
    expect(j[3][0].sub).toContain("jour 3 sur 3");
    expect(j.flat().reduce((t, i) => t + (i.money ?? 0), 0)).toBe(580);
    expect(j[1][0].start).toBeUndefined();
  });
  it("se valide après le dernier jour, une fois, et compte une recette par personne", () => {
    expect(seanceToValidate(s, "2026-12-06", "20:00")).toBe(false);
    expect(seanceToValidate(s, "2026-12-07", "17:00")).toBe(false);
    expect(seanceToValidate(s, "2026-12-07", "18:00")).toBe(true);
    expect(aValider(d, "2026-12-08", "09:00").map((j) => [j.date, j.total])).toEqual([["2026-12-07", 580]]);
    let n = 0;
    expect(revenuesForSeance({ ...s, status: "done" }, d, () => "r" + n++, "s").reduce((t, r) => t + r.amount, 0)).toBe(580);
  });
  it("une date de fin avant le début ne compte pas", () => {
    expect(finSeance({ date: "2026-12-05", dateFin: "2026-12-01" })).toBe("2026-12-05");
  });
});
