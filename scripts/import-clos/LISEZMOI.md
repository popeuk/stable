# Reprendre le Clos dans Be Stable

Trois étapes. Tout se passe sur le Mac, dans des dossiers situés hors du dépôt : l'outil refuse un dossier d'entrée ou de sortie dans le dépôt, car ces fichiers contiennent les données des clients.

## 1. Lire les tables du Clos (lecture seule)

Ouvrir `lire.sql` et lancer les requêtes **une à une** dans l'éditeur SQL de Supabase (il n'affiche que le résultat de la dernière requête lancée). Pour chacune, enregistrer le résultat (un tableau JSON) dans le fichier au nom de la table, dans un dossier à part, par exemple `~/clos-tables/`. Vérifier que la cellule n'est pas tronquée sur une grosse table ; sinon utiliser « Download » ou « Export » en JSON ou CSV. Ne rien écrire dans la base.

Les 15 fichiers : `clos_cours.json`, `clos_clients.json`, `clos_client_fiches.json`, `clos_prestations.json`, `clos_chevaux.json`, `clos_client_chevaux.json`, `clos_client_prix.json`, `clos_pensions.json`, `clos_mouvements.json`, `clos_soins.json`, `clos_task_lists.json`, `clos_tasks.json`, `clos_ecurie.json`, `clos_objectifs.json`, `clos_demandes.json`.

L'outil accepte aussi la forme `[{"coalesce": [...]}]` ou `[{"json_agg": [...]}]` que rend parfois l'éditeur SQL. Une table absente vaut une liste vide et est signalée dans le rapport.

## 2. Convertir

Depuis la racine du dépôt (`~/stable-preprod`) :

```
node scripts/import-clos/lancer.mjs ~/clos-tables ~/clos-sortie
```

Le lanceur charge `convertir.mts` avec l'alias `@/` du projet (via `jiti`). Il écrit dans le dossier de sortie :

- `sauvegarde-clos-AAAA-MM-JJ.json` : la sauvegarde ;
- `rapport-import.md` : ce qui est repris, laissé de côté, sans place, et les remarques (des comptes et des totaux, sans nom de client).

Lire le rapport avant de continuer.

## 3. Reprendre la sauvegarde

Dans l'app, Réglages, Avancé, « Reprendre une sauvegarde », choisir `sauvegarde-clos-AAAA-MM-JJ.json`, sur une écurie vide.

**Attention : la reprise remplace tout ce qui est dans l'app.** Ne la faire que sur une écurie vide ou dont on accepte de perdre le contenu.
