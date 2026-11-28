import { describe, expect, it } from "vitest";
import { convertirClos, ecurieNeuve, nombre, VERSION_DONNEES_IMPORT, VERSION_REGLAGES_IMPORT } from "@/lib/import/clos/convertir";
import { lireSauvegarde } from "@/lib/domain/valider";
import type { StableData } from "@/lib/domain/types";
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

describe("convertir le Clos en une sauvegarde Be Stable", () => {
  it("reprend chaque table au bon endroit", () => {
    const { sauvegarde, rapport } = convertirClos(JEU, NOW);
    const d = donnees(sauvegarde);
    expect(d.people!.filter(estClient)).toHaveLength(3);
    expect(d.horses).toHaveLength(2);
    expect(d.seances).toHaveLength(6);
    expect(rapport.repris.seances).toBe(6);
    expect(d.horseLinks).toHaveLength(2);
    expect(d.prixClients).toHaveLength(1);
    expect(d.pensions).toHaveLength(1);
    expect(d.careEvents).toHaveLength(2);
    expect(d.taskLists!.map((l) => l.title)).toEqual(["À faire"]);
    expect(d.tasks).toHaveLength(3);
    expect(d.reponsesAudit).toEqual({ "critere-essai": "Des balades le dimanche." });
    expect(reglages(sauvegarde)).toEqual({ capacity: 14 });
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
    expect(pirouette).toMatchObject({ coat: "bai", birthYear: 2018, pensionType: "À moi", entryDate: "2026-11-12", notes: "Calme en balade." });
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
    expect(rapport.sansPlace.map((s) => s.table)).toEqual(expect.arrayContaining(["clos_objectifs", "clos_demandes"]));
    expect(rapport.sansPlace).toEqual(expect.arrayContaining([{ table: "clos_ecurie", nombre: 3 }, { table: "clos_objectifs", nombre: 1 }, { table: "clos_demandes", nombre: 1 }]));
    // « Sans nom » ne devient pas une personne ; la séance reste, sans participant.
    expect(d.people!.some((p) => p.name === "Sans nom")).toBe(false);
    expect(d.seances!.find((s) => s.title === "Stage à la journée")!.participants).toEqual([]);
    expect(rapport.laisses.find((l) => l.table === "clos_cours" && l.raison.includes("Sans nom"))?.nombre).toBe(1);
    // Le prix absent est signalé.
    expect(rapport.remarques.some((r) => r.includes("stage-x9"))).toBe(true);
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

  it("prend l'objectif de chiffre d'affaires du mois en cours, et lui seul", () => {
    const jeu = {
      ...JEU,
      objectifs: [
        ...JEU.objectifs,
        { id: "obj-ca-oct", mois: "2026-10", kind: "ca", prestation_id: null, cible: 3000, title: null, done_at: null, sort: 0, created_by: null },
        { id: "obj-ca-nov", mois: "2026-11", kind: "ca", prestation_id: null, cible: "3500", title: null, done_at: null, sort: 0, created_by: null },
      ],
    };
    const { sauvegarde, rapport } = convertirClos(jeu, NOW);
    expect(reglages(sauvegarde)).toEqual({ capacity: 14, objectiveCa: 3500 });
    expect(rapport.sansPlace.find((s) => s.table === "clos_objectifs")?.nombre).toBe(2);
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
    expect(lu.versionDonnees).toBe(6);
    expect(lu.versionReglages).toBe(8);
    expect(lu.settings).toEqual({ capacity: 14 });
    const repris = migrerDonnees(lu.data, lu.versionDonnees) as StableData & { pensionsAu?: string };
    expect(repris.seances).toHaveLength(6);
    expect(repris.horses.every((h) => h.stays?.length === 1)).toBe(true);
    expect(repris.pensionsAu).toBe("2026-09");
    expect(repris.revenueCategories.filter((c) => c.name === "Pension")).toHaveLength(1);
  });
});
