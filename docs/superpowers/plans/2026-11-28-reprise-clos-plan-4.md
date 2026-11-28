---
titre: "Plan 4 de la reprise du Clos : les objectifs du mois"
created: 2026-11-28
modified: 2026-11-28
tags:
  - sujet/bestable
---

# Plan 4 de la reprise du Clos : les objectifs du mois

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reprendre les objectifs du mois du Clos (inventaire I-010, I-078, I-079) : un chiffre d'affaires visé par mois, des objectifs de ventes par prestation qui avancent à chaque séance validée, des tâches importantes du mois à cocher, et « {n} sur {total} objectifs tenus » sur les cartes du Suivi et de l'Accueil, qui parlent toutes deux du chiffre d'affaires.

**Architecture:** Une liste `objectifs` dans `StableData` (kinds `ca`, `vente`, `tache`), avec toute la logique dans des fonctions pures (`lib/domain/objectifs.ts`) appelées par les écrans, pour ne pas alourdir le magasin chargé par l'Accueil. L'écran des objectifs remplace la carte « Tes objectifs du mois » du Suivi ; les deux cartes de tête lisent les mêmes fonctions. L'import du Clos reprend enfin `clos_objectifs`.

**Tech Stack:** Next.js 16 / React 19, TypeScript, zustand, vitest (+ jsdom).

**Spec:** `docs/superpowers/specs/2026-11-28-reprise-clos-design.md` ; la lecture détaillée (Clos et app.bestable.fr, textes exacts, pièges) : `docs/superpowers/specs/2026-11-28-objectifs-clos.md` (fait foi pour les textes et gestes du Clos).

## Décisions de Samuel (28 novembre 2026)

1. Les tâches importantes du mois sont une **liste à part**, dans les objectifs (comme au Clos) : ni tableau d'équipe, ni Planning, ni coûts.
2. **Un objectif de chiffre d'affaires par mois** (comme au Clos). Le réglage actuel `objectiveCa` sert de départ : un mois sans chiffre posé reprend ce réglage ; poser ou changer le chiffre d'un mois n'écrit que ce mois.
3. **Les cartes de l'Accueil et du Suivi parlent du chiffre d'affaires** (« 2 530 € réalisés sur 3 500 », « 1 sur 6 objectifs tenus »). Le net (`objective`) reste dans Mon bilan.

## Global Constraints

