---
titre: "Objectifs du mois du Clos : ce qu'il faut reprendre"
created: 2026-11-28
modified: 2026-11-28
tags:
  - sujet/bestable
---

# Reprise des « objectifs du mois » du Clos dans app.bestable.fr : recherche en lecture seule

Rien n'a été modifié. Les chemins du Clos sont sous `/Users/samkdkm/Dreadsprint-v2` (branche `claude/be-stable-etape-1`), ceux de Be Stable sous `/Users/samkdkm/stable-preprod` (branche `claude/reprise-clos`). Les numéros de ligne sont ceux lus aujourd'hui.

Quatre faits à connaître avant le plan :
- Le calcul de « réalisé » des ventes du Clos compte les clients inscrits sur chaque séance. Il n'a pas de notion de présence.
- Be Stable stocke une tâche faite par sa colonne (`listId`), pas par une date. Le Clos stocke `done_at`.
- `objectiveCa` est un seul chiffre pour tous les mois. Le Clos a un chiffre par mois.
- Le répertoire `out/` de Be Stable est une construction ancienne (31 octobre). Elle ne contient pas `accueil-quatre`, donc elle ne permet pas de mesurer le poids actuel (voir 5).

---

## 1. Dans le Clos

### 1.1 Le modèle

`lib/clos.ts` l. 174-187 :
```ts
export type ObjectifKind = "ca" | "vente" | "tache";
export interface Objectif { id; mois /* AAAA-MM */; kind; prestation_id: string|null; cible: number|null; title: string|null; done_at: string|null; sort: number; created_by: string|null }
```

Valeurs de `kind`, avec ce que chacune utilise :

| `kind` | Colonnes utilisées | Règle |
|---|---|---|
| `ca` | `cible` | Au plus une ligne par mois. `sort` vaut 0. |
| `vente` | `prestation_id`, `cible` | Une ligne par prestation et par mois. `cible` est un entier supérieur ou égal à 1. |
| `tache` | `title`, `done_at` | Coché quand `done_at` n'est pas nul. |

Le mois est un texte `AAAA-MM`, jamais une date. Les `cible` reviennent de Supabase en `numeric` : `load()` les convertit avec `Number()` (l. 541-543).

Les migrations SQL de `clos_objectifs` ne sont pas dans le dépôt (aucun `.sql` ne la cite). Je ne sais donc pas s'il existe une contrainte d'unicité sur (mois, kind, prestation_id).

Autres points du moteur :
- État `objectifs: Objectif[]` : l. 227 (initialisé l. 389).
- Temps réel sur la table : l. 464.
- Lecture `select("*").order("sort").order("created_at")` : l. 506.
- Erreurs : `fail()` l. 571 lève `frDbError(message)`.

### 1.2 Les méthodes du moteur (`lib/clos.ts` l. 1013-1095)

| Méthode | Comportement | Message d'erreur |
|---|---|---|
| `insertObjectifs(rows)` | Insère puis `refresh()`. | |
| `nextSort(mois)` | Maximum des `sort` du mois, plus 1. | |
| `setCa(mois, cible\|null)` | Vide ou ≤ 0 : supprime la ligne `ca`. Existe : `setCible`. Sinon insère `{kind:"ca", sort:0}`. | |
| `addVente(mois, prestation_id, cible)` | Si la prestation a déjà une ligne ce mois-là, `setCible` (pas de doublon côté client). Sinon insère. | « Indique combien tu en vises ce mois-ci. » (cible ≤ 0) |
| `addTacheImportante(mois, title)` | `title.trim()`, insère `{kind:"tache", cible:null}`. | « Écris la tâche. » |
| `setCible(id, cible)` | `update({cible})`, valeur absolue. | « L'objectif doit être plus grand que zéro. » |
| `toggleObjectif(o)` | `done_at` vaut `new Date().toISOString()`, ou `null` si déjà fait. Pas de contrôle de révision. | |
| `removeObjectif(id)` | `delete`. | |
| `copyObjectifs(from, to)` | Recopie `ca` et `vente` du mois précédent, jamais les tâches. Saute ce qui existe déjà dans le mois cible (même `kind` et même `prestation_id`). Garde `sort` et `cible`, `done_at` reste nul. Rend le nombre de lignes créées. | |

Chaque méthode a une branche démo (`this.demo`) qui modifie l'état en mémoire.

### 1.3 Le calcul de « réalisé » et de « déjà prévues » (`lib/clos.ts` l. 1596-1607)

```ts
export function ventesDuMois(cours, mois, prestation_id) {
  for (const c of cours) {
    if (c.prestation_id !== prestation_id || !c.date.startsWith(mois)) continue;
    const n = c.clients.length;           // une vente PAR CLIENT inscrit
    if (c.status === "done") done += n; else planned += n;
  }
}
```

- **Unité** : un client inscrit sur la séance. Le commentaire parle de « une par client présent (règle 1) », mais le code n'a pas de champ de présence : `clients` est un `string[]`.
- **Séance collective** : chaque client inscrit compte pour 1. Un cours de 5 clients vaut 5 ventes. C'est ce qui donne « 55 sur 60 » avec seulement quelques dizaines de séances.
- **Réalisé** (`done`) : statut `"done"`, c'est-à-dire validée. Il n'y a que deux statuts, `planned` et `done` (pas de `cancelled`).
- **Déjà prévues** (`planned`) : tout ce qui n'est pas `done`. Cela comprend les séances futures et les séances passées pas encore validées. Il n'y a pas de filtre sur la date : tout le mois y est, du 1er au 31.
- **Le mois** : `c.date.startsWith(mois)`. La date est un texte `AAAA-MM-JJ` posé localement (`isoDay`, l. 279). Il n'y a pas de conversion UTC, donc pas de glissement de fuseau (commentaire l. 273).
- **Prestation** : on compare `prestation_id`, pas le libellé. Pas de distinction particulier ou collectif : seul « Cours d'équitation » a un format, mais l'objectif porte sur l'identifiant de la prestation.
- **Forfait** : le Clos n'a pas de notion de forfait côté séance. Tout client inscrit compte.

Le chiffre d'affaires réalisé est `caTotalDuMois` (`lib/ticket.ts` l. 227-229) : `caDuMois` (séances `done`, au prix de chaque cavalier via `montantCours`, `lib/clos.ts` l. 1539, et `prixCavalier`, l. 1529) plus `pensionsDuMois` (l. 221-224, via `pensionCompte`, l. 215-218).

### 1.4 L'écran `components/ObjectifsLayer.tsx` (326 lignes)

Il est ouvert par `goTo({kind:"objectifs"})` (`lib/nav.ts` l. 24, 37, 69 : hash `#objectifs`). `app/page.tsx` l. 204 monte le composant. Il est partagé par toute l'équipe (commentaire l. 8).

