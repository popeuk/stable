// Lanceur : charge convertir.mts avec l'alias « @/ » du projet (jiti), puis le laisse tourner.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.resolve(ici, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@/": racine + "/" }, moduleCache: false });
const outil = await jiti.import(path.join(ici, "convertir.mts"));
// Quand l'outil est chargé par le lanceur, il ne reconnaît pas argv[1] : on l'appelle ici.
const [entree, sortie] = process.argv.slice(2);
if (!entree || !sortie) {
  console.error("Usage : node scripts/import-clos/lancer.mjs <fichier ou dossier des tables> <dossier de sortie>");
  process.exit(2);
}
try {
  const out = outil.importer(path.resolve(entree), path.resolve(sortie));
  console.log(`Sauvegarde : ${out.sauvegarde}\nRapport : ${out.rapport}`);
} catch (e) {
  console.error(`Import refusé : ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
