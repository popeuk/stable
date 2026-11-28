import type { SourceClos } from "@/lib/import/clos/types";

/**
 * Un jeu d'essai fait à la main, sur la forme des lignes du mode démo du
 * Clos (~/Dreadsprint-v2/lib/demo.ts). Aucune donnée réelle : noms,
 * téléphones et montants sont inventés. Il contient aussi quelques lignes
 * de démonstration (identifiants demo-*, cl-n, h-n) que l'import doit ignorer.
 */

/** L'instant de l'import : le 28 novembre 2026 à 11 h, heure de Paris. */
export const NOW = new Date("2026-11-28T10:00:00Z");

const HUGO = "a1111111-0000-4000-8000-000000000001";
const ANAIS = "a1111111-0000-4000-8000-000000000002";
const ROMAIN = "a1111111-0000-4000-8000-000000000003";
const TEMPETE = "b2222222-0000-4000-8000-000000000001";
const PIROUETTE = "b2222222-0000-4000-8000-000000000002";
const SERIE = "c3333333-0000-4000-8000-000000000009";
const LISTE = "d4444444-0000-4000-8000-000000000001";

const cours = (id: string, p: Partial<SourceClos["cours"][number]>): SourceClos["cours"][number] => ({
  id,
  title: "Cours",
  prestation_id: "equitation",
  prestation: "Cours d'équitation",
  format: "collectif",
  places: 6,
  clients: [],
  date: "2026-11-20",
  start_time: "17:00",
  end_time: "18:00",
  lieu: "Carrière",
  notes: null,
  status: "planned",
  series_id: null,
  created_by: "Vérane",
  updated_by: null,
  updated_at: "2026-11-01T10:00:00Z",
  rev: 1,
  ...p,
});

