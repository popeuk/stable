import { describe, expect, it } from "vitest";
import { convertirClos, ecurieNeuve, nombre, VERSION_DONNEES_IMPORT, VERSION_REGLAGES_IMPORT } from "@/lib/import/clos/convertir";
import { lireSauvegarde } from "@/lib/domain/valider";
import type { StableData } from "@/lib/domain/types";
import { ensurePensionsContrats } from "@/lib/domain/pensions-contrats";
import { ensurePensions, premierMoisARattraper } from "@/lib/domain/autopilot";
import { ensureForfaits } from "@/lib/domain/forfaits";
import { clientDues } from "@/lib/domain/clients-dus";
import { monthBreakdown } from "@/lib/domain/ticket";
import { IDS, JEU, NOW } from "./clos-jeu";

// Le magasin de l'app se charge avec un localStorage minimal (comme les autres essais).
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: object }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
};
const { useDataStore, migrerDonnees, VERSION_DONNEES } = await import("@/stores/data-store");
const { VERSION_REGLAGES } = await import("@/stores/settings-store");

type Sauvegarde = { "be-stable-data": { state: StableData & Record<string, unknown>; version: number }; "be-stable-settings": { state: Record<string, unknown>; version: number } };
const donnees = (s: unknown) => (s as Sauvegarde)["be-stable-data"].state;
const reglages = (s: unknown) => (s as Sauvegarde)["be-stable-settings"].state;
const estClient = (p: { name: string }) => typeof p.name === "string";
const d = donnees(convertirClos(JEU, NOW).sauvegarde);
const personne = (nom: string) => d.people!.find((p) => p.name === nom)!;
/** La reprise dans l'app, puis l'autopilote comme à l'ouverture (runAutopilot) le jour `today`. */
function reprendre(sauvegarde: unknown, today: string): StableData {
  const lu = lireSauvegarde(JSON.stringify(sauvegarde), { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES });
  if (!lu.ok) throw new Error(lu.raison);
  const r = migrerDonnees(lu.data, lu.versionDonnees) as StableData & { pensionsAu?: string };
  const depuis = premierMoisARattraper(r, today, r.pensionsAu);
  const postees = [...ensurePensions(r, today, [], depuis), ...ensurePensionsContrats(r, today, [], depuis), ...ensureForfaits(r, today, "demo-stable", [], depuis)];
  return { ...r, revenues: [...r.revenues, ...postees] };
}

