/**
 * Outil d'import du Clos : lit un fichier JSON par table, convertit, écrit
 * `sauvegarde-clos-AAAA-MM-JJ.json` et `rapport-import.md`.
 * Mode d'emploi : scripts/import-clos/LISEZMOI.md. Ne touche à aucune base.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { convertirClos, heureDeParis } from "@/lib/import/clos/convertir";
import type { RapportImport, SourceClos } from "@/lib/import/clos/types";

/** Un fichier par table, et la clé de SourceClos qu'il remplit. */
export const TABLES: { fichier: string; cle: keyof SourceClos }[] = [
  { fichier: "clos_cours", cle: "cours" },
  { fichier: "clos_clients", cle: "clients" },
  { fichier: "clos_client_fiches", cle: "fiches" },
  { fichier: "clos_prestations", cle: "prestations" },
  { fichier: "clos_chevaux", cle: "chevaux" },
  { fichier: "clos_client_chevaux", cle: "clientChevaux" },
  { fichier: "clos_client_prix", cle: "clientPrix" },
  { fichier: "clos_pensions", cle: "pensions" },
  { fichier: "clos_mouvements", cle: "mouvements" },
  { fichier: "clos_soins", cle: "soins" },
  { fichier: "clos_task_lists", cle: "listes" },
  { fichier: "clos_tasks", cle: "taches" },
  { fichier: "clos_ecurie", cle: "ecurie" },
  { fichier: "clos_objectifs", cle: "objectifs" },
  { fichier: "clos_demandes", cle: "demandes" },
];

/** La racine du dépôt (scripts/import-clos/ est à deux niveaux). */
const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Le chemin réel, même si le dossier n'existe pas encore (on remonte au premier parent qui existe). */
function reel(p: string): string {
  let cur = path.resolve(p);
  const reste: string[] = [];
  while (!fs.existsSync(cur)) {
    reste.unshift(path.basename(cur));
    const haut = path.dirname(cur);
    if (haut === cur) break;
    cur = haut;
  }
  return path.join(fs.realpathSync.native(cur), ...reste);
}

/** Le disque du Mac ne distingue pas la casse : ~/STABLE-PREPROD est le dépôt. */
const sansCasse = (p: string) => (process.platform === "darwin" ? p.toLowerCase() : p);

export function dansLeDepot(p: string, racine: string = RACINE): boolean {
  const rel = path.relative(sansCasse(fs.realpathSync.native(racine)), sansCasse(reel(p)));
  return rel !== ".." && !rel.startsWith("../") && !path.isAbsolute(rel);
}

/** Déballe `[{"coalesce": [...]}]` ou `[{"json_agg": [...]}]` (ce que rend parfois l'outil SQL). */
export function deballer(valeur: unknown): unknown {
  if (Array.isArray(valeur) && valeur.length === 1 && valeur[0] && typeof valeur[0] === "object" && !Array.isArray(valeur[0])) {
    const o = valeur[0] as Record<string, unknown>;
    for (const k of ["coalesce", "json_agg"]) {
      if (k in o) {
        const v = o[k];
        return typeof v === "string" ? JSON.parse(v) : v;
      }
    }
  }
  return valeur;
}

/** Range les lignes de chaque table dans SourceClos ; une table absente vaut [] et est signalée. clos_ecurie vaut sa première ligne ou null. */
function assembler(brutes: Record<string, unknown>): { source: SourceClos; absentes: string[] } {
  const source: Record<string, unknown> = {};
  const absentes: string[] = [];
  for (const { fichier, cle } of TABLES) {
    let lignes: unknown[] = [];
    if (!(fichier in brutes)) absentes.push(fichier);
    else {
      const brut = deballer(typeof brutes[fichier] === "string" ? JSON.parse(brutes[fichier] as string) : brutes[fichier]);
      if (brut === null) lignes = [];
      else if (Array.isArray(brut)) lignes = brut;
      else throw new Error(`${fichier} doit contenir un tableau JSON.`);
    }
    source[cle] = cle === "ecurie" ? (lignes[0] ?? null) : lignes;
  }
  return { source: source as unknown as SourceClos, absentes };
}

/** Lit un dossier (un fichier JSON par table). */
export function lireTables(dossier: string): { source: SourceClos; absentes: string[] } {
  const brutes: Record<string, unknown> = {};
  for (const { fichier } of TABLES) {
    const f = path.join(dossier, `${fichier}.json`);
    if (!fs.existsSync(f)) continue;
    try {
      brutes[fichier] = JSON.parse(fs.readFileSync(f, "utf8"));
    } catch {
      throw new Error(`${fichier}.json n'est pas un JSON lisible.`);
    }
  }
  return assembler(brutes);
}

/**
 * Lit un seul fichier : l'objet `{ clos_cours: [...], ... }`, la forme de l'export de
 * l'éditeur SQL (`[{"clos": {...}}]`), ou l'un des deux en chaîne JSON.
 */
export function lireFichier(fichier: string): { source: SourceClos; absentes: string[] } {
  let v: unknown;
  try {
    v = JSON.parse(fs.readFileSync(fichier, "utf8"));
    if (typeof v === "string") v = JSON.parse(v);
    if (Array.isArray(v) && v.length === 1 && v[0] && typeof v[0] === "object" && "clos" in v[0]) v = (v[0] as { clos: unknown }).clos;
    if (typeof v === "string") v = JSON.parse(v);
  } catch {
    throw new Error(`${path.basename(fichier)} n'est pas un JSON lisible.`);
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`${path.basename(fichier)} doit contenir l'objet des tables du Clos.`);
  return assembler(v as Record<string, unknown>);
}

