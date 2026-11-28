# Reprendre le Clos dans Be Stable

Trois étapes. Tout se passe sur le Mac, dans des dossiers situés hors du dépôt : l'outil refuse un dossier d'entrée ou de sortie dans le dépôt, car ces fichiers contiennent les données des clients.

## 1. Lire les tables du Clos (lecture seule)

**En un seul fichier (la voie normale).** Dans l'éditeur SQL de Supabase, lancer `lire-tout.sql` (une seule requête `select`, rien n'est écrit), puis « Download », JSON. Garder le fichier hors du dépôt, par exemple `~/clos-tables.json`. L'outil accepte l'objet `{ "clos_cours": [...], ... }`, la forme que rend l'export (`[{"clos": {...}}]`) ou l'une des deux en chaîne JSON. Une table absente vaut une liste vide et est signalée dans le rapport.

**Table par table (secours).** Si le fichier unique est tronqué ou refusé : lancer les requêtes de `lire.sql` une à une (l'éditeur n'affiche que la dernière), enregistrer chaque résultat dans le fichier au nom de la table, dans un dossier à part (par exemple `~/clos-tables/`), en vérifiant que la cellule n'est pas tronquée (sinon « Download » ou « Export » en JSON ou CSV). Les 15 fichiers : `clos_cours.json`, `clos_clients.json`, `clos_client_fiches.json`, `clos_prestations.json`, `clos_chevaux.json`, `clos_client_chevaux.json`, `clos_client_prix.json`, `clos_pensions.json`, `clos_mouvements.json`, `clos_soins.json`, `clos_task_lists.json`, `clos_tasks.json`, `clos_ecurie.json`, `clos_objectifs.json`, `clos_demandes.json`. Les formes `[{"coalesce": [...]}]` et `[{"json_agg": [...]}]` sont acceptées.

## 2. Convertir

Depuis la racine du dépôt (`~/stable-preprod`) :

```
node scripts/import-clos/lancer.mjs ~/clos-tables.json ~/clos-sortie
```

ou, pour la voie table par table, avec le dossier à la place du fichier :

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
