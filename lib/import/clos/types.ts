/**
 * Les lignes des tables Supabase de l'ancienne app du Clos (~/Dreadsprint-v2),
 * telles que `select coalesce(json_agg(t), '[]'::json) from public.<table> t`
 * les rend. Déduites du code du Clos (lib/clos.ts, lib/demo.ts) et de la
 * correspondance (docs/superpowers/specs/2026-11-28-correspondance-clos.md,
 * section 1), sans le vrai schéma de la base : chaque type est donc large.
 * Un `numeric` peut revenir en nombre ou en texte (« 45,5 », « 45.50 ») ;
 * un `time` en « 17:00 » ou « 17:00:00 » ; un `jsonb` en objet ou en texte ;
 * une colonne absente vaut nulle. Le convertisseur accepte les deux formes.
 *
 * Ce module ne sert qu'à l'import du Clos : rien de l'app ne l'importe.
 */

/** Un nombre tel que Supabase peut le rendre : nombre, texte, ou rien. */
export type NombreClos = number | string | null | undefined;
/** Un texte facultatif. */
export type TexteClos = string | null | undefined;

/** clos_cours : une séance du planning. `clients` porte des NOMS, pas des identifiants. */
export interface CoursClos {
  id: string;
  title?: TexteClos;
  prestation_id?: TexteClos;
  /** Le libellé de la prestation, recopié sur la séance. */
  prestation?: TexteClos;
  format?: TexteClos;
  places?: NombreClos;
  /** Un tableau de noms ; l'ancien format les séparait par des virgules. */
  clients?: string[] | string | null;
  date: string;
  start_time?: TexteClos;
  end_time?: TexteClos;
  lieu?: TexteClos;
  notes?: TexteClos;
  status?: TexteClos;
  series_id?: TexteClos;
  created_by?: TexteClos;
  updated_by?: TexteClos;
  updated_at?: TexteClos;
  rev?: NombreClos;
}

/** clos_clients. */
export interface ClientClos {
  id: string;
  name: string;
  active?: boolean | null;
}

/** clos_client_fiches : les coordonnées d'un client. */
export interface FicheClos {
  client_id: string;
  telephone?: TexteClos;
  email?: TexteClos;
  notes?: TexteClos;
  updated_at?: TexteClos;
}

/** clos_prestations : l'identifiant est un texte (« equitation », « particulier-ab12 »). */
export interface PrestationClos {
  id: string;
  label: string;
  /** TTC, nul = pas de prix. */
  prix?: NombreClos;
  active?: boolean | null;
  sort?: NombreClos;
}

/** clos_chevaux. `client` est un texte libre (propriétaire ou cavalier), sans identifiant. */
export interface ChevalClos {
  id: string;
  name: string;
  robe?: TexteClos;
  annee?: NombreClos;
  role?: TexteClos;
  client?: TexteClos;
  notes?: TexteClos;
  active?: boolean | null;
  sort?: NombreClos;
  formule?: TexteClos;
  pension_prix?: NombreClos;
  /** La dernière modification : pour un cheval inactif, sa date d'archive. */
  updated_at?: TexteClos;
}

/** clos_client_chevaux. */
export interface LienClos {
  client_id: string;
  cheval_id: string;
  lien: TexteClos;
}

/** clos_client_prix : le prix propre d'un client pour une prestation (TTC, par séance). */
export interface PrixClos {
  client_id: string;
  prestation_id: string;
  prix: NombreClos;
}

/** clos_pensions : une pension saisie à la main (par mois, TTC). */
export interface PensionClos {
  id: string;
  client_id?: TexteClos;
  cheval_id?: TexteClos;
  label?: TexteClos;
  prix: NombreClos;
  tva?: NombreClos;
  debut: string;
  fin?: TexteClos;
}

/** clos_mouvements : frais et recettes, ponctuels ou mensuels. */
export interface MouvementClos {
  id: string;
  date: string;
  sens: TexteClos;
  categorie?: TexteClos;
  label?: TexteClos;
  montant: NombreClos;
  cheval_id?: TexteClos;
  mensuel?: boolean | null;
  fin?: TexteClos;
  tva?: NombreClos;
}

