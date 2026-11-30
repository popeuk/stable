"use client";

import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";
import { vault, wasFresh } from "@/lib/account/vault";
import { getSession } from "@/lib/account/session";
import type {
  DirectExpense,
  Horse,
  RecurringExpense,
  RecurringRevenue,
  Revenue,
  SharedExpense,
  Service,
  StableData,
  Tariffs,
  TeamMember,
  Pro,
} from "@/lib/domain/types";
import type { CareEvent } from "@/lib/domain/care";
import type { Holding } from "@/lib/domain/registre";
import { CARE_META } from "@/lib/domain/care";
import type { Rhythm } from "@/lib/domain/rhythm";
import { materializeRhythms } from "@/lib/domain/rhythm";
import { ensurePensions, pensionDuMois, pensionRevenueId, premierMoisARattraper } from "@/lib/domain/autopilot";
import { buildDemoData } from "@/lib/data/demo-data";
import type { ActionState, BillingInfo, Invoice, LienRole, PaymentMethod, PensionContrat, Person, PersonRole, Prestation, Seance, TeamTask } from "@/lib/domain/types";
import { avecLien } from "@/lib/domain/liens";
import { avecPrixClient, figerPrixPropres } from "@/lib/domain/prix-client";
import { ensurePensionsContrats, horsDePeriode } from "@/lib/domain/pensions-contrats";
import { fusionFactures, pensionFigee, personneDe, recettesFacturees } from "@/lib/domain/factures-base";
import type { Brouillon } from "@/lib/domain/facture";
/** Composer et émettre une facture : chargé au moment d'en faire une (l'écran des factures l'a déjà). */
const metierFacture = () => import("@/lib/domain/facture");
/** Donner un numéro (lib/account/numeroter) : chargé à la première facture, pas à l'ouverture de l'app. */
const numeroteur = () => import("@/lib/account/numeroter");
import { compteurAppareil, facturesEnregistrees } from "@/lib/account/factures-seq";
import type { OptionsNumero } from "@/lib/account/numeroter";
import type { ProvisoireRetiree } from "@/lib/domain/numeros";
import { scopedKey } from "@/lib/account/session";
import { revenuesForSeance } from "@/lib/domain/seances";
import { SAISON_MOIS, couvreMois, ensureForfaits, marquerForfaits, moisPlus } from "@/lib/domain/forfaits";
import { sansPrixDExemple } from "@/lib/domain/prix-exemple";
import { aCompter } from "@/lib/domain/compte-auto";
import { addDays as addDaysIso, diffDays } from "@/lib/domain/care";
import { localToday } from "@/lib/utils/local-date";
import { prosDeLEquipe } from "@/lib/domain/pros";
import { avecProprio, changerProprio, defaireProprio, nomConnu, renommerClient, retirerClient, type ChangementProprio } from "@/lib/domain/proprio";
import { cleClient } from "@/lib/domain/billing";
import { arreterRecurrentes, migrerSejours, presentDans } from "@/lib/domain/presence";
import { corrigerRecurrente } from "@/lib/domain/corriger";
import { avecSejours, changerArrivee, changerInfosSejour, compteDepuis, debutCompte, partirLe, revenirLe, sejours, type InfosEntree, type InfosSortie } from "@/lib/domain/sejours";
import { currentPeriod } from "@/lib/utils/period";
import { POSTES_VERSION, ajouterPostesManquants } from "@/lib/domain/postes-communs";
import { avecCategoriesSysteme, categorieSysteme } from "@/lib/domain/categories";
import { nettoyer, vide } from "@/lib/domain/valider";
import type { MontantSaisi } from "@/lib/domain/types";
import { donneesPlusRecentes, noterVersionLue } from "@/lib/version-donnees";

/**
 * Client-side data store. It persists to localStorage (lib/account/vault.ts),
 * so the app is fully usable offline; the encrypted online copy lives in
 * lib/account/nuage.ts.
 */
interface DataState extends StableData {
  hydrated: boolean;
  /**
   * Les pensions auto-postées que le gérant a supprimées : on ne les
   * recrée jamais (il sait pourquoi il les a enlevées).
   */
  autopilotDismissed?: string[];
  /** La liste de postes communs déjà proposée à cette écurie (postes-communs.ts). */
  postesCommuns?: number;
  /** Le dernier mois (AAAA-MM) où l'autopilote a posté les pensions : les mois d'après sont rattrapés. */
  pensionsAu?: string;
  /**
   * Des données enregistrées abîmées, lues au chargement : ce qui a été écarté
   * (en mots) et la copie d'origine. L'écran de secours s'affiche tant qu'il
   * est là (components/bs/secours).
   */
  secours?: { problemes: string[]; copie: string };
  /** Sortir de l'écran de secours : garder ce qui reste, ou repartir (vide, ou l'exemple en démo). */
  quitterSecours: (mode: "garder" | "repartir") => void;
  /** Un rythme hebdomadaire : planifié une fois, généré chaque semaine. */
  addRhythm: (r: Omit<Rhythm, "id" | "stableId">) => void;
  deleteRhythm: (id: string) => void;
  /** Le lieu de détention et son détenteur (registre d'élevage). Un champ vide s'efface. */
  setHolding: (patch: Partial<Holding>) => void;
  /** Une réponse à une question de l'audit (lib/audit/grille.ts) ; vide, elle s'efface. */
  setReponseAudit: (id: string, texte: string) => void;
  /** Un tarif de la grille (vide = pas de prix par défaut). */
  setTariff: (key: keyof Tariffs, value: number | undefined) => void;
  /** Une prestation libre (balade, transport…) avec son prix par défaut. */
  addService: (s: Omit<Service, "id">) => void;
  deleteService: (id: string) => void;
  /** Un membre de l'équipe : employé ou prestataire, assignable aux tâches. */
  addTeamMember: (m: Omit<TeamMember, "id">) => void;
  deleteTeamMember: (id: string) => void;
  /** Les pros (maréchal, véto…) : ajouter, modifier, retirer. Ce qu'ils ont fait reste dans le carnet. */
  addPro: (p: Omit<Pro, "id">) => string;
  updatePro: (id: string, patch: Partial<Omit<Pro, "id">>) => void;
  deletePro: (id: string) => void;
  /**
   * L'autopilote : poste les pensions du mois et matérialise les rythmes
   * de la semaine. Idempotent — appelé à l'ouverture, il ne crée que ce
   * qui manque et ne touche à rien d'existant.
   */
  runAutopilot: (today: string) => void;
  /**
   * Tout compte : les séances et soins encore prévus dont l'heure est passée
   * comptent tout seuls (tous présents, à leur date). Idempotent, sans
   * message. Renvoie combien d'éléments ont compté.
   */
  /** Les soins passés comptent tout seuls ; rend combien. Les séances, non : elles attendent « À valider ». */
  compterLePasse: (today: string, nowHHMM: string) => number;
  /** Valide des séances passées, tous les inscrits présents (un jour entier d'un geste). */
  validerSeances: (ids: string[]) => void;
  addRevenue: (r: Omit<Revenue, "id" | "stableId">) => void;
  addDirectExpense: (e: Omit<DirectExpense, "id" | "stableId">) => void;
  addSharedExpense: (e: Omit<SharedExpense, "id" | "stableId">) => void;
  /** Rend l'id du cheval. Son propriétaire devient une personne du carnet. */
  addHorse: (h: Omit<Horse, "id" | "stableId" | "isArchived">) => string;
  updateHorse: (id: string, patch: Partial<Omit<Horse, "id" | "stableId">>) => void;
  /**
   * Le cheval quitte l'écurie ce jour-là (aujourd'hui par défaut) : il garde
   * son argent des mois où il était là, il ne compte plus après, sa pension
   * n'est plus postée. Il reste dans les chevaux partis.
   */
  archiveHorse: (id: string, date?: string, infos?: InfosSortie) => void;
  /**
   * Un cheval parti revient ce jour-là (aujourd'hui par défaut) : un nouveau
   * séjour commence, les précédents ne bougent pas (lib/domain/sejours).
   */
  restoreHorse: (id: string, date?: string, infos?: InfosEntree) => void;
  deleteHorse: (id: string) => void;
  deleteRevenue: (id: string) => void;
  deleteDirectExpense: (id: string) => void;
  deleteSharedExpense: (id: string) => void;
  /** Note un acte du carnet ; un coût saisi crée la dépense directe liée. */
  logCare: (e: Omit<CareEvent, "id" | "stableId" | "expenseId" | "revenueId">) => void;
  /**
   * Une séance pour plusieurs chevaux (cours collectif, vermifuge général…).
   * Date future ou séance à confirmer → actes en attente (pending), argent
   * différé. Date passée → actes faits, argent attribué immédiatement.
   */
  logCareMany: (
    horseIds: string[],
    base: Omit<CareEvent, "id" | "stableId" | "expenseId" | "revenueId" | "horseId" | "groupId" | "pending">,
  ) => void;
  /**
   * La feuille de présence : confirme une séance. Les présents passent au
   * carnet (date réelle) avec leur coût/recette attribués ; les absents
   * sortent de la séance.
   */
  confirmSession: (eventIds: string[], presentIds: string[], actualDate: string) => void;
  /** Supprime un acte ET sa dépense liée le cas échéant (le graphe suit). */
  deleteCareEvent: (id: string) => void;
  addRecurringExpense: (e: Omit<RecurringExpense, "id" | "stableId">) => void;
  /** Supprime une charge récurrente notée par erreur (le passé aussi). */
  deleteRecurringExpense: (id: string) => void;
  /**
   * Arrête une charge récurrente : elle ne compte plus après ce jour (fin
   * du mois précédent si elle n'a pas encore compté ce mois). Le passé reste.
   */
  stopRecurringExpense: (id: string, today?: string) => void;
  addRecurringRevenue: (r: Omit<RecurringRevenue, "id" | "stableId">) => void;
  deleteRecurringRevenue: (id: string) => void;
  /** Arrête une recette récurrente : même règle, le passé reste. */
  stopRecurringRevenue: (id: string, today?: string) => void;
  addRevenueCategory: (name: string) => void;
  addExpenseCategory: (name: string, isDirect: boolean) => void;
  deleteRevenueCategory: (id: string) => void;
  /** Le taux de TVA d'une catégorie (en %), ou null pour « pas encore dit » (lib/domain/tva.ts). */
  setCategoryVat: (kind: "recette" | "depense", id: string, rate: number | null) => void;
  deleteExpenseCategory: (id: string) => void;
  resetToDemo: () => void;
  startEmpty: () => void;
  /**
   * Change la pension d'un cheval : le contrat, et la pension déjà postée
   * ce mois-ci par l'autopilote (sinon le ticket du mois mentirait).
   */
  setPension: (horseId: string, amount: number, monthKey: string) => void;
  /**
   * Une facture commune mensuelle, réglée une fois : elle devient une charge
   * récurrente partagée à partir du mois donné, et remplace l'estimation d'avant
   * dans la même catégorie. Les vraies dépenses du mois ne bougent pas.
   */
  /** `saisi` : le montant tel que tapé, quand il est connu à l'année ou en plusieurs fois ; `amount` est son équivalent par mois. */
  setMonthlyCharge: (categoryId: string, label: string, amount: number, period: { year: number; month: number }, saisi?: MontantSaisi) => void;

