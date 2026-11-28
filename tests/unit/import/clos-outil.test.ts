import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lireSauvegarde } from "@/lib/domain/valider";
import { VERSION_DONNEES } from "@/stores/data-store";
import { VERSION_REGLAGES } from "@/stores/settings-store";
import { JEU, NOW } from "./clos-jeu";
// @ts-expect-error : module .mts de l'outil, sans déclaration de types
import { deballer, importer, TABLES } from "../../../scripts/import-clos/convertir.mts";

const RACINE = path.resolve(__dirname, "..", "..", "..");
let tmp: string;
let entree: string;

function ecrireTables(dossier: string, sans: string[] = []) {
  fs.mkdirSync(dossier, { recursive: true });
  for (const { fichier, cle } of TABLES as { fichier: string; cle: keyof typeof JEU }[]) {
    if (sans.includes(fichier)) continue;
    const v = JEU[cle];
    fs.writeFileSync(path.join(dossier, `${fichier}.json`), JSON.stringify(cle === "ecurie" ? (v ? [v] : []) : v));
  }
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clos-outil-"));
  entree = path.join(tmp, "tables");
  ecrireTables(entree, ["clos_demandes"]);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("l'outil d'import du Clos", () => {
  it("écrit la sauvegarde et le rapport, lancés par la commande du mode d'emploi", () => {
    const sortie = path.join(tmp, "sortie");
    execFileSync("node", ["scripts/import-clos/lancer.mjs", entree, sortie], { cwd: RACINE, encoding: "utf8" });
    const noms = fs.readdirSync(sortie).sort();
    expect(noms).toHaveLength(2);
    expect(noms[0]).toBe("rapport-import.md");
    expect(noms[1]).toMatch(/^sauvegarde-clos-\d{4}-\d{2}-\d{2}\.json$/);
    const f = fs.readdirSync(sortie).find((n) => n.startsWith("sauvegarde-clos-"))!;
    const lu = lireSauvegarde(fs.readFileSync(path.join(sortie, f), "utf8"), { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES });
    expect(lu.ok).toBe(true);
  });

  it("le rapport donne les comptes, le laissé de côté, les tables absentes, sans nom de client", () => {
    const sortie = path.join(tmp, "sortie2");
    const out = importer(entree, sortie, NOW);
    expect(path.basename(out.sauvegarde)).toBe("sauvegarde-clos-2026-11-28.json");
    const r = fs.readFileSync(out.rapport, "utf8");
    for (const t of ["## Repris", "## Laissé de côté", "## Sans place dans Be Stable", "## Remarques", "clos_demandes"]) expect(r).toContain(t);
    expect(r).toMatch(/- séances : 7/);
    // Les objectifs, par sorte ; ils ne sont plus « sans place ».
    expect(r).toContain("- objectifs de chiffre d'affaires (un par mois) : 1");
    expect(r).toContain("- objectifs de ventes par prestation : 1");
    expect(r).toContain("- tâches importantes du mois : 1");
    expect(r.split("## Sans place dans Be Stable")[1]).not.toContain("clos_objectifs");
    expect(r).not.toContain("Commander le foin");
    expect(r).toContain("ligne de démonstration");
    for (const c of JEU.clients) if (c.name && !/^cl-|^demo/.test(c.name)) expect(r).not.toContain(c.name);
    expect(r).not.toMatch(/\u2014/);
  });

  it("accepte les formes coalesce et json_agg", () => {
    expect(deballer([{ coalesce: [{ id: 1 }] }])).toEqual([{ id: 1 }]);
    expect(deballer([{ json_agg: [{ id: 1 }] }])).toEqual([{ id: 1 }]);
    expect(deballer([{ id: 1 }])).toEqual([{ id: 1 }]);
    const d = path.join(tmp, "enveloppe");
    ecrireTables(d);
    fs.writeFileSync(path.join(d, "clos_soins.json"), JSON.stringify([{ json_agg: JEU.soins }]));
    const o = importer(d, path.join(tmp, "sortie3"), NOW);
    expect(fs.readFileSync(o.rapport, "utf8")).toMatch(/- soins : 2/);
  });

  it("accepte un seul fichier, sous ses trois formes", () => {
    const objet: Record<string, unknown> = {};
    for (const { fichier, cle } of TABLES as { fichier: string; cle: keyof typeof JEU }[]) {
      const v = JEU[cle];
      objet[fichier] = cle === "ecurie" ? (v ? [v] : []) : v;
    }
    delete objet.clos_demandes;
    const formes: Record<string, unknown> = {
      objet,
      export: [{ clos: objet }],
      chaine: JSON.stringify([{ clos: JSON.stringify(objet) }]),
    };
    const reference = fs.readFileSync(importer(entree, path.join(tmp, "ref"), NOW).sauvegarde, "utf8");
    for (const [nom, contenu] of Object.entries(formes)) {
      const f = path.join(tmp, `${nom}.json`);
      fs.writeFileSync(f, typeof contenu === "string" ? contenu : JSON.stringify(contenu));
      const o = importer(f, path.join(tmp, `sortie-${nom}`), NOW);
      expect(fs.readFileSync(o.sauvegarde, "utf8")).toBe(reference);
      expect(fs.readFileSync(o.rapport, "utf8")).toContain("clos_demandes");
    }
    const r = spawnSync("node", ["scripts/import-clos/lancer.mjs", path.join(tmp, "objet.json"), path.join(tmp, "sortie-cli")], { cwd: RACINE, encoding: "utf8" });
    expect(r.status).toBe(0);
  });

  it("refuse un fichier dans le dépôt", () => {
    expect(() => importer(path.join(RACINE, "package.json"), path.join(tmp, "y"), NOW)).toThrow(/dans le dépôt/);
  });

  it("refuse un dossier de sortie dans le dépôt, sans rien écrire", () => {
    const dedans = path.join(RACINE, "sortie-essai-clos");
    expect(() => importer(entree, dedans, NOW)).toThrow(/dans le dépôt/);
    expect(fs.existsSync(dedans)).toBe(false);
    const r = spawnSync("node", ["scripts/import-clos/lancer.mjs", entree, dedans], { cwd: RACINE, encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(fs.existsSync(dedans)).toBe(false);
  });

  it("refuse un dossier d'entrée dans le dépôt", () => {
    expect(() => importer(path.join(RACINE, "scripts"), path.join(tmp, "x"), NOW)).toThrow(/dans le dépôt/);
  });

  // Sur le Mac, le disque ne distingue pas la casse : ~/STABLE-PREPROD est le dépôt.
  it.runIf(process.platform === "darwin")("refuse le dépôt écrit avec une autre casse, sans rien écrire", () => {
    const autreCasse = path.join(path.dirname(RACINE), path.basename(RACINE).toUpperCase(), "sortie-essai-casse");
    try {
      expect(() => importer(entree, autreCasse, NOW)).toThrow(/dans le dépôt/);
      expect(fs.existsSync(path.join(RACINE, "sortie-essai-casse"))).toBe(false);
    } finally {
      // Si le garde-fou manque, l'essai a écrit le jeu inventé dans le dépôt : on l'efface.
      fs.rmSync(path.join(RACINE, "sortie-essai-casse"), { recursive: true, force: true });
    }
    expect(() => importer(path.join(path.dirname(RACINE), path.basename(RACINE).toUpperCase(), "package.json"), path.join(tmp, "z"), NOW)).toThrow(/dans le dépôt/);
  });

  it("le mode d'emploi dit quand convertir, quoi effacer après, et d'où vient jiti", () => {
    const l = fs.readFileSync(path.join(RACINE, "scripts/import-clos/LISEZMOI.md"), "utf8");
    expect(l).toContain("le jour même de la reprise");
    expect(l).toMatch(/Effacer `~\/clos-tables\.json`.*et le dossier de sortie/);
    expect(l).toContain("jiti vient avec les dépendances du projet");
    expect(l).not.toMatch(/\u2014/);
  });
});
