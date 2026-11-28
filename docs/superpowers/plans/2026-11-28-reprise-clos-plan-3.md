---
titre: "Plan 3 de la reprise du Clos : ses pensions, ses prix, ses chevaux"
created: 2026-11-28
modified: 2026-11-28
tags:
  - sujet/bestable
---

# Plan 3 de la reprise du Clos : ses pensions, ses prix, ses chevaux

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La fiche client d'app.bestable.fr fait ce que faisait celle du Clos (inventaire I-057, I-058, I-059) : ajouter et arrêter une pension par payeur, poser un prix propre par prestation, relier des chevaux avec un lien ; la fiche cheval montre ses cavaliers et ses pensions ; et les chiffres restent justes quoi qu'on fasse (suppression, archive, arrêt, mois passés).

**Architecture:** Les modèles et actions existent (`lib/domain/pensions-contrats.ts`, `prix-client.ts`, `liens.ts`, `stores/data-store.ts` l. 218 à 228 et 961 à 1011) sans écran. On corrige d'abord les règles qui fausseraient les chiffres dès qu'un écran les appelle, puis on pose trois blocs `cl-blk` dans la fiche client (DA du Clos, champs et feuilles d'app.bestable.fr), puis la fiche cheval. Le code des règles est dans le paquet de l'Accueil : on y libère d'abord de la place.

**Tech Stack:** Next.js 16 / React 19, TypeScript, zustand, vitest (+ jsdom pour les écrans), Playwright pour l'essai à l'écran.

**Spec:** `docs/superpowers/specs/2026-11-28-reprise-clos-design.md` ; ce que faisait le Clos et l'état actuel d'app.bestable.fr, avec fichiers et lignes : `docs/superpowers/specs/2026-11-28-fiches-clos.md` (fait foi pour les textes et gestes du Clos) ; inventaire I-057, I-058, I-059.

## Global Constraints

- Poids de l'Accueil : 230 Ko de JavaScript compressé au plus (`node scripts/poids-accueil.mjs 230 out`, construction de production dans un arbre de travail à part : `git worktree add <scratchpad>/poids HEAD`, `cp -cR /Users/samkdkm/stable/node_modules ./node_modules`, `DEPLOY_TARGET=pages PAGES_BASE="" NEXT_PUBLIC_BASE_PATH="" npm run build`). `stores/data-store.ts` et `lib/domain/*` sont dans ce paquet ; les nouveaux composants n'y entrent pas.
- Une TVA non dite reste non dite : le choix par défaut est « ? » (aucun `vatRate`), jamais 0 ; affichage « TVA à renseigner ».
- Une pension a toujours un cheval (`PensionContrat.horseId` obligatoire).
- Mise en page : DA du Clos (`cl-blk` dans `da-fiche`) ; champs, listes de choix, boutons et feuilles gardent le style d'app.bestable.fr (`field`, `input`, `Seg`, `chip`, `btn`, feuille du bas) ; rien ne touche `.field`, `input`, `select`, `textarea` (règle en tête de `app/da.css`).
- La fiche client s'identifie par le nom : toute écriture passe par `pid()` (`ensurePerson`).
- Textes en français, tutoiement, jamais de tiret cadratin ; reprendre les phrases du Clos quand elles existent (annexe, sections 1.2 à 1.5).
- Essais à l'écran sur la préversion locale (`da-quatre-demo`, port 3221, écurie d'exemple), jamais sur de vraies données.

## Review Focus

1. Une pension commencée le 15 septembre, ajoutée le 28 novembre : septembre (au prorata), octobre et novembre sont postés, une seule fois chacun, même après plusieurs ouvertures de l'app (tâche 2).
2. Arrêter une pension dont le mois est déjà facturé : rien de facturé n'est effacé ; le mois de fin est compté au prorata (tâche 2).
3. Supprimer un cheval ou un client qui a des pensions, liens ou prix : plus aucune recette ne se poste pour eux, aucun lien ni prix orphelin (tâche 2).
4. Relier un cheval comme « propriétaire » depuis la fiche client : le ticket du cheval, la facturation et la liste des chevaux disent le même propriétaire (tâche 2 et 3).
5. Un prix propre changé : les séances à venir prennent le nouveau prix, les séances déjà validées gardent l'ancien (tâche 4).