  /* ---- Corriger une ligne d'argent (lib/domain/corriger) ---- */
  /** Corrige une recette notée. Une recette facturée ne se corrige pas : l'écran propose l'avoir. */
  updateRevenue: (id: string, patch: Partial<Omit<Revenue, "id" | "stableId">>) => void;
  /** Corrige une dépense d'un cheval ou hors chevaux ; sa refacturation et son soin suivent le montant. */
  updateDirectExpense: (id: string, patch: Partial<Omit<DirectExpense, "id" | "stableId">>) => void;
  /** Corrige une dépense de l'écurie. */
  updateSharedExpense: (id: string, patch: Partial<Omit<SharedExpense, "id" | "stableId">>) => void;
  /** Corrige une rentrée qui revient : le passé ne bouge pas (corrigerRecurrente). */
  updateRecurringRevenue: (id: string, patch: Partial<Omit<RecurringRevenue, "id" | "stableId">>, today?: string) => void;
  /** Corrige un frais qui revient : le passé ne bouge pas (corrigerRecurrente). */
  updateRecurringExpense: (id: string, patch: Partial<Omit<RecurringExpense, "id" | "stableId">>, today?: string) => void;

  /* ---- Planning, validation, facturation, équipe (octobre 2026) ---- */
  /** Trouve une personne par son nom, ou la crée. Rend son identifiant. */
  ensurePerson: (name: string, role: PersonRole) => string;
  /** Change le nom aussi sur ses chevaux, ses recettes et ses paiements. */
  updatePerson: (id: string, patch: Partial<Omit<Person, "id">>) => void;
  /**
   * Rattache un cheval à un propriétaire (créé une seule fois s'il n'existe
   * pas), ou le détache (null). Le passé reste au nom d'avant. Rend une
   * fonction qui annule exactement ce changement.
   */
  setOwner: (horseId: string, name: string | null) => () => void;
  /** Retire un client : ses chevaux restent, sans propriétaire. */
  deletePerson: (id: string) => void;
  /** Les prestations vendues : ajouter, modifier (prix, nom, actif), retirer. */
  addPrestation: (p: Omit<Prestation, "id" | "active">) => string;
  updatePrestation: (id: string, patch: Partial<Omit<Prestation, "id">>) => void;
  /** Lien d'une personne à un cheval : propriétaire, demi-pension, cavalier ; nul pour le retirer (lib/domain/liens). */
  setLien: (personId: string, horseId: string, role: LienRole | null) => void;
  /** Relie un client à un cheval comme setLien ; « proprietaire » passe par setOwner (la fiche cheval dit pareil), le quitter retire ownerName. */
  relierCheval: (personId: string, horseId: string, role: LienRole | null) => () => void;
  /** Le prix propre d'un client pour une prestation ; nul pour revenir au prix de la prestation. */
  setPrixClient: (personId: string, prestationId: string, price: number | null) => void;
  /** Une pension saisie (lib/domain/pensions-contrats). Rend son id. */
  addPensionContrat: (p: Omit<PensionContrat, "id">, today: string) => string;
  updatePensionContrat: (id: string, patch: Partial<Omit<PensionContrat, "id">>, today: string) => void;
  /** Arrête une pension le jour `fin` (elle reste dans l'historique) ; le facturé ne bouge pas, le dernier mois se compte au prorata. */
  arreterPensionContrat: (id: string, fin: string, today: string) => void;
  /** Supprime une pension et ses recettes non facturées, passées comprises (le facturé reste). */
  retirerPensionContrat: (id: string, today: string) => void;
  /** Retire une prestation jamais utilisée ; sinon la met en pause (l'historique reste). */
  removePrestation: (id: string) => "supprimee" | "en_pause";
  /**
   * La formule d'un cavalier pour un cours, à partir du mois en cours : à la
   * séance, au mois ou à l'année (en `fois` paiements), au prix du cours.
   * Le forfait d'avant s'arrête le mois précédent ; commencé ce mois-ci, il
   * est retiré avec ses échéances. Les séances à venir suivent.
   */
  setFormule: (personId: string, prestationId: string, choix: "seance" | { kind: "mois" } | { kind: "annee"; fois: number }, today?: string) => void;
  /** Crée une séance, ou une série (une séance par date). */
  addSeances: (base: Omit<Seance, "id" | "date" | "rev" | "status" | "seriesId">, dates: string[]) => void;
  /** Modifie une séance ; la portée reporte seulement ce qui a changé. */
  updateSeance: (id: string, patch: Partial<Omit<Seance, "id" | "seriesId" | "rev">>, scope: "one" | "following" | "all") => void;
  deleteSeance: (id: string, scope: "one" | "following" | "all") => void;
  /** Valide : présences pointées, recettes créées au prix figé. */
  validateSeance: (id: string, presence: Record<string, boolean>, chargeAbsent?: boolean) => void;
  unvalidateSeance: (id: string) => void;
  cancelSeance: (id: string, reason: string) => void;
  /** Refacture une dépense au propriétaire : une recette du même montant. */
  rebillExpense: (expenseId: string) => void;
  unrebillExpense: (expenseId: string) => void;
  setActionStatus: (id: string, status: ActionState["status"]) => void;
  addTask: (t: Omit<TeamTask, "id" | "sort" | "checklist" | "comments"> & Partial<Pick<TeamTask, "checklist" | "comments">>) => void;
  updateTask: (id: string, patch: Partial<Omit<TeamTask, "id">>) => void;
  /** Déplace une carte ; posée dans « Fait » avec un coût, elle crée la facture commune. */
  moveTask: (id: string, listId: string) => void;
  deleteTask: (id: string) => void;
  /** Un paiement reçu (tout ou une partie du mois). Avec `seanceId` : payé sur place pour cette séance. Renvoie son id. */
  addPayment: (payer: string, month: string, amount: number, seanceId?: string, how?: { method?: PaymentMethod; chequeNumber?: string; kind?: "avance" | "remboursement"; deAvance?: boolean; /** Le jour du paiement, en horodatage ISO (lib/domain/jour-paiement) ; maintenant sinon. */ at?: string }) => string;
  /** Les infos de facturation de l'écurie (nom, adresse, SIRET, TVA). */
  setBilling: (patch: Partial<BillingInfo>) => void;
  /**
   * Émet des factures : chacune reçoit le numéro suivant de l'année, jamais
   * réutilisé (lib/account/factures-seq), et un contenu figé. Une facture
   * dont une ligne vient d'être facturée ailleurs (un autre onglet) n'est
   * pas faite. Rend les factures enregistrées. Si elles n'ont pas pu être
   * enregistrées (téléphone plein), aucune n'est numérotée et l'erreur
   * FactureNonEnregistree est levée (lib/account/numeroter).
   */
  issueInvoices: (contenus: NonNullable<Brouillon["facture"]>[], today: string) => Promise<Invoice[]>;
  /** Annule tout ou partie d'une facture par un avoir, numéroté dans la même suite. Rend l'avoir, ou null s'il n'y a rien à annuler. */
  issueAvoir: (number: string, qtes: number[], today: string) => Promise<Invoice | null>;
  /** Un avoir d'un montant libre sur une facture (montant TTC et motif), numéroté à la suite. */
  issueAvoirMontant: (number: string, montant: number, motif: string, today: string) => Promise<Invoice | null>;
  /** Le réseau est revenu : les factures faites sans réseau reçoivent leur numéro, dans l'ordre ; celles déjà facturées ailleurs sont retirées. */
  numeroterEnAttente: (today: string) => Promise<{ numerotees: Invoice[]; retirees: ProvisoireRetiree[] }>;
  /** Réunit les factures d'un autre carnet (sauvegarde reprise, autre onglet) : aucune ne se perd. */
  mergeInvoices: (other: Pick<StableData, "invoices" | "invoiceSeq">) => void;
  /** Ce que la facture d'un client demande : particulier ou professionnel, son adresse. */
  setClientFacture: (name: string, role: PersonRole, patch: Pick<Partial<Person>, "statut" | "address" | "nomComplet" | "tvaIntra" | "adresseRefusee">) => void;
  /** Retire un paiement précis (« Annuler »). */
  removePayment: (id: string) => void;
  removePayments: (payer: string, month: string) => void;
  /** Une note datée sur un client, en tête de ses notes. */
  addNote: (personId: string, text: string, at?: string) => void;
}

const STABLE_ID = "demo-stable";

