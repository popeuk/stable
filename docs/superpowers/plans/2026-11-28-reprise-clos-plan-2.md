---
titre: "Plan 2 de la reprise du Clos : l'onglet Chevaux, l'import du Clos, l'équipe"
created: 2026-11-28
modified: 2026-11-28
tags:
  - sujet/bestable
---

# Plan 2 de la reprise du Clos : l'onglet Chevaux, l'import du Clos, l'équipe

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Combler l'ordre 1 de l'inventaire : l'onglet Chevaux de Mon écurie remarche (I-048), les données du Clos se reprennent dans app.bestable.fr par une sauvegarde convertie (I-008), et l'invitation d'équipe est essayée de bout en bout en préprod (I-005).

**Architecture:** La vue de l'onglet se lit dans l'adresse au lieu d'un état figé. L'import est un convertisseur pur (`lib/import/clos/`) qui transforme les tables du Clos, lues en lecture seule, en une sauvegarde au format que l'écran « Reprendre une sauvegarde » sait déjà lire ; un petit outil en ligne de commande l'applique à des fichiers. Rien de neuf dans l'app pour l'import : la gérante reprend la sauvegarde elle-même, sur une écurie vide (décision 4 du 28 novembre).

**Tech Stack:** Next.js 16 / React 19, TypeScript, zustand, vitest + @testing-library/react (jsdom), Node 22 pour l'outil.

