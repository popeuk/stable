import { describe, expect, it } from "vitest";
import { convertirClos } from "@/lib/import/clos/convertir";
import { cleRegroupement, REGROUPEMENTS } from "@/lib/import/clos/regrouper";
import { lireSauvegarde } from "@/lib/domain/valider";
import { ensurePensionsContrats } from "@/lib/domain/pensions-contrats";
import { ensurePensions, premierMoisARattraper } from "@/lib/domain/autopilot";
import { ensureForfaits } from "@/lib/domain/forfaits";
import { monthBreakdown } from "@/lib/domain/ticket";
import { billsFor } from "@/lib/domain/billing";
import { seanceAmount } from "@/lib/domain/seances";
import { figerPrixPropres, prixDe } from "@/lib/domain/prix-client";
import type { SourceClos } from "@/lib/import/clos/types";
import type { StableData } from "@/lib/domain/types";
import { JEU, NOW } from "./clos-jeu";
// @ts-expect-error : module .mts de l'outil, sans déclaration de types
import { rapportMarkdown } from "../../../scripts/import-clos/convertir.mts";

// Le magasin de l'app se charge avec un localStorage minimal (comme les autres essais).
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: object }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
};
const { migrerDonnees, VERSION_DONNEES } = await import("@/stores/data-store");
const { VERSION_REGLAGES } = await import("@/stores/settings-store");

/**
 * Un Clos fictif aux prestations éclatées : un prix par façon de monter.
 * Noms et montants inventés. L'import a lieu le 28 novembre 2026 (NOW).
 */
const A = "r0000000-0000-4000-8000-00000000000a";
const B = "r0000000-0000-4000-8000-00000000000b";
const C = "r0000000-0000-4000-8000-00000000000c";
const D = "r0000000-0000-4000-8000-00000000000d";