/** Une copie lisible de ce qui était enregistré, pour « Exporter ce qui reste ». */
const copieDe = (x: unknown) => {
  try {
    return JSON.stringify(x);
  } catch {
    return "";
  }
};
/** Ce qu'une lecture abîmée a écarté, entre la migration et la fusion. */
let abime: { problemes: string[]; copie: string } | undefined;
/** Un enregistrement qui ne se lit même pas (JSON cassé) arrive tel quel sous cette clé. */
const BRUT = "__brut";
/** Le coffre du compte, lu sans jamais tomber sur un texte cassé. */
const stockageSur: PersistStorage<unknown> = {
  getItem: async (name) => {
    const str = await vault.getItem(name);
    if (str === null || str === undefined) return null;
    try {
      return JSON.parse(str);
    } catch {
      return { state: { [BRUT]: str }, version: 5 };
    }
  },
  // Des données d'une version plus récente de l'app : rien n'est écrit par-dessus (lib/version-donnees).
  setItem: (name, value) => (donneesPlusRecentes() ? undefined : vault.setItem(name, JSON.stringify(value))),
  removeItem: (name) => vault.removeItem(name),
};

/** La version des données de l'app (persist, et le fichier de sauvegarde). */
export const VERSION_DONNEES = 7;

/**
 * Les données d'une version d'avant, mises à la version d'aujourd'hui. Sert
 * au chargement et à la reprise d'une sauvegarde. Rien n'est perdu.
 */
export function migrerDonnees(old: unknown, v: number): StableData {
  if (v < 2) return { ...buildDemoData(), autopilotDismissed: [] } as StableData;
  let d = migrerSejours(old as StableData);
  if (v < 4 && getSession()?.kind !== "demo" && d.prestations) {
    d = { ...d, prestations: sansPrixDExemple(d.prestations, buildDemoData().prestations ?? [], d.seances ?? []) };
  }
  // Version 6 (27 novembre 2026) : liens aux chevaux, pensions saisies, prix
  // propres et taux de TVA. Tout est facultatif : rien à convertir, les
  // listes manquantes valent vides. La version monte pour qu'un appareil resté
  // sur l'ancienne app n'écrive pas par-dessus (il les perdrait).
  // Version 7 (28 novembre 2026) : les objectifs du mois ; absents = liste vide, rien à convertir.
  // Ces listes absentes valent vides, posées ici : une reprise remplace alors celles d'avant.
  const { horseLinks = [], pensions = [], prixClients = [], objectifs = [] } = d;
  d = { ...d, horseLinks, pensions, prixClients, objectifs };
  // Les pros extérieurs de l'équipe passent dans Les pros (décision 16), sans rien perdre.
  return avecCategoriesSysteme(prosDeLEquipe(d));
}

/** La pension du mois au prix `pension`, entière ou au prorata depuis son premier jour (la note suit). */
function avecPension<T extends { amount: number; date: string; note?: string }>(r: T, pension: number): T {
  const { amount, note } = pensionDuMois(pension, r.date);
  const out = { ...r, amount };
  if (note) out.note = note;
  else delete out.note;
  return out;
}