- Poids de l'Accueil : 230 Ko au plus (`node scripts/poids-accueil.mjs 230 out`, construction de production dans un arbre de travail à part : `git worktree add <scratchpad>/poids HEAD`, `cp -cR /Users/samkdkm/stable/node_modules ./node_modules`, `DEPLOY_TARGET=pages PAGES_BASE="" NEXT_PUBLIC_BASE_PATH="" npm run build`). Mesuré 221,1 Ko. `stores/data-store.ts`, `lib/domain/valider.ts`, `lib/domain/seances.ts`, `lib/data/demo-data.ts` sont dans ce paquet : on n'y ajoute que le strict nécessaire (champ, `startEmpty`, validation) ; aucune action par geste dans le magasin.
- `VERSION_DONNEES` passe de 6 à 7 (un appareil resté sur l'ancienne app ne doit pas écraser les objectifs) ; `VERSION_DONNEES_IMPORT` suit.
- Le mois est un texte `AAAA-MM` en heure locale de l'appareil (`currentPeriod`, `localToday`) ; jamais `toISOString().slice(0, 7)`.
- Mise en page : DA du Clos (cartes `cl-blk` ou `da-*`, carte verte de tête), champs, listes de choix, boutons et feuilles d'app.bestable.fr (`FeuilleBas`, `Seg`, `Stepper`, `Check`, `field`, `input`, `btn`) ; rien ne touche `.field`, `input`, `select`, `textarea`.
- Textes repris du Clos quand ils existent (annexe, sections 1.4 et 1.6) ; français, tutoiement, jamais de tiret cadratin ; pas de genre deviné d'après un prénom.
- Essais à l'écran sur la préversion locale (`da-quatre-demo`, port 3221), jamais sur de vraies données.

## Review Focus

1. Une séance validée puis annulée (`cancelled`) ou dévalidée : elle sort du « réalisé » ; une séance annulée ne compte nulle part (tâche 1).
2. Une séance collective de 5 cavaliers dont un absent compte 4 ventes réalisées ; un cavalier au forfait compte (c'est une séance donnée) ; une séance de travail du cheval sans cavalier compte un par cheval ; un créneau vide compte 0 (tâche 1).
3. Deux membres qui ajoutent la même prestation le même mois : une seule ligne affichée et comptée (tâche 1).
4. Changer le chiffre visé de décembre ne change pas celui de novembre ; un mois sans chiffre posé reprend le réglage de départ (tâche 1).
5. Une prestation supprimée ou archivée : sa ligne dit « Prestation retirée », compte dans le total, et n'est jamais proposée pour un nouvel objectif (tâches 1 et 2).

---

### Task 1: Le modèle et les règles des objectifs

**Files:**
- Modify: `lib/domain/types.ts` (type `Objectif`, `StableData.objectifs?`), `stores/data-store.ts` (`VERSION_DONNEES` 7, commentaire de migration, `startEmpty` avec `objectifs: []`), `lib/domain/valider.ts` (`LISTES`, `NOMS` « les objectifs du mois », `ligneLisible` : `mois` de forme `^\d{4}-\d{2}$`, `kind` dans `ca`, `vente`, `tache`), `lib/import/clos/convertir.ts` (`VERSION_DONNEES_IMPORT` 7 seulement)
- Create: `lib/domain/objectifs.ts`
- Test: `tests/unit/domain/objectifs.test.ts` ; adapter `tests/unit/account/sauvegarde-version.test.ts` et les essais d'import qui figent la version

**Interfaces:**
- Produces :
  - `export type ObjectifKind = "ca" | "vente" | "tache"` ; `export interface Objectif { id: string; mois: string; kind: ObjectifKind; prestationId?: string; cible?: number; title?: string; doneAt?: string; sort: number; createdBy?: string }` (`cible` : euros pour `ca`, nombre entier pour `vente`)
  - `ventesDuMois(data: Pick<StableData, "seances">, mois: string, prestationId: string): { done: number; planned: number }`
  - `caViseDuMois(data: Pick<StableData, "objectifs">, mois: string, depart: number): number` (la ligne `ca` du mois, sinon `depart` ; 0 = pas d'objectif)
  - `objectifsDuMois(data, mois): Objectif[]` (sans `ca`, triés par `sort` puis `id`, ventes dédoublonnées par prestation : la première gardée)
  - `objectifFait(o: Objectif, data): boolean` (vente : `done >= cible` ; tâche : `doneAt` posé)
  - `tenus(data, mois): { tenus: number; total: number }`
  - Réducteurs purs (rendent une nouvelle liste) : `poserCa(list, mois, cible: number | null)`, `ajouterVente(list, mois, prestationId, cible)` (si la prestation a déjà une vente ce mois : change la cible), `ajouterTache(list, mois, title)`, `changerCible(list, id, cible)` (refuse < 1), `cocher(list, id, maintenant: string)` (pose ou retire `doneAt`), `retirer(list, id)`, `recopier(list, de: string, vers: string): { list; n: number }` (le chiffre et les ventes, jamais les tâches ; saute ce qui existe déjà) ; identifiants `obj-<horodatage>-<n>` déterministes dans les essais (accepter un générateur d'id en paramètre facultatif).

- [ ] **Step 1: Write the failing tests** : `ventesDuMois` (séance `done` : participants `present !== false`, forfait compris ; séance `planned` : tous les participants ; `cancelled` : rien ; sans participant mais avec chevaux : un par cheval ; créneau vide : 0 ; autre mois : rien ; une séance dévalidée repasse en prévue) ; `caViseDuMois` (ligne du mois, sinon départ ; décembre posé ne change pas novembre) ; `objectifsDuMois` (doublon de vente dédoublonné, tri) ; `objectifFait` et `tenus` (« 1 sur 6 » du jeu de l'annexe 1.6) ; chaque réducteur (dont `recopier` qui ne copie jamais les tâches et rend le nombre créé) ; `valider` accepte une liste `objectifs` correcte et écarte une ligne au `mois` mal formé ; la sauvegarde porte la version 7.
- [ ] **Step 2: Run** `npx vitest run tests/unit/domain/objectifs.test.ts` : FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run` : PASS ; mesurer le poids (230 Ko au plus).
- [ ] **Step 5: Commit** `git commit -m "Objectifs du mois : le modèle et les règles"`

### Task 2: L'écran des objectifs dans le Suivi

**Files:**
- Create: `components/da/objectifs-mois.tsx`, `components/bs/feuille-objectif.tsx`
- Modify: `components/da/bilan-mois.tsx` (la carte `Objectifs`, id `objectifs`, l. 216-246, devient l'écran des objectifs du mois actif ; le champ « Ce qu'il doit te rester » part dans Mon bilan s'il n'y est pas déjà, sans perte), `app/da.css` (styles `.da-obj-*` au besoin)
- Test: `tests/unit/app/objectifs-mois.test.tsx`

**Interfaces:** Consumes tout ce que produit la tâche 1 ; écrit par `useDataStore.setState((s) => ({ objectifs: reducteur(s.objectifs ?? [], …) }))` ; mois actif lu dans `usePeriodStore`.

- [ ] **Step 1: Write the failing tests**, d'après l'annexe 1.4 (textes exacts) : bloc du chiffre d'affaires (gros chiffre du réalisé = `monthBreakdown(...).revenue`, « sur {cible} visés » ou « réalisés ce mois-ci », barre plafonnée, « Seul le réalisé compte : chaque prestation validée fait avancer la barre. », « Modifier » ou « Fixer le chiffre du mois », champ montant, vide = retire le chiffre de ce mois) ; « Ventes, par prestation » avec « {n} sur {total} atteint(s) », phrase vide, ligne « {done} sur [−] {cible} [+] » (le moins ne descend pas sous 1), barre, « atteint » (« , N de plus ») ou « encore {reste} · {planned} déjà prévue(s) dans le planning », « Prestation retirée » pour une prestation absente ou archivée, retrait par la croix avec « Annuler » dans le message ; « Tâches importantes du mois » avec « {faites} sur {total} », phrase vide, case à cocher, titre barré, retrait avec « Annuler » ; « Reprendre les objectifs de {mois d'avant} ({n}) » seulement si le mois est vide et que le mois d'avant a un chiffre ou des ventes ; feuille « Nouvel objectif » (onglets « Ventes » / « Tâche importante » par `Seg`, prestation active libre « {libellé} · {prix} », « Par mois » par `Stepper` de 1 à 999, valeur 10, « Chaque prestation a déjà son objectif ce mois-ci. », champ « La tâche » placeholder « ex. Répondre aux avis Google », bouton « Ajouter l'objectif » inactif sans prestation libre ou sans titre).
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run tests/unit/app` : PASS.
- [ ] **Step 5: Commit** `git commit -m "Suivi : les objectifs du mois (chiffre, ventes, tâches)"`

### Task 3: Les cartes de tête parlent du chiffre d'affaires et des objectifs tenus

**Files:** Modify `components/da/suivi-tete.tsx` (le chiffre visé du mois par `caViseDuMois(data, mois, objectiveCa)`, la ligne « {tenus} sur {total} objectif(s) tenu(s) », le pourcentage comme l'annexe 1.6 : cible de chiffre si elle existe, sinon tenus sur total ; navigation vers les mois à venir permise, « Fixer mon objectif » sur un mois à venir) ; `components/bs/accueil-quatre.tsx` (`Rentabilite` : même lecture que le Suivi, chiffre d'affaires et objectifs tenus, lien vers les objectifs) ; `lib/audit/grille` (critère `v-objectif` : le chiffre visé du mois en cours par `caViseDuMois`) ; Test : `tests/unit/app/suivi-tete.test.tsx`, `tests/unit/audit/grille.test.ts` adapté.

- [ ] **Step 1: Write the failing tests** : avec chiffre visé : « {fait} » « réalisés sur {cible} » et « {tenus} sur {total} objectifs tenus » ; sans chiffre mais avec objectifs : « {tenus} sur {total} » « objectif(s) tenu(s) » ; rien : « réalisés, sans objectif », « Pas encore d'objectif » ; mois passé : « Pas d'objectif ce mois-là », « Mois terminé » ; la carte de l'Accueil dit la même chose que le Suivi pour le même mois ; le critère d'audit lit le chiffre du mois.
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run` : PASS ; mesurer le poids (la carte de l'Accueil peut être dans le paquet : 230 Ko au plus).
- [ ] **Step 5: Commit** `git commit -m "Accueil et Suivi : le chiffre d'affaires du mois et les objectifs tenus"`

### Task 4: L'import du Clos reprend les objectifs

**Files:** Modify `lib/import/clos/convertir.ts`, `lib/import/clos/types.ts`, `tests/unit/import/clos-jeu.ts`, `tests/unit/import/clos-convertir.test.ts`, `docs/superpowers/specs/2026-11-28-correspondance-clos.md` (l. 105-113)

- [ ] **Step 1: Write the failing tests** (annexe, section 4) : chaque `clos_objectifs` devient un `Objectif` (`clos-objectifs-<id>`, `mois`, `kind`, `prestationId` par la table des prestations reprises, `cible` arrondie à l'entier pour une vente, `title`, `doneAt`, `sort`, `createdBy`) ; `ca` de tous les mois repris dans la liste (et le mois en cours aussi dans `objectiveCa`, comme aujourd'hui) ; mois mal formé, prestation non reprise, cible ≤ 0, tâche sans titre, doublon de vente : laissés de côté et comptés ; `clos_objectifs` ne figure plus dans « sans place » ; deux conversions identiques.
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run tests/unit/import`, `TZ=UTC npx vitest run tests/unit/import` : PASS.
- [ ] **Step 5: Commit** `git commit -m "Import du Clos : les objectifs du mois"`

### Task 5: L'essai à l'écran et l'inventaire (contrôleur)

- [ ] **Step 1:** Préversion locale, téléphone : fixer le chiffre de ce mois, ajouter deux ventes et deux tâches, valider une séance d'une prestation suivie (le réalisé avance), cocher une tâche, la carte du Suivi et celle de l'Accueil disent le même « {n} sur {total} », aller au mois suivant et « Reprendre les objectifs de {mois} ».
- [ ] **Step 2:** Poids de l'Accueil (230 Ko au plus).
- [ ] **Step 3:** Inventaire (I-010, I-078, I-079), page lisible, journal du wiki, pousser sur `preprod`.
