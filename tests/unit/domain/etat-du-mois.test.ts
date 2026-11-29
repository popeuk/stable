import { describe, expect, it } from "vitest";
import { etatDuMois } from "@/lib/domain/etat-du-mois";
import type { Objectif, Seance } from "@/lib/domain/types";

const eur = (n: number) => `${n} €`;
const obj = (p: Partial<Objectif>): Objectif => ({ id: "o", mois: "2026-11", kind: "tache", sort: 1, ...p });
const seance = (p: Partial<Seance>): Seance => ({ id: "s", prestationId: "pr", title: "Cours", participants: [], horseIds: ["h1"], date: "2026-11-05", start: "10:00", end: "11:00", status: "done", unitPrice: 30, rev: 1, ...p }) as Seance;
const prestations = [{ id: "pr", label: "Cours d’équitation", price: 30, active: true }] as never;

const etat = (e: { objectifs?: Objectif[]; seances?: Seance[]; jour?: string; mois?: string; depart?: number; net?: number; fait?: number; reste?: number }) =>
  etatDuMois({
    data: { objectifs: e.objectifs ?? [], seances: e.seances ?? [], prestations },
    mois: e.mois ?? "2026-11",
    depart: e.depart ?? 0,
    objectifNet: e.net ?? 0,
    fait: e.fait ?? 0,
    reste: e.reste ?? 0,
    maintenant: new Date(`${e.jour ?? "2026-11-15"}T10:00:00`),
    eur,
  });

describe("état des lieux des objectifs du mois (30 novembre 2026)", () => {
  it("sans objectif : aucune ligne, « Pas encore d’objectif pour novembre »", () => {
    const e = etat({});
    expect(e.lignes).toEqual([]);
    expect(e.phrase).toBe("Pas encore d’objectif pour novembre.");
  });

  it("le 15 novembre (50 % du mois) : 2 000 sur 3 000 est en avance, 1 500 dans le rythme, 900 en retard avec ce qu'il faut par jour", () => {
    const ca = [obj({ id: "ca", kind: "ca", cible: 3000, sort: 0 })];
    const avance = etat({ objectifs: ca, fait: 2000 }).lignes[0];
    expect([avance.statut, avance.attendu, avance.pct]).toEqual(["avance", 50, 67]);
    expect(etat({ objectifs: ca, fait: 1500 }).lignes[0].statut).toBe("rythme");
    const retard = etat({ objectifs: ca, fait: 900 });
    expect(retard.lignes[0].statut).toBe("retard");
    // 2 100 € sur 16 jours (du 15 au 30 compris) : 132 € par jour.
    expect(retard.lignes[0].detail).toBe("encore 2100 €, soit 132 € par jour");
    expect(retard.phrase).toBe("0 sur 1 objectif tenu, 1 en retard sur le rythme.");
  });

  it("le réglage de départ sert de chiffre visé ; atteint : ce qui dépasse", () => {
    const l = etat({ depart: 1000, fait: 1200 }).lignes[0];
    expect([l.libelle, l.statut, l.detail, l.pct]).toEqual(["Chiffre d’affaires", "atteint", "200 € au-dessus", 100]);
  });

  it("ce qu'il doit rester : sans rythme (les frais tombent par à-coups)", () => {
    const l = etat({ net: 1000, reste: 842 }).lignes[0];
    expect([l.kind, l.statut, l.attendu, l.detail]).toEqual(["net", "afaire", null, "encore 158 €"]);
    expect(etat({ net: 1000, reste: 1100 }).lignes[0].statut).toBe("atteint");
  });

  it("ventes par prestation et tâches : une ligne chacune, les prévues dites", () => {
    const e = etat({
      objectifs: [obj({ id: "v", kind: "vente", prestationId: "pr", cible: 10 }), obj({ id: "t1", title: "Commander le foin", doneAt: "2026-11-02T10:00:00" }), obj({ id: "t2", title: "Réparer la clôture" })],
      seances: [seance({ id: "a" }), seance({ id: "b" }), seance({ id: "c", status: "planned" as never, date: "2026-11-20" })],
    });
    expect(e.lignes.map((l) => [l.libelle, l.statut])).toEqual([
      ["Cours d’équitation", "retard"],
      ["Commander le foin", "fait"],
      ["Réparer la clôture", "afaire"],
    ]);
    expect(e.lignes[0].detail).toBe("encore 8 · 1 prévue dans le planning");
    expect(e.tenues).toBe(1);
  });

  it("mois passé : pas de rythme, atteint ou pas ; mois à venir : rien n'est encore compté", () => {
    const passe = etat({ mois: "2026-10", objectifs: [obj({ id: "ca", mois: "2026-10", kind: "ca", cible: 3000, sort: 0 })], fait: 2500 });
    expect([passe.quand, passe.lignes[0].statut, passe.lignes[0].attendu, passe.lignes[0].detail]).toEqual(["passe", "manque", null, "il a manqué 500 €"]);
    expect(passe.phrase).toBe("Mois terminé : 0 sur 1 objectif tenu.");
    const avenir = etat({ mois: "2026-12", depart: 3000 });
    expect([avenir.quand, avenir.lignes[0].statut, avenir.phrase]).toEqual(["avenir", "avenir", "1 objectif, rien n’est encore compté."]);
  });

  it("dernier jour : ce qui manque est « à faire aujourd'hui »", () => {
    const l = etat({ jour: "2026-11-30", objectifs: [obj({ id: "ca", kind: "ca", cible: 7000, sort: 0 })], fait: 5475 }).lignes[0];
    expect([l.statut, l.attendu, l.detail]).toEqual(["retard", 100, "encore 1525 €, à faire aujourd’hui"]);
  });
});