/** Les listes de Be Stable, en français pour le rapport. */
const LIBELLES: Record<string, string> = {
  prestations: "prestations",
  fiches: "fiches de clients",
  horses: "chevaux",
  horseLinks: "liens client et cheval",
  prixClients: "prix propres à un client",
  pensions: "pensions",
  seances: "séances",
  recettesDesSeances: "recettes des séances",
  people: "personnes",
  sharedExpenses: "frais",
  recettes: "recettes",
  fraisDesSoins: "frais des soins",
  careEvents: "soins",
  taskLists: "colonnes du tableau d'équipe",
  tasks: "cartes du tableau d'équipe",
  capacity: "capacité de l'écurie",
  reponsesAudit: "réponses de l'audit",
  payments: "paiements des mois clos (comptés payés)",
  prestationsDesSeances: "prestations créées depuis des titres de séance",
  objectifsCa: "objectifs de chiffre d'affaires (un par mois)",
  objectifsVentes: "objectifs de ventes par prestation",
  objectifsTaches: "tâches importantes du mois",
  objectiveCa: "chiffre d'affaires visé du mois en cours (réglage de départ)",
};

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/** Le rapport lisible : des comptes et des totaux, jamais un nom ni le montant d'une personne. */
export function rapportMarkdown(r: RapportImport, absentes: string[], jourImport: string, fichierSauvegarde: string): string {
  const L: string[] = [];
  L.push(`# Rapport d'import du Clos du ${jourImport}`, "");
  L.push(`Sauvegarde écrite : \`${fichierSauvegarde}\`. À reprendre dans Réglages, Avancé, sur une écurie vide : la reprise remplace tout ce qui est dans l'app.`, "");
  if (absentes.length) {
    L.push("## Tables absentes", "", "Ces fichiers n'ont pas été trouvés et valent une liste vide :", "");
    for (const t of absentes) L.push(`- ${t}`);
    L.push("");
  }
  L.push("## Repris", "");
  const repris = Object.entries(r.repris);
  if (!repris.length) L.push("Rien n'a été repris.");
  for (const [liste, n] of repris) L.push(`- ${LIBELLES[liste] ?? liste} : ${n}`);
  L.push("", "## Prestations regroupées", "");
  const groupes = r.regroupements ?? [];
  if (!groupes.length) L.push("Aucune prestation regroupée.");
  for (const g of groupes) L.push(`- ${g.libelle} : ${g.membres.join(", ")} ; ${pluriel(g.seances, "séance", "séances")}, ${pluriel(g.prixPropres, "prix propre créé", "prix propres créés")}`);
  if (groupes.length) {
    const v = r.prixAVerifier ?? 0;
    L.push(
      "",
      v
        ? `${pluriel(v, "client a payé", "clients ont payé")} plusieurs prix différents sur une même prestation regroupée (à vérifier : prix propre pris sur le plus fréquent).`
        : "Aucun client n'a payé plusieurs prix différents sur une même prestation regroupée.",
    );
  }
  L.push("", "## Laissé de côté", "");
  if (!r.laisses.length) L.push("Rien n'a été laissé de côté.");
  for (const l of r.laisses) L.push(`- ${l.table} : ${pluriel(l.nombre, "ligne", "lignes")}, ${l.raison}`);
  L.push("", "## Sans place dans Be Stable", "");
  if (!r.sansPlace.length) L.push("Rien.");
  for (const s of r.sansPlace) L.push(`- ${s.table} : ${pluriel(s.nombre, "ligne", "lignes")}`);
  L.push("", "## Remarques", "");
  if (!r.remarques.length) L.push("Aucune.");
  for (const m of r.remarques) L.push(`- ${m}`);
  L.push("");
  return L.join("\n");
}

/** Lance l'import. Rend les chemins écrits ; lève une erreur lisible sinon. */
export function importer(entree: string, sortie: string, maintenant: Date = new Date()): { sauvegarde: string; rapport: string } {
  if (!fs.existsSync(entree)) throw new Error(`Le dossier ou le fichier des tables est introuvable : ${entree}`);
  const unFichier = fs.statSync(entree).isFile();
  if (dansLeDepot(entree)) throw new Error("Les tables sont dans le dépôt : elles contiennent des données de clients. Les mettre ailleurs.");
  if (dansLeDepot(sortie)) throw new Error("Le dossier de sortie est dans le dépôt : la sauvegarde contient des données de clients. Utiliser un dossier ailleurs.");
  const { source, absentes } = unFichier ? lireFichier(entree) : lireTables(entree);
  const { sauvegarde, rapport } = convertirClos(source, maintenant);
  const jourImport = heureDeParis(maintenant).slice(0, 10);
  fs.mkdirSync(sortie, { recursive: true });
  const nomSauvegarde = `sauvegarde-clos-${jourImport}.json`;
  const fSauvegarde = path.join(sortie, nomSauvegarde);
  const fRapport = path.join(sortie, "rapport-import.md");
  fs.writeFileSync(fSauvegarde, JSON.stringify(sauvegarde, null, 2) + "\n");
  fs.writeFileSync(fRapport, rapportMarkdown(rapport, absentes, jourImport, nomSauvegarde));
  return { sauvegarde: fSauvegarde, rapport: fRapport };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [entree, sortie] = process.argv.slice(2);
  if (!entree || !sortie) {
    console.error("Usage : node scripts/import-clos/lancer.mjs <fichier ou dossier des tables> <dossier de sortie>");
    process.exit(2);
  }
  try {
    const out = importer(path.resolve(entree), path.resolve(sortie));
    console.log(`Sauvegarde : ${out.sauvegarde}\nRapport : ${out.rapport}`);
  } catch (e) {
    console.error(`Import refusé : ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