**Gardes** (l. 82-86) :
- `member === false` : « Ton compte n'est pas dans l'équipe du Clos. »
- `member === null` : « Chargement… »

**En-tête** (l. 71-80) :
- Bouton « Accueil ».
- Titre « Objectifs ».
- Sous-titre « Ventes par prestation, tâches importantes du mois ».
- Image `/img/rosette.webp`.

**Changer de mois** (l. 88-99, état `mois` l. 35) :
- Deux flèches : aria « Mois précédent » et « Mois suivant ». Elles ne sont pas bornées, ni dans le passé ni dans le futur.
- Libellé du mois avec majuscule (« Novembre 2026 »).
- Sous-libellé (l. 57-63) :
  - mois en cours, avec `lastDay - now.getDate()` : « encore N jour(s) » ou « dernier jour du mois » ;
  - mois antérieur : « mois passé » ;
  - mois ultérieur : « mois à venir ».
- Les ajouts sont permis dans n'importe quel mois, passé compris.

**Bloc du chiffre d'affaires** (`CaCard` l. 165-213, carte verte `.obj-goal`) :
- Gros chiffre : `euros(fait)`.
- Sous-texte : « sur {cible} visés », ou « réalisés ce mois-ci » s'il n'y a pas de cible.
- La barre `pct(fait, cible)` n'existe que s'il y a une cible. Elle est plafonnée à 100 %.
- Pied sans édition : « Seul le réalisé compte : chaque prestation validée fait avancer la barre. » avec le lien « Modifier » ou « Fixer le chiffre du mois ».
- Édition :
  - champ `inputMode="decimal"`, placeholder « ex. 3500 », aria « Chiffre d'affaires visé », suivi de « € » ;
  - bouton « Enregistrer » ; Entrée valide, Échap annule ;
  - le texte est nettoyé (espaces retirés, virgule en point), un négatif ou un non-nombre est ignoré sans message ;
  - champ vide : `setCa(mois, null)`, donc suppression de la cible.

**Section ventes** (l. 105-115, `VenteRow` l. 215-251) :
- Titre « Ventes, par prestation », avec à droite « {n} sur {total} atteint(s) ». Le compteur n'apparaît que s'il y a des ventes (`ventesAtteintes`, l. 65 : fait supérieur ou égal à cible).
- Phrase vide : « Aucun objectif de vente pour ce mois. Ajoute-en un plus bas : « telle prestation, tant par mois ». »
- Ligne : libellé de la prestation (`p?.label ?? "Prestation retirée"`). À droite « {done} sur [−] {cible} [+] ». Les boutons ont pour aria « Viser un de moins » et « Viser un de plus ». Le moins ne descend pas sous 1 (`cible > 1`).
- Barre `pct(done, cible)`.
- Pied : si atteint, coche + « atteint » (+ « , N de plus » au-delà). Sinon « encore {reste} » + « · {planned} déjà prévue(s) dans le planning » quand `planned` est supérieur à 0.
- Poubelle : aria « Retirer l'objectif {libellé} ». Suppression directe, sans confirmation.

**Section tâches** (l. 117-145) :
- Titre « Tâches importantes du mois », avec « {faites} sur {total} » s'il y en a.
- Phrase vide : « Aucune tâche importante pour ce mois. »
- Ligne : case à cocher (`role="checkbox"`, aria « Fait » ou « Rouvrir »), titre (barré et grisé si fait), poubelle (aria « Retirer {titre} »). Pas de confirmation.