describe("convertir le Clos en une sauvegarde Be Stable", () => {
  it("garde qui a créé la séance et qui l'a changée, seulement si ce n'est pas la même personne", () => {
    const x = donnees(
      convertirClos(
        {
          ...JEU,
          cours: [
            { ...JEU.cours[0], created_by: "Vérane", updated_by: "Samuel" },
            { ...JEU.cours[1], created_by: "Vérane", updated_by: "Vérane" },
            { ...JEU.cours[2], created_by: null, updated_by: "Samuel" },
          ],
        },
        NOW,
      ).sauvegarde,
    );
    expect(x.seances!.find((s) => s.id === `clos-cours-${JEU.cours[0].id}`)).toMatchObject({ createdBy: "Vérane", updatedBy: "Samuel" });
    const meme = x.seances!.find((s) => s.id === `clos-cours-${JEU.cours[1].id}`)!;
    expect(meme.createdBy).toBe("Vérane");
    expect(meme.updatedBy).toBeUndefined();
    const seul = x.seances!.find((s) => s.id === `clos-cours-${JEU.cours[2].id}`)!;
    expect(seul.createdBy).toBeUndefined();
    expect(seul.updatedBy).toBe("Samuel");
  });
  it("reprend chaque table au bon endroit", () => {
    const { sauvegarde, rapport } = convertirClos(JEU, NOW);
    const d = donnees(sauvegarde);
    expect(d.people!.filter(estClient)).toHaveLength(3);
    expect(d.horses).toHaveLength(2);
    expect(d.seances).toHaveLength(7);
    expect(rapport.repris.seances).toBe(7);
    expect(d.horseLinks).toHaveLength(2);
    expect(d.prixClients).toHaveLength(1);
    expect(d.pensions).toHaveLength(2);
    expect(d.careEvents).toHaveLength(2);
    expect(d.taskLists!.map((l) => l.title)).toEqual(["À faire"]);
    expect(d.tasks).toHaveLength(3);
    expect(d.reponsesAudit).toEqual({ "critere-essai": "Des balades le dimanche." });
    expect(reglages(sauvegarde)).toEqual({ capacity: 14, objectiveCa: 0 });
    // Les identifiants : clos-<table>-<id du Clos>, et les identifiants composites de Be Stable.
    expect(personne("Hugo L.").id).toBe(`clos-clients-${IDS.HUGO}`);
    expect(d.horses.map((h) => h.id)).toEqual([`clos-chevaux-${IDS.TEMPETE}`, `clos-chevaux-${IDS.PIROUETTE}`]);
    expect(d.horseLinks![0].id).toBe(`clos-clients-${IDS.ANAIS}|clos-chevaux-${IDS.TEMPETE}`);
    // La fiche : téléphone, e-mail, une note datée.
    const anais = personne("Anaïs Perrin");
    expect(anais).toMatchObject({ phone: "06 00 00 00 01", email: "anais@exemple.invalid", role: "proprietaire", notes: [{ at: "2026-10-02", text: "Vient le mercredi." }] });
    // Hugo a une pension (sans cheval, laissée de côté) : propriétaire ; Romain monte un cheval du club : cavalier.
    expect(personne("Hugo L.").role).toBe("proprietaire");
    expect(personne("Romain B.").role).toBe("cavalier");
    // Les chevaux : robe au masculin, rôle du club, arrivée à la plus ancienne date connue.
    const [tempete, pirouette] = d.horses;
    expect(tempete).toMatchObject({ coat: "alezan", birthYear: 2014, ownerName: "Anaïs Perrin", pensionType: "Pension écurie active", entryDate: "2026-09-01", isArchived: false, stableId: "demo-stable" });
    expect(pirouette).toMatchObject({ coat: "bai", birthYear: 2018, pensionType: "À moi", entryDate: "2026-10-15", notes: "Calme en balade." });
    expect(tempete.pension).toBeUndefined();
    // La série garde son identifiant commun ; les heures « 10:00:00 » deviennent « 10:00 ».
    const serie = d.seances!.filter((s) => s.seriesId === `clos-series-${IDS.SERIE}`);
    expect(serie.map((s) => s.date)).toEqual(["2026-12-02", "2026-12-09", "2026-12-16"]);
    expect(d.seances![1]).toMatchObject({ start: "10:00", end: "11:00", places: 1, status: "done" });
    expect(d.seances![1].format).toBeUndefined();
    // Le tableau : étiquettes en libellés, commentaire sans auteur, carte sans colonne dans la première ouverte.
    const cloture = d.tasks!.find((t) => t.title.startsWith("Réparer"))!;
    expect(cloture).toMatchObject({ labels: ["Urgent", "Travaux"], listId: `clos-listes-${IDS.LISTE}`, createdBy: "Fabien", comments: [{ by: "", at: "2026-11-17T08:00:00Z", text: "Fait à moitié." }], checklist: [{ id: "x1", text: "Acheter des piquets", done: true }] });
    expect(d.tasks!.find((t) => t.title === "Ranger la sellerie")).toMatchObject({ due: "2026-12-01", labels: [], forWho: [], checklist: [], comments: [] });
  });

  it("rapproche un client écrit autrement, sans doublon", () => {
    const hugo = personne("Hugo L.");
    expect(d.people!.filter((p) => p.name.toLowerCase().startsWith("hugo"))).toHaveLength(1);
    const faite = d.seances!.find((s) => s.id === "clos-cours-e5555555-0000-4000-8000-000000000001")!;
    expect(faite.participants.map((p) => p.personId)).toContain(hugo.id);
    const { rapport } = convertirClos(JEU, NOW);
    expect(rapport.repris.clientsDesSeances).toBeUndefined();
  });

  it("crée la personne d'un nom de séance que personne ne porte", () => {
    const jeu = { ...JEU, cours: [...JEU.cours, { ...JEU.cours[0], id: "e5555555-0000-4000-8000-000000000099", clients: ["Léna T."] }] };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    expect(donnees(sauvegarde).people!.find((p) => p.name === "Léna T.")).toMatchObject({ id: "clos-clients-nom-lena-t", role: "cavalier" });
    expect(rapport.repris.clientsDesSeances).toBe(1);
  });

  it("une séance faite a ses recettes, au prix de la prestation", () => {
    const cours = "clos-cours-e5555555-0000-4000-8000-000000000001";
    const recettes = d.revenues.filter((r) => r.seanceId === cours);
    expect(recettes).toHaveLength(2);
    const cat = d.revenueCategories.find((c) => c.name === "Cours")!.id;
    // Hugo au prix de la prestation, Anaïs à son prix propre ; la TVA de la prestation figée sur chacune.
    expect(recettes).toEqual([
      { id: `rev-${cours}-1`, stableId: "demo-stable", horseId: "", categoryId: cat, amount: 25, date: "2026-11-18", note: "Cours galop 3", source: "manual", payer: "Hugo L.", seanceId: cours, vatRate: 5.5 },
      { id: `rev-${cours}-2`, stableId: "demo-stable", horseId: "", categoryId: cat, amount: 35, date: "2026-11-18", note: "Cours galop 3", source: "manual", payer: "Anaïs Perrin", seanceId: cours, vatRate: 5.5 },
    ]);
    const s = d.seances!.find((x) => x.id === cours)!;
    expect(s.unitPrice).toBe(25);
    expect(s.participants.every((p) => p.present === true)).toBe(true);
    expect(s.participants.find((p) => p.personId === personne("Anaïs Perrin").id)?.unitPrice).toBe(35);
    // Les séances prévues ne font aucune recette.
    expect(d.revenues.filter((r) => r.seanceId).map((r) => r.seanceId)).not.toContain("clos-cours-e5555555-0000-4000-8000-000000000003");
  });

  it("rapproche les prestations par libellé, sans recréer « Cours d'équitation »", () => {
    const labels = d.prestations!.map((p) => p.label);
    expect(labels).toEqual(["Cours d'équitation", "Cours particulier", "Stage à la journée"]);
    const [cours, particulier, stage] = d.prestations!;
    // L'identifiant de l'écurie neuve est gardé, le prix, le taux et le format viennent du Clos.
    expect(cours).toMatchObject({ id: "prest-cours", price: 25, vatRate: 5.5, hasFormat: true, active: true });
    expect(particulier).toMatchObject({ id: "prest-particulier", price: 45 });
    expect(stage).toMatchObject({ id: "clos-prestations-stage-x9", price: 0 });
    // Les cours d'exemple sans équivalent au Clos sont retirés.
    expect(d.prestations!.some((p) => p.id === "prest-travail" || p.id === "prest-balade")).toBe(false);
    // Les séances et les prix propres pointent vers les identifiants de Be Stable.
    expect(d.seances![0].prestationId).toBe("prest-cours");
    expect(d.prixClients![0]).toEqual({ id: `clos-clients-${IDS.ANAIS}|prest-cours`, personId: `clos-clients-${IDS.ANAIS}`, prestationId: "prest-cours", price: 35 });
    // Les colonnes et catégories de l'écurie neuve : rapprochées, pas doublées.
    expect(d.revenueCategories.filter((c) => c.name === "Cours")).toHaveLength(1);
  });

  it("ne crée pas les recettes de pension (l'app les poste)", () => {
    const pension = d.revenueCategories.find((c) => c.name === "Pension")!.id;
    expect(d.revenues.filter((r) => r.categoryId === pension || r.pensionId)).toEqual([]);
    expect(d.pensions![0]).toEqual({ id: "clos-pensions-f6666666-0000-4000-8000-000000000001", horseId: `clos-chevaux-${IDS.TEMPETE}`, personId: `clos-clients-${IDS.ANAIS}`, label: "Pension écurie active", amount: 420, vatRate: 20, startDate: "2026-09-01", endDate: null });
    // L'app rattrape depuis le premier mois de pension, au lieu du seul mois en cours.
    expect(d.pensionsAu).toBe("2026-09");
  });

  it("un soin avec montant crée sa dépense liée", () => {
    const ferrure = d.careEvents!.find((e) => e.kind === "ferrure")!;
    expect(ferrure).toMatchObject({ cost: 80, expenseId: "clos-soins-h8888888-0000-4000-8000-000000000001-frais", note: "Fers antérieurs" });
    const frais = d.directExpenses.find((x) => x.id === ferrure.expenseId)!;
    expect(frais).toMatchObject({ horseId: `clos-chevaux-${IDS.TEMPETE}`, amount: 80, date: "2026-11-10", label: "Ferrure", categoryId: d.expenseCategories.find((c) => c.name === "Maréchal-ferrant")!.id });
    // « autre » devient « soin », sans montant : pas de dépense.
    const bain = d.careEvents!.find((e) => e.horseId === `clos-chevaux-${IDS.PIROUETTE}`)!;
    expect(bain.kind).toBe("soin");
    expect(bain.expenseId).toBeUndefined();
    expect(bain.cost).toBeUndefined();
  });

  it("une TVA non dite reste non dite", () => {
    const particulier = d.prestations!.find((p) => p.id === "prest-particulier")!;
    expect("vatRate" in particulier).toBe(false);
    const recette = d.revenues.find((r) => r.seanceId === "clos-cours-e5555555-0000-4000-8000-000000000002")!;
    expect(recette.amount).toBe(45);
    expect("vatRate" in recette).toBe(false);
    const avoir = d.revenues.find((r) => r.id === "clos-mouvements-g7777777-0000-4000-8000-000000000003")!;
    expect("vatRate" in avoir).toBe(false);
    // Un taux dit, même 0, est gardé.
    const jeu = { ...JEU, ecurie: { ...JEU.ecurie!, tva: { equitation: 5.5, "particulier-ab12": "0" } } };
    expect(donnees(convertirClos(jeu, NOW).sauvegarde).prestations!.find((p) => p.id === "prest-particulier")!.vatRate).toBe(0);
  });

  it("une tâche à échéance UTC passe à l'heure de Paris", () => {
    expect(d.tasks!.find((t) => t.title === "Appeler le maréchal")).toMatchObject({ due: "2026-11-20T09:00", labels: ["Chevaux"], forWho: ["Samuel"] });
    // En été, Paris est à UTC+2 ; l'écriture « +00 » de Postgres se lit aussi.
    const jeu = { ...JEU, taches: [{ ...JEU.taches[0], due_at: "2026-07-01 22:30:00+00" }] };
    expect(donnees(convertirClos(jeu, NOW).sauvegarde).tasks![0].due).toBe("2026-07-02T00:30");
  });

  it("ce qui est laissé de côté est compté et nommé", () => {
    const { rapport } = convertirClos(JEU, NOW);
    expect(rapport.laisses.find((l) => l.table === "clos_pensions")?.nombre).toBe(1);
    expect(rapport.laisses.find((l) => l.table === "clos_mouvements")?.nombre).toBe(1);
    expect(rapport.laisses.find((l) => l.table === "clos_mouvements")).toMatchObject({ raison: "montant vide", exemples: ["g7777777-0000-4000-8000-000000000002"] });
    expect(rapport.sansPlace).toEqual([
      { table: "clos_ecurie", nombre: 3 },
      { table: "clos_demandes", nombre: 1 },
    ]);
    // « Sans nom » ne devient pas une personne ; la séance reste, sans participant.
    expect(d.people!.some((p) => p.name === "Sans nom")).toBe(false);
    expect(d.seances!.find((s) => s.title === "Stage à la journée")!.participants).toEqual([]);
    expect(rapport.laisses.find((l) => l.table === "clos_cours" && l.raison.includes("Sans nom"))?.nombre).toBe(2);
    // Le prix absent est signalé.
    expect(rapport.remarques).toContain("1 prestation n'a pas de prix au Clos : reprise à 0 €, ses séances faites ne font pas de recette.");
    expect(rapport.remarques.join(" ")).not.toContain("stage-x9");
  });

  it("lit « 45,5 » comme 45,5 et garde le signe d'un négatif", () => {
    expect(nombre("45,5")).toBe(45.5);
    expect(nombre(" 1 200,50 ")).toBe(1200.5);
    expect(nombre("-20")).toBe(-20);
    expect(nombre("abc")).toBeNull();
    expect(nombre(null)).toBeNull();
    const foin = d.sharedExpenses.find((x) => x.id === "clos-mouvements-g7777777-0000-4000-8000-000000000001")!;
    expect(foin).toMatchObject({ totalAmount: 45.5, periodYear: 2026, periodMonth: 11, date: "2026-11-05", vatRate: 10, distributionMode: "equal", label: "Foin de novembre", categoryId: d.expenseCategories.find((c) => c.name === "Foin")!.id });
    // À parts égales entre les deux chevaux actifs, la somme retombe au centime.
    expect(foin.allocations.map((a) => a.allocatedAmount).reduce((a, b) => a + b, 0)).toBeCloseTo(45.5, 2);
    expect(foin.allocations).toHaveLength(2);
    const avoir = d.revenues.find((r) => r.id === "clos-mouvements-g7777777-0000-4000-8000-000000000003")!;
    expect(avoir).toMatchObject({ amount: -20, horseId: "", note: "Avoir sur un stage", categoryId: d.revenueCategories.find((c) => c.name === "Autre")!.id });
  });

  it("range les frais et recettes de chaque mois", () => {
    const jeu = {
      ...JEU,
      mouvements: [
        { id: "m-reel-1", date: "2026-09-01", sens: "frais", categorie: "assurance", label: null, montant: 85, cheval_id: null, mensuel: true, fin: null, tva: 0 },
        { id: "m-reel-2", date: "2026-10-01", sens: "recette", categorie: "demi-pension", label: "Demi-pension", montant: 160, cheval_id: IDS.PIROUETTE, mensuel: true, fin: "2027-06-30", tva: null },
        { id: "m-reel-3", date: "2026-10-01", sens: "recette", categorie: "pension", label: "Pension", montant: 100, cheval_id: null, mensuel: true, fin: null, tva: null },
        { id: "m-reel-4", date: "2026-11-02", sens: "frais", categorie: "materiel", label: "Licol", montant: 30, cheval_id: IDS.TEMPETE, mensuel: false, fin: null, tva: 20 },
      ],
    };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    const x = donnees(sauvegarde);
    expect(x.recurringExpenses).toEqual([{ id: "clos-mouvements-m-reel-1", stableId: "demo-stable", label: "Assurance", amount: 85, categoryId: x.expenseCategories.find((c) => c.name === "Assurance")!.id, isShared: true, frequency: "monthly", startDate: "2026-09-01", endDate: null, source: "manual", vatRate: 0, distributionMode: "equal" }]);
    expect(x.recurringRevenues).toEqual([{ id: "clos-mouvements-m-reel-2", stableId: "demo-stable", horseId: `clos-chevaux-${IDS.PIROUETTE}`, categoryId: x.revenueCategories.find((c) => c.name === "Demi-pension")!.id, label: "Demi-pension", amount: 160, frequency: "monthly", startDate: "2026-10-01", endDate: "2027-06-30", source: "manual" }]);
    expect(x.directExpenses.find((e) => e.id === "clos-mouvements-m-reel-4")).toMatchObject({ categoryId: x.expenseCategories.find((c) => c.name === "Équipement")!.id, amount: 30 });
    expect(rapport.laisses.find((l) => l.table === "clos_mouvements")).toMatchObject({ nombre: 1, exemples: ["m-reel-3"] });
  });

  it("le propriétaire du lien du Clos devient ownerName ; un second propriétaire n'est pas noté", () => {
    const jeu = {
      ...JEU,
      chevaux: JEU.chevaux.map((h) => (h.id === IDS.TEMPETE ? { ...h, client: "Romain B." } : h)),
      clientChevaux: [...JEU.clientChevaux, { client_id: IDS.ROMAIN, cheval_id: IDS.TEMPETE, lien: "proprietaire" }],
    };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    const x = donnees(sauvegarde);
    const tempete = x.horses.find((h) => h.id === `clos-chevaux-${IDS.TEMPETE}`)!;
    expect(tempete.ownerName).toBe("Anaïs Perrin");
    expect(x.horseLinks!.filter((l) => l.horseId === tempete.id).map((l) => [l.personId, l.role])).toEqual([[`clos-clients-${IDS.ANAIS}`, "proprietaire"]]);
    expect(rapport.laisses.find((l) => l.table === "clos_client_chevaux" && l.raison === "second propriétaire")?.nombre).toBe(1);
  });

  it("reprend les objectifs du mois : chiffre, ventes, tâches", () => {
    const { sauvegarde, rapport } = convertirClos(JEU, NOW);
    const x = donnees(sauvegarde);
    const equitation = x.prestations!.find((p) => p.label === "Cours d'équitation")!.id;
    expect(x.objectifs).toEqual([
      { id: "clos-objectifs-j0000000-0000-4000-8000-000000000002", mois: "2026-10", kind: "ca", cible: 3000, sort: 0 },
      { id: "clos-objectifs-j0000000-0000-4000-8000-000000000001", mois: "2026-11", kind: "vente", prestationId: equitation, cible: 60, sort: 1 },
      { id: "clos-objectifs-j0000000-0000-4000-8000-000000000003", mois: "2026-11", kind: "tache", title: "Commander le foin pour l'hiver", doneAt: "2026-11-15T09:00:00+00:00", sort: 2, createdBy: "Vérane" },
    ]);
    expect(rapport.repris).toMatchObject({ objectifsCa: 1, objectifsVentes: 1, objectifsTaches: 1 });
    // Le chiffre d'octobre n'est pas celui du mois en cours : le réglage passe à 0 (pas de départ).
    expect(reglages(sauvegarde)).toEqual({ capacity: 14, objectiveCa: 0 });
    expect(rapport.repris.objectiveCa).toBeUndefined();
    expect(rapport.sansPlace.some((s) => s.table === "clos_objectifs")).toBe(false);
  });

  it("le chiffre du mois en cours fixe aussi le réglage de départ ; les autres mois restent dans la liste", () => {
    const jeu = {
      ...JEU,
      objectifs: [
        ...JEU.objectifs,
        { id: "obj-ca-nov", mois: "2026-11", kind: "ca", prestation_id: null, cible: "3500,4", title: null, done_at: null, sort: 0, created_by: null },
        { id: "obj-ca-dec", mois: "2026-12", kind: "ca", prestation_id: null, cible: 4000, title: null, done_at: null, sort: 0, created_by: null },
      ],
    };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    expect(reglages(sauvegarde)).toEqual({ capacity: 14, objectiveCa: 3500 });
    const ca = donnees(sauvegarde).objectifs!.filter((o) => o.kind === "ca");
    expect(ca.map((o) => [o.mois, o.cible]).sort()).toEqual([
      ["2026-10", 3000],
      ["2026-11", 3500],
      ["2026-12", 4000],
    ]);
    expect(rapport.repris).toMatchObject({ objectifsCa: 3, objectiveCa: 1 });
  });

  it("le réglage de départ est toujours écrit : un chiffre déjà réglé sur le compte ne survit pas à la reprise", async () => {
    const { useSettingsStore } = await import("@/stores/settings-store");
    useSettingsStore.setState({ objectiveCa: 5000 });
    const sans = lireSauvegarde(JSON.stringify(convertirClos(JEU, NOW).sauvegarde), { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES });
    if (!sans.ok || !sans.settings) throw new Error("sauvegarde illisible");
    // La même écriture que l'écran (components/bs/reprendre-sauvegarde).
    useSettingsStore.setState(sans.settings);
    expect(useSettingsStore.getState().objectiveCa).toBe(0);
    // Un mois en cours posé sans chiffre (« pas de chiffre ») : 0 aussi.
    const vide = { id: "obj-ca-nov", mois: "2026-11", kind: "ca", prestation_id: null, cible: null, title: null, done_at: null, sort: 0, created_by: null };
    expect(reglages(convertirClos({ ...JEU, objectifs: [...JEU.objectifs, vide] }, NOW).sauvegarde).objectiveCa).toBe(0);
  });

  it("laisse de côté, et compte, ce qui ne tient pas ; garde la première d'un doublon", () => {
    const vide = { prestation_id: null, cible: null, title: null, done_at: null, created_by: null };
    const jeu = {
      ...JEU,
      objectifs: [
        ...JEU.objectifs,
        // Un doublon de la vente (même mois, même prestation), plus loin dans l'ordre : laissé.
        { ...vide, id: "obj-v-doublon", mois: "2026-11", kind: "vente", prestation_id: "equitation", cible: 80, sort: 5 },
        // Une cible en texte, arrondie à l'entier ; un ordre en texte, lu en nombre.
        { ...vide, id: "obj-v-part", mois: "2026-11", kind: "vente", prestation_id: "particulier-ab12", cible: "12.6", sort: "2.5" },
        { ...vide, id: "obj-v-zero", mois: "2026-11", kind: "vente", prestation_id: "stage-x9", cible: 0, sort: 3 },
        { ...vide, id: "obj-v-inconnue", mois: "2026-11", kind: "vente", prestation_id: "disparue", cible: 4, sort: 4 },
        { ...vide, id: "obj-mois", mois: "2026-1", kind: "tache", title: "Une tâche", sort: 1 },
        { ...vide, id: "obj-t-vide", mois: "2026-11", kind: "tache", title: "   ", sort: 6 },
        { ...vide, id: "obj-ca-nul", mois: "2026-09", kind: "ca", sort: 0 },
        // Deux chiffres le même mois : le premier (ordre, puis id) reste.
        { ...vide, id: "obj-ca-oct-b", mois: "2026-10", kind: "ca", cible: 2500, sort: 0 },
        { ...vide, id: "obj-autre", mois: "2026-11", kind: "rappel", title: "?", sort: 7 },
      ],
    };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    const x = donnees(sauvegarde);
    const partic = x.objectifs!.find((o) => o.id === "clos-objectifs-obj-v-part")!;
    expect(partic).toMatchObject({ kind: "vente", prestationId: "prest-particulier", cible: 13, sort: 2.5 });
    expect(x.objectifs!.filter((o) => o.kind === "vente").map((o) => o.cible)).toEqual([60, 13]);
    expect(x.objectifs!.find((o) => o.kind === "ca")).toMatchObject({ mois: "2026-10", cible: 3000 });
    const laisses = Object.fromEntries(rapport.laisses.filter((l) => l.table === "clos_objectifs").map((l) => [l.raison, l.nombre]));
    expect(laisses).toEqual({
      doublon: 2,
      "cible nulle ou négative": 1,
      "prestation non reprise": 1,
      "mois illisible": 1,
      "tâche sans titre": 1,
      "chiffre d'affaires sans cible": 1,
      "sorte inconnue": 1,
    });
    expect(rapport.repris).toMatchObject({ objectifsCa: 1, objectifsVentes: 2, objectifsTaches: 1 });
    // Aucun titre de tâche dans le rapport.
    expect(JSON.stringify(rapport)).not.toContain("Commander le foin");
    expect(JSON.stringify(rapport)).not.toContain("Une tâche");
    // Et l'app lit le tout sans écarter une ligne.
    const lu = lireSauvegarde(JSON.stringify(sauvegarde), { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES });
    expect(lu.ok).toBe(true);
    if (!lu.ok) return;
    expect((migrerDonnees(lu.data, lu.versionDonnees) as StableData).objectifs).toEqual(x.objectifs);
  });

  it("une vente d'une prestation en pause est gardée et signalée ; une cible de 0,4 vise une vente", () => {
    const vide = { prestation_id: null, cible: null, title: null, done_at: null, created_by: null };
    const jeu = {
      ...JEU,
      prestations: JEU.prestations.map((p) => (p.id === "stage-x9" ? { ...p, active: false } : p)),
      objectifs: [
        ...JEU.objectifs,
        { ...vide, id: "obj-v-pause", mois: "2026-11", kind: "vente", prestation_id: "stage-x9", cible: 3, sort: 3 },
        { ...vide, id: "obj-v-pause-oct", mois: "2026-10", kind: "vente", prestation_id: "stage-x9", cible: 2, sort: 3 },
        { ...vide, id: "obj-v-petit", mois: "2026-11", kind: "vente", prestation_id: "particulier-ab12", cible: "0,4", sort: 4 },
        { ...vide, id: "obj-ca-petit", mois: "2026-09", kind: "ca", cible: 0.4, sort: 0 },
      ],
    };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    const x = donnees(sauvegarde);
    const stage = x.prestations!.find((p) => p.label === "Stage à la journée")!;
    expect(stage.active).toBe(false);
    expect(x.objectifs!.filter((o) => o.prestationId === stage.id).map((o) => o.cible)).toEqual([3, 2]);
    expect(rapport.remarques).toContain("2 objectifs de ventes visent une prestation en pause ou retirée : ils comptent dans le total du mois.");
    expect(x.objectifs!.find((o) => o.id === "clos-objectifs-obj-v-petit")).toMatchObject({ kind: "vente", cible: 1 });
    expect(x.objectifs!.find((o) => o.id === "clos-objectifs-obj-ca-petit")).toMatchObject({ kind: "ca", cible: 1 });
    expect(rapport.laisses.some((l) => l.table === "clos_objectifs")).toBe(false);
    const lu = lireSauvegarde(JSON.stringify(sauvegarde), { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES });
    expect(lu.ok).toBe(true);
    // Une seule : le singulier.
    const un = { ...jeu, objectifs: (jeu.objectifs as { id: string }[]).filter((o) => o.id !== "obj-v-pause-oct") };
    expect(convertirClos(un, NOW).rapport.remarques).toContain("1 objectif de ventes vise une prestation en pause ou retirée : il compte dans le total du mois.");
    // Sans prestation en pause, pas de remarque.
    expect(convertirClos(JEU, NOW).rapport.remarques.join(" ")).not.toContain("en pause ou retirée");
  });

  it("ignore les lignes de démonstration (identifiants demo-*, cl-n, h-n)", () => {
    const { rapport } = convertirClos(JEU, NOW);
    const texte = JSON.stringify(donnees(convertirClos(JEU, NOW).sauvegarde));
    expect(texte).not.toContain("Claire");
    expect(texte).not.toContain("Tornade");
    expect(texte).not.toContain("demo-1");
    const demo = rapport.laisses.filter((l) => l.raison === "ligne de démonstration");
    expect(demo.map((l) => [l.table, l.nombre])).toEqual([
      ["clos_clients", 1],
      ["clos_chevaux", 1],
      ["clos_cours", 1],
    ]);
  });

  it("convertir deux fois donne la même sauvegarde", () => {
    expect(JSON.stringify(convertirClos(JEU, NOW).sauvegarde)).toBe(JSON.stringify(convertirClos(JEU, NOW).sauvegarde));
    // L'ordre des lignes lues ne change pas les objectifs (tri par ordre, puis id).
    const renverse = { ...JEU, objectifs: [...JEU.objectifs].reverse() };
    expect(donnees(convertirClos(renverse, NOW).sauvegarde).objectifs).toEqual(d.objectifs);
  });

  it("part de l'écurie neuve que l'app crée (startEmpty)", () => {
    useDataStore.getState().startEmpty();
    const app = useDataStore.getState();
    const neuve = ecurieNeuve(NOW);
    for (const k of Object.keys(neuve) as (keyof typeof neuve)[]) expect([k, neuve[k]]).toEqual([k, app[k as keyof typeof app]]);
    expect(VERSION_DONNEES_IMPORT).toBe(VERSION_DONNEES);
    expect(VERSION_REGLAGES_IMPORT).toBe(VERSION_REGLAGES);
  });

  it("la sauvegarde se lit par le lecteur de « Reprendre une sauvegarde »", () => {
    const { sauvegarde } = convertirClos(JEU, NOW);
    // La même lecture que l'écran (components/bs/reprendre-sauvegarde : lireSauvegarde, puis migrerDonnees).
    const lu = lireSauvegarde(JSON.stringify(sauvegarde), { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES });
    expect(lu.ok).toBe(true);
    if (!lu.ok) return;
    expect(lu.versionDonnees).toBe(7);
    expect(lu.versionReglages).toBe(8);
    expect(lu.settings).toEqual({ capacity: 14, objectiveCa: 0 });
    const repris = migrerDonnees(lu.data, lu.versionDonnees) as StableData & { pensionsAu?: string };
    expect(repris.seances).toHaveLength(7);
    expect(repris.horses.every((h) => h.stays?.length === 1)).toBe(true);
    expect(repris.pensionsAu).toBe("2026-09");
    expect(repris.revenueCategories.filter((c) => c.name === "Pension")).toHaveLength(1);
    // Les objectifs passent la validation de l'app : aucun n'est écarté, cible et ordre sont des nombres.
    expect(repris.objectifs).toEqual(donnees(sauvegarde).objectifs);
    expect(repris.objectifs).toHaveLength(3);
    expect(repris.objectifs!.every((o) => typeof o.sort === "number" && (o.cible === undefined || typeof o.cible === "number"))).toBe(true);
  });

  it("une séance faite avec « Sans nom » garde son montant, en recette sans payeur", () => {
    const cours = "clos-cours-e5555555-0000-4000-8000-000000000007";
    const cat = d.revenueCategories.find((c) => c.name === "Cours")!.id;
    expect(d.seances!.find((s) => s.id === cours)!.participants).toEqual([]);
    expect(d.revenues.filter((r) => r.seanceId === cours)).toEqual([
      { id: `rev-${cours}-sans-nom-1`, stableId: "demo-stable", horseId: "", categoryId: cat, amount: 25, date: "2026-10-03", note: "Cours du samedi", source: "manual", seanceId: cours, vatRate: 5.5 },
    ]);
    // La séance prévue avec « Sans nom » ne fait rien.
    expect(d.revenues.some((r) => r.seanceId === "clos-cours-e5555555-0000-4000-8000-000000000006")).toBe(false);
    const { rapport } = convertirClos(JEU, NOW);
    expect(rapport.remarques.some((r) => r.startsWith("1 séance(s) faite(s) avec « Sans nom »"))).toBe(true);
  });

  it("dit l'écart du prorata et ce que coûte une pension sans cheval", () => {
    const { rapport } = convertirClos(JEU, NOW);
    // Pirouette, 310 € à partir du 15 octobre : le Clos compte octobre en entier, l'app 310 × 17 / 31 = 170 €, soit 140 € de moins.
    expect(rapport.remarques).toContain("1 pension(s) commencée(s) ou finie(s) en cours de mois : l'app compte ces mois au prorata des jours, le Clos en entier. Le chiffre d'affaires de Be Stable sera plus bas de 140 € au total sur ces mois.");
    // La pension de 300 € sans cheval court d'octobre à novembre.
    expect(rapport.remarques).toContain("Une pension sans cheval laissée de côté : le chiffre d'affaires de Be Stable sera plus bas de 300 € chaque mois qu'elle couvre (2 mois de 2026-10 à 2026-11, 600 € en tout).");
    // Aucun nom de client dans les remarques.
    expect(rapport.remarques.join(" ")).not.toMatch(/Hugo|Anaïs|Romain/);
  });

  it("dit qu'une recette de pension notée à la main s'ajoute à la pension saisie du mois", () => {
    const jeu = { ...JEU, mouvements: [...JEU.mouvements, { id: "m-pension-oct", date: "2026-10-05", sens: "recette", categorie: "pension", label: "Pension octobre", montant: 420, cheval_id: IDS.TEMPETE, mensuel: false, fin: null, tva: null }] };
    const { rapport } = convertirClos(jeu, NOW);
    expect(rapport.remarques).toContain("Une recette de pension notée à la main existe un mois où le cheval a aussi sa pension saisie : les deux comptent, comme au Clos (1 mois concerné(s)) ; doublon possible, à vérifier.");
    expect(rapport.remarques.join(" ")).not.toContain("doublon probable");
  });

  it("donne des identifiants distincts à deux noms de même clé lisible", () => {
    const jeu = { ...JEU, cours: [...JEU.cours, { ...JEU.cours[0], id: "e5555555-0000-4000-8000-000000000098", clients: ["Marie-Anne", "Marie Anne"] }] };
    const x = donnees(convertirClos(jeu, NOW).sauvegarde);
    const marie = x.people!.filter((p) => p.name.startsWith("Marie"));
    expect(marie.map((p) => [p.name, p.id])).toEqual([
      ["Marie-Anne", "clos-clients-nom-marie-anne"],
      ["Marie Anne", "clos-clients-nom-marie-anne-2"],
    ]);
    expect(new Set(x.people!.map((p) => p.id)).size).toBe(x.people!.length);
    // De même pour deux prestations sans fiche nommées pareil à la ponctuation près.
    const sansFiche = (id: string, lib: string) => ({ ...JEU.cours[0], id, prestation_id: null, prestation: lib, title: lib, clients: [] });
    const y = donnees(convertirClos({ ...JEU, cours: [...JEU.cours, sansFiche("p-a", "Poney-club"), sansFiche("p-b", "Poney club")] }, NOW).sauvegarde);
    expect(y.prestations!.filter((p) => p.label.startsWith("Poney")).map((p) => p.id)).toEqual(["clos-prestations-titre-1", "clos-prestations-titre-2"]);
  });

  it("compte la pension dont le payeur est inconnu", () => {
    const jeu = { ...JEU, pensions: [{ ...JEU.pensions[0], client_id: "a1111111-0000-4000-8000-0000000000ff" }] };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    expect(donnees(sauvegarde).pensions![0].personId).toBeUndefined();
    expect(rapport.laisses.find((l) => l.raison.startsWith("payeur inconnu"))).toMatchObject({ table: "clos_pensions", nombre: 1, exemples: ["f6666666-0000-4000-8000-000000000001"] });
  });

  it("donne le chiffre d'affaires du mois après la reprise", () => {
    const { sauvegarde } = convertirClos(JEU, NOW);
    const lu = lireSauvegarde(JSON.stringify(sauvegarde), { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES });
    if (!lu.ok) throw new Error(lu.raison);
    const r = migrerDonnees(lu.data, lu.versionDonnees) as StableData & { pensionsAu?: string };
    // L'autopilote de l'app, comme à l'ouverture le 28 novembre (runAutopilot).
    const today = "2026-11-28";
    const postees = ensurePensionsContrats(r, today, [], premierMoisARattraper(r, today, r.pensionsAu));
    const apres: StableData = { ...r, revenues: [...r.revenues, ...postees] };
    // Octobre : Tempête 420 (mois entier) + Pirouette 310 × 17 / 31 = 170 (du 15 au 31)
    //   + la séance faite du 3 octobre avec « Sans nom » à 25 € = 615 €.
    expect(monthBreakdown(apres, { year: 2026, month: 10 }).revenue).toBeCloseTo(615, 2);
    // Novembre : Tempête 420 + Pirouette 310 + séance du 18 (25 + 35) + séance du 19 (45)
    //   + l'avoir de -20 = 815 €. (Sans la pension commencée en octobre : 505 €, le chiffre du relecteur.)
    expect(monthBreakdown(apres, { year: 2026, month: 11 }).revenue).toBeCloseTo(815, 2);
    // Septembre : Tempête seule, 420 €, postée par le rattrapage depuis pensionsAu.
    expect(monthBreakdown(apres, { year: 2026, month: 9 }).revenue).toBeCloseTo(420, 2);
  });

  it("après la reprise, les mois clos sont payés et le mois en cours reste dû", () => {
    const { sauvegarde, rapport } = convertirClos(JEU, NOW);
    const apres = reprendre(sauvegarde, "2026-11-28");
    const dus = clientDues(apres, { year: 2026, month: 11 });
    // Aucun impayé d'un mois d'avant novembre.
    expect(dus.filter((x) => x.anciens.length)).toEqual([]);
    // Novembre reste à payer : Anaïs, sa pension de Tempête (420) et son cours du 18 (35).
    expect(dus.find((x) => x.name === "Anaïs Perrin")).toMatchObject({ dueMois: 455, due: 455 });
    // Les paiements : ce que l'app écrit quand la gérante marque le mois payé (addPayment), sans moyen dit.
    const anais = personne("Anaïs Perrin");
    expect(donnees(sauvegarde).payments).toEqual([
      // Encaissés à midi, heure de Paris, le dernier jour du mois payé (30 septembre : UTC+2 ; 31 octobre : UTC+1).
      { id: `clos-paiements-2026-09-${anais.id}`, payer: "Anaïs Perrin", month: "2026-09", amount: 420, at: "2026-09-30T10:00:00.000Z" },
      { id: `clos-paiements-2026-10-${anais.id}`, payer: "Anaïs Perrin", month: "2026-10", amount: 420, at: "2026-10-31T11:00:00.000Z" },
    ]);
    expect(rapport.repris.payments).toBe(2);
    expect(rapport.remarques).toContain("Les mois jusqu'à octobre 2026 sont comptés payés (2 paiements notés, sans moyen de paiement) : corrige un impayé à la main dans la fiche du client. Ces paiements figurent dans le fichier du comptable, encaissés au dernier jour de chaque mois.");
  });

  it("rapproche d'abord le nom exact : « Léa M » et « Lea M. » gardent chacun leurs séances", () => {
    const LEA1 = "a1111111-0000-4000-8000-000000000011";
    const LEA2 = "a1111111-0000-4000-8000-000000000012";
    const jeu = {
      ...JEU,
      clients: [...JEU.clients, { id: LEA1, name: "Léa M", active: true }, { id: LEA2, name: "Lea M.", active: true }],
      cours: [
        ...JEU.cours,
        { ...JEU.cours[0], id: "e5555555-0000-4000-8000-000000000081", clients: ["Lea M."], status: "done" },
        { ...JEU.cours[0], id: "e5555555-0000-4000-8000-000000000082", clients: ["léa m"], status: "done" },
      ],
    };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    const x = donnees(sauvegarde);
    const de = (id: string) => x.seances!.find((s) => s.id === `clos-cours-${id}`)!.participants.map((p) => p.personId);
    expect(de("e5555555-0000-4000-8000-000000000081")).toEqual([`clos-clients-${LEA2}`]);
    expect(de("e5555555-0000-4000-8000-000000000082")).toEqual([`clos-clients-${LEA1}`]);
    expect(rapport.remarques).toContain("1 groupe de clients du Clos aux noms presque pareils (accents, ponctuation) : un nom de séance écrit exactement pareil va à son client, un nom écrit autrement au premier client actif. À vérifier dans les fiches.");
    expect(rapport.remarques.join(" ")).not.toMatch(/L[ée]a/);
  });

  it("arrête une pension sans fin à la date d'archive du cheval inactif", () => {
    const chevaux = JEU.chevaux.map((h) => (h.id === IDS.PIROUETTE ? { ...h, active: false, updated_at: "2026-10-20T08:00:00Z" } : h));
    const { sauvegarde, rapport } = convertirClos({ ...JEU, chevaux }, NOW);
    const x = donnees(sauvegarde);
    const pirouette = x.horses.find((h) => h.id === `clos-chevaux-${IDS.PIROUETTE}`)!;
    expect(pirouette).toMatchObject({ isArchived: true, exitDate: "2026-10-20" });
    expect(x.pensions!.find((p) => p.horseId === pirouette.id)!.endDate).toBe("2026-10-20");
    // Après la reprise, l'app ne la poste plus en novembre.
    const apres = reprendre(sauvegarde, "2026-11-28");
    expect(apres.revenues.filter((r) => r.horseId === pirouette.id && r.pensionId).map((r) => r.date.slice(0, 7))).toEqual(["2026-10"]);
    expect(rapport.remarques).toContain("1 pension sans fin sur un cheval archivé au Clos : arrêtée au départ du cheval (sa date d'archive, sinon sa dernière ligne d'argent), pour que l'app ne la compte pas jusqu'à aujourd'hui. À corriger dans la fiche du cheval si la date est fausse.");
  });

  it("sans date d'archive, arrête la pension au départ que pose la migration des séjours", () => {
    const chevaux = JEU.chevaux.map((h) => (h.id === IDS.TEMPETE ? { ...h, active: false } : h));
    const x = donnees(convertirClos({ ...JEU, chevaux }, NOW).sauvegarde);
    const tempete = `clos-chevaux-${IDS.TEMPETE}`;
    // Sa dernière ligne d'argent : la ferrure du 10 novembre (dateDepartPresumee).
    expect(x.pensions!.find((p) => p.horseId === tempete)!.endDate).toBe("2026-11-10");
    expect(x.horses.find((h) => h.id === tempete)!.exitDate).toBe("2026-11-10");
  });

  it("le rapport ne cite ni titre de séance, ni catégorie ni soin inconnus : des comptes", () => {
    const jeu = {
      ...JEU,
      cours: [...JEU.cours, { ...JEU.cours[0], id: "p-hugo", prestation_id: null, prestation: null, title: "Leçon de Hugo", clients: [] }],
      mouvements: [...JEU.mouvements, { id: "m-inconnu", date: "2026-11-03", sens: "frais", categorie: "cadeau-romain", label: null, montant: 10, cheval_id: null, mensuel: false, fin: null, tva: null }],
      soins: [...JEU.soins, { id: "s-inconnu", cheval_id: IDS.TEMPETE, kind: "massage-anais", date: "2026-11-11", note: null, montant: null }],
    };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    expect(donnees(sauvegarde).prestations!.find((p) => p.label === "Leçon de Hugo")!.id).toBe("clos-prestations-titre-1");
    const texte = rapport.remarques.join(" ");
    expect(texte).not.toMatch(/hugo|romain|anais/i);
    expect(rapport.remarques).toContain("1 prestation créée depuis des titres de séance, à 0 € : à compléter.");
    expect(rapport.remarques).toContain("1 frais ou recette d'une catégorie inconnue au Clos : rangé en « Autre ».");
    expect(rapport.remarques).toContain("1 soin d'un type inconnu au Clos : repris en « Soin ».");
  });

  it("la catégorie « Autre » des frais dit si elle va sur un cheval", () => {
    const frais = (cheval_id: string | null) => ({ ...JEU, mouvements: [{ id: "m-autre", date: "2026-11-03", sens: "frais", categorie: "autre", label: "Divers", montant: 10, cheval_id, mensuel: false, fin: null, tva: null }] });
    const autre = (jeu: typeof JEU) => donnees(convertirClos(jeu, NOW).sauvegarde).expenseCategories.find((c) => c.name === "Autre")!;
    expect(autre(frais(IDS.TEMPETE))).toMatchObject({ isDirect: true });
    expect(autre(frais(null))).toMatchObject({ isDirect: false });
  });

  it("garde les colonnes « à faire » d'abord, la colonne faite en dernier", () => {
    const listes = [
      { id: "l-fait", title: "Fait", sort: 0, is_done: true },
      { id: "l-afaire", title: "À faire", sort: 1, is_done: false },
      { id: "l-encours", title: "En cours", sort: 2, is_done: false },
    ];
    const x = donnees(convertirClos({ ...JEU, listes }, NOW).sauvegarde);
    // Un rendez-vous sans cheval va dans la première colonne (noter-sheet) : jamais dans « Fait ».
    expect(x.taskLists!.map((l) => l.title)).toEqual(["À faire", "En cours", "Fait"]);
  });
});