/** clos_soins : le carnet de soins. */
export interface SoinClos {
  id: string;
  cheval_id: string;
  kind: TexteClos;
  date: string;
  note?: TexteClos;
  montant?: NombreClos;
}

/** clos_task_lists : les colonnes du tableau d'équipe. */
export interface ListeClos {
  id: string;
  title: string;
  sort?: NombreClos;
  is_done?: boolean | null;
}

/** Une case d'une carte. */
export interface CaseClos {
  id?: string;
  text?: string;
  done?: boolean;
}
/** Un commentaire d'une carte (`by` peut être nul). */
export interface CommentaireClos {
  id?: string;
  by?: string | null;
  at?: string;
  text?: string;
}

/** clos_tasks : les cartes du tableau d'équipe. `due_at` est un instant UTC. */
export interface TacheClos {
  id: string;
  title: string;
  due_at?: TexteClos;
  done_at?: TexteClos;
  notes?: TexteClos;
  for_who?: string[] | string | null;
  created_by?: TexteClos;
  created_at?: TexteClos;
  list_id?: TexteClos;
  sort?: NombreClos;
  /** Des CLÉS (urgent, chevaux…), pas des libellés. */
  labels?: string[] | null;
  checklist?: CaseClos[] | string | null;
  comments?: CommentaireClos[] | string | null;
  updated_at?: TexteClos;
}

/** clos_ecurie : une seule ligne (id = 1). Les champs jsonb peuvent venir en texte. */
export interface EcurieClos {
  id?: NombreClos;
  capacite?: NombreClos;
  places_libres?: NombreClos;
  prochaine_arrivee?: TexteClos;
  /** Formule vers prix publié. */
  tarifs?: Record<string, unknown> | string | null;
  /** Les réponses « Te faire vivre » : identifiant du critère vers texte. */
  reponses?: Record<string, unknown> | string | null;
  /** Identifiant de prestation vers taux de TVA en %. */
  tva?: Record<string, unknown> | string | null;
  updated_at?: TexteClos;
}

/** clos_objectifs (lu dans `objectifs: unknown[]`). */
export interface ObjectifClos {
  id: string;
  mois?: TexteClos;
  kind?: TexteClos;
  prestation_id?: TexteClos;
  cible?: NombreClos;
  title?: TexteClos;
  done_at?: TexteClos;
  sort?: NombreClos;
  created_by?: TexteClos;
}

/** Toutes les tables lues, une liste par table (une table absente vaut []). */
export interface SourceClos {
  cours: CoursClos[];
  clients: ClientClos[];
  fiches: FicheClos[];
  prestations: PrestationClos[];
  chevaux: ChevalClos[];
  clientChevaux: LienClos[];
  clientPrix: PrixClos[];
  pensions: PensionClos[];
  mouvements: MouvementClos[];
  soins: SoinClos[];
  listes: ListeClos[];
  taches: TacheClos[];
  ecurie: EcurieClos | null;
  /** clos_objectifs : repris dans la liste des objectifs (chiffre d'affaires, ventes, tâches) ; le chiffre du mois en cours fixe aussi objectiveCa (0 sans chiffre). */
  objectifs: unknown[];
  /** clos_demandes : pas de place dans Be Stable aujourd'hui. */
  demandes: unknown[];
}

/** Ce que l'import a fait : repris (par liste de Be Stable), laissé de côté (avec la raison), sans place. */
export interface RapportImport {
  repris: Record<string, number>;
  laisses: { table: string; raison: string; nombre: number; exemples: string[] }[];
  sansPlace: { table: string; nombre: number }[];
  /** Ce qui est repris mais mérite un regard (prix à 0, doublon probable, catégorie à valider). */
  remarques: string[];
  /** Les prestations du Clos regroupées en une seule (lib/import/clos/regrouper). */
  regroupements?: RegroupementRapport[];
  /** Les clients qui ont payé plusieurs prix différents sur une même prestation regroupée. */
  prixAVerifier?: number;
}

/** Ce que le rapport dit d'un groupe : ses membres (libellé et prix au Clos), ses séances, ses prix propres créés. Jamais un nom de client. */
export interface RegroupementRapport {
  libelle: string;
  membres: string[];
  seances: number;
  prixPropres: number;
}