export const JEU: SourceClos = {
  clients: [
    { id: HUGO, name: "Hugo L.", active: true },
    { id: ANAIS, name: "Anaïs Perrin", active: true },
    { id: ROMAIN, name: "Romain B.", active: true },
    // Le mode démo : jamais repris.
    { id: "cl-0", name: "Claire", active: true },
  ],
  fiches: [{ client_id: ANAIS, telephone: "06 00 00 00 01", email: "anais@exemple.invalid", notes: "Vient le mercredi.", updated_at: "2026-10-02T09:00:00Z" }],
  prestations: [
    // Le libellé avec une apostrophe droite : rapproché de « Cours d’équitation » de l'écurie neuve.
    { id: "equitation", label: "Cours d'équitation", prix: 25, active: true, sort: 0 },
    // Un prix revenu en texte, sans TVA dite.
    { id: "particulier-ab12", label: "Cours particulier", prix: "45", active: true, sort: 1 },
    { id: "stage-x9", label: "Stage à la journée", prix: null, active: true, sort: 2 },
  ],
  chevaux: [
    { id: TEMPETE, name: "Tempête", robe: "alezane", annee: 2014, role: "pension", client: "Anaïs Perrin", notes: null, active: true, sort: 1, formule: "Pension écurie active", pension_prix: null },
    { id: PIROUETTE, name: "Pirouette", robe: "baie", annee: "2018", role: "club", client: null, notes: "Calme en balade.", active: true, sort: 2 },
    { id: "h-3", name: "Tornade", robe: "grise", annee: 2009, role: "pension", client: "Claire", notes: null, active: true, sort: 3 },
  ],
  clientChevaux: [
    { client_id: ANAIS, cheval_id: TEMPETE, lien: "proprietaire" },
    { client_id: ROMAIN, cheval_id: PIROUETTE, lien: "cavalier" },
  ],
  // Anaïs paie le cours collectif 35 € (elle monte un cheval du club).
  clientPrix: [{ client_id: ANAIS, prestation_id: "equitation", prix: "35" }],
  cours: [
    // Faite : Hugo est écrit « hugo l » sur la séance.
    cours("e5555555-0000-4000-8000-000000000001", { title: "Cours galop 3", clients: ["hugo l", "Anaïs Perrin"], date: "2026-11-18", status: "done" }),
    // Faite : un cours particulier, prestation sans TVA dite.
    cours("e5555555-0000-4000-8000-000000000002", { title: "Cours particulier", prestation_id: "particulier-ab12", prestation: "Cours particulier", format: null, places: 1, clients: ["Romain B."], date: "2026-11-19", start_time: "10:00:00", end_time: "11:00:00", status: "done" }),
    // Une série de trois, à venir.
    cours("e5555555-0000-4000-8000-000000000003", { clients: ["Hugo L.", "Romain B."], date: "2026-12-02", series_id: SERIE }),
    cours("e5555555-0000-4000-8000-000000000004", { clients: ["Hugo L.", "Romain B."], date: "2026-12-09", series_id: SERIE }),
    cours("e5555555-0000-4000-8000-000000000005", { clients: ["Hugo L.", "Romain B."], date: "2026-12-16", series_id: SERIE }),
    // L'ancien import mettait « Sans nom » quand personne n'était inscrit.
    cours("e5555555-0000-4000-8000-000000000006", { title: "Stage à la journée", prestation_id: "stage-x9", prestation: "Stage à la journée", format: null, places: null, clients: ["Sans nom"], date: "2026-12-05", start_time: "09:00", end_time: "17:00" }),
    // Faite, avec « Sans nom » seul : au Clos elle comptait 25 €.
    cours("e5555555-0000-4000-8000-000000000007", { title: "Cours du samedi", clients: ["Sans nom"], date: "2026-10-03", status: "done" }),
    // Le mode démo : jamais repris.
    cours("demo-1", { clients: ["Claire"], status: "done" }),
  ],
  pensions: [
    { id: "f6666666-0000-4000-8000-000000000001", client_id: ANAIS, cheval_id: TEMPETE, label: "Pension écurie active", prix: 420, tva: 20, debut: "2026-09-01", fin: null },
    // Commencée en cours de mois, sans payeur dit : l'app compte octobre au prorata (17 jours sur 31).
    { id: "f6666666-0000-4000-8000-000000000003", client_id: null, cheval_id: PIROUETTE, label: "Pension travail", prix: 310, tva: 20, debut: "2026-10-15", fin: null },
    // Sans cheval : pas de place dans Be Stable.
    { id: "f6666666-0000-4000-8000-000000000002", client_id: HUGO, cheval_id: null, label: "Pension", prix: "300", tva: null, debut: "2026-10-01", fin: null },
  ],
  mouvements: [
    // Un frais de l'écurie, montant revenu en texte avec une virgule.
    { id: "g7777777-0000-4000-8000-000000000001", date: "2026-11-05", sens: "frais", categorie: "foin", label: "Foin de novembre", montant: "45,5", cheval_id: null, mensuel: false, fin: null, tva: 10 },
    // Sans montant : laissé de côté.
    { id: "g7777777-0000-4000-8000-000000000002", date: "2026-11-06", sens: "frais", categorie: "marechal", label: "Maréchal", montant: null, cheval_id: TEMPETE, mensuel: false, fin: null, tva: 20 },
    // Un remboursement : montant négatif, TVA non dite.
    { id: "g7777777-0000-4000-8000-000000000003", date: "2026-11-07", sens: "recette", categorie: "autre", label: "Avoir sur un stage", montant: -20, cheval_id: null, mensuel: false, fin: null, tva: null },
  ],
  soins: [
    { id: "h8888888-0000-4000-8000-000000000001", cheval_id: TEMPETE, kind: "ferrure", date: "2026-11-10", note: "Fers antérieurs", montant: 80 },
    { id: "h8888888-0000-4000-8000-000000000002", cheval_id: PIROUETTE, kind: "autre", date: "2026-11-12", note: "Bain", montant: null },
  ],
  listes: [{ id: LISTE, title: "À faire", sort: 1, is_done: false }],
  taches: [
    { id: "i9999999-0000-4000-8000-000000000001", title: "Appeler le maréchal", due_at: "2026-11-20T08:00:00Z", done_at: null, notes: null, for_who: ["Samuel"], created_by: "Vérane", created_at: "2026-11-15T09:00:00Z", list_id: LISTE, sort: 1, labels: ["chevaux"], checklist: [], comments: [] },
    { id: "i9999999-0000-4000-8000-000000000002", title: "Réparer la clôture du pré du bas", due_at: null, done_at: null, notes: "Côté route.", for_who: [], created_by: "Fabien", created_at: "2026-11-16T09:00:00Z", list_id: null, sort: 2, labels: ["urgent", "travaux"], checklist: [{ id: "x1", text: "Acheter des piquets", done: true }], comments: [{ id: "y1", by: null, at: "2026-11-17T08:00:00Z", text: "Fait à moitié." }] },
    { id: "i9999999-0000-4000-8000-000000000003", title: "Ranger la sellerie", due_at: "2026-12-01", done_at: null, notes: null, for_who: null, created_by: null, created_at: "2026-11-16T09:00:00Z", list_id: LISTE, sort: 3, labels: null, checklist: null, comments: null },
  ],
  ecurie: { id: 1, capacite: 14, places_libres: 2, prochaine_arrivee: "janvier", tarifs: { "Pension écurie active": 420 }, reponses: { "critere-essai": "Des balades le dimanche." }, tva: { equitation: 5.5 } },
  objectifs: [
    { id: "j0000000-0000-4000-8000-000000000001", mois: "2026-11", kind: "vente", prestation_id: "equitation", cible: 60, title: null, done_at: null, sort: 1, created_by: null },
    // Le chiffre d'un mois passé : repris dans la liste, pas dans le réglage ; cible et ordre revenus en texte (numeric).
    { id: "j0000000-0000-4000-8000-000000000002", mois: "2026-10", kind: "ca", prestation_id: null, cible: "3000", title: null, done_at: null, sort: "0", created_by: null },
    // Une tâche importante cochée.
    { id: "j0000000-0000-4000-8000-000000000003", mois: "2026-11", kind: "tache", prestation_id: null, cible: null, title: "Commander le foin pour l'hiver", done_at: "2026-11-15T09:00:00+00:00", sort: 2, created_by: "Vérane" },
  ],
  demandes: [{ id: "k0000000-0000-4000-8000-000000000001", recu_le: "2026-11-20", canal: "facebook", objet: "pension", nom: "Inconnue", devenu_client: false, notes: null, created_by: null }],
};

export const IDS = { HUGO, ANAIS, ROMAIN, TEMPETE, PIROUETTE, SERIE, LISTE };
