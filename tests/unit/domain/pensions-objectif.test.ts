import { describe, expect, it } from "vitest";
import { formulesDuMois, idFormule } from "@/lib/domain/pensions-objectif";
import { planDuMois } from "@/lib/domain/plan-du-mois";
import { etatDuMois } from "@/lib/domain/etat-du-mois";
import { ajouterVente, recopier } from "@/lib/domain/objectifs";
import type { Objectif } from "@/lib/domain/types";

const cheval = (id: string, pension: number, pensionType?: string, p = {}) => ({ id, stableId: "s", name: id, entryDate: "2026-01-01", exitDate: null, isArchived: false, pension, pensionType, ...p });
const posee = (h: string, amount: number) => ({ id: `rev-pension-${h}-2026-11`, stableId: "s", horseId: h, categoryId: "c-p", amount, date: "2026-11-01", source: "recurring" });
const data = {
  horses: [cheval("a", 490, "pension travail"), cheval("b", 490, "Pension travail"), cheval("c", 520, "pension travail"), cheval("d", 300, "pré")],
  revenueCategories: [{ id: "c-p", name: "Pension" }],
  revenues: [posee("a", 490), posee("b", 490), posee("c", 520), posee("d", 300)],
  prestations: [],
  seances: [],
  abonnements: [],
  pensions: [],
  people: [],
  horseLinks: [],
};
const TRAVAIL = idFormule("Pension travail");
const obj = (cible: number, p: Partial<Objectif> = {}): Objectif => ({ id: "o1", mois: "2026-11", kind: "vente", prestationId: TRAVAIL, cible, prix: 490, sort: 1, ...p });
const plan = (objectifs: Objectif[], mois = "2026-11", fait = 1800, cible = 12000) => planDuMois({ data: { ...data, objectifs } as never, mois, ceMois: "2026-11", fait, cible });

describe("les pensions comme sous-objectif (30 novembre 2026)", () => {
  it("les formules du mois : une seule écriture, leur nombre, leur vrai montant, le prix le plus courant", () => {
    expect(formulesDuMois(data as never, "2026-11", "2026-11")).toEqual([
      { id: TRAVAIL, nom: "Pension travail", n: 3, montant: 1500, prix: 490 },
      { id: "pension:Pension pré", nom: "Pension pré", n: 1, montant: 300, prix: 300 },
    ]);
  });

  it("mois à venir : celles que l'app postera ; un cheval parti n'y est plus ; mois passé : seulement ce qui a été posté", () => {
    const parti = { ...data, horses: [...data.horses.slice(0, 2), cheval("c", 520, "pension travail", { exitDate: "2026-11-20", isArchived: true })] };
    expect(formulesDuMois(parti as never, "2026-12", "2026-11")).toMatchObject([{ id: TRAVAIL, n: 2, montant: 980 }]);
    expect(formulesDuMois(data as never, "2026-10", "2026-11")).toEqual([]);
  });

  it("5 visées, 3 là : 1 500 € réels + 2 × 490 €, et rien de compté deux fois", () => {
    const p = plan([obj(5)]);
    expect(p.ventes[0]).toMatchObject({ libelle: "Pension travail", dejaLa: 3, vise: 2480, apport: 2480 });
    expect([p.pensions, p.autres, p.total, p.manque]).toEqual([300, 0, 2780, 9220]);
    // Déjà tenu : le total est celui d'avant l'objectif.
    expect(plan([obj(2)]).total).toBe(plan([]).total);
    expect(plan([]).total).toBe(1800);
  });

  it("l'état des lieux : 3 sur 5, sans rythme au jour près, puis atteint", () => {
    const etat = (o: Objectif) => etatDuMois({ data: { ...data, objectifs: [o] } as never, mois: "2026-11", depart: 0, objectifNet: 0, fait: 1800, reste: 0, maintenant: new Date("2026-11-15T10:00:00"), eur: (n) => `${n} €` }).lignes[0];
    expect(etat(obj(5))).toMatchObject({ libelle: "Pension travail", fait: "3", sur: "5", attendu: null, statut: "afaire", detail: "encore 2, soit 980 € par mois" });
    expect(etat(obj(3)).statut).toBe("atteint");
  });

  it("le prix est gardé, et repris le mois suivant avec l'objectif", () => {
    const l = ajouterVente([], "2026-11", TRAVAIL, 5, () => "n1", 510);
    expect(l[0]).toMatchObject({ kind: "vente", prestationId: TRAVAIL, cible: 5, prix: 510 });
    const r = recopier(l, "2026-11", "2026-12", [], () => "n2");
    expect([r.n, r.retirees, r.list[1].prix, r.list[1].mois]).toEqual([1, 0, 510, "2026-12"]);
  });
});
