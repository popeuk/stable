import { describe, expect, it } from "vitest";
import { calculer, etapesUtiles, fraisParMois, habituelDuPlanning, moisVise, poserPlan } from "@/lib/domain/programme";
import { PROGRAMME_NEUF, enCours, recent } from "@/lib/domain/programme-etat";
import { planDuMois } from "@/lib/domain/plan-du-mois";
import type { Horse, Objectif, Prestation, RecurringExpense, Seance, StableData } from "@/lib/domain/types";

const cheval = (id: string, p: Partial<Horse> = {}): Horse => ({ id, stableId: "s", name: id, entryDate: "2026-01-01", exitDate: null, isArchived: false, ...p });
const frais = (p: Partial<RecurringExpense>): RecurringExpense => ({ id: "f", stableId: "s", label: "Foin", amount: 800, isShared: true, frequency: "monthly", startDate: "2026-01-01", endDate: null, source: "manual", ...p });
const pr = (p: Partial<Prestation>): Prestation => ({ id: "c", label: "Cours", price: 25, active: true, ...p });
const data = (p: Partial<StableData> = {}): StableData => ({ horses: [], revenues: [], directExpenses: [], sharedExpenses: [], revenueCategories: [{ id: "rev-0", name: "Pension" }], expenseCategories: [], recurringExpenses: [], ...p });
const JOUR = "2026-11-30";
let n = 0;
const id = () => `n${++n}`;

describe("le programme « ton objectif »", () => {
  it("vise le mois suivant quand celui-ci est presque fini", () => {
    expect(moisVise("2026-11-30")).toBe("2026-12");
    expect(moisVise("2026-12-31")).toBe("2027-01");
    expect(moisVise("2026-11-20")).toBe("2026-11");
  });

  it("ramène les frais au mois, sans ceux qui sont finis ni ceux d'un cheval parti", () => {
    const f = fraisParMois({ horses: [cheval("a", { isArchived: true })], recurringExpenses: [frais({}), frais({ amount: 1200, frequency: "yearly" }), frais({ amount: 300, frequency: "quarterly" }), frais({ amount: 999, endDate: "2026-09-30" }), frais({ isShared: false, horseId: "a", amount: 50 })] }, { year: 2026, month: 11 });
    expect(f).toEqual({ ecurie: 1000, chevaux: 0, total: 1000 });
  });

  it("il te faut, il rentre, il manque : chaque chose comptée une fois", () => {
    const d = data({
      horses: [cheval("a", { pension: 390, pensionType: "Pension box" }), cheval("b", { pension: 390, pensionType: "Pension box" }), cheval("m", { pensionType: "À moi" })],
      recurringExpenses: [frais({})],
      prestations: [pr({})],
    });
    const c = calculer(d, { ...PROGRAMME_NEUF, habituel: { c: 10 }, plan: { c: 4 } }, 1000, JOUR);
    expect(c.besoin).toBe(1800);
    expect(c.lignes.map((l) => [l.nom, l.n, l.montant, l.plus])).toEqual([["Pension box", 2, 780, 0], ["Cours", 10, 250, 4]]);
    expect([c.rentre, c.plan, c.manque]).toEqual([1030, 100, 670]);
  });

  it("une pension arrivée en cours de mois compte entière : c'est un mois normal", () => {
    expect(calculer(data({ horses: [cheval("a", { pension: 300, entryDate: "2026-11-28" })] }), PROGRAMME_NEUF, 0, JOUR).rentre).toBe(300);
  });

  it("une pension qu'elle ne propose pas encore devient une ligne à son prix", () => {
    const c = calculer(data(), { ...PROGRAMME_NEUF, plan: { "pension:Pension box": 2 }, planPrix: { "pension:Pension box": 400 } }, 0, JOUR);
    expect(c.lignes[0]).toMatchObject({ nom: "Pension box", n: 0, plus: 2, prix: 400 });
    expect(c.plan).toBe(800);
  });

  it("les forfaits et recettes qui reviennent comptent à part, une fois", () => {
    const c = calculer(data({ abonnements: [{ id: "f", personId: "p", prestationId: "c", kind: "annee", amount: 600, debut: "2026-09" }], recurringRevenues: [{ id: "r", stableId: "s", horseId: "", amount: 120, frequency: "yearly", startDate: "2026-01-01", source: "manual" }] }), PROGRAMME_NEUF, 0, JOUR);
    expect(c.regulier).toBe(70);
  });

  it("lit le mois normal dans le planning, sans les cavaliers au forfait", () => {
    const s = (date: string, people: string[]): Seance => ({ id: date, prestationId: "c", title: "", participants: people.map((personId) => ({ personId })), horseIds: [], date, start: "10:00", end: "11:00", status: "done", unitPrice: 25, rev: 1 }) as Seance;
    const d = { prestations: [pr({})], abonnements: [{ id: "f", personId: "fo", prestationId: "c", kind: "mois" as const, amount: 80, debut: "2026-01" }], seances: [s("2026-10-03", ["x", "y", "fo"]), s("2026-09-03", ["x", "y", "z", "w"]), s("2026-11-03", ["x"])] };
    expect(habituelDuPlanning(d, "2026-11")).toEqual({ c: 3 });
  });

  it("saute l'écran du manque quand tout rentre, et celui des noms sans cheval à nommer", () => {
    expect(etapesUtiles({ besoin: 100, rentre: 100 }, false)).toEqual(["frais", "toi", "objectif", "rentre", "manque", "plan"]);
    expect(etapesUtiles({ besoin: 100, rentre: 50 }, true)).toContain("noms");
  });

  it("pose le chiffre et un sous-objectif par ligne, sans toucher au reste", () => {
    const d = data({ horses: [cheval("a", { pension: 390, pensionType: "Pension box" })], recurringExpenses: [frais({})], prestations: [pr({})] });
    const c = calculer(d, { ...PROGRAMME_NEUF, habituel: { c: 10 }, plan: { c: 4, "pension:Pension box": 1 } }, 1000, JOUR);
    const avant: Objectif[] = [{ id: "t", mois: "2026-12", kind: "tache", title: "Avis", sort: 1 }, { id: "v", mois: "2026-12", kind: "vente", prestationId: "c", cible: 3, sort: 2 }, { id: "z", mois: "2026-12", kind: "vente", prestationId: "autre", cible: 3, sort: 3 }];
    const out = poserPlan(avant, "2026-12", c, id);
    expect(out.find((o) => o.kind === "ca")?.cible).toBe(1800);
    expect(out.filter((o) => o.kind === "vente").map((o) => [o.prestationId, o.cible]).sort()).toEqual([["autre", 3], ["c", 14], ["pension:Pension box", 2]]);
    expect(out.some((o) => o.id === "t")).toBe(true);
    // Le Suivi lit le même plan : 2 pensions et 14 cours.
    const p = planDuMois({ data: { ...d, objectifs: out }, mois: "2026-12", ceMois: "2026-11", fait: 0, cible: 1800 });
    expect(p.total).toBe(c.rentre + c.plan);
  });

  it("en cours, puis récent pendant une semaine", () => {
    expect(enCours(null)).toBe(false);
    expect(enCours({ ...PROGRAMME_NEUF, fini: "2026-12" })).toBe(false);
    expect(recent({ ...PROGRAMME_NEUF, at: "2026-11-24" }, JOUR)).toBe(true);
    expect(recent({ ...PROGRAMME_NEUF, at: "2026-11-23" }, JOUR)).toBe(false);
  });
});