**Recopier** (l. 147-151) : si le mois n'a aucun objectif (`objs.length === 0`) et que le mois d'avant a au moins un objectif non tâche, un bouton plein large apparaît : « Reprendre les objectifs de {mois d'avant} ({n}) ». Il n'est donc proposé qu'à un mois vide. Il recopie le chiffre et les ventes, jamais les tâches.

**Nouvel objectif** (`NewObjectif` l. 253-326, carte en pointillé) :
- Titre « Nouvel objectif ». Deux onglets (classe `.seg`) : « Ventes » et « Tâche importante ».
- **Ventes** :
  - Liste déroulante « Prestation » : prestations `active` qui n'ont pas déjà une vente ce mois-là. Option : « {libellé} · {prix} ». Si aucune : « Chaque prestation a déjà son objectif ce mois-ci. »
  - « Par mois » : pas à pas gros, − et +, valeur initiale 10, minimum 1. Il n'est pas remis à 10 après un ajout.
- **Tâche** : champ « La tâche », placeholder « ex. Répondre aux avis Google », Entrée valide.
- Bouton « Ajouter l'objectif » avec une icône plus. Il est désactivé s'il n'y a plus de prestation libre ou si le titre est vide.

**Messages** : `act()` (l. 38-47) attrape l'erreur et l'affiche dans `<p className="pref-msg">` (l. 101). `clos.error` est aussi affiché (l. 156).

**Réponses à tes questions de gestes** :
- Ajouter un objectif de ventes : une prestation active libre, une cible entière supérieure ou égale à 1, plus et moins.
- Le plus et le moins d'une ligne existante : `setCible(id, cible ± 1)`.
- Ajouter une tâche : texte libre, rattaché au mois affiché.
- Cocher : `toggleObjectif`.
- Supprimer : `removeObjectif`, sans confirmation.
- Changer de mois : les flèches, sans limite.
- Recopier : oui, uniquement chiffre d'affaires et ventes, uniquement si le mois cible est vide.

### 1.5 L'objectif de chiffre d'affaires et sa place

Il y en a un par mois (`kind:"ca"`). Il se pose dans le bloc vert de `ObjectifsLayer`. Il est aussi posé par le démarrage (`components/Demarrage.tsx` l. 250-285, `FeuilleObjectif` : le frein « vivre » appelle `setCa(mois, n)`, les autres freins créent une tâche « Recevoir… » ou « Remplir… »). `lib/grille.ts` l. 134-139 le lit pour le critère « v-objectif ».

### 1.6 La carte de l'Accueil et du Suivi : `ObjectifDuMois` (`components/TeteVerte.tsx` l. 62-143)

- `objectifFait(o)` (l. 62-65) :
  - vente : `ventesDuMois(...).done >= cible` ;
  - sinon : `!!o.done_at`.
- `autres` = tous les objectifs sauf `ca`. `tenus` = ceux qui sont faits.
- `fait` = `caTotalDuMois`.
- Pourcentage (l. 86-90) : cible de chiffre d'affaires si elle existe, sinon tenus/autres, sinon 0.
- Textes exacts :
  - titre : « Objectif {de|d'} {mois} » (l'année s'ajoute seulement si ce n'est pas l'année en cours) ;
  - avec cible : « {fait} » puis « réalisés sur {cible} » ;
  - sans cible mais avec d'autres : « {tenus} sur {autres} » puis « objectif(s) tenu(s) » ;
  - rien : « {fait} » puis « réalisés, sans objectif » ;
  - pastille « {pct} % » dès qu'il y a un objectif ;
  - ligne du bas : « {tenus} sur {autres} objectif(s) tenu(s) » (avec cible), « {fait} réalisés » (sans cible), « Pas encore d'objectif » ou « Pas d'objectif ce mois-là » (rien), « Encore N jour(s) ce mois-ci » ou « Mois terminé » ;
  - lien : « Fixer mon objectif » (s'il n'y a rien et que le mois n'est pas passé) ou « Voir ». La carte entière ouvre les objectifs.
- Variante `carte` : section verte pour l'Accueil (`HomeLayer.tsx` l. 190-191, `aria-label="Mon objectif du mois"`).
- Variante avec flèches `onMois` : en tête de Suivi (`SuiviLayer.tsx` l. 50-60). Bouton « Ce mois-ci ».
- `HomeLayer.tsx` l. 107-109 calcule aussi `caObj`, `caFait` et `objMois`. `objMois.length > 0` conditionne l'affichage de la carte « à valider » (l. 194).

L'exemple « 1 sur 6 objectifs tenus » vient de la démo : `lib/demo.ts` l. 97-105 (1 ca, 3 ventes, 3 tâches ; seule « Commander le foin pour l'hiver » est faite).

### 1.7 Autres endroits où le Clos écrit un objectif
- `BilanLayer.tsx` l. 365-384 : sous chaque geste de l'audit, « + objectifs du mois » appelle `addTacheImportante(mois, g.titre)` ; si une tâche de même titre existe : « dans tes objectifs » (c'est I-080).
- `Demarrage.tsx` l. 82 : le pas « Ton objectif » est fait dès qu'il existe un objectif ce mois-ci.

### 1.8 Styles
- `app/globals.css` l. 6862-6921 : `.obj-layer`, `.obj-rosette`, `.obj-month*`, `.obj-goal*` (fond `--vert`, texte blanc, barre rose `--rose`, remplissage blanc), `.obj-sec*`, `.obj-empty`, `.obj-vente*`, `.obj-step` (26 px, `.big` à 36 px), `.obj-task*`, `.obj-check` (28 px, `.on` en vert), `.obj-copy`, `.obj-new*`.
- `.obj-new-go:disabled` : l. 6946 environ (dans le bloc « La cavalerie »).
- `app/presence.css` l. 381-430 et 529-546 : `.bsx.tv` (carte vert profond), `.ob*` (`.ob-fig b` à 40 px, `.ob-barre i` rose avec animation `ob-pousse`, `.ob-bas`, `.ob-voir`), `.ob-nav*` (flèches du Suivi). L. 457-467 : l'Accueil (`.tv-carte`).
- Classes mortes dans `globals.css` : `.goal-mini*`, `.recap-door[data-sec="objectifs"]`, `.masthead-obj` (aucun composant `.tsx` ne les emploie).

### 1.9 Équipe et concurrence côté Clos
- Les écritures sont absolues et sans contrôle de révision : `cible` écrit la valeur affichée plus ou moins 1, `done_at` est inversé selon l'état lu localement.
- Deux membres qui font « + » en même temps perdent un incrément.
- Deux membres qui ajoutent la même prestation en même temps peuvent créer deux lignes : `addVente` ne contrôle que l'état local.
- Le temps réel recharge tout après 400 ms (l. 464-466).
- Seules les séances (`rev`) ont une garde de conflit (`ConflictError`, l. 371).

---

## 2. Dans app.bestable.fr : ce qui existe

### 2.1 Ce qui existe autour des objectifs

| Élément | Fichier et lignes | Ce que c'est |
|---|---|---|
| `objective` et `objectiveCa` | `stores/settings-store.ts` l. 79-84 (types), l. 141-145 (valeurs et setters), `VERSION_REGLAGES = 8` l. 108, migration l. 114-116 | Deux nombres globaux, 0 = « pas d'objectif ». Ils valent pour tous les mois. `objective` est « ce qu'il doit te rester » (net). `objectiveCa` est le chiffre d'affaires visé. |
| `hasObjective` | `stores/settings-store.ts` l. 29 | `> 0`. |
| Domaine pur de l'objectif net | `lib/domain/objectif.ts` | `objectifManque`, `objectifPct`, `phraseObjectif`, `phraseObjectifMois`, `phrasePistes`. Uniquement le net. |
| Tête verte du Suivi | `components/da/suivi-tete.tsx` (`SuiviTete`, l. 22-84), monté par `components/bs/analyse-onglets.tsx` l. 50 | Reprise de `ObjectifDuMois`. Flèches de mois via `usePeriodStore.step`, bouton « Ce mois-ci ». `vise` (l. 39) : `objectiveCa` en premier (« réalisés »), sinon `objective` (« te restent » ou « manquent »), sinon rien. Même ligne du bas que le Clos. Le lien va à `/argent?objectif=1#objectifs`. **Il n'y a pas de « {n} sur {total} objectifs tenus ».** Le bouton « mois suivant » est désactivé sur le mois en cours : on ne peut donc pas atteindre un mois futur, alors que `peutFixer` (l. 42) le prévoit. |
| `BilanClos` et `Objectifs` | `components/da/bilan-mois.tsx` : `BilanClos` l. 26 ; `Objectifs` l. 216-246 (id `objectifs`) | `Objectifs` est une carte « Tes objectifs du mois » avec « Ils valent pour chaque mois, jusqu'à ce que tu les changes. Laisse vide si tu n'en as pas. », deux champs (« Le chiffre d'affaires visé » et « Ce qu'il doit te rester ») qui écrivent directement dans le réglage (`montantEnTexte` et `montantOuZero`), et le lien « Des idées pour gagner plus ». Elle est rendue deux fois (l. 36 quand il n'y a rien, l. 214 sinon) au bas du bilan, et elle ne regarde pas le mois actif. |
| Carte d'Accueil « Ton objectif du mois » | `components/bs/accueil-quatre.tsx`, `Rentabilite` l. 147-186, posée par `Recaps` l. 81-91, avec `Carte` l. 94 | Vert (`vert={ouverte}`). Elle ne montre que le net (`monthBreakdown(...).net`) et `objective`. Liens « Te fixer un objectif » ou « Voir ta rentabilité ». **Elle n'utilise pas `objectiveCa`**, au contraire du Suivi : les deux écrans parlent de deux objectifs différents. |
| Écran Mon bilan | `app/(app)/argent/page.tsx` : `objective` l. 127-128, 172-173 (barres), 211-235 (champ « Ce que tu veux qu'il te reste par mois », « Changer l'objectif »), `?objectif=1` l. 66-72, `BilanClos` l. 115, `phrasePistes` l. 504 | Ancienne vue `Mois` et nouvelle (`QUATRE_PARTIES`). |
| Autres lecteurs de `objective` | `app/(app)/pilotage/page.tsx` l. 61-199, `components/bs/compteur.tsx` (`useMois`) | Net uniquement. |
| `components/bs/goal-card.tsx` | 37 lignes | N'est plus une carte : il ne contient que `plannedRest` et `prevuSur` (le « prévu » calculé pareil partout). |
| Audit | `lib/audit/grille` (`v-objectif`), `tests/unit/audit/grille.test.ts` l. 101-103 | Un chiffre d'affaires visé vaut 2 points, seulement un net vaut 1. |

### 2.2 Ce qu'il y a dans le modèle de données

`lib/domain/types.ts` ne contient aucun champ « objectif ». À réutiliser :
- `Prestation` l. 349 : `id`, `label`, `price`, `hasFormat?`, `active`, forfaits (`forfaitMois`, `forfaitAnnee`).
- `Participant` l. 449 : `personId`, `present?`, `forfait?`, `unitPrice?`.
- `Seance` l. 465 : `status: "planned" | "done" | "cancelled"` (l. 445), `prestationId`, `participants`, `horseIds`, `date` (`AAAA-MM-JJ`), `format?`, `chargeAbsent?`, `rev`.
- `TeamTask` l. 498, `TaskList` l. 491 (`isDone?`).
- `StableData` l. 690 : toutes les listes facultatives, dont `tasks?`, `taskLists?`, `seances?`, `prestations?`.

`stores/data-store.ts` :
- `DataState` l. 65, `VERSION_DONNEES = 6` l. 320, `migrerDonnees` l. 326.
- Il n'y a **pas** de `partialize` : tout l'état est persisté. Un champ `objectifs` ajouté à `StableData` est donc enregistré et synchronisé sans autre travail, mais il doit être remis à zéro dans `startEmpty` (l. 1435).
- Actions sur les séances : `validateSeance` l. 1213 (met `present` à `presence[personId] ?? true`, appelle `marquerForfaits`, crée les recettes), `unvalidateSeance` l. 1232 (retour à `planned`, `present` effacé), `cancelSeance` l. 1240 (statut `cancelled`, recettes retirées).
- `removePrestation` l. 1129 : si la prestation a des séances, elle passe `active:false` (renvoie `"en_pause"`), sinon elle est supprimée (renvoie `"supprimee"`).
- Tâches : `addTask` l. 1284, `updateTask` l. 1291, `moveTask` l. 1293, `deleteTask` l. 1333.

### 2.3 Ce qui manque, par fonction

**I-010 (carte « 1 sur 6 objectifs tenus »)** : rien ne compte des objectifs « tenus ». Il manque :
1. Une liste d'objectifs (ventes et tâches) par mois.
2. Une fonction pure `objectifFait` et un compte `tenus` / `autres`.
3. Le branchement dans les deux cartes : `SuiviTete` (pour les trois lignes du bas) et `Rentabilite` (`accueil-quatre.tsx`). Pour que les deux écrans disent la même chose, la carte de l'Accueil doit aussi lire `objectiveCa`. C'est une décision à prendre : le Clos affiche le chiffre d'affaires en premier ; l'Accueil de Be Stable affiche le net.

**I-078 (ventes par prestation)** : rien. Il manque :
1. Le type (voir 2.4).
2. `ventesDuMois(data, mois, prestationId)`, qui donne `{done, planned}`.
3. Les actions d'ajout, de modification de la cible, de suppression.
4. L'écran (ligne de vente avec barre, plus et moins, texte « encore N · M déjà prévues dans le planning »).

**I-079 (tâches importantes)** : rien. Il manque le type ou le drapeau (voir 3), la case à cocher, le compteur « 1 sur 3 », et le formulaire.

### 2.4 Où brancher chaque morceau

**Types (`lib/domain/types.ts`)** :
```ts
export type ObjectifKind = "vente" | "tache";
export interface Objectif {
  id: string;
  mois: string;              // AAAA-MM
  kind: ObjectifKind;
  prestationId?: string;     // vente
  cible?: number;            // vente
  title?: string;            // tache
  doneAt?: string;           // tache (ISO)
  sort: number;
  createdBy?: string;
}
```
et `objectifs?: Objectif[]` dans `StableData` (avant `reponsesAudit?`). Le chiffre d'affaires du mois reste dans `objectiveCa` (réglage unique), il n'entre pas dans cette liste. `sort` est nécessaire parce que `fusion.ts` conserve l'ordre du serveur, pas un tri.

**Domaine pur (nouveau `lib/domain/objectifs.ts`, testé dans `tests/unit/domain/`)** :
- `ventesDuMois(data, mois, prestationId)`.
- `objectifFait(o, data)`.
- `objectifsDuMois(data, mois)` et `tenus(...)`.
- Des réducteurs purs : `ajouterVente`, `ajouterTache`, `changerCible`, `cocher`, `retirer`, `recopier(from, to)`.
- Les chiffres déjà prêts : `monthBreakdown(data, period).revenue` pour le « réalisé » (c'est ce que fait `SuiviTete`, l. 38) et `plannedRest` pour le « prévu ».

**Magasin** : `stores/data-store.ts`. Dans `DataState` (l. 65-), ajouter les actions (le style existant : `set((s) => ({ objectifs: ... }))`, comme `addTask` l. 1284). `startEmpty` (l. 1435) : `objectifs: []`. `resetToDemo` : voir 4 sur la démo. Attention au poids (voir 5).

**Validation du fichier (`lib/domain/valider.ts`)** : ajouter `"objectifs"` à `LISTES` (l. 20), un nom dans `NOMS` (l. 28-53, par exemple « les objectifs du mois ») et un `case "objectifs"` dans `ligneLisible` (l. 71-103 : `typeof x.mois === "string"` et `kind` dans `["vente","tache"]`).

**Version des données** : `VERSION_DONNEES` passe de 6 à 7 (`stores/data-store.ts` l. 320, plus un commentaire dans `migrerDonnees`), pour qu'un appareil resté sur l'ancienne app n'écrive pas par-dessus et ne perde pas les objectifs (même raison que le commentaire de la version 6). Conséquences à traiter :
- `lib/import/clos/convertir.ts` l. 60-61 : `VERSION_DONNEES_IMPORT`. L'essai `clos-convertir.test.ts` l. 271 l'oblige à rester égal.
- `tests/unit/account/sauvegarde-version.test.ts`, `clos-outil.test.ts`.
- `lib/account/fusion.ts` l. 58-59 : si les deux copies ont des versions différentes (un appareil à 6, un à 7), `fusionner3` rend `null` et on retombe sur « la plus récente gagne » sans fusion fine. Cet effet est connu et accepté pour la version 6 ; à annoncer.

**Écrans** :

1. **Suivi, ajout dans `BilanClos`** (`components/da/bilan-mois.tsx`) : remplacer le corps de `Objectifs()` (l. 216-246) ou ajouter, à la suite, les deux sections « Ventes, par prestation » et « Tâches importantes du mois ». Elles doivent lire le mois actif de `usePeriodStore.active` (le bilan est déjà sur ce mois), pas le mois en cours. Le Suivi a déjà les flèches de mois dans `SuiviTete`. Ce serait la bonne maison : le bloc `#objectifs` existe déjà et `SuiviTete` y renvoie (`/argent?objectif=1#objectifs`).
2. **Tête du Suivi (`suivi-tete.tsx`)** : ajouter la ligne « {tenus} sur {autres} objectif(s) tenu(s) » dans `.da-ob-bas`, avec le même gabarit que le Clos (cible présente ou non). Reprendre la logique de pourcentage de `TeteVerte.tsx` l. 86-90.
3. **Carte de l'Accueil** : `Rentabilite` dans `components/bs/accueil-quatre.tsx` l. 147-186.
4. **Feuille « Nouvel objectif »** : composant nouveau (par exemple `components/bs/feuille-objectif.tsx`), construit sur `FeuilleBas` (`components/bs/feuille-bas.tsx`, props `titre`, `onClose`, `premier?`, `children`). Modèle de formulaire dans une feuille : `components/bs/fiche-ses-pensions.tsx` l. 198-269 (`<div className="pad sc-form">`, `<label className="field">`, `<select className="input">`, boutons `.btn line` et `.btn` dans `.cl-acts`).
   - Choix « Ventes » ou « Tâche importante » : `Seg` (`components/carnet/ui.tsx` l. 322, signature `Seg<T>({value, onChange, options: [T, ReactNode][], label})`).
   - Prestation : `<select className="input">` sur `data.prestations.filter(p => p.active)` privé de celles qui ont déjà une vente ce mois-là.
   - Cible « par mois » : `Stepper` (`ui.tsx` l. 364, `min`, `max`, aria « Moins » et « Plus ») ou `MoneyField` (`components/bs/seance-form.tsx` l. 327, pour un montant, avec `lireMontant`, `saisieMontant` de `lib/utils/montant.ts`). Pour un entier : `Stepper`, à passer à `min={1}` et `max` large (le défaut est 99, or les ventes du Clos montent à 60 ou plus par prestation).
   - Montants affichés : `eur` (arrondi à l'euro) pour les totaux, `eurc` (au centime) pour un montant saisi (`ui.tsx` l. 26 et 37).
   - Champ « La tâche » : `<input className="input">`.
5. **Ligne de vente** : à écrire (le Clos a `VenteRow`), avec `Stepper` en petit pour plus et moins, une barre (classes de barre existantes : `.bar`, `.q5-jauge`, ou nouvelles dans `app/da.css`), et `Check` (`ui.tsx` l. 272) pour la case des tâches (props `on`, `onClick`, `label`).
6. **Styles** : `app/da.css`, qui contient déjà `.da-ob*` (l. 399-410) et `.bm-*`. Ne pas importer `globals.css` du Clos.

**Textes à reprendre mot pour mot** : voir 1.4 et 1.6.

---

## 3. Les tâches : drapeau sur une tâche existante, ou nouveau type

### Option A : drapeau sur `TeamTask`
Ajouter par exemple `mois?: string` (AAAA-MM, présent = « importante du mois »). Une tâche est faite quand elle est dans la colonne `isDone` (`dayItems` l. 231 de `seances.ts`, `equipe/page.tsx` l. 111).

- **Cocher** : `moveTask(id, listeFaite)` (l. 1293). Effet de bord existant : si la carte a un `cost`, elle crée une dépense commune (`sharedExpenses`). Pour « décocher » on déplace vers une colonne ouverte. Avec un `cost`, la dépense s'efface (l. 1322-1325). Il faut choisir la colonne de retour.
- **Tableau d'équipe (`/equipe`)** : elles apparaissent déjà, avec leurs étiquettes. Un badge « importante » serait à ajouter pour les repérer.
- **Planning** : une tâche avec `due` apparaît sur son jour (`dayItems`, `seances.ts` l. 227-240). Sans `due`, elle n'apparaît pas au Planning. `mois` n'est pas une date : il ne crée pas de rendez-vous, donc rien ne change.
- **Accueil** : la carte « Aujourd'hui » (`RendezVous`, `accueil-quatre.tsx` l. 112-145) montre les tâches dont `due` est aujourd'hui. Une tâche importante sans `due` n'y est pas. Si le gérant lui met une date, elle s'y montre comme toute tâche.
- **Avantages** : une seule chose à tenir, la coche est faite partout, les assignations (`forWho`), étiquettes, checklist, coût existent déjà. Moins de code, pas de nouvelle liste à fusionner. `valider.ts` accepte déjà `tasks`.
- **Inconvénients** : le « fait » dépend des colonnes que le gérant peut renommer ou supprimer (`TaskList.isDone`). Sans colonne `isDone`, on ne peut pas cocher. Le Clos copie les ventes et le chiffre d'un mois à l'autre mais pas les tâches : pour les tâches, rien à recopier. Un mois d'une tâche déjà faite et rouverte fausse le « 1 sur 3 ». Les tâches de l'équipe sont « privées » du Clos dans le cerveau personnel : ici elles sont partagées, ce qui est bien. Ajouter `mois` à `TeamTask` touche `lib/domain/ajouter.ts`, `task-form.tsx` et `noter-sheet`, qui créent les tâches (à vérifier : un formulaire existant ne pose pas ce champ, donc l'ajout se fait depuis l'écran d'objectifs).
- **Fusion** : une coche faite par deux membres en même temps est sans effet, `listId` reçoit la même valeur. Si l'un coche et l'autre déplace ailleurs, le plus récent gagne sur ce champ.
- **Import** : `clos_objectifs` kind `tache` devient un `TeamTask` (`id: clos-objectifs-<id>`, `title`, `mois`, `listId` = colonne `isDone` si `done_at`, sinon première colonne ouverte). Voir `convertir.ts` l. 853-895 pour le modèle.

### Option B : nouveau type `Objectif` de kind `tache`
- Il vit seulement dans l'écran des objectifs. Ni tableau d'équipe, ni Planning, ni Accueil « Aujourd'hui ».
- `doneAt` porte la coche, comme le Clos (`done_at`). Pas de colonne à suivre, aucun effet de coût.
- **Fusion** : un élément de plus dans la liste `objectifs`, fusionné par `id` (`fusion.ts` l. 18-30). Cocher des deux côtés donne deux horodatages différents : le plus récent gagne, résultat identique.
- **Inconvénient** : double saisie si la tâche existe déjà dans le tableau. Le geste « + objectifs du mois » du Clos (I-080, ordre 3) devra créer un objectif à partir d'un geste de l'audit, par titre (comme `GesteCarte` l. 365 : détection par titre).
- **Import** : correspondance 1 pour 1 avec `done_at`, sans passer par les colonnes.

### Recommandation à discuter
Le Clos distingue clairement les deux mondes : tâches d'équipe (colonnes, coûts, personnes) et objectifs (liste courte du mois à cocher). Pour rester fidèle à la reprise (« 1 sur 3 », « Commander le foin pour l'hiver… ») et ne pas toucher aux coûts ni au Planning, l'option B est la plus simple et la plus sûre, au prix d'un doublon possible. L'option A est meilleure si Samuel veut qu'une tâche importante soit aussi assignable et datée.

---

## 4. L'import (`lib/import/clos/convertir.ts`)

Aujourd'hui (l. 946-955) : pour chaque ligne de `clos_objectifs`, seule une ligne `kind === "ca"` du mois en cours avec une cible supérieure à 0 est reprise, dans `settings.objectiveCa` (arrondi à l'euro, une seule fois). Tout le reste va dans `sansPlace` (`{table: "clos_objectifs", nombre}`, l. 955). Les identifiants de démo (`o-<n>`, `DEMO` l. 52) sont écartés avant par `lignes()`. L'essai `tests/unit/import/clos-convertir.test.ts` l. 176-177 et 234-245 le fige.

### Correspondance champ par champ (si la liste `objectifs` existe)

| Clos (`clos_objectifs`) | Be Stable (`Objectif`) | Remarques |
|---|---|---|
| `id` | `id: clos-objectifs-<id>` | À ajouter dans l'objet `ID` (l. 235-248). Déterministe, donc le même d'un import à l'autre. |
| `mois` | `mois` | Texte `AAAA-MM` repris tel quel (`texte(o.mois)`). Rejeter ce qui n'a pas la forme `^\d{4}-\d{2}$` (à compter dans `laisses`). |
| `kind` `vente` | `kind: "vente"` | |
| `kind` `tache` | `kind: "tache"` (option B) ou `TeamTask` (option A) | |
| `kind` `ca` | `settings.objectiveCa` pour le mois en cours (déjà fait) | Les mois passés ou futurs n'ont pas de place : l'historique du chiffre visé est perdu, comme dit dans `docs/superpowers/specs/2026-11-28-correspondance-clos.md` l. 105-107. À garder en `sansPlace`, ou en `remarques`, ou de prévoir `kind: "ca"` dans la liste pour l'historique. |
| `prestation_id` | `prestationId` = `prestaDe.get(prestation_id)` (l. 326, 357-359) | Si la prestation du Clos n'a pas été reprise (sans libellé, écartée), le laisser dans `laisses` avec la raison « prestation non reprise ». Ne pas inventer de prestation. |
| `cible` (numeric) | `cible` | `nombre()` (l. 78), arrondi à l'entier (la cible d'une vente est un entier). Une cible inférieure ou égale à 0 : laissée de côté. |
| `title` | `title` | `texte()`. Sans titre : laissée de côté (`c.laisser("clos_objectifs", "tâche sans titre", id)`). |
| `done_at` (timestamptz) | `doneAt` | Un horodatage UTC. À garder tel quel (ISO) ou convertir avec `heureDeParis` (l. 112) si les autres dates de l'import sont à l'heure de Paris. |
| `sort` | `sort` | `nombre(sort) ?? 0`. |
| `created_by` | `createdBy` | `texte()`. |
| `created_at` | (aucun) | Pas de place. |

**Doublons** : si deux lignes `vente` portent le même mois et la même prestation (possible côté Clos sans contrainte connue), n'en garder qu'une (la plus grande cible, ou la première) et compter l'autre dans `laisses` avec la raison « doublon ».

**Autres changements nécessaires** :
- `ecurieNeuve()` (l. 182-210) : ajouter `objectifs: []`. L'essai de non-dérive compare avec `startEmpty` du magasin.
- Le tableau `data` (l. 899-920) : ajouter `objectifs`.
- Le rapport : `c.compter("objectifs", n)`. `sansPlace` ne garde plus que les `ca` des mois autres que le courant.
- `VERSION_DONNEES_IMPORT` passe à 7.
- Tests à mettre à jour : `tests/unit/import/clos-jeu.ts` l. 112 (une vente existe déjà, « equitation », mois `2026-11`, cible 60), `clos-convertir.test.ts` l. 176-177 et 234-245 (le décompte de `sansPlace`).
- `docs/superpowers/specs/2026-11-28-correspondance-clos.md` l. 105-113 et `docs/superpowers/specs/2026-11-28-inventaire-reprise.md` l. 75, 188-189 (états « absente » à passer à « faite »).

---

## 5. Le poids du paquet de l'Accueil (230 Ko, mesuré 221,1 Ko)

Mesure : `scripts/poids-accueil.mjs` additionne le gzip de tous les `<script src>` de `out/accueil/index.html`, hors `noModule`. Le plafond est vérifié dans le job `vps` de `.github/workflows/pages.yml` (`node scripts/poids-accueil.mjs 230 out`). La marge actuelle est donc d'environ 8,9 Ko.

Ce que j'ai constaté :
- `app/(app)/accueil/page.tsx` l. 14-15 charge `AccueilQuatre` (donc `components/bs/accueil-quatre.tsx`, qui porte la carte « Ton objectif du mois ») par `dynamic(() => import(...), { ssr: false })`. Par construction, ce morceau est donc un chunk à la demande et ne figure pas dans la liste des `<script>` du HTML. La phrase « la carte de l'Accueil y est forcément » est à vérifier par une mesure : je ne peux pas la confirmer par lecture. Elle est vraie si le bundler regroupe ce chunk avec le reste, ou si les modules qu'il importe sont déjà dans les chunks partagés.
- Le job `vps` de production ne pose pas `NEXT_PUBLIC_QUATRE` (seul `.github/workflows/preprod.yml` l. 50 le pose). Le plafond est donc mesuré sur la production sans `AccueilQuatre` actif. La mesure « 221,1 Ko » du registre (`docs/superpowers/plans/2026-11-28-reprise-clos-plan-3-registre.md` l. 70) vient d'une construction dans un arbre de travail à part (`plan-3.md` l. 23). Il faut la refaire de la même façon après chaque changement.
- `out/` dans le dépôt est ancien (31 octobre, `out/accueil` sans `q5-carte`). Il donne 222,1 Ko avec `node scripts/poids-accueil.mjs 230 out`. Ce n'est pas la référence.

Ce qui est sûrement dans le paquet (vérifié par recherche dans `out/_next/static/chunks`) : le chunk `7330-…js` (20,3 Ko gzip) contient `stores/data-store.ts` (`addPrestation`, `removePrestation`, `moveTask`, `be-stable-data`) et `stores/settings-store.ts`. Tout ce que `data-store.ts` importe y entre aussi. Conséquence pour chaque fichier :

| Fichier | Dans le paquet ? | Pourquoi |
|---|---|---|
| `stores/data-store.ts` (nouvelles actions, `startEmpty`, `VERSION_DONNEES`) | **Oui** | Importé par le garde de client (`components/ui/client-gate.tsx` l. 4) et la coque. Chaque action ajoutée pèse. |
| `lib/domain/valider.ts` (`LISTES`, `NOMS`, `ligneLisible`) | **Oui** | Importé par `data-store.ts` (`nettoyer`, `vide`). Quelques dizaines d'octets. |
| `lib/domain/types.ts` | Non | Types seulement, effacés. |
| `stores/settings-store.ts` | **Oui** | Importé partout. Aucun changement nécessaire si `objectiveCa` reste. |
| `lib/data/demo-data.ts` | **Oui** (importé par `data-store.ts`) | Ajouter des objectifs d'exemple y pèse. |
| `lib/domain/seances.ts` (`dayItems`, `seanceAmount`) | **Oui** (importé par `data-store.ts`) | Ne pas y ajouter `ventesDuMois`. |
| `lib/domain/objectifs.ts` (nouveau) | Seulement si `data-store.ts` ou un module déjà dans le paquet l'importe | À importer depuis les composants des écrans (chargés à la demande), pas depuis le magasin. |
| `components/bs/accueil-quatre.tsx` (carte) | Probablement non (chunk dynamique), à mesurer | Voir plus haut. |
| `components/da/suivi-tete.tsx`, `bilan-mois.tsx`, `analyse-onglets.tsx` | Non, ce sont des pages (Suivi) | Chargées avec la page `/argent`. |
| `lib/import/clos/convertir.ts` | Non | Le fichier le dit lui-même (« Rien de l'app n'importe ce module », l. 65-66). |
| `components/bs/feuille-bas.tsx`, la nouvelle feuille d'objectif | Non si importée par écran | |
| `app/da.css` | Hors du compte (CSS) | Seul le JavaScript compte. |

Recommandation pour tenir les 8,9 Ko : mettre toute la logique dans `lib/domain/objectifs.ts` (réducteurs purs), et laisser aux composants le soin d'appeler `useDataStore.setState((s) => ({ objectifs: ajouter(s.objectifs ?? [], …) }))`. Ainsi le magasin du paquet de l'Accueil ne grossit que du champ (gratuit : un champ de type) et de `startEmpty`. Sinon, une action par geste dans le magasin pèse environ 0,3 à 0,6 Ko gzip chacune (estimation, à mesurer) : cinq actions représentent plusieurs Ko sur 8,9. Ne pas ajouter d'objectifs à `demo-data.ts` sans mesurer.

---

## 6. Les pièges

**Mois en cours contre mois passés**
- Le Clos accepte de poser des objectifs dans n'importe quel mois, y compris passé (la phrase du Clos est « mois passé » et « mois à venir »). Les chiffres d'un mois passé sont recalculés à chaque affichage depuis les séances : ils se corrigent si une séance est modifiée après coup.
- `SuiviTete` de Be Stable ne laisse pas aller au futur (l. 55) ; il faut décider si on y ajoute des objectifs d'avance.
- `objectiveCa` est unique pour tous les mois : changer le chiffre d'affaires visé change aussi les mois passés. Le Clos garde un chiffre par mois. Si Samuel veut cette fidélité, il faut un `kind: "ca"` dans la liste, avec repli sur `objectiveCa`.
- La phrase « Encore N jours ce mois-ci » n'a de sens que sur le mois courant (le Clos teste `mois === ceMois`).
- « Recopier » : proposé seulement quand le mois est vide ; à faire sur le mois d'avant (le Clos compte `prevCount` hors tâches).

**Prestation supprimée ou archivée**
- Be Stable : `removePrestation` (l. 1129) archive (`active:false`) si des séances existent, sinon supprime. Le Clos ne propose que les `active` pour un nouvel objectif, mais garde l'objectif existant d'une prestation désactivée avec son libellé.
- Une prestation supprimée : le Clos affiche « Prestation retirée » et la ligne reste (et compte dans « atteints »). Pour Be Stable, à décider : soit `removePrestation` retire aussi ses ventes (cascade, dans le magasin, donc poids), soit l'écran affiche « Prestation retirée » comme le Clos, soit on filtre à la lecture.
- Un objectif de vente dont la prestation n'existe plus ne devrait pas compter comme « tenu » ni gonfler le dénominateur sans que ce soit dit.

**Séance validée puis annulée**
- Rien n'est stocké : `done` est recalculé à partir du statut. Passer `done` à `planned` (`unvalidateSeance` l. 1232) fait revenir la séance dans « déjà prévues ». Passer à `cancelled` (`cancelSeance`, l. 1240) la retire des deux compteurs : Be Stable a un statut que le Clos n'a pas, et `ventesDuMois` doit l'exclure.
- Une vente « atteinte » peut donc redevenir non atteinte. Une tâche cochée, elle, reste cochée (valeur stockée).
- Séances sans participant ni cheval (`isEmptySeance`, `seances.ts` l. 45) : à compter 0 (un créneau ouvert), sinon une vente fantôme.

**Séance collective : un participant ou plusieurs ?**
- Le Clos compte un par client inscrit (`c.clients.length`), sans regarder la présence.
- Be Stable a `Participant.present` : à la validation, `present` vaut `true` par défaut ; un absent est `false`. Règle proposée pour « réalisé » : participants avec `present !== false`, séance `done`. Pour « prévues » : participants de séances `planned`. La même règle que `payingCount` (`seances.ts` l. 48-54) sauf pour les forfaits (voir plus bas).
- Une séance de « travail du cheval » n'a pas de participant mais des `horseIds` : `payingCount` renvoie `horseIds.length`. Il faut décider si ces séances comptent par cheval (c'est ce qui rapporte) ou 1 par séance.
- Une prestation `hasFormat` (cours d'équitation) garde le même `prestationId` pour particulier et collectif : les deux comptent dans le même objectif, comme au Clos.

**Forfaits**
- Dans Be Stable, un cavalier au forfait (`Participant.forfait`, posé à la validation par `marquerForfaits`) ne paie pas la séance en plus (`payingCount` l. 49-52). Si on reprend `payingCount` tel quel pour les ventes, les séances au forfait ne comptent plus : l'objectif « 60 cours par mois » serait sous-compté. Il faut trancher : compter les séances effectivement données (forfait compris), ce qui est la lecture du Clos (« tant de séances par mois »), et ne pas utiliser `payingCount`.
- Pour le chiffre d'affaires, `monthBreakdown(...).revenue` inclut déjà les échéances de forfait (`ensureForfaits`), alors que le « réalisé » du Clos ne comptait que les séances validées et les pensions. Les deux nombres ne sont donc pas strictement égaux.

**Équipe : deux membres qui cochent en même temps (la fusion de la copie en ligne)**
- Règle de `lib/account/fusion.ts` : les listes d'éléments portant un `id` se fusionnent élément par élément (l. 18-30) ; un champ changé d'un seul côté passe ; changé des deux côtés, le plus récent gagne (`localGagne`) ; retiré d'un côté et modifié de l'autre, **la modification reste** (l. 36-38).
- Conséquences pour les objectifs :
  1. Deux coches : même valeur, aucun conflit. Une coche d'un côté et une décoche de l'autre : le plus récent gagne.
  2. Deux « + » sur la même cible : la cible est un champ, donc un incrément se perd (même défaut que le Clos).
  3. Deux ajouts de la même prestation le même mois par deux appareils : deux `id` différents, donc deux lignes. Il faut dédoublonner à la lecture (garder la première par `sort` puis `id`) ou à l'écriture.
  4. L'un supprime un objectif pendant que l'autre change sa cible : l'objectif revient (la modification reste).
  5. Une version de données différente d'un côté : pas de fusion fine (l. 58-59). Garder cela en tête pour la montée en version 7.
- La liste `objectifs` n'a rien à ajouter à `departager.ts` (seules les factures ont une règle spéciale, l. 25-38).
- Le Clos, lui, écrit en base sans contrôle ; ses deux membres peuvent donc se marcher dessus pareil.

**Fuseau horaire du mois**
- Le Clos calcule le mois en cours avec l'heure locale de l'appareil (`isoDay`, `monthKey`) et les dates de séance sont des textes `AAAA-MM-JJ` : pas de glissement.
- Be Stable : `localToday()` (`lib/utils/local-date.ts`) et `currentPeriod()` (`lib/utils/period.ts` l. 4) utilisent aussi l'heure locale de l'appareil. Un téléphone réglé sur un autre fuseau voit « ce mois-ci » changer à un autre moment. Les `Seance.date` sont des jours locaux textuels : le comptage par `startsWith(mois)` est sûr.
- L'import, lui, fige l'heure de Paris (`heureDeParis`, `convertir.ts` l. 109-124). `done_at` d'une tâche importée est un instant UTC ; ce que l'on affiche n'en dépend pas (seul l'état coché compte).
- Ne jamais utiliser `toISOString().slice(0, 7)` pour le mois (c'est le piège UTC du dernier jour du mois).

**Autres**
- La carte d'Accueil de Be Stable (`Rentabilite`) lit le net, celle du Suivi lit d'abord le chiffre d'affaires : à unifier avant d'ajouter « tenus ».
- Le Clos affiche 0 % si la cible de ventes est absente (`pct`), et plafonne à 100 % ; une cible à 0 n'existe pas (refusée par `setCible`).
- `startEmpty` et « Tout effacer » (`lib/account/effacement.ts` à vérifier) doivent vider `objectifs`.
- Les essais à écrire : `tests/unit/domain/objectifs.test.ts` (compte par présence, annulée, forfait, séance vide, mois, prestation retirée), essais de `valider`, de l'import, et de `sauvegarde-version`.

---

## Fichiers clés

Clos :
- `/Users/samkdkm/Dreadsprint-v2/components/ObjectifsLayer.tsx`
- `/Users/samkdkm/Dreadsprint-v2/components/TeteVerte.tsx`
- `/Users/samkdkm/Dreadsprint-v2/components/HomeLayer.tsx`
- `/Users/samkdkm/Dreadsprint-v2/components/SuiviLayer.tsx`
- `/Users/samkdkm/Dreadsprint-v2/components/Demarrage.tsx`
- `/Users/samkdkm/Dreadsprint-v2/components/BilanLayer.tsx`
- `/Users/samkdkm/Dreadsprint-v2/lib/clos.ts`
- `/Users/samkdkm/Dreadsprint-v2/lib/ticket.ts`
- `/Users/samkdkm/Dreadsprint-v2/lib/demo.ts`
- `/Users/samkdkm/Dreadsprint-v2/lib/nav.ts`
- `/Users/samkdkm/Dreadsprint-v2/app/globals.css`
- `/Users/samkdkm/Dreadsprint-v2/app/presence.css`

Be Stable :
- `/Users/samkdkm/stable-preprod/components/da/suivi-tete.tsx`
- `/Users/samkdkm/stable-preprod/components/da/bilan-mois.tsx`
- `/Users/samkdkm/stable-preprod/components/bs/accueil-quatre.tsx`
- `/Users/samkdkm/stable-preprod/components/bs/goal-card.tsx`
- `/Users/samkdkm/stable-preprod/components/bs/feuille-bas.tsx`
- `/Users/samkdkm/stable-preprod/components/bs/fiche-ses-pensions.tsx`
- `/Users/samkdkm/stable-preprod/components/bs/seance-form.tsx`
- `/Users/samkdkm/stable-preprod/components/carnet/ui.tsx`
- `/Users/samkdkm/stable-preprod/app/(app)/argent/page.tsx`
- `/Users/samkdkm/stable-preprod/app/(app)/accueil/page.tsx`
- `/Users/samkdkm/stable-preprod/lib/domain/types.ts`
- `/Users/samkdkm/stable-preprod/lib/domain/seances.ts`
- `/Users/samkdkm/stable-preprod/lib/domain/forfaits.ts`
- `/Users/samkdkm/stable-preprod/lib/domain/valider.ts`
- `/Users/samkdkm/stable-preprod/lib/domain/objectif.ts`
- `/Users/samkdkm/stable-preprod/lib/account/fusion.ts`
- `/Users/samkdkm/stable-preprod/lib/account/departager.ts`
- `/Users/samkdkm/stable-preprod/lib/import/clos/convertir.ts`
- `/Users/samkdkm/stable-preprod/lib/import/clos/types.ts`
- `/Users/samkdkm/stable-preprod/stores/data-store.ts`
- `/Users/samkdkm/stable-preprod/stores/settings-store.ts`
- `/Users/samkdkm/stable-preprod/scripts/poids-accueil.mjs`
- `/Users/samkdkm/stable-preprod/.github/workflows/pages.yml`
- `/Users/samkdkm/stable-preprod/.github/workflows/preprod.yml`
- `/Users/samkdkm/stable-preprod/docs/superpowers/specs/2026-11-28-inventaire-reprise.md` (I-010 l. 75, I-077 à I-080 l. 187-190)
- `/Users/samkdkm/stable-preprod/docs/superpowers/specs/2026-11-28-correspondance-clos.md` (l. 105-113)
- `/Users/samkdkm/stable-preprod/tests/unit/import/clos-jeu.ts` (l. 112)
- `/Users/samkdkm/stable-preprod/tests/unit/import/clos-convertir.test.ts` (l. 176-177, 234-245, 271-272)