function id(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** La copie en ligne a changé les données avant un numéro : l'écran les relit (et ses écritures repartent des bonnes). */
/** Qui a reçu aujourd'hui le rôle de propriétaire d'un cheval par relierCheval, et ce changement (par cheval). */
const proprioDuJour = new Map<string, { cle: string; jour: string; c: ChangementProprio; role?: PersonRole }>();
/** Le dernier changement fait par setOwner (relierCheval le garde dans proprioDuJour). */
let dernierChangement: ChangementProprio | undefined;
/** Ce client a-t-il reçu aujourd'hui le rôle de propriétaire de ce cheval (le quitter défait ce changement) ? */
export const proprioRecuAujourdhui = (horseId: string, nom: string) => {
  const r = proprioDuJour.get(horseId);
  return !!r && r.cle === cleClient(nom) && r.jour === localToday();
};

const RELIRE: OptionsNumero = { relire: async () => void (await useDataStore.persist.rehydrate()) };

export const useDataStore = create<DataState>()(
  persist(
    (set, get) => ({
      ...buildDemoData(),
      hydrated: false,

      addRevenue: (r) => {
        const entity = { ...r, id: id("rev"), stableId: STABLE_ID };
        set((s) => ({ revenues: [...s.revenues, entity] }));
      },

      addDirectExpense: (e) => {
        const entity = { ...e, id: id("dexp"), stableId: STABLE_ID };
        set((s) => ({ directExpenses: [...s.directExpenses, entity] }));
      },

      addSharedExpense: (e) => {
        const entity = { ...e, id: id("shared"), stableId: STABLE_ID };
        set((s) => ({ sharedExpenses: [...s.sharedExpenses, entity] }));
      },

      addHorse: (h) => {
        const s0 = get();
        const today = localToday();
        const owner = h.ownerName?.trim() ? nomConnu(s0, h.ownerName) : undefined;
        const entry = h.entryDate || today;
        // Arrivé avant ce mois-ci : il compte dans l'argent à partir de ce mois-ci, la vraie date va au registre.
        const entity: Horse = avecSejours(
          { ...h, ownerName: owner, id: id("horse"), stableId: STABLE_ID, isArchived: false, entryDate: entry, exitDate: null },
          [{ entry, countFrom: compteDepuis(entry, today), origin: h.origin, entryReason: h.entryReason }],
        );
        if (!owner) delete entity.ownerName;
        set((s) => ({
          horses: [...s.horses, entity],
          ...(owner ? { people: avecProprio(s.people ?? [], owner, () => id("pers")) } : {}),
        }));
        // Sa pension du mois compte tout de suite, sans attendre le prochain chargement.
        get().runAutopilot(today);
        return entity.id;
      },

      updateHorse: (horseId, rawPatch) => {
        // Le propriétaire passe par setOwner : le passé reste au nom d'avant.
        let patch = rawPatch;
        if ("ownerName" in rawPatch) {
          const { ownerName, ...rest } = rawPatch;
          const cur = get().horses.find((h) => h.id === horseId)?.ownerName?.trim() || undefined;
          if ((ownerName?.trim() || undefined) !== cur) get().setOwner(horseId, ownerName ?? null);
          patch = rest;
        }
        if (!Object.keys(patch).length) return;
        const avant = get().horses.find((h) => h.id === horseId)?.pension;
        set((s) => {
          const horse = s.horses.find((h) => h.id === horseId);
          if (!horse) return s;
          // L'arrivée, la provenance, la destination et les motifs sont ceux du séjour en cours.
          const { entryDate, exitDate: _x, isArchived: _a, stays: _s, origin, entryReason, destination, exitReason, ...rest } = patch;
          void _x;
          void _a;
          void _s;
          let next: Horse = { ...horse, ...rest };
          if (entryDate) next = changerArrivee(next, entryDate, localToday());
          const infos = Object.fromEntries(Object.entries({ origin, entryReason, destination, exitReason }).filter(([k]) => k in patch));
          if (Object.keys(infos).length) next = changerInfosSejour(next, infos);
          return { horses: s.horses.map((h) => (h.id === horseId ? next : h)) };
        });
        // L'arrivée changée ce mois-ci : la pension du mois suit son premier jour, au prorata (sauf déjà facturée ou partagée).
        if (patch.entryDate) {
          const today = localToday();
          const mois = today.slice(0, 7);
          const rid = pensionRevenueId(horseId, mois);
          const s1 = get();
          const horse = s1.horses.find((h) => h.id === horseId);
          const r = s1.revenues.find((x) => x.id === rid);
          const debut = horse ? sejours(horse).at(-1) : undefined;
          if (horse && r && r.source === "recurring" && debut && !pensionFigee(s1, horseId, mois)) {
            const date = debutCompte(debut) > `${mois}-01` ? debutCompte(debut) : `${mois}-01`;
            if (date.slice(0, 7) === mois && date <= today && date !== r.date) set((st) => ({ revenues: st.revenues.map((x) => (x.id === rid ? avecPension({ ...x, date }, horse.pension ?? x.amount) : x)) }));
          }
        }
        // Une pension changée dans la fiche vaut pour le mois en cours (sauf déjà facturée) ; le passé ne bouge pas.
        if ("pension" in patch && (patch.pension ?? 0) !== (avant ?? 0)) {
          const mois = localToday().slice(0, 7);
          if (patch.pension && patch.pension > 0) {
            get().setPension(horseId, patch.pension, mois);
            get().runAutopilot(localToday());
          }
          else {
            const rid = pensionRevenueId(horseId, mois);
            if (!recettesFacturees(get().invoices).has(rid)) set((s) => ({ revenues: s.revenues.filter((r) => r.id !== rid) }));
          }
        }
      },

      archiveHorse: (horseId, date, infos) => {
        set((s) => {
          const horse = s.horses.find((h) => h.id === horseId);
          if (!horse) return s;
          const today = localToday();
          const next = partirLe(horse, date ?? today, today, infos);
          // Parti avant ce mois-ci : sa pension de ce mois, postée toute seule et pas encore facturée, s'en va.
          const rid = pensionRevenueId(horseId, today.slice(0, 7));
          const facturee = (s.invoices ?? []).some((i) => i.revenueIds.includes(rid));
          const retirer = !presentDans(next, currentPeriod(new Date(`${today}T12:00:00`))) && !facturee && s.revenues.some((r) => r.id === rid);
          return {
            horses: s.horses.map((h) => (h.id === horseId ? next : h)),
            ...(retirer ? { revenues: s.revenues.filter((r) => r.id !== rid) } : {}),
          };
        });
        // Ses pensions saisies en cours s'arrêtent à sa sortie.
        const s = get();
        const fin = s.horses.find((h) => h.id === horseId)?.exitDate ?? date ?? localToday();
        // Une pension qui commence après la sortie reste telle quelle (rien ne se poste tant qu'il est sorti) ; ses recettes non facturées après la sortie s'en vont.
        const pris = recettesFacturees(s.invoices);
        const apres = new Set((s.pensions ?? []).filter((p) => p.horseId === horseId && p.startDate > fin).map((p) => p.id));
        if (apres.size) set((st) => ({ revenues: st.revenues.filter((r) => !(r.pensionId && apres.has(r.pensionId) && r.date > fin && !pris.has(r.id))) }));
        const fins = new Map((s.pensions ?? []).filter((p) => p.horseId === horseId && !apres.has(p.id) && (p.endDate == null || p.endDate > fin)).map((p) => [p.id, p.endDate ?? null]));
        for (const pid of fins.keys()) get().arreterPensionContrat(pid, fin, localToday());
        // Notées avec leur ancienne fin : à son retour, elles reprennent jusqu'à elle (une pension arrêtée par le gérant, non).
        if (fins.size) set((st) => ({ pensions: (st.pensions ?? []).map((p) => (fins.has(p.id) ? { ...p, finSortie: fins.get(p.id)! } : p)) }));
      },

      restoreHorse: (horseId, date, infos) => {
        const today = localToday();
        const avant = get().horses.find((h) => h.id === horseId);
        const sortie = avant?.exitDate;
        set((s) => {
          const horse = s.horses.find((h) => h.id === horseId);
          if (!horse) return s;
          const next = revenirLe(horse, date ?? today, today, infos);
          return { horses: s.horses.map((h) => (h.id === horseId ? next : h)) };
        });
        // Les pensions arrêtées par son départ (archiveHorse) reprennent. Son séjour reprend (retour le jour même ou
        // le lendemain) : la pension se rouvre. Sinon elle reste finie et une pension aux mêmes termes commence au retour.
        const apres = get().horses.find((h) => h.id === horseId);
        if (sortie && apres && !apres.exitDate)
          for (const p of get().pensions ?? []) {
            if (p.horseId !== horseId || p.finSortie === undefined || p.endDate !== sortie) continue;
            const { id: pid, finSortie: f, ...termes } = p;
            // true : notée avant le 28 novembre 2026, sans sa fin d'avant (elle n'en avait pas).
            const fin = f === true ? null : f;
            const debut = apres.entryDate ?? today;
            set((st) => ({ pensions: (st.pensions ?? []).map((x) => (x.id === pid ? { ...termes, id: pid } : x)) }));
            if (apres.entryDate === avant?.entryDate) get().updatePensionContrat(pid, { endDate: fin }, today);
            else if (!fin || fin >= debut) get().addPensionContrat({ ...termes, startDate: debut, endDate: fin }, today);
          }
        // Sa pension du mois, s'il en a une et qu'elle n'est pas déjà là.
        get().runAutopilot(today);
      },

      deleteHorse: (horseId) => {
        set((s) => ({
          horses: s.horses.filter((h) => h.id !== horseId),
          // Une recette facturée reste : la facture est faite.
          revenues: s.revenues.filter((r) => r.horseId !== horseId || recettesFacturees(s.invoices).has(r.id)),
          pensions: (s.pensions ?? []).filter((p) => p.horseId !== horseId),
          horseLinks: (s.horseLinks ?? []).filter((l) => l.horseId !== horseId),
          directExpenses: s.directExpenses.filter((e) => e.horseId !== horseId),
          sharedExpenses: s.sharedExpenses.map((se) => ({
            ...se,
            allocations: se.allocations.filter((a) => a.horseId !== horseId),
          })),
        }));
      },

      deleteRevenue: (rid) => {
        set((s) => ({
          revenues: s.revenues.filter((r) => r.id !== rid),
          // Une pension auto-postée supprimée ne revient jamais.
          autopilotDismissed: /^rev-(pension|forfait|pc)-/.test(rid)
            ? [...(s.autopilotDismissed ?? []), rid]
            : s.autopilotDismissed,
        }));
      },

      deleteDirectExpense: (eid) => {
        set((s) => {
          // Sa refacturation au propriétaire s'en va avec, et le soin lié perd sa dépense.
          const gone = s.revenues.filter((r) => r.rebillOf === eid);
          return {
            directExpenses: s.directExpenses.filter((e) => e.id !== eid),
            revenues: gone.length ? s.revenues.filter((r) => r.rebillOf !== eid) : s.revenues,
            careEvents: (s.careEvents ?? []).some((c) => c.expenseId === eid)
              ? (s.careEvents ?? []).map((c) => (c.expenseId === eid ? { ...c, expenseId: undefined } : c))
              : s.careEvents,
          };
        });
      },

      deleteSharedExpense: (sid) => {
        set((s) => ({ sharedExpenses: s.sharedExpenses.filter((e) => e.id !== sid) }));
      },

      logCare: (e) => get().logCareMany([e.horseId], e),

      logCareMany: (horseIds, base) => {
        let aRefacturer: string[] = [];
        set((s) => {
          const groupId = horseIds.length > 1 ? id("grp") : undefined;
          const pending = base.date > new Date().toISOString().slice(0, 10) ? true : undefined;
          let directExpenses = s.directExpenses;
          let revenues = s.revenues;
          const coursCat = s.revenueCategories.find((c) => c.name === "Cours")?.id;
          const events: CareEvent[] = horseIds.map((horseId) => {
            const careId = id("care");
            let expenseId: string | undefined;
            let revenueId: string | undefined;
            // Acte fait : l'argent est attribué tout de suite. Acte en
            // attente : l'argent viendra à la confirmation de présence.
            if (!pending && base.cost && base.cost > 0) {
              expenseId = id("dexp");
              const label = `${CARE_META[base.kind].label}${base.provider ? ` (${base.provider})` : ""}`;
              const expense = {
                id: expenseId,
                stableId: STABLE_ID,
                horseId,
                label,
                amount: base.cost,
                date: base.date,
                source: "manual" as const,
              };
              directExpenses = [...directExpenses, expense];
            }
            if (!pending && base.revenue && base.revenue > 0) {
              revenueId = id("rev");
              const rev = {
                id: revenueId,
                stableId: STABLE_ID,
                horseId,
                categoryId: coursCat,
                amount: base.revenue,
                date: base.date,
                source: "manual" as const,
              };
              revenues = [...revenues, rev];
            }
            return { ...base, id: careId, stableId: STABLE_ID, horseId, groupId, pending, expenseId, revenueId };
          });
          // Un soin fait à refacturer : sa dépense existe, on refacture tout de suite.
          // (seulement pour un cheval qui a un propriétaire)
          const proprio = (hid: string) => !!s.horses.find((h) => h.id === hid)?.ownerName;
          aRefacturer = base.refacturer ? events.filter((e) => e.expenseId && proprio(e.horseId)).map((e) => e.expenseId!) : [];
          return {
            directExpenses,
            revenues,
            careEvents: [...(s.careEvents ?? []), ...events],
          };
        });
        for (const eid of aRefacturer) get().rebillExpense(eid);
      },

      confirmSession: (eventIds, presentIds, actualDate) => {
        const aRefacturer: string[] = [];
        set((s) => {
          const ids = new Set(eventIds);
          const present = new Set(presentIds);
          let directExpenses = s.directExpenses;
          let revenues = s.revenues;
          const coursCat = s.revenueCategories.find((c) => c.name === "Cours")?.id;
          const careEvents = (s.careEvents ?? []).flatMap((e) => {
            if (!ids.has(e.id)) return [e];
            // Absent : l'acte sort de la séance, rien n'est facturé.
            if (!present.has(e.horseId)) return [];
            // Présent : l'acte passe au carnet à la date réelle, argent lié.
            let expenseId = e.expenseId;
            let revenueId = e.revenueId;
            if (!expenseId && e.cost && e.cost > 0) {
              expenseId = id("dexp");
              const label = `${CARE_META[e.kind].label}${e.provider ? ` (${e.provider})` : ""}`;
              const expense = {
                id: expenseId,
                stableId: STABLE_ID,
                horseId: e.horseId,
                label,
                amount: e.cost,
                date: actualDate,
                source: "manual" as const,
              };
              directExpenses = [...directExpenses, expense];
            }
            if (!revenueId && e.revenue && e.revenue > 0) {
              revenueId = id("rev");
              const rev = {
                id: revenueId,
                stableId: STABLE_ID,
                horseId: e.horseId,
                categoryId: coursCat,
                amount: e.revenue,
                date: actualDate,
                source: "manual" as const,
              };
              revenues = [...revenues, rev];
            }
            // Refacturer au propriétaire, décidé à la saisie : ça se fait maintenant qu'il compte.
            if (e.refacturer && expenseId && s.horses.find((h) => h.id === e.horseId)?.ownerName) aRefacturer.push(expenseId);
            return [{ ...e, date: actualDate, pending: undefined, expenseId, revenueId }];
          });
          return { careEvents, directExpenses, revenues };
        });
        for (const eid of aRefacturer) get().rebillExpense(eid);
      },

      deleteCareEvent: (cid) =>
        set((s) => {
          const target = (s.careEvents ?? []).find((e) => e.id === cid);
          return {
            careEvents: (s.careEvents ?? []).filter((e) => e.id !== cid),
            directExpenses: target?.expenseId
              ? s.directExpenses.filter((d) => d.id !== target.expenseId)
              : s.directExpenses,
            revenues: target?.revenueId
              ? s.revenues.filter((r) => r.id !== target.revenueId)
              : s.revenues,
          };
        }),

      addRhythm: (r) =>
        set((s) => ({
          rhythms: [...(s.rhythms ?? []), { ...r, id: id("rh"), stableId: STABLE_ID }],
        })),

      deleteRhythm: (rid) =>
        set((s) => ({
          rhythms: (s.rhythms ?? []).filter((r) => r.id !== rid),
          // Les séances futures déjà générées par ce rythme s'en vont avec.
          careEvents: (s.careEvents ?? []).filter(
            (e) => !(e.pending && e.groupId?.startsWith(`rh-${rid}-`)),
          ),
        })),

      addService: (svc) =>
        set((s) => ({
          services: [...(s.services ?? []), { ...svc, id: id("svc"), name: svc.name.trim() }],
        })),

      deleteService: (sid) =>
        set((s) => ({ services: (s.services ?? []).filter((x) => x.id !== sid) })),

      addTeamMember: (m) =>
        set((s) => ({
          team: [...(s.team ?? []), { ...m, id: id("tm"), name: m.name.trim() }],
        })),

      deleteTeamMember: (mid) =>
        set((s) => ({ team: (s.team ?? []).filter((x) => x.id !== mid) })),

      addPro: (p) => {
        const pid = id("pro");
        set((s) => ({ pros: [...(s.pros ?? []), { ...p, id: pid, name: p.name.trim(), phone: p.phone?.trim() || undefined }] }));
        return pid;
      },

      updatePro: (pid, patch) =>
        set((s) => ({ pros: (s.pros ?? []).map((x) => (x.id === pid ? { ...x, ...patch, name: patch.name?.trim() || x.name } : x)) })),

      deletePro: (pid) => set((s) => ({ pros: (s.pros ?? []).filter((x) => x.id !== pid) })),

      setReponseAudit: (id, texte) =>
        set((s) => {
          const next = { ...(s.reponsesAudit ?? {}) };
          if (texte.trim()) next[id] = texte.trim();
          else delete next[id];
          return { reponsesAudit: next };
        }),

      setHolding: (patch) =>
        set((s) => {
          const next: Holding = { ...(s.holding ?? {}) };
          for (const [k, v] of Object.entries(patch) as [keyof Holding, string | undefined][]) {
            const t = v?.trim();
            if (t) next[k] = t;
            else delete next[k];
          }
          // Le SIRET du lieu est celui des factures.
          if (patch.siret === undefined) return { holding: next };
          return { holding: next, billing: { ...(s.billing ?? {}), siret: next.siret?.replace(/\s+/g, "") || undefined } };
        }),

      setTariff: (key, value) =>
        set((s) => ({
          tariffs: { ...(s.tariffs ?? {}), [key]: value && value > 0 ? value : undefined },
        })),

      runAutopilot: (today) =>
        set((s) => {
          // Les mois où l'app n'a pas été ouverte sont rattrapés, sans doublon.
          const depuis = premierMoisARattraper(s, today, s.pensionsAu);
          // Les pensions des chevaux, puis les échéances des forfaits des cavaliers.
          const pensions = [
            ...ensurePensions(s, today, s.autopilotDismissed ?? [], depuis),
            ...ensurePensionsContrats(s, today, s.autopilotDismissed ?? [], depuis),
            ...ensureForfaits(s, today, STABLE_ID, s.autopilotDismissed ?? [], depuis),
          ];
          const pensionsAu = today.slice(0, 7);
          // Une recette de pension hors de la période de sa pension (une fusion de deux appareils peut en laisser) s'en va, sauf facturée.
          const perimees = horsDePeriode(s, recettesFacturees(s.invoices));
          const { events, advanced } = materializeRhythms(
            s.rhythms ?? [],
            s.horses,
            today,
          );
          if (pensions.length === 0 && events.length === 0 && advanced.length === 0 && !perimees.size) return s.pensionsAu === pensionsAu ? s : { pensionsAu };
          const until = new Map(advanced.map((a) => [a.id, a.materializedUntil]));
          return {
            pensionsAu,
            revenues: pensions.length || perimees.size ? [...s.revenues.filter((r) => !perimees.has(r.id)), ...pensions] : s.revenues,
            careEvents: events.length ? [...(s.careEvents ?? []), ...events] : s.careEvents,
            rhythms: advanced.length
              ? (s.rhythms ?? []).map((r) =>
                  until.has(r.id) ? { ...r, materializedUntil: until.get(r.id)! } : r,
                )
              : s.rhythms,
          };
        }),

      // Seuls les soins passés comptent tout seuls : une séance attend d'être validée (lib/domain/compte-auto).
      compterLePasse: (today, nowHHMM) => {
        const plan = aCompter(get(), today, nowHHMM);
        if (plan.soins.length === 0) return 0;
        for (const g of plan.soins) get().confirmSession(g.ids, g.horseIds, g.date);
        return plan.soins.length;
      },

      validerSeances: (ids) => {
        for (const sid of ids) get().validateSeance(sid, {});
      },

      addRecurringExpense: (e) =>
        set((s) => ({
          recurringExpenses: [
            ...(s.recurringExpenses ?? []),
            { ...e, id: id("rec"), stableId: STABLE_ID },
          ],
        })),

      deleteRecurringExpense: (rid) =>
        set((s) => ({
          recurringExpenses: (s.recurringExpenses ?? []).filter((e) => e.id !== rid),
        })),

      stopRecurringExpense: (rid, today = localToday()) =>
        set((s) => ({
          recurringExpenses: arreterRecurrentes(s.recurringExpenses ?? [], rid, today),
        })),

      addRecurringRevenue: (r) =>
        set((s) => ({
          recurringRevenues: [
            ...(s.recurringRevenues ?? []),
            { ...r, id: id("recrev"), stableId: STABLE_ID },
          ],
        })),

      deleteRecurringRevenue: (rid) =>
        set((s) => ({
          recurringRevenues: (s.recurringRevenues ?? []).filter((e) => e.id !== rid),
        })),

      stopRecurringRevenue: (rid, today = localToday()) =>
        set((s) => ({
          recurringRevenues: arreterRecurrentes(s.recurringRevenues ?? [], rid, today),
        })),

      addRevenueCategory: (name) =>
        set((s) =>
          s.revenueCategories.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())
            ? s
            : { revenueCategories: [...s.revenueCategories, { id: id("rev"), name: name.trim() }] },
        ),

      addExpenseCategory: (name, isDirect) =>
        set((s) =>
          s.expenseCategories.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())
            ? s
            : {
                expenseCategories: [
                  ...s.expenseCategories,
                  { id: id("exp"), name: name.trim(), isDirect },
                ],
              },
        ),

      setCategoryVat: (kind, catId, rate) =>
        set((s) =>
          kind === "recette"
            ? { revenueCategories: s.revenueCategories.map((c) => (c.id === catId ? { ...c, vatRate: rate } : c)) }
            : { expenseCategories: s.expenseCategories.map((c) => (c.id === catId ? { ...c, vatRate: rate } : c)) },
        ),

      // Pension, Cours, Refacturation, Frais fixes : l'app en dépend pour compter, elles ne se retirent pas.
      deleteRevenueCategory: (catId) =>
        set((s) => ({ revenueCategories: s.revenueCategories.filter((c) => c.id !== catId || !!categorieSysteme(c, "recette")) })),

      deleteExpenseCategory: (catId) =>
        set((s) => ({ expenseCategories: s.expenseCategories.filter((c) => c.id !== catId || !!categorieSysteme(c, "depense")) })),

      setPension: (horseId, amount, monthKey) =>
        set((s) => {
          const value = Math.max(0, Math.round(amount * 100) / 100);
          const rid = pensionRevenueId(horseId, monthKey);
          // Déjà sur une facture : le mois garde son prix (un avoir le corrige), le contrat change pour la suite.
          // Partagée entre deux propriétaires ce mois-ci (proprio.ts, partPension) : les deux parts gardent leur prix.
          const facturee = !!pensionFigee(s, horseId, monthKey);
          return {
            horses: s.horses.map((h) => (h.id === horseId ? { ...h, pension: value } : h)),
            // Un mois commencé à l'arrivée reste au prorata de ses jours (autopilot, pensionDuMois).
            revenues: facturee ? s.revenues : s.revenues.map((r) => (r.id === rid ? avecPension(r, value) : r)),
          };
        }),

      setMonthlyCharge: (categoryId, label, amount, period, saisi) =>
        set((s) => {
          const start = `${period.year}-${String(period.month).padStart(2, "0")}-01`;
          const value = Math.max(0, Math.round(amount * 100) / 100);
          // L'ancienne charge s'arrête au mois précédent : le passé ne bouge pas.
          const prevEnd = new Date(Date.UTC(period.year, period.month - 1, 0)).toISOString().slice(0, 10);
          const recurringExpenses = (s.recurringExpenses ?? []).flatMap((r) => {
            if (!(r.isShared && r.categoryId === categoryId)) return [r];
            if (r.startDate < start) return [{ ...r, endDate: r.endDate && r.endDate < prevEnd ? r.endDate : prevEnd }];
            return [];
          });
          if (value > 0) {
            recurringExpenses.push({
              id: id("rec"),
              stableId: STABLE_ID,
              label,
              amount: value,
              categoryId,
              isShared: true,
              distributionMode: "equal",
              frequency: "monthly",
              startDate: start,
              endDate: null,
              source: "manual",
              ...(saisi ? { saisi } : {}),
            });
          }
          // Les vraies dépenses du mois (notées avec le +) restent : seule l'estimation change.
          return { recurringExpenses };
        }),

      updateRevenue: (rid, patch) =>
        set((s) => {
          const revenues = s.revenues.map((r) => (r.id === rid ? { ...r, ...patch } : r));
          return { revenues };
        }),

      updateDirectExpense: (eid, patch) =>
        set((s) => {
          const e = s.directExpenses.find((x) => x.id === eid);
          if (!e) return s;
          const next = { ...e, ...patch };
          const montant = patch.amount !== undefined && patch.amount !== e.amount;
          // Refacturée : la recette du propriétaire suit le montant et le jour.
          const revenues = e.rebillRevenueId && (montant || patch.date) ? s.revenues.map((r) => (r.id === e.rebillRevenueId ? { ...r, amount: next.amount, date: next.date } : r)) : s.revenues;
          const careEvents = montant && (s.careEvents ?? []).some((c) => c.expenseId === eid) ? (s.careEvents ?? []).map((c) => (c.expenseId === eid ? { ...c, cost: next.amount } : c)) : s.careEvents;
          return { directExpenses: s.directExpenses.map((x) => (x.id === eid ? next : x)), revenues, careEvents };
        }),

      updateSharedExpense: (sid, patch) =>
        set((s) => {
          const sharedExpenses = s.sharedExpenses.map((x) => (x.id === sid ? { ...x, ...patch } : x));
          return { sharedExpenses };
        }),

      updateRecurringRevenue: (rid, patch, today = localToday()) =>
        set((s) => ({ recurringRevenues: corrigerRecurrente(s.recurringRevenues ?? [], rid, patch, today, id("recrev")) })),

      updateRecurringExpense: (rid, patch, today = localToday()) =>
        set((s) => ({ recurringExpenses: corrigerRecurrente(s.recurringExpenses ?? [], rid, patch, today, id("rec")) })),

      ensurePerson: (name, role) => {
        const n = name.trim();
        const found = (get().people ?? []).find((p) => p.name.toLowerCase() === n.toLowerCase());
        if (found) {
          if (!found.active) set((s) => ({ people: (s.people ?? []).map((p) => (p.id === found.id ? { ...p, active: true } : p)) }));
          return found.id;
        }
        const pid = id("pers");
        set((s) => ({ people: [...(s.people ?? []), { id: pid, name: n, role, active: true }] }));
        return pid;
      },

      updatePerson: (pid, patch) =>
        set((s) => {
          const before = (s.people ?? []).find((p) => p.id === pid);
          const people = (s.people ?? []).map((p) => (p.id === pid ? { ...p, ...patch, ...(patch.name !== undefined ? { name: patch.name.trim() || p.name } : {}) } : p));
          const to = patch.name?.trim();
          if (!before || !to || to === before.name) return { people };
          // Renommer : le nom suit sur ses chevaux, ses recettes et ses paiements.
          const r = renommerClient({ ...s, people: s.people ?? [] }, before.name, to);
          return { ...r, people: r.people!.map((p) => (p.id === pid ? { ...p, ...patch, name: to } : p)) };
        }),

      setOwner: (horseId, name) => {
        proprioDuJour.delete(horseId);
        const s = get();
        const c = changerProprio(s, horseId, name, localToday(), () => id("pers"));
        dernierChangement = c;
        const hadPerson = new Set((s.people ?? []).map((p) => p.id));
        const prevPeople = s.people ?? [];
        set({ horses: c.horses, revenues: c.revenues, people: c.people });
        return () =>
          set((cur) => {
            const back = new Map(c.touched.map((t) => [t.id, t]));
            const partie = new Set(c.added.map((r) => r.id));
            const revenues = cur.revenues.filter((r) => !partie.has(r.id)).map((r) => {
              const t = back.get(r.id);
              if (!t) return r;
              const next: Revenue = { ...r, payer: t.before, ...(t.amountBefore !== undefined ? { amount: t.amountBefore, note: t.noteBefore } : {}) };
              if (!next.payer) delete next.payer;
              if (next.note === undefined) delete next.note;
              return next;
            });
            const horses = cur.horses.map((h) => {
              if (h.id !== horseId) return h;
              const next: Horse = { ...h, ownerName: c.before };
              if (!c.before) delete next.ownerName;
              return next;
            });
            // La personne créée pour l'occasion repart, si rien d'autre ne la cite.
            const people = (cur.people ?? []).flatMap((p) => {
              if (!hadPerson.has(p.id)) return horses.some((h) => h.ownerName === p.name) ? [p] : [];
              const prev = prevPeople.find((x) => x.id === p.id)!;
              return [{ ...p, active: prev.active, role: prev.role }];
            });
            return { horses, revenues, people };
          });
      },

      deletePerson: (pid) =>
        set((s) => ({
          ...retirerClient(s, pid, localToday(), () => id("pers")),
          // Ses liens et prix s'en vont ; ses pensions restent sur le cheval, sans payeur (le propriétaire paie).
          horseLinks: (s.horseLinks ?? []).filter((l) => l.personId !== pid),
          prixClients: (s.prixClients ?? []).filter((p) => p.personId !== pid),
          pensions: (s.pensions ?? []).map((p) => {
            if (p.personId !== pid) return p;
            const { personId: _p, ...r } = p;
            void _p;
            return r;
          }),
        })),

      addPrestation: (p) => {
        const pid = id("prest");
        set((s) => ({ prestations: [...(s.prestations ?? []), { ...p, label: p.label.trim(), id: pid, active: true }] }));
        return pid;
      },
      updatePrestation: (pid, patch) => set((s) => ({ prestations: (s.prestations ?? []).map((p) => (p.id === pid ? { ...p, ...patch } : p)) })),

      setLien: (personId, horseId, role) => set((s) => ({ horseLinks: avecLien(s.horseLinks, personId, horseId, role) })),

      relierCheval: (personId, horseId, role) => {
        const s = get();
        const nom = (s.people ?? []).find((p) => p.id === personId)?.name;
        const h = s.horses.find((x) => x.id === horseId);
        if (!nom || !h) return () => {};
        const proprio = role === "proprietaire";
        const avant = (s.horseLinks ?? []).filter((l) => l.horseId === horseId);
        const cle = cleClient(nom);
        const jour = localToday();
        const recu = proprioDuJour.get(horseId);
        let undo: (() => void) | undefined;
        /** Devenir propriétaire, gardé comme changement du jour. */
        const prendre = () => {
          const role = (get().people ?? []).find((p) => p.id === personId)?.role;
          const u = get().setOwner(horseId, nom);
          if (dernierChangement) proprioDuJour.set(horseId, { cle, jour, c: dernierChangement, role });
          return u;
        };
        if (proprio !== (cleClient(h.ownerName ?? "") === cle)) {
          if (!proprio && recu && proprioRecuAujourdhui(horseId, nom)) {
            // Le rôle reçu aujourd'hui : on défait sa seule partie propriétaire ; ni clients ni factures ne bougent.
            set((st) => {
              const d = defaireProprio(st, horseId, recu.c);
              // Son rôle d'avant, s'il n'est propriétaire d'aucun autre cheval (la personne elle-même reste).
              const autre = d.horses.some((x) => cleClient(x.ownerName ?? "") === cle);
              const people = recu.role && !autre ? (st.people ?? []).map((p) => (p.id === personId ? { ...p, role: recu.role! } : p)) : st.people;
              return { ...d, people };
            });
            proprioDuJour.delete(horseId);
            undo = () => void prendre();
          } else {
            const u = proprio ? prendre() : get().setOwner(horseId, null);
            undo = () => (proprioDuJour.delete(horseId), u());
          }
        }
        // Le propriétaire se lit dans ownerName : aucun lien « proprietaire » noté ne le contredit.
        set((st) => ({ horseLinks: avecLien((st.horseLinks ?? []).filter((l) => !(proprio && l.horseId === horseId && l.role === "proprietaire")), personId, horseId, proprio ? null : role) }));
        // Annuler : les liens de ce cheval comme avant, et son propriétaire d'avant.
        return () => {
          set((st) => ({ horseLinks: [...(st.horseLinks ?? []).filter((l) => l.horseId !== horseId), ...avant] }));
          undo?.();
        };
      },

      setPrixClient: (personId, prestationId, price) =>
        set((s) => {
          const prixClients = avecPrixClient(s.prixClients, personId, prestationId, price);
          // Les séances à venir prennent le nouveau prix ; le passé garde le sien.
          const today = localToday();
          const seances = (s.seances ?? []).map((x) => {
            if (x.status !== "planned" || x.date < today || x.prestationId !== prestationId) return x;
            if (!x.participants.some((p) => p.personId === personId)) return x;
            const participants = x.participants.map((p) => {
              if (p.personId !== personId) return p;
              const { unitPrice: _u, ...rest } = p;
              void _u;
              return price != null ? { ...rest, unitPrice: price } : rest;
            });
            return { ...x, participants, rev: x.rev + 1 };
          });
          return { prixClients, seances };
        }),

      addPensionContrat: (p, today) => {
        const pid = id("pension");
        set((s) => ({ pensions: [...(s.pensions ?? []), { ...p, id: pid }] }));
        get().runAutopilot(today);
        return pid;
      },

      updatePensionContrat: (pid, patch, today) => {
        set((s) => {
          const a = (s.pensions ?? []).find((p) => p.id === pid);
          if (!a) return s;
          const n = { ...a, ...patch };
          // Les mois touchés se refont (rattrapage) : le mois en cours et après, et entre l'ancien et le nouveau
          // début, l'ancienne et la nouvelle fin (sans fin = toujours). Une recette facturée ne bouge jamais.
          const mo = (d?: string | null) => (d ? d.slice(0, 7) : "9999-99");
          const entre = (m: string, x: string, y: string) => (x < y ? x <= m && m <= y : y <= m && m <= x);
          const touche = (m: string) =>
            m >= today.slice(0, 7) ||
            (a.startDate !== n.startDate && entre(m, mo(a.startDate), mo(n.startDate))) ||
            ((a.endDate ?? null) !== (n.endDate ?? null) && entre(m, mo(a.endDate), mo(n.endDate)));
          const pris = recettesFacturees(s.invoices);
          return {
            pensions: (s.pensions ?? []).map((p) => (p.id === pid ? n : p)),
            revenues: s.revenues.filter((r) => !(r.pensionId === pid && touche(r.date.slice(0, 7)) && !pris.has(r.id))),
          };
        });
        get().runAutopilot(today);
      },

      arreterPensionContrat: (pid, fin, today) => {
        set((s) => {
          const pris = recettesFacturees(s.invoices);
          return {
            pensions: (s.pensions ?? []).map((p) => (p.id === pid ? { ...p, endDate: fin } : p)),
            // Une recette non facturée du mois de la fin ou après disparaît ; le mois de la fin se refait au prorata.
            revenues: s.revenues.filter((r) => !(r.pensionId === pid && r.date.slice(0, 7) >= fin.slice(0, 7) && !pris.has(r.id))),
          };
        });
        get().runAutopilot(today);
      },

      // Retirée : ses recettes non facturées s'en vont avec elle, passé compris ; une recette facturée reste.
      retirerPensionContrat: (pid) =>
        set((s) => {
          const pris = recettesFacturees(s.invoices);
          return { pensions: (s.pensions ?? []).filter((p) => p.id !== pid), revenues: s.revenues.filter((r) => !(r.pensionId === pid && !pris.has(r.id))) };
        }),
      removePrestation: (pid) => {
        const used = (get().seances ?? []).some((x) => x.prestationId === pid);
        if (used) {
          set((s) => ({ prestations: (s.prestations ?? []).map((p) => (p.id === pid ? { ...p, active: false } : p)) }));
          return "en_pause";
        }
        set((s) => ({ prestations: (s.prestations ?? []).filter((p) => p.id !== pid) }));
        return "supprimee";
      },

      setFormule: (personId, prestationId, choix, today = localToday()) => {
        set((s) => {
          const mk = today.slice(0, 7);
          const prest = (s.prestations ?? []).find((p) => p.id === prestationId);
          let abonnements = s.abonnements ?? [];
          let revenues = s.revenues;
          const cur = abonnements.find((a) => a.personId === personId && a.prestationId === prestationId && couvreMois(a, mk));
          if (cur) {
            if (cur.debut >= mk) {
              abonnements = abonnements.filter((a) => a.id !== cur.id);
              revenues = revenues.filter((r) => r.abonnementId !== cur.id);
            } else abonnements = abonnements.map((a) => (a.id === cur.id ? { ...a, fin: moisPlus(mk, -1) } : a));
          }
          if (choix !== "seance" && prest) {
            const amount = choix.kind === "mois" ? prest.forfaitMois : prest.forfaitAnnee;
            if (amount && amount > 0)
              abonnements = [
                ...abonnements,
                { id: id("abo"), personId, prestationId, kind: choix.kind, amount, debut: mk, ...(choix.kind === "annee" ? { fois: choix.fois, mois: prest.saisonMois ?? SAISON_MOIS } : {}) },
              ];
          }
          const seances = (s.seances ?? []).map((x) => (x.status === "planned" && x.date.slice(0, 7) >= mk ? marquerForfaits(x, abonnements) : x));
          return { abonnements, revenues, seances };
        });
        get().runAutopilot(today);
      },

      addSeances: (base, dates) =>
        set((s) => {
          const seriesId = dates.length > 1 ? id("serie") : undefined;
          const participants = figerPrixPropres(base.participants, s, base.prestationId);
          const created: Seance[] = dates.map((date) => marquerForfaits({ ...base, participants, id: id("seance"), date, status: "planned", seriesId, rev: 1 }, s.abonnements));
          return { seances: [...(s.seances ?? []), ...created] };
        }),

      updateSeance: (sid, patch, scope) =>
        set((s) => {
          const all = s.seances ?? [];
          const target = all.find((x) => x.id === sid);
          if (!target) return s;
          const shift = patch.date ? diffDays(target.date, patch.date) : 0;
          const inScope = (x: Seance) =>
            x.id === sid ||
            (!!target.seriesId && x.seriesId === target.seriesId && (scope === "all" || (scope === "following" && x.date >= target.date)));
          return {
            seances: all.map((x) => {
              if (!inScope(x) || (scope === "one" && x.id !== sid)) return x;
              const { date: _d, ...rest } = patch;
              void _d;
              const next: Seance = { ...x, ...(x.id === sid ? patch : rest), rev: x.rev + 1 };
              // Un inscrit ajouté prend son prix propre, s'il en a un (lib/domain/prix-client).
              if (patch.participants) next.participants = figerPrixPropres(next.participants, s, next.prestationId);
              if (shift && x.id !== sid) next.date = addDaysIso(x.date, shift);
              // Un stage de plusieurs jours garde sa durée quand on le déplace.
              if (shift && x.dateFin && !patch.dateFin) next.dateFin = addDaysIso(x.dateFin, shift);
              return next.status === "planned" ? marquerForfaits(next, s.abonnements) : next;
            }),
          };
        }),

      deleteSeance: (sid, scope) =>
        set((s) => {
          const all = s.seances ?? [];
          const target = all.find((x) => x.id === sid);
          if (!target) return s;
          const gone = new Set(
            all
              .filter((x) => x.id === sid || (scope !== "one" && !!target.seriesId && x.seriesId === target.seriesId && (scope === "all" || x.date >= target.date)))
              .map((x) => x.id),
          );
          return {
            seances: all.filter((x) => !gone.has(x.id)),
            revenues: s.revenues.filter((r) => !r.seanceId || !gone.has(r.seanceId)),
          };
        }),

      validateSeance: (sid, presence, chargeAbsent) =>
        set((s) => {
          const all = s.seances ?? [];
          const target = all.find((x) => x.id === sid);
          if (!target) return s;
          const done: Seance = marquerForfaits({
            ...target,
            status: "done",
            chargeAbsent: !!chargeAbsent,
            participants: target.participants.map((p) => ({ ...p, present: presence[p.personId] ?? true })),
            rev: target.rev + 1,
          }, s.abonnements);
          const revs = revenuesForSeance(done, s, () => id("rev"), STABLE_ID);
          return {
            seances: all.map((x) => (x.id === sid ? done : x)),
            revenues: [...s.revenues.filter((r) => r.seanceId !== sid), ...revs],
          };
        }),

      unvalidateSeance: (sid) =>
        set((s) => ({
          seances: (s.seances ?? []).map((x) =>
            x.id === sid ? { ...x, status: "planned", cancelReason: undefined, participants: x.participants.map((p) => ({ ...p, present: undefined })), rev: x.rev + 1 } : x,
          ),
          revenues: s.revenues.filter((r) => r.seanceId !== sid),
        })),

      cancelSeance: (sid, reason) =>
        set((s) => ({
          seances: (s.seances ?? []).map((x) => (x.id === sid ? { ...x, status: "cancelled", cancelReason: reason.trim() || undefined, rev: x.rev + 1 } : x)),
          revenues: s.revenues.filter((r) => r.seanceId !== sid),
        })),

      rebillExpense: (eid) =>
        set((s) => {
          const e = s.directExpenses.find((x) => x.id === eid);
          if (!e || e.rebillRevenueId) return s;
          const horse = s.horses.find((h) => h.id === e.horseId);
          // Sans propriétaire, personne ne doit cette recette : rien n'est créé.
          if (!horse?.ownerName?.trim()) return s;
          const rid = id("rev");
          const rev = {
            id: rid,
            stableId: STABLE_ID,
            horseId: e.horseId,
            categoryId: s.revenueCategories.find((c) => c.name === "Refacturation")?.id,
            amount: e.amount,
            date: e.date,
            note: `Refacturation · ${e.label}`,
            source: "manual" as const,
            payer: horse?.ownerName,
            rebillOf: e.id,
          };
          return {
            revenues: [...s.revenues, rev],
            directExpenses: s.directExpenses.map((x) => (x.id === eid ? { ...x, rebillRevenueId: rid } : x)),
          };
        }),

      unrebillExpense: (eid) =>
        set((s) => ({
          revenues: s.revenues.filter((r) => r.rebillOf !== eid),
          directExpenses: s.directExpenses.map((x) => (x.id === eid ? { ...x, rebillRevenueId: undefined } : x)),
        })),

      setActionStatus: (aid, status) =>
        set((s) => {
          const others = (s.actions ?? []).filter((a) => a.id !== aid);
          return { actions: [...others, { id: aid, status, at: new Date().toISOString() }] };
        }),

      addTask: (t) =>
        set((s) => {
          const inList = (s.tasks ?? []).filter((x) => x.listId === t.listId);
          const sort = inList.length ? Math.max(...inList.map((x) => x.sort)) + 1 : 1;
          return { tasks: [...(s.tasks ?? []), { checklist: [], comments: [], ...t, id: id("task"), sort }] };
        }),

      updateTask: (tid, patch) => set((s) => ({ tasks: (s.tasks ?? []).map((x) => (x.id === tid ? { ...x, ...patch } : x)) })),

      moveTask: (tid, listId) =>
        set((s) => {
          const task = (s.tasks ?? []).find((x) => x.id === tid);
          if (!task) return s;
          const doneList = (s.taskLists ?? []).find((l) => l.isDone)?.id;
          let sharedExpenses = s.sharedExpenses;
          let costExpenseId = task.costExpenseId;
          // Une carte avec un coût, posée dans « Fait » : la facture commune du mois.
          if (listId === doneList && task.cost && task.cost > 0 && !costExpenseId) {
            const now = new Date();
            const period = { year: now.getFullYear(), month: now.getMonth() + 1 };
            // Un id tiré de la tâche, pas au hasard : si deux téléphones la passent en
            // « Fait » avant la synchro, la fusion (par id) n'en garde qu'un frais.
            costExpenseId = `shared-tache-${task.id}`;
            sharedExpenses = [
              ...sharedExpenses.filter((e) => e.id !== costExpenseId),
              {
                id: costExpenseId,
                stableId: STABLE_ID,
                label: task.title,
                totalAmount: task.cost,
                date: localToday(),
                periodMonth: period.month,
                periodYear: period.year,
                distributionMode: "equal",
                source: "manual",
                // Sans répartition figée : partagée entre les chevaux présents ce mois-là,
                // même ceux qui arrivent après (presence.ts, repartition).
                allocations: [],
              },
            ];
          }
          // Rouverte : la facture créée par la carte s'en va avec.
          if (listId !== doneList && costExpenseId && task.listId === doneList) {
            sharedExpenses = sharedExpenses.filter((e) => e.id !== costExpenseId);
            costExpenseId = undefined;
          }
          const inList = (s.tasks ?? []).filter((x) => x.listId === listId && x.id !== tid);
          const sort = inList.length ? Math.max(...inList.map((x) => x.sort)) + 1 : 1;
          return { sharedExpenses, tasks: (s.tasks ?? []).map((x) => (x.id === tid ? { ...x, listId, sort, costExpenseId } : x)) };
        }),

      deleteTask: (tid) => set((s) => ({ tasks: (s.tasks ?? []).filter((x) => x.id !== tid) })),

      addPayment: (payer, month, amount, seanceId, how) => {
        const pid = id("pay");
        const amt = Math.round(amount * 100) / 100;
        const cheque = how?.method === "cheque" ? how.chequeNumber?.trim() : undefined;
        set((s) => ({
          payments: [
            ...(s.payments ?? []),
            { id: pid, payer, month, amount: amt, at: how?.at ?? new Date().toISOString(), ...(seanceId ? { seanceId } : {}), ...(how?.method ? { method: how.method } : {}), ...(cheque ? { chequeNumber: cheque } : {}), ...(how?.kind ? { kind: how.kind } : {}), ...(how?.deAvance ? { deAvance: true } : {}) },
          ],
        }));
        return pid;
      },

      setBilling: (patch) =>
        set((s) => {
          const b: BillingInfo = { ...(s.billing ?? {}), ...patch };
          if (patch.rates) b.rates = { ...(s.billing?.rates ?? {}), ...patch.rates };
          // Le SIRET est le même pour les factures et le registre : saisi une fois, partagé.
          if (patch.siret === undefined) return { billing: b };
          const holding: Holding = { ...(s.holding ?? {}) };
          if (patch.siret.trim()) holding.siret = patch.siret.trim();
          else delete holding.siret;
          return { billing: b, holding };
        }),

      issueInvoices: async (contenus, today) => {
        const [{ emettre }, { numeroter }] = await Promise.all([metierFacture(), numeroteur()]);
        return numeroter(get, set, (s, haut) => {
          const pris = recettesFacturees(s.invoices);
          const acc = { invoices: s.invoices ?? [], invoiceSeq: s.invoiceSeq, billing: s.billing, holding: s.holding };
          const out: Invoice[] = [];
          for (const c of contenus) {
            if (!c.revenueIds.length || c.revenueIds.some((r) => pris.has(r))) continue;
            const inv = emettre(acc, c, today, id("inv"), haut);
            for (const r of c.revenueIds) pris.set(r, inv.number);
            acc.invoices = [...acc.invoices, inv];
            out.push(inv);
          }
          return out;
        }, RELIRE);
      },

      issueAvoir: async (number, qtes, today) => {
        const [{ contenuAvoir, emettreAvoir }, { numeroter }] = await Promise.all([metierFacture(), numeroteur()]);
        const out = await numeroter(get, set, (s, haut) => {
          const inv = (s.invoices ?? []).find((i) => i.number === number && i.kind !== "avoir");
          const c = inv ? contenuAvoir(inv, qtes, s.invoices) : null;
          return c ? [emettreAvoir(s, c, today, id("avo"), haut)] : [];
        }, { ...RELIRE, avoir: true });
        return out[0] ?? null;
      },

      issueAvoirMontant: async (number, montant, motif, today) => {
        const [{ contenuAvoirMontant, emettreAvoir }, { numeroter }] = await Promise.all([metierFacture(), numeroteur()]);
        const out = await numeroter(get, set, (s, haut) => {
          const inv = (s.invoices ?? []).find((i) => i.number === number && i.kind !== "avoir");
          const c = inv ? contenuAvoirMontant(inv, montant, motif, s.invoices) : null;
          return c ? [emettreAvoir(s, c, today, id("avo"), haut)] : [];
        }, { ...RELIRE, avoir: true });
        return out[0] ?? null;
      },

      numeroterEnAttente: async (today) => (await numeroteur()).numeroterEnAttente(get, set, today, RELIRE),

      mergeInvoices: (other) => set((s) => fusionFactures(s, other, compteurAppareil())),

      setClientFacture: (name, role, patch) => {
        const found = personneDe(get(), name);
        const pid = found?.id ?? get().ensurePerson(name, role);
        const clean: Partial<Person> = {};
        if (patch.statut) clean.statut = patch.statut;
        if (patch.address !== undefined) clean.address = patch.address.trim() || undefined;
        if (patch.nomComplet !== undefined) clean.nomComplet = patch.nomComplet.replace(/\s+/g, " ").trim() || undefined;
        if (patch.adresseRefusee !== undefined) clean.adresseRefusee = patch.adresseRefusee || undefined;
        if (patch.tvaIntra !== undefined) clean.tvaIntra = patch.tvaIntra.replace(/[\s.-]+/g, "").toUpperCase() || undefined;
        set((s) => ({ people: (s.people ?? []).map((p) => (p.id === pid ? { ...p, ...clean } : p)) }));
      },

      removePayment: (pid) => set((s) => ({ payments: (s.payments ?? []).filter((p) => p.id !== pid) })),

      addNote: (personId, text, at) => {
        const t = text.trim();
        if (!t) return;
        const day = at ?? localToday();
        set((s) => ({ people: (s.people ?? []).map((p) => (p.id === personId ? { ...p, notes: [{ id: id("note"), at: day, text: t }, ...(p.notes ?? [])] } : p)) }));
      },

      removePayments: (payer, month) => set((s) => ({ payments: (s.payments ?? []).filter((p) => !(p.payer === payer && p.month === month)) })),

      quitterSecours: (mode) => {
        if (mode === "repartir") {
          if (getSession()?.kind === "demo") get().resetToDemo();
          else get().startEmpty();
        }
        set({ secours: undefined });
      },

      resetToDemo: () => set({ ...buildDemoData(), horseLinks: [], pensions: [], prixClients: [], objectifs: [], autopilotDismissed: [], postesCommuns: POSTES_VERSION, pensionsAu: undefined }),

      // Empty stable, keeping the default categories — the from-zero experience.
      startEmpty: () => {
        const demo = buildDemoData();
        set({
          horses: [],
          revenues: [],
          directExpenses: [],
          sharedExpenses: [],
          recurringExpenses: [],
          recurringRevenues: [],
          careEvents: [],
          rhythms: [],
          tariffs: {},
          holding: {},
          services: [],
          team: [],
          pros: [],
          people: [],
          // Les cours de l'exemple, sans leurs prix : seul le gérant fixe les siens.
          prestations: (demo.prestations ?? []).map((p) => ({ ...p, price: 0 })),
          abonnements: [],
          seances: [],
          taskLists: demo.taskLists,
          tasks: [],
          actions: [],
          payments: [],
          horseLinks: [],
          pensions: [],
          prixClients: [],
          objectifs: [],
          autopilotDismissed: [],
          postesCommuns: POSTES_VERSION,
          pensionsAu: undefined,
          revenueCategories: demo.revenueCategories,
          expenseCategories: demo.expenseCategories,
        });
      },
    }),
    {
      name: "be-stable-data",
      version: VERSION_DONNEES,
      // Un tiroir par compte, chiffré avec la clé du compte (lib/account/vault).
      storage: stockageSur,
      // v2 : séances, personnes, tâches d'équipe, actions, paiements. Une
      // version 1 repart de la démo complète pour avoir des exemples cohérents.
      // v3 : les chevaux partis reçoivent une date de départ (presence.ts) ; leur passé revient.
      // v4 : une écurie à soi perd les prix d'exemple de ses cours, jamais saisis ni employés.
      // v5 : chaque cheval reçoit ses séjours (arrivée, départ, provenance, destination) ;
      //      les catégories dont dépend l'autopilote (Pension, Cours…) retirées avant reviennent.
      migrate: (old, v) => {
        const n = nettoyer(old);
        // Plus récentes que l'app : lues telles quelles, sans migration, et jamais réécrites.
        if (noterVersionLue(v, VERSION_DONNEES)) return n.data as never;
        if (n.problemes.length) abime = { problemes: n.problemes, copie: copieDe(old) };
        return migrerDonnees(n.data, v) as never;
      },
      // Un état abîmé ne casse plus les écrans : on garde ce qui se lit, et l'écran de secours le dit.
      merge: (persisted, current) => {
        if (persisted === undefined || persisted === null) return current;
        const brut = (persisted as Record<string, unknown>)[BRUT];
        if (typeof brut === "string") return { ...current, ...(vide() as Partial<DataState>), secours: { problemes: ["tout le fichier"], copie: brut } };
        const n = nettoyer(persisted);
        const pb = abime ?? (n.problemes.length ? { problemes: n.problemes, copie: copieDe(persisted) } : undefined);
        abime = undefined;
        // Les clés dans l'ordre où elles sont rangées, puis celles que seule la mémoire connaît (les actions…).
        // Avec `{ ...current, ...data }`, l'ordre était celui de la mémoire de l'appareil : deux appareils
        // récrivaient la même copie chacun dans son ordre, et se la renvoyaient sans fin (29 novembre 2026).
        const data = n.data as Record<string, unknown>;
        const memoire = Object.fromEntries(Object.entries(current as object).filter(([k]) => !(k in data)));
        return { ...(data as Partial<DataState>), ...memoire, ...(pb ? { secours: pb } : {}) } as DataState;
      },
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        // Un compte qui n'a encore rien sur cet appareil démarre vide, comme
        // l'écurie essayée sans compte ; la démo garde son écurie d'exemple.
        const kind = getSession()?.kind;
        if (wasFresh("be-stable-data") && (kind === "compte" || kind === "locale")) state.startEmpty();
        // Une démo vidée par l'ancien « Tout effacer » retrouve son écurie d'exemple.
        if (kind === "demo" && !useDataStore.getState().secours && useDataStore.getState().horses.length === 0) state.resetToDemo();
        // Une écurie déjà enregistrée reçoit une fois les postes ajoutés depuis
        // (emprunt, MSA…), sans rien perdre ; un poste retiré ensuite ne revient pas.
        const cur = useDataStore.getState();
        if ((cur.postesCommuns ?? 0) < POSTES_VERSION) useDataStore.setState({ expenseCategories: ajouterPostesManquants(cur.expenseCategories), postesCommuns: POSTES_VERSION });
        // Les pros extérieurs encore dans l'équipe passent une fois dans Les pros (décision 16).
        if ((cur.team ?? []).some((m) => m.role === "prestataire")) useDataStore.setState(prosDeLEquipe({ team: cur.team, pros: cur.pros }));
        useDataStore.setState({ hydrated: true });
      },
    },
  ),
);

// Un autre onglet a fait une facture : elle arrive ici aussi, sans attendre
// un rechargement, et son numéro compte pour la suivante.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (e) => {
    if (e.key !== scopedKey("be-stable-data") || !useDataStore.getState().hydrated) return;
    void facturesEnregistrees().then((st) => {
      if (!st) return;
      const cur = useDataStore.getState();
      const ids = new Set((cur.invoices ?? []).map((i) => i.id));
      const nouveau = (st.invoices ?? []).some((i) => !ids.has(i.id)) || Object.entries(st.invoiceSeq ?? {}).some(([y, n]) => n > (cur.invoiceSeq?.[y] ?? 0));
      if (nouveau) cur.mergeInvoices(st);
    });
  });
}