**Spec:** `docs/superpowers/specs/2026-11-28-reprise-clos-design.md` ; la correspondance champ par champ : `docs/superpowers/specs/2026-11-28-correspondance-clos.md` (elle fait foi pour l'import) ; l'inventaire : `docs/superpowers/specs/2026-11-28-inventaire-reprise.md`.

## Global Constraints

- La base Supabase du Clos (projet `ojcljyfsuekrqkodwwir`) se lit en **lecture seule** : `select` seulement, jamais d'écriture.
- **Aucune donnée réelle du Clos dans le dépôt, le wiki ou le vault.** Les essais automatiques utilisent un jeu fait à la main sur le modèle de `~/Dreadsprint-v2/lib/demo.ts`. Les copies réelles des tables vivent dans le dossier temporaire de la session et sont effacées après l'essai.
- Aucune donnée réelle du Clos n'est envoyée à la copie en ligne pendant les essais (préversion locale avec `NEXT_PUBLIC_NUAGE_URL=off`).
- Le carnet personnel (flux, horizon, journal, mémoire, concentration, `cadence_state`, `gcal_tokens`) n'est **pas** importé (décision 1).
- L'import part d'une écurie vide et remplace tout (décision 4 ; c'est le comportement de « Reprendre une sauvegarde »).
- Montants en euros TTC des deux côtés ; une TVA non dite reste non dite (`undefined`), jamais 0.
- Poids de l'Accueil : 230 Ko de JavaScript compressé au plus (`node scripts/poids-accueil.mjs 230 out`), marge actuelle 25 octets : rien de ce plan n'entre dans le paquet de l'Accueil.
- Rien en production sans le go explicite de Samuel. Textes en français, tutoiement, jamais de tiret cadratin.

## Review Focus

1. Un nom de client écrit autrement dans une séance (« hugo l » contre « Hugo L. », espaces en trop) : rapproché du client existant, pas de doublon (tâche 2).
2. Une pension sans cheval, un soin sans cheval, une tâche dans une liste inconnue : rien n'est jeté en silence, chaque ligne laissée de côté est comptée et nommée dans le compte rendu (tâche 2).
3. Un montant `null`, `"45,5"` ou négatif dans `clos_mouvements` : `null` laissé de côté et compté, `"45,5"` lu 45,5, un négatif gardé tel quel avec son signe (tâche 2).
4. Convertir deux fois la même source donne exactement la même sauvegarde (identifiants déterministes), pour qu'un second essai ne double rien (tâche 2).
5. L'onglet suit l'adresse quand elle change sans passer par les onglets (lien du menu, bouton Retour) (tâche 1).

---

### Task 1: L'onglet Chevaux de Mon écurie suit l'adresse (I-048)

**Files:**
- Modify: `app/(app)/chevaux/page.tsx` (fonction `Vues`, l. 59 à 66)
- Test: `tests/unit/app/chevaux-vue.test.tsx`

**Interfaces:**
- Produces: `Vues` exporté pour l'essai (`export function Vues()`), comportement inchangé ailleurs.

- [ ] **Step 1: Write the failing tests** (mock de `next/navigation` : `useSearchParams` rendu par une variable du test, `useRouter().replace` espionné ; `ClientGate` et le magasin avec l'écurie d'exemple comme dans les essais existants de `tests/unit/app/`)

```tsx
it("toucher Chevaux demande l'adresse ?vue=chevaux", () => {
  params = new URLSearchParams("vue=clients");
  render(<Vues />);
  fireEvent.click(screen.getByRole("button", { name: /Chevaux/ }));
  expect(replace).toHaveBeenCalledWith("/chevaux?vue=chevaux", { scroll: false });
});
it("la vue suit l'adresse, même changée par un lien ou Retour", () => {
  params = new URLSearchParams("vue=clients");
  const { rerender } = render(<Vues />);
  expect(screen.getByText(/Ajouter un client/)).toBeInTheDocument();
  params = new URLSearchParams("vue=chevaux");
  rerender(<Vues />);
  expect(screen.queryByText(/Ajouter un client/)).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/app/chevaux-vue.test.tsx` — Expected: le second essai FAIL.
- [ ] **Step 3: Implement** : `vue` dérivée de `useSearchParams().get("vue")` (plus de `useState`), `choisir` réduit à `router.replace(...)`. Si l'écran clignote au toucher (l'adresse met un instant à changer), garder un état « demandé » remis à zéro dès que l'adresse correspond.
- [ ] **Step 4: Run** `npx vitest run tests/unit/app` — Expected: PASS.
- [ ] **Step 5: Essai à l'écran** (préversion locale `da-quatre-demo`, port 3221, téléphone 375 x 812) : Mon écurie, toucher Chevaux puis Clients puis Chevaux ; la liste change à chaque fois ; Retour du navigateur revient à la vue d'avant.
- [ ] **Step 6: Commit** `git commit -m "Mon écurie : l'onglet Chevaux suit l'adresse"`

### Task 2: Le convertisseur du Clos vers une sauvegarde Be Stable (I-008)

**Files:**
- Create: `lib/import/clos/types.ts` (les lignes des tables du Clos, d'après la correspondance, section 1)
- Create: `lib/import/clos/convertir.ts`
- Create: `tests/unit/import/clos-jeu.ts` (jeu fait à la main, sur le modèle de `~/Dreadsprint-v2/lib/demo.ts` : 3 clients dont un écrit autrement dans une séance, 2 chevaux, 3 prestations dont « Cours d'équitation », 6 séances dont 2 `done` et une série, 1 pension avec cheval et 1 sans, 3 mouvements dont un `null` et un `"45,5"`, 2 soins dont un avec montant, 1 liste de tâches et 3 tâches dont une avec `due_at` en UTC, une ligne `clos_ecurie`, 1 objectif et 1 demande)
- Test: `tests/unit/import/clos-convertir.test.ts`

**Interfaces:**
- Consumes: le format de sauvegarde lu par `components/.../reprendre-sauvegarde.tsx` (`{ app: "be-stable", version: 3, "be-stable-data": { state, version: 6 }, "be-stable-settings": { state, version: 8 } }`) ; l'état d'une écurie neuve tel que l'app le crée (même fonction que la création d'écurie) ; `revenuesForSeance` pour les recettes d'une séance faite.
- Produces:
  - `export interface SourceClos { cours: CoursClos[]; clients: ClientClos[]; fiches: FicheClos[]; prestations: PrestationClos[]; chevaux: ChevalClos[]; clientChevaux: LienClos[]; clientPrix: PrixClos[]; pensions: PensionClos[]; mouvements: MouvementClos[]; soins: SoinClos[]; listes: ListeClos[]; taches: TacheClos[]; ecurie: EcurieClos | null; objectifs: unknown[]; demandes: unknown[] }`
  - `export interface RapportImport { repris: Record<string, number>; laisses: { table: string; raison: string; nombre: number; exemples: string[] }[]; sansPlace: { table: string; nombre: number }[] }`
  - `export function convertirClos(src: SourceClos, maintenant: Date): { sauvegarde: unknown; rapport: RapportImport }`

- [ ] **Step 1: Write the failing tests**

```ts
it("reprend chaque table au bon endroit", () => {
  const { sauvegarde, rapport } = convertirClos(JEU, NOW);
  const d = donnees(sauvegarde); // state de be-stable-data
  expect(d.people.filter(estClient)).toHaveLength(3);
  expect(d.horses).toHaveLength(2);
  expect(d.seances).toHaveLength(6);
  expect(rapport.repris.seances).toBe(6);
});
it("rapproche un client écrit autrement, sans doublon", () => { /* « hugo l » dans une séance → le client « Hugo L. » */ });
it("une séance faite a ses recettes, au prix de la prestation", () => { /* 2 séances done → revenues liées, TVA de la prestation, montant non nul */ });
it("rapproche les prestations par libellé, sans recréer « Cours d'équitation »", () => {});
it("ne crée pas les recettes de pension (l'app les poste)", () => {});
it("un soin avec montant crée sa dépense liée", () => {});
it("une TVA non dite reste non dite", () => {});
it("une tâche à échéance UTC passe à l'heure de Paris", () => { /* "2026-11-20T08:00:00Z" → 09:00 */ });
it("ce qui est laissé de côté est compté et nommé", () => {
  const { rapport } = convertirClos(JEU, NOW);
  expect(rapport.laisses.find((l) => l.table === "clos_pensions")?.nombre).toBe(1);
  expect(rapport.laisses.find((l) => l.table === "clos_mouvements")?.nombre).toBe(1);
  expect(rapport.sansPlace.map((s) => s.table)).toEqual(expect.arrayContaining(["clos_objectifs", "clos_demandes"]));
});
it("lit « 45,5 » comme 45,5 et garde le signe d'un négatif", () => {});
it("ignore les lignes de démonstration (identifiants demo-*, cl-n, h-n)", () => {});
it("convertir deux fois donne la même sauvegarde", () => {
  expect(JSON.stringify(convertirClos(JEU, NOW).sauvegarde)).toBe(JSON.stringify(convertirClos(JEU, NOW).sauvegarde));
});
it("la sauvegarde se lit par le lecteur de « Reprendre une sauvegarde »", () => { /* même fonction de lecture que l'écran ; l'extraire et l'exporter si elle est enfouie dans le composant */ });
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/import` — Expected: FAIL (module absent).
- [ ] **Step 3: Implement** `convertirClos` en suivant la correspondance (sections 2 et 4) : identifiants déterministes (`clos-<table>-<id du Clos>`), noms rapprochés sans casse ni espaces ni ponctuation finale, « Sans nom » laissé de côté, objectif de chiffre d'affaires du mois en cours dans `objectiveCa`, `reponses` dans `reponsesAudit`. Ce que la correspondance marque « pas de place » va dans `rapport.sansPlace`, sans rien inventer dans `StableData`.
- [ ] **Step 4: Run** `npx vitest run tests/unit/import` puis `npx vitest run` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Import du Clos : le convertisseur vers une sauvegarde Be Stable"`

### Task 3: L'outil d'import en ligne de commande

**Files:**
- Create: `scripts/import-clos/lire.sql` (un `select coalesce(json_agg(t), '[]'::json) from public.<table> t;` par table de `SourceClos`, rien d'autre)
- Create: `scripts/import-clos/convertir.mts`
- Create: `scripts/import-clos/LISEZMOI.md`
- Test: `tests/unit/import/clos-outil.test.ts`

**Interfaces:**
- Consumes: `convertirClos`, `SourceClos`, `RapportImport` (tâche 2).
- Produces: `node --experimental-strip-types scripts/import-clos/convertir.mts <dossier des tables> <dossier de sortie>` (ou l'équivalent qui marche avec la version de Node et la config du projet), qui lit un fichier JSON par table (`clos_cours.json`, …) et écrit `sauvegarde-clos-AAAA-MM-JJ.json` et `rapport-import.md` ; une table absente vaut `[]` et est signalée dans le rapport.

- [ ] **Step 1: Write the failing test** : l'outil lancé sur le jeu de la tâche 2 écrit dans un dossier temporaire les deux fichiers ; la sauvegarde se relit par le lecteur de la tâche 2 ; le rapport contient les comptes repris et la liste « laissé de côté ».
- [ ] **Step 2: Run** `npx vitest run tests/unit/import/clos-outil.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** l'outil et `LISEZMOI.md` (trois étapes : lire les tables en lecture seule avec `lire.sql`, convertir, reprendre la sauvegarde dans Réglages, Avancé, sur une écurie vide ; l'avertissement que la reprise remplace tout).
- [ ] **Step 4: Run** `npx vitest run tests/unit/import` — Expected: PASS ; vérifier aussi que rien de `lib/import/` n'est importé par l'app (`grep -r "lib/import" app components lib --include=*.ts* | grep -v lib/import/` vide).
- [ ] **Step 5: Commit** `git commit -m "Import du Clos : l'outil, la lecture en lecture seule et le mode d'emploi"`

### Task 4: L'essai avec les vraies données du Clos (contrôleur, pas de code)

- [ ] **Step 1:** Lire chaque table du Clos en lecture seule (`execute_sql`, projet `ojcljyfsuekrqkodwwir`, requêtes de `lire.sql` une à une ; si la base ne répond pas, réessayer plus tard, ne rien deviner) et écrire un fichier par table dans le dossier temporaire de la session. Relire d'abord le vrai schéma (`list_tables` verbeux) et noter tout écart avec `types.ts` : s'il y en a, corriger le convertisseur (retour à la tâche 2, avec relecture).
- [ ] **Step 2:** Lancer l'outil. Lire le rapport : comptes repris, laissés de côté, sans place.
- [ ] **Step 3:** Reprendre la sauvegarde dans la préversion locale (copie en ligne coupée, écurie vide) et comparer avec l'app du Clos : nombre de clients, de chevaux, de séances du mois, chiffre d'affaires du mois, prochaine séance. Écrire les écarts.
- [ ] **Step 4:** Effacer les copies des tables et la sauvegarde du dossier temporaire ; vider le profil de navigateur de l'essai. Noter les comptes (sans aucun nom ni montant de client) dans l'inventaire (I-008) et dans le journal du wiki.

### Task 5: L'invitation d'équipe de bout en bout en préprod (contrôleur, pas de code)

- [ ] **Step 1:** Créer par WP-CLI sur la préprod du site un troisième compte de test `essai-membre2@example.invalid` (sans équipe), comme les comptes 33 et 34.
- [ ] **Step 2:** Dans la préversion branchée sur la préprod du site et `tiroirs-preprod` (`essai-a-deux`, port 3222, deux navigateurs), la gérante (33) invite cette adresse par Réglages, Mon équipe ; le membre se connecte et voit l'invitation ; il l'accepte ; il ouvre l'écurie et voit les clients de la gérante ; un ajout chez l'un apparaît chez l'autre.
- [ ] **Step 3:** La gérante retire ce membre : il perd l'accès à la copie en ligne (le GET répond 403 pour cet espace).
- [ ] **Step 4:** Noter le parcours dans l'inventaire (I-005 : présente en préprod, en production avec pc-bestable 1.10.0) et dans le journal du wiki ; commit de l'inventaire et de la page lisible.