let n = 0;
const cours = (prestation_id: string, prestation: string, clients: string[], date: string, status: "done" | "planned" | "cancelled" = "done", start_time = "17:00"): SourceClos["cours"][number] => ({
  id: `s0000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  title: prestation,
  prestation_id,
  prestation,
  format: null,
  places: 6,
  clients,
  date,
  start_time,
  end_time: "18:00",
  status,
  rev: 1,
});

const CLOS: SourceClos = {
  ...JEU,
  clients: [
    { id: A, name: "Alix Martin", active: true },
    { id: B, name: "Basile Roux", active: true },
    { id: C, name: "Camille Petit", active: true },
    { id: D, name: "Dominique Faure", active: true },
  ],
  fiches: [],
  clientChevaux: [],
  pensions: [],
  mouvements: [],
  soins: [],
  chevaux: [],
  ecurie: null,
  prestations: [
    { id: "cours-collectif", label: "Cours collectif", prix: 20, active: true, sort: 1 },
    { id: "cc-perso", label: "Cours cheval perso - COLLECTIF", prix: 30, active: true, sort: 2 },
    { id: "cc-loc", label: "Cours + loc cheval - COLLECTIF", prix: "35", active: true, sort: 3 },
    { id: "cours-part", label: "Cours Particulier", prix: 30, active: true, sort: 4 },
    { id: "cp-perso", label: "Cours cheval perso - PARTICULIER", prix: 40, active: true, sort: 5 },
    { id: "cp-loc", label: "Cours + loc cheval - PARTICULIER", prix: 50, active: true, sort: 6 },
    { id: "transport-vieux", label: "transport", prix: 15, active: false, sort: 7 },
    { id: "transport", label: "Transport", prix: 0, active: true, sort: 8 },
    { id: "transport-2", label: "  transport ", prix: null, active: false, sort: 9 },
    { id: "stage", label: "Stage à la journée", prix: 60, active: true, sort: 10 },
  ],
  // Dominique a un prix propre au Clos sur une prestation regroupée, sans séance faite.
  clientPrix: [{ client_id: D, prestation_id: "cc-perso", prix: 28 }],
  cours: [
    // Alix : deux fois 35 €, une fois 20 € : son prix propre est 35 €.
    cours("cc-loc", "Cours + loc cheval - COLLECTIF", ["Alix Martin"], "2026-10-03"),
    cours("cc-loc", "Cours + loc cheval - COLLECTIF", ["Alix Martin", "Camille Petit"], "2026-10-10"),
    cours("cours-collectif", "Cours collectif", ["Alix Martin", "Camille Petit", "Basile Roux"], "2026-10-17"),
    // Basile : 30 € puis 35 €, à égalité : le plus récent l'emporte (35 €).
    cours("cc-perso", "Cours cheval perso - COLLECTIF", ["Basile Roux"], "2026-10-24"),
    cours("cc-loc", "Cours + loc cheval - COLLECTIF", ["Basile Roux"], "2026-11-07"),
    // Camille : au cours particulier, 40 € deux fois.
    cours("cp-perso", "Cours cheval perso - PARTICULIER", ["Camille Petit"], "2026-11-04"),
    cours("cp-perso", "Cours cheval perso - PARTICULIER", ["Camille Petit"], "2026-11-12"),
    cours("cours-part", "Cours Particulier", ["Basile Roux"], "2026-11-13"),
    // Transport : l'ancien, inactif, à 15 €.
    cours("transport-vieux", "transport", ["Camille Petit"], "2026-09-12"),
    cours("transport", "Transport", ["Alix Martin"], "2026-11-14"),
    // Une annulée ne compte pas.
    cours("cc-perso", "Cours cheval perso - COLLECTIF", ["Alix Martin"], "2026-11-21", "cancelled"),
    // Le stage reste à part.
    cours("stage", "Stage à la journée", ["Alix Martin", "Basile Roux"], "2026-11-15"),
    // À venir : Alix au cours collectif (20 €) prend son prix propre ; au cours à 30 €, elle garde 30 €.
    cours("cours-collectif", "Cours collectif", ["Alix Martin", "Camille Petit"], "2026-12-05", "planned"),
    cours("cc-perso", "Cours cheval perso - COLLECTIF", ["Alix Martin"], "2026-12-12", "planned"),
    // Dominique, à venir au cours collectif : son prix du Clos (28 €).
    cours("cours-collectif", "Cours collectif", ["Dominique Faure"], "2026-12-19", "planned"),
    // Prévue, venue du cours « + loc » à 50 € (index 15).
    cours("cp-loc", "Cours + loc cheval - PARTICULIER", ["Basile Roux"], "2026-12-03", "planned"),
    // Passée mais pas encore validée, venue du cours « + loc » à 35 € (index 16).
    cours("cc-loc", "Cours + loc cheval - COLLECTIF", ["Basile Roux"], "2026-11-26", "planned"),
  ],
  objectifs: [
    { id: "o0000000-0000-4000-8000-000000000001", mois: "2026-11", kind: "vente", prestation_id: "cours-collectif", cible: 10, sort: 1 },
    { id: "o0000000-0000-4000-8000-000000000002", mois: "2026-11", kind: "vente", prestation_id: "cc-loc", cible: 5, sort: 2 },
    { id: "o0000000-0000-4000-8000-000000000003", mois: "2026-11", kind: "vente", prestation_id: "cc-perso", cible: "2", sort: 3 },
    { id: "o0000000-0000-4000-8000-000000000004", mois: "2026-10", kind: "vente", prestation_id: "cp-loc", cible: 3, sort: 1 },
    { id: "o0000000-0000-4000-8000-000000000005", mois: "2026-11", kind: "vente", prestation_id: "stage", cible: 2, sort: 4 },
    // Un vrai doublon (même prestation du Clos, même mois) reste un doublon.
    { id: "o0000000-0000-4000-8000-000000000006", mois: "2026-11", kind: "vente", prestation_id: "cc-loc", cible: 7, sort: 5 },
  ],
  demandes: [],
};

type Sauvegarde = { "be-stable-data": { state: StableData & Record<string, unknown> } };
const donnees = (s: unknown) => (s as Sauvegarde)["be-stable-data"].state;
const apres = convertirClos(CLOS, NOW);
const avant = convertirClos(CLOS, NOW, { regrouper: false });
const d = donnees(apres.sauvegarde);
const d0 = donnees(avant.sauvegarde);
const personne = (nom: string) => d.people!.find((p) => p.name === nom)!;
const prest = (label: string) => d.prestations!.find((p) => p.label === label)!;
const seanceDe = (id: string) => d.seances!.find((s) => s.id === `clos-cours-${id}`)!;
const seanceAvant = (id: string) => d0.seances!.find((s) => s.id === `clos-cours-${id}`)!;

/** La reprise dans l'app, puis l'autopilote comme à l'ouverture, le jour de l'import. */
function reprendre(sauvegarde: unknown): StableData {
  const lu = lireSauvegarde(JSON.stringify(sauvegarde), { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES });
  if (!lu.ok) throw new Error(lu.raison);
  const r = migrerDonnees(lu.data, lu.versionDonnees) as StableData & { pensionsAu?: string };
  const today = "2026-11-28";
  const depuis = premierMoisARattraper(r, today, r.pensionsAu);
  const postees = [...ensurePensions(r, today, [], depuis), ...ensurePensionsContrats(r, today, [], depuis), ...ensureForfaits(r, today, "demo-stable", [], depuis)];
  return { ...r, revenues: [...r.revenues, ...postees] };
}

describe("regrouper les prestations du Clos à l'import", () => {
  it("la table de regroupement porte les libellés exacts du Clos", () => {
    expect(REGROUPEMENTS.map((g) => g.libelle)).toEqual(["Cours collectif", "Cours particulier", "Transport"]);
    expect(REGROUPEMENTS[0].membres).toEqual(["Cours collectif", "Cours cheval perso - COLLECTIF", "Cours + loc cheval - COLLECTIF"]);
    expect(REGROUPEMENTS[1].membres).toEqual(["Cours Particulier", "Cours cheval perso - PARTICULIER", "Cours + loc cheval - PARTICULIER"]);
    expect(REGROUPEMENTS[2].membres).toEqual(["Transport"]);
  });

  it("normalise casse, accents, espaces et tirets", () => {
    expect(cleRegroupement("  Cours  cheval perso – collectif ")).toBe(cleRegroupement("Cours cheval perso - COLLECTIF"));
    expect(cleRegroupement("Cours-Particulier")).toBe(cleRegroupement("cours particulier"));
    expect(cleRegroupement("Coürs collectif")).toBe(cleRegroupement("Cours collectif"));
    expect(cleRegroupement("transport")).toBe(cleRegroupement("Transport"));
  });

  it("une seule prestation par groupe, au prix et à l'identifiant du membre de base", () => {
    const labels = d.prestations!.map((p) => p.label);
    expect(labels.filter((l) => /cours collectif/i.test(l))).toEqual(["Cours collectif"]);
    expect(labels.some((l) => /perso|loc cheval/i.test(l))).toBe(false);
    expect(prest("Cours collectif")).toMatchObject({ id: "clos-prestations-cours-collectif", price: 20, active: true });
    // « Cours Particulier » est rapproché du cours d'exemple de l'écurie neuve : son identifiant est gardé.
    expect(prest("Cours particulier")).toMatchObject({ id: d0.prestations!.find((p) => p.label === "Cours Particulier")!.id, price: 30, active: true });
    expect(labels.filter((l) => /transport/i.test(l))).toEqual(["Transport"]);
    expect(prest("Transport")).toMatchObject({ id: "clos-prestations-transport", price: 0, active: true });
    expect(prest("Stage à la journée")).toMatchObject({ id: "clos-prestations-stage", price: 60 });
    expect(d.prestations!.length).toBe(d0.prestations!.length - 6);
  });

  it("le groupe est actif dès qu'un membre l'est, inactif sinon", () => {
    const tousInactifs = { ...CLOS, prestations: CLOS.prestations.map((p) => (/transport/i.test(p.label) ? { ...p, active: false } : p)) };
    const x = donnees(convertirClos(tousInactifs, NOW).sauvegarde);
    const t = x.prestations!.filter((p) => /transport/i.test(p.label));
    expect(t).toHaveLength(1);
    // Sans membre actif : le premier dans l'ordre du Clos sert de base.
    expect(t[0]).toMatchObject({ id: "clos-prestations-transport-vieux", label: "Transport", active: false, price: 15 });
  });

  it("chaque séance regroupée pointe vers le groupe ; une séance faite ou annulée garde son prix figé", () => {
    const groupe = prest("Cours collectif").id;
    for (const k of CLOS.cours) {
      const s = seanceDe(k.id);
      const s0 = seanceAvant(k.id);
      if (k.status !== "planned") expect(s.unitPrice).toBe(s0.unitPrice);
      expect(s.date).toBe(s0.date);
      if (["cours-collectif", "cc-perso", "cc-loc"].includes(k.prestation_id!)) expect(s.prestationId).toBe(groupe);
    }
    expect(seanceDe(CLOS.cours[0].id).unitPrice).toBe(35);
    expect(seanceDe(CLOS.cours[8].id).prestationId).toBe(prest("Transport").id);
    expect(seanceDe(CLOS.cours[11].id).prestationId).toBe(prest("Stage à la journée").id);
  });

  it("le participant d'une séance hors du prix de base porte le prix de sa séance d'origine", () => {
    const alix = personne("Alix Martin").id;
    const camille = personne("Camille Petit").id;
    // 35 € au lieu de 20 € : figé sur chaque place.
    expect(seanceDe(CLOS.cours[1].id).participants.map((p) => p.unitPrice)).toEqual([35, 35]);
    // Au prix de base : rien à figer.
    const base = seanceDe(CLOS.cours[2].id).participants;
    expect(base.find((p) => p.personId === alix)!.unitPrice).toBeUndefined();
    expect(base.find((p) => p.personId === camille)!.unitPrice).toBeUndefined();
    expect(seanceDe(CLOS.cours[8].id).participants[0].unitPrice).toBe(15);
    // Ce que l'app compte pour chaque séance faite ne change pas.
    for (const k of CLOS.cours.filter((x) => x.status === "done")) expect(seanceAmount(seanceDe(k.id))).toBe(seanceAmount(seanceAvant(k.id)));
  });

  it("les recettes déjà créées ne changent pas : même montant, même date", () => {
    expect(d.revenues).toEqual(d0.revenues);
    expect(d.payments).toEqual(d0.payments);
  });

  it("le chiffre d'affaires de chaque mois est identique au centime, avant et après", () => {
    const r = reprendre(apres.sauvegarde);
    const r0 = reprendre(avant.sauvegarde);
    const mois = [...new Set(r0.revenues.map((x) => x.date.slice(0, 7)))].sort();
    expect(mois).toEqual(["2026-09", "2026-10", "2026-11"]);
    for (const mk of mois) {
      const period = { year: Number(mk.slice(0, 4)), month: Number(mk.slice(5, 7)) };
      const ca = Math.round(monthBreakdown(r, period).revenue * 100);
      expect(ca).toBe(Math.round(monthBreakdown(r0, period).revenue * 100));
      const somme = (x: StableData) => Math.round(x.revenues.filter((v) => v.date.startsWith(mk)).reduce((t, v) => t + v.amount, 0) * 100);
      expect(somme(r)).toBe(somme(r0));
      const notes = (x: StableData) => billsFor(x, period).map((b) => [b.payer, Math.round(b.total * 100)]);
      expect(notes(r)).toEqual(notes(r0));
    }
    // Les montants attendus, pour qu'un « avant » faux ne passe pas inaperçu.
    expect(monthBreakdown(r, { year: 2026, month: 10 }).revenue).toBeCloseTo(35 + 70 + 60 + 30, 2);
    expect(monthBreakdown(r, { year: 2026, month: 11 }).revenue).toBeCloseTo(35 + 80 + 30 + 0 + 120, 2);
  });

  it("un prix propre au prix payé le plus souvent, le plus récent en cas d'égalité", () => {
    const collectif = prest("Cours collectif").id;
    const particulier = prest("Cours particulier").id;
    const transport = prest("Transport").id;
    const prix = (nom: string, prestationId: string) => d.prixClients!.find((x) => x.personId === personne(nom).id && x.prestationId === prestationId);
    expect(prix("Alix Martin", collectif)).toEqual({ id: `${personne("Alix Martin").id}|${collectif}`, personId: personne("Alix Martin").id, prestationId: collectif, price: 35 });
    expect(prix("Basile Roux", collectif)?.price).toBe(35);
    // Camille paie 35 € une fois, 20 € une fois : égalité, le plus récent (20 €, le prix de base) : pas de prix propre.
    expect(prix("Camille Petit", collectif)).toBeUndefined();
    expect(prix("Camille Petit", particulier)?.price).toBe(40);
    // Au prix de base : pas de prix propre.
    expect(prix("Basile Roux", particulier)).toBeUndefined();
    expect(prix("Camille Petit", transport)?.price).toBe(15);
    expect(prix("Alix Martin", transport)).toBeUndefined();
    // Sans séance faite, le prix propre du Clos est gardé, sur le groupe.
    expect(prix("Dominique Faure", collectif)?.price).toBe(28);
    // Plus aucun prix propre ne vise une prestation retirée.
    const ids = new Set(d.prestations!.map((p) => p.id));
    expect(d.prixClients!.every((x) => ids.has(x.prestationId))).toBe(true);
  });

  it("les séances à venir prennent le prix propre, sauf si la séance d'origine avait un autre prix", () => {
    const alix = personne("Alix Martin").id;
    const camille = personne("Camille Petit").id;
    const s1 = seanceDe(CLOS.cours[12].id);
    expect(s1.participants.find((p) => p.personId === alix)!.unitPrice).toBe(35);
    expect(s1.participants.find((p) => p.personId === camille)!.unitPrice).toBeUndefined();
    expect(seanceDe(CLOS.cours[13].id).participants[0].unitPrice).toBe(30);
    expect(seanceDe(CLOS.cours[14].id).participants[0].unitPrice).toBe(28);
  });

  it("une séance prévue d'une prestation regroupée passe au prix de base ; chaque place hors de ce prix garde le sien", () => {
    const basile = personne("Basile Roux").id;
    const aVenir = seanceDe(CLOS.cours[15].id);
    expect(aVenir.unitPrice).toBe(30);
    expect(aVenir.participants.find((p) => p.personId === basile)!.unitPrice).toBe(50);
    // Passée sans être validée : même règle.
    const passee = seanceDe(CLOS.cours[16].id);
    expect(passee.unitPrice).toBe(20);
    expect(passee.participants[0].unitPrice).toBe(35);
    expect(seanceDe(CLOS.cours[13].id).unitPrice).toBe(20);
    // Le prévisionnel ne bouge pas.
    for (const i of [13, 15, 16]) expect(seanceAmount(seanceDe(CLOS.cours[i].id))).toBe(seanceAmount(seanceAvant(CLOS.cours[i].id)));
    // Une séance faite garde son prix d'origine.
    expect(seanceDe(CLOS.cours[0].id).unitPrice).toBe(35);
  });

  it("un cavalier sans prix propre ajouté à la main à une séance prévue « + loc » paie le prix de base", () => {
    const s = seanceDe(CLOS.cours[15].id);
    const dominique = personne("Dominique Faure").id;
    const participants = figerPrixPropres([...s.participants, { personId: dominique }], d, s.prestationId);
    const ajoute = participants.find((p) => p.personId === dominique)!;
    expect(prixDe(ajoute, s.unitPrice)).toBe(30);
    expect(seanceAmount({ ...s, participants })).toBe(50 + 30);
  });

  it("les objectifs de ventes d'un même groupe et d'un même mois fusionnent, cibles additionnées", () => {
    const collectif = prest("Cours collectif").id;
    const nov = d.objectifs!.filter((o) => o.kind === "vente" && o.mois === "2026-11" && o.prestationId === collectif);
    expect(nov).toHaveLength(1);
    expect(nov[0]).toMatchObject({ id: "clos-objectifs-o0000000-0000-4000-8000-000000000001", cible: 17 });
    expect(d.objectifs!.find((o) => o.mois === "2026-10")).toMatchObject({ prestationId: prest("Cours particulier").id, cible: 3 });
    expect(d.objectifs!.find((o) => o.prestationId === prest("Stage à la journée").id)?.cible).toBe(2);
    expect(apres.rapport.laisses.find((l) => l.table === "clos_objectifs" && l.raison === "doublon")?.nombre).toBe(1);
  });

  it("garde les mêmes identifiants d'un import à l'autre", () => {
    expect(JSON.stringify(convertirClos(CLOS, NOW).sauvegarde)).toBe(JSON.stringify(apres.sauvegarde));
  });

  it("une prestation absente du Clos ne gêne pas le regroupement", () => {
    const sans = { ...CLOS, prestations: CLOS.prestations.filter((p) => p.id !== "cc-perso"), cours: CLOS.cours.filter((k) => k.prestation_id !== "cc-perso") };
    const x = donnees(convertirClos(sans, NOW).sauvegarde);
    expect(x.prestations!.filter((p) => /collectif/i.test(p.label)).map((p) => p.label)).toEqual(["Cours collectif"]);
    const seul = { ...CLOS, prestations: CLOS.prestations.filter((p) => !/collectif|particulier|transport/i.test(p.label)), cours: [], objectifs: [], clientPrix: [] };
    expect(() => convertirClos(seul, NOW)).not.toThrow();
    // Le jeu des autres essais : un « Cours particulier » seul, rien d'autre ne bouge.
    const j = donnees(convertirClos(JEU, NOW).sauvegarde);
    const j0 = donnees(convertirClos(JEU, NOW, { regrouper: false }).sauvegarde);
    expect(j.revenues).toEqual(j0.revenues);
    expect(j.seances).toEqual(j0.seances);
  });

  it("le rapport dit ce qui est regroupé, combien de séances, de prix propres, de clients à vérifier, sans nom", () => {
    const r = apres.rapport;
    expect(r.regroupements).toEqual([
      { libelle: "Cours collectif", membres: ["Cours collectif (20 €)", "Cours cheval perso - COLLECTIF (30 €)", "Cours + loc cheval - COLLECTIF (35 €)"], seances: 10, prixPropres: 2 },
      { libelle: "Cours particulier", membres: ["Cours Particulier (30 €)", "Cours cheval perso - PARTICULIER (40 €)", "Cours + loc cheval - PARTICULIER (50 €)"], seances: 4, prixPropres: 1 },
      { libelle: "Transport", membres: ["transport (15 €)", "Transport (0 €)", "transport (0 €)"], seances: 2, prixPropres: 1 },
    ]);
    // Alix (35 et 20), Basile (30 et 35), Camille (35 et 20).
    expect(r.prixAVerifier).toBe(3);
    const md: string = rapportMarkdown(r, [], "2026-11-28", "sauvegarde-clos-2026-11-28.json");
    expect(md).toContain("## Prestations regroupées");
    expect(md).toContain("Cours collectif : Cours collectif (20 €), Cours cheval perso - COLLECTIF (30 €), Cours + loc cheval - COLLECTIF (35 €) ; 10 séances, 2 prix propres créés");
    expect(md).toContain("3 clients ont payé plusieurs prix différents sur une même prestation regroupée (à vérifier : prix propre pris sur le plus fréquent)");
    for (const c of CLOS.clients) {
      expect(md).not.toContain(c.name);
      expect(md).not.toContain(c.name.split(" ")[0]);
    }
    expect(md).not.toContain("\u2014");
  });
});