---

### Task 1: De la place dans le paquet de l'Accueil

**Files:** à déterminer par la mesure (déplacer derrière un `import()` ce que l'Accueil charge sans en avoir besoin au premier affichage) ; `docs/superpowers/plans/2026-11-28-reprise-clos-plan-3.md` n'est pas touché.

- [ ] **Step 1:** Construire et mesurer HEAD (commande des Global Constraints). Noter le chiffre exact.
- [ ] **Step 2:** Lister les plus gros morceaux du paquet de l'Accueil (`out/accueil/index.html`, scripts et leur taille gzip) et ce qui les y amène.
- [ ] **Step 3:** Libérer au moins 3 Ko sans changer aucun comportement visible (chargement à la demande de ce qui ne sert pas au premier affichage de l'Accueil). Essais existants verts (`npx vitest run`).
- [ ] **Step 4:** Remesurer : 227 Ko au plus. Supprimer l'arbre de travail.
- [ ] **Step 5: Commit** `git commit -m "Accueil : de la place sous le plafond de poids"`

### Task 2: Les règles des pensions, liens et prix qui gardent les chiffres justes

**Files:**
- Modify: `lib/domain/pensions-contrats.ts`, `lib/domain/autopilot.ts` (si besoin), `stores/data-store.ts` (actions l. 961 à 1011, `deleteHorse`, `archiveHorse`, `deleteRevenue`, et la suppression d'un client `retirerClient` de `lib/domain/proprio.ts`)
- Test: `tests/unit/domain/pensions-regles.test.ts` (fonctions pures) et `tests/unit/domain/pensions-magasin.test.ts` (actions du magasin, sur le modèle des essais de magasin existants)

**Interfaces:**
- Produces (magasin) :
  - `addPensionContrat(p: Omit<PensionContrat, "id">, today: ISODate): string` : poste aussi les mois passés depuis `startDate` (24 mois au plus), une seule fois.
  - `arreterPensionContrat(id: string, fin: ISODate, today: ISODate): void` (signature changée, `today` ajouté) : `endDate = fin` ; retire seulement les recettes non facturées des mois après `fin` ; reposte le mois de `fin` au prorata ; relance l'autopilote.
  - `relierCheval(personId: string, horseId: string, role: LienRole | null): void` : « proprietaire » passe aussi par `setOwner` (même règle que la fiche cheval) ; quitter le rôle de propriétaire retire `ownerName` s'il était ce client ; les autres rôles passent par `setLien`.
- Produces (domaine) : `ensurePensionsContrats` ignore une pension dont le cheval n'existe plus ; `deleteRevenue` mémorise aussi `rev-pc-` ; supprimer un cheval retire ses pensions, liens et prix liés ; supprimer un client retire ses liens et prix et détache ses pensions (le cheval reste ; la pension garde son cheval et perd le payeur) ; archiver un cheval arrête ses pensions en cours à sa date de sortie.

- [ ] **Step 1: Write the failing tests** (noms et attentes) :
  - `rattrape les mois passés d'une pension ajoutée en retard` : début 2026-09-15, ajout le 2026-11-28 → recettes `rev-pc-…-2026-09` (prorata 16/30), `-10`, `-11` ; relancer l'autopilote deux fois ne double rien.
  - `arrêter garde ce qui est facturé et compte le dernier mois au prorata` : pension à 300 €, octobre facturé, arrêt le 2026-11-10 → octobre intact, novembre = 300 × 10/30 = 100 €, rien en décembre.
  - `une ligne de pension supprimée à la main ne revient pas`.
  - `supprimer un cheval arrête tout ce qui le concerne` : plus de pension, de lien ni de prix liés ; l'autopilote ne poste plus rien pour lui.
  - `supprimer un client détache ses pensions et retire ses liens et prix`.
  - `archiver un cheval arrête ses pensions à sa sortie`.
  - `relier en propriétaire écrit aussi le propriétaire du cheval` et `quitter le rôle de propriétaire le retire`.
  - `une pension dont le cheval a disparu ne poste rien` (données anciennes).
- [ ] **Step 2: Run** `npx vitest run tests/unit/domain` : les nouveaux essais FAIL.
- [ ] **Step 3: Implement** au plus court (chaque octet ajouté pèse sur l'Accueil ; mettre dans un fichier chargé à la demande ce qui ne sert qu'aux écrans de fiche).
- [ ] **Step 4: Run** `npx vitest run` : PASS ; mesurer le poids : 230 Ko au plus.
- [ ] **Step 5: Commit** `git commit -m "Pensions, liens et prix : les chiffres restent justes"`

### Task 3: Le bloc « Ses chevaux » de la fiche client

**Files:**
- Create: `components/bs/fiche-ses-chevaux.tsx`
- Modify: `app/(app)/client/page.tsx` (insertion juste avant « Ses infos », l. 537 environ)
- Test: `tests/unit/app/fiche-ses-chevaux.test.tsx`

**Interfaces:** Consumes `relierCheval` (tâche 2), `chevauxDe`, `liensDuCheval`.

- [ ] **Step 1: Write the failing tests** : la liste montre chaque cheval relié avec son lien (propriétaire, demi-pension, cavalier ; le propriétaire déduit de `ownerName` compte) ; toucher un autre lien le change ; la croix délie ; « Relier un cheval » propose seulement les chevaux présents et pas déjà reliés, lien « cavalier » par défaut ; sans cheval libre : `Ajoute d'abord tes chevaux dans Mon écurie, Chevaux.`
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement** : bloc `cl-blk` titré `Ses chevaux`, lignes avec tête de robe (comme `pp-row`) qui ouvre `/ticket?id=`, choix du lien par `Seg` (style app.bestable.fr), relier dans une feuille du bas (réutiliser `FeuilleMoyen` ou extraire la feuille commune, ne pas créer une quatrième copie).
- [ ] **Step 4: Run** `npx vitest run tests/unit/app` : PASS. **Step 5: Commit** `git commit -m "Fiche client : ses chevaux, avec leur lien"`

### Task 4: Le bloc « Ses prix »

**Files:** Create `components/bs/fiche-ses-prix.tsx` ; Modify `app/(app)/client/page.tsx` ; Test `tests/unit/app/fiche-ses-prix.test.tsx`

**Interfaces:** Consumes `setPrixClient`, `prixPropre`.

- [ ] **Step 1: Write the failing tests** : une ligne par prestation active, sous-titre `prix habituel` ou `prix propre · habituel 25 €` (`non fixé` si 0) ; saisie « 22,5 » puis sortie du champ → prix propre 22,5 ; champ vidé → retour au prix habituel ; valeur invalide ou négative → l'ancienne valeur revient sans rien écrire ; la phrase `Laisse vide pour le prix habituel. Un prix propre compte dans tous ses cours, même collectifs.` ; une séance à venir où il est inscrit prend le nouveau prix, une séance validée garde l'ancien.
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement** : `cl-blk` titré `Ses prix`, champ montant d'app.bestable.fr (`saisieMontant` / `lireMontant`), la ligne avec prix propre marquée en rose par une classe à part (pas de style sur `input`).
- [ ] **Step 4: Run**, PASS. **Step 5: Commit** `git commit -m "Fiche client : ses prix propres"`

### Task 5: Le bloc « Ses pensions »

**Files:** Create `components/bs/fiche-ses-pensions.tsx` ; Modify `app/(app)/client/page.tsx` ; Test `tests/unit/app/fiche-ses-pensions.test.tsx`

**Interfaces:** Consumes `addPensionContrat`, `arreterPensionContrat` (nouvelle signature), `retirerPensionContrat`, `montantDuMois`.

- [ ] **Step 1: Write the failing tests** : lignes en cours d'abord, `{formule ou « Pension »} · {cheval}`, `depuis le 12 sept. 2026` ou `du … au …`, ` · TVA 20 %` ou ` · TVA à renseigner`, `150 €/mois` ; ajouter (feuille du bas) : Cheval (ses chevaux reliés d'abord, le premier choisi), Formule (texte libre, suggestions « Pension écurie active », « Pension travail », « Retraite », « Demi-pension »), Prix par mois (TTC), Depuis le (aujourd'hui par défaut, une date passée rattrape les mois passés), TVA comprise (20 %, 10 %, 5,5 %, 0 %, « ? », **« ? » par défaut**) ; « Ajouter la pension » inactif sans prix positif ou sans cheval ; sans cheval dans l'écurie : `Ajoute d'abord ses chevaux dans Mon écurie, Chevaux.` ; « Arrêter » demande confirmation, propose la date de fin (aujourd'hui par défaut) et dit que le dernier mois est compté au prorata ; une pension finie se supprime (croix) seulement si elle n'a aucune recette facturée, sinon la croix n'apparaît pas ; si le cheval a un prix de pension sur sa fiche (`Horse.pension`), la feuille le dit (« Sa fiche indique déjà 420 € de pension : seule celle-ci sera comptée. »).
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement** (même feuille que la tâche 3). **Step 4: Run**, PASS. **Step 5: Commit** `git commit -m "Fiche client : ses pensions, ajouter et arrêter"`

### Task 6: La fiche cheval montre ses cavaliers et ses pensions

**Files:** Modify `app/(app)/ticket/page.tsx` ; Test `tests/unit/app/ticket-cavaliers.test.tsx`

- [ ] **Step 1: Write the failing tests** : les cavaliers (`liensDuCheval` : propriétaire, demi-pension, cavalier) en puces qui ouvrent la fiche client ; ses pensions en cours (formule, payeur, prix par mois) ; sans pension : `Ajoute sa pension depuis la fiche de son cavalier.` ; la liste des chevaux de Mon écurie montre sous chaque cheval ses cavaliers ou `Aucun cavalier lié`.
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement**. **Step 4: Run**, PASS. **Step 5: Commit** `git commit -m "Fiche cheval : ses cavaliers et ses pensions"`

### Task 7: L'essai à l'écran et l'inventaire (contrôleur)

- [ ] **Step 1:** Sur la préversion locale (téléphone 375 x 812), dérouler : relier un cheval en demi-pension puis en propriétaire (le ticket du cheval dit le même propriétaire), poser un prix propre et voir le montant d'une séance à venir changer, ajouter une pension commencée le mois d'avant (Suivi compte les deux mois), l'arrêter à aujourd'hui (le mois est au prorata), supprimer le cheval (plus rien de posté).
- [ ] **Step 2:** Mesurer le poids de l'Accueil (230 Ko au plus).
- [ ] **Step 3:** Cocher I-057, I-058, I-059 dans l'inventaire avec la preuve ; page lisible ; journal du wiki ; pousser sur `preprod`.

### Task 8: Les deux défauts de l'équipe vus à l'essai du plan 2

**Files:** Modify `supabase/functions/tiroirs/serveur.ts` (et essais des règles dans `tests/unit/sync/`), `components/bs/equipe-ecurie.tsx` (et l'appel de `/equipe`, `/demandes` au montage) ; Test : essais correspondants.

- [ ] **Step 1: Write the failing tests** : (a) un membre qui vient d'accepter une invitation ouvre la copie en ligne de l'écurie tout de suite : quand l'écurie demandée n'est pas dans les espaces gardés en mémoire pour ce jeton, la fonction redemande `/moi` au site une fois (sans attendre les 2 minutes du cache) avant de répondre 403 ; (b) un refus 429 ou une coupure sur `GET /equipe` ne vide pas la section Équipe : l'app réessaie avec un délai croissant (au moins 4 essais sur une minute), garde ce qu'elle a déjà affiché, et ne montre « Ça n'a pas marché » qu'à la fin ; `/equipe` et `/demandes` ne partent qu'une fois par ouverture d'écran.
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement**. **Step 4: Run** `npx vitest run`, PASS ; `deno check` des deux fonctions.
- [ ] **Step 5:** Le contrôleur redéploie `tiroirs-preprod` (accord de Samuel du 28 novembre pour la préprod) et refait l'essai d'acceptation : accès immédiat.
- [ ] **Step 6: Commit** `git commit -m "Équipe : accès tout de suite après l'acceptation, la section tient face à un refus"`
