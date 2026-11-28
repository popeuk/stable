# Plan 5 : les tâches d'équipe (auteur, échéance, glisser au doigt)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** l'équipe du Clos retrouve dans app.bestable.fr ce que son tableau d'équipe faisait : savoir qui a créé ou changé une séance ou une tâche (I-007), changer l'échéance d'une tâche dans sa fiche (I-046), glisser une carte d'une colonne à l'autre au doigt (I-043).

**Architecture :** un seul « qui suis-je » par appareil (le prénom du compte connecté, sinon le prénom des réglages), parce que les réglages sont partagés par la copie en ligne : dans l'écurie d'une gérante, `settings.gerant` est son prénom à elle, pas celui du membre. L'échéance se change par une fonction pure qui rend le patch de la tâche. Le glisser au doigt est un petit automate pur (appui long, déplacement, lâcher) branché sur les événements pointer du tableau ; le glisser à la souris reste tel quel.

**Tech Stack :** Next.js 16, React 19, zustand, vitest (+ jsdom par fichier).

**Spec :** `docs/superpowers/specs/2026-11-28-reprise-clos-design.md` et l'inventaire `docs/superpowers/specs/2026-11-28-inventaire-reprise.md` (lignes I-007, I-043, I-046).

## Global Constraints

- Textes en français, tutoiement, aucun tiret cadratin (—) dans le code ni les textes.
- Ne jamais deviner un genre d'après un prénom : « Créée par Vérane » s'accorde avec la tâche ou la séance, jamais avec la personne.
- Poids de l'Accueil plafonné à 230 Ko (221,3 aujourd'hui) ; aucune dépendance ajoutée.
- Données : `VERSION_DONNEES` reste 7 (champs facultatifs seulement, rien à migrer).
- Aucun push, aucun déploiement par les tâches ; commits en français terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Format de l'échéance inchangé : `due` vaut `AAAA-MM-JJ` (sans heure) ou `AAAA-MM-JJTHH:MM`.

## Review Focus

1. Un membre ouvre l'écurie de sa gérante : ce qu'il crée dit son prénom à lui, « Pour moi » montre ses tâches à lui (pas celles de la gérante).
2. Prénom vide (compte sans prénom, essai local) : aucune mention « par » vide (« Créée par » seul) n'apparaît.
3. Un rendez-vous dont on retire l'heure devient une tâche à ce jour, sa fin disparaît ; une fin avant le début est refusée.
4. Au téléphone, faire défiler la page ou le tableau du doigt ne déclenche jamais un glisser ; seul un appui long immobile le fait.
5. Lâcher une carte dans sa propre colonne ou hors de toute colonne ne change rien ; lâcher en « Fait » une tâche qui a un coût met le coût dans les frais, avec « Annuler ».

---

### Task 1 : qui a créé, qui a changé (I-007)

**Files :**
- Create : `lib/account/prenom.ts`
- Modify : `lib/domain/types.ts` (Seance), `app/(app)/equipe/page.tsx`, `components/bs/task-form.tsx`, `components/bs/noter-sheet.tsx`, `components/bs/seance-sheet.tsx`, `components/bs/seance-form.tsx` (ou là où une séance est créée), `lib/import/clos/convertir.ts`
- Test : `tests/unit/account/prenom.test.ts`, `tests/unit/app/equipe-auteur.test.tsx`, `tests/unit/import/` (test existant de la conversion des séances)

**Interfaces :**
- Produces : `prenomActuel(session: Session | null, gerant: string): string` (pure) ; `usePrenom(): string` (hook : `getSession()` de `lib/account/session.ts` et `useSettingsStore((s) => s.gerant)`). `Seance.createdBy?: string`.

- [ ] **Step 1 : tests de `prenomActuel`**
  - session `{kind:"compte", prenom:"Vérane", espace:{…gerant:"Samuel"}}`, gerant `"Samuel"` → `"Vérane"`
  - session compte avec `prenom: ""`, gerant `"Samuel"` → `"Samuel"`
  - session `{kind:"demo"}` ou `null`, gerant `"Claire"` → `"Claire"`
  - prénom avec espaces autour → rendu sans espaces (`trim`)
- [ ] **Step 2 : lancer, échec attendu** (`npx vitest run tests/unit/account/prenom.test.ts`)
- [ ] **Step 3 : écrire `prenomActuel` et `usePrenom`** dans `lib/account/prenom.ts`.
- [ ] **Step 4 : brancher `usePrenom()`** partout où l'auteur ou « moi » se décide aujourd'hui avec `settings.gerant` : `createdBy` des tâches (ajout rapide du tableau, task-form, noter-sheet), `updatedBy` des séances (seance-sheet), `by` des commentaires, filtre « Pour moi », et le premier nom de « Pour qui ? » dans la fiche (le prénom actuel, puis l'équipe sans doublon). Le bonjour de l'Accueil et les textes qui parlent de la gérante gardent `settings.gerant`. Une valeur vide n'est jamais écrite (`createdBy: p || undefined`).
- [ ] **Step 5 : séance créée.** `Seance.createdBy?: string` (commentaire : « Qui l'a créée, posé par l'appareil »). La création d'une séance pose `createdBy`. La feuille de séance affiche une ligne : `Créée par {createdBy}` ; `Créée par {c} · modifiée par {u}` si les deux diffèrent ; `Modifiée par {u}` si seul `updatedBy` existe ; rien si aucun.
- [ ] **Step 6 : cartes du tableau et de la liste.** Sous le titre d'une carte : `pour {forWho joint par « , »} · par {createdBy}`, chaque morceau seulement s'il existe (ex. « par Vérane », « pour Samuel · par Vérane »).
- [ ] **Step 7 : import du Clos.** Séance : `created_by` → `createdBy` ; `updated_by` → `updatedBy` seulement s'il diffère de `created_by`. Adapter le test de conversion (une séance avec created_by « Vérane » et updated_by « Samuel » ; une autre avec les deux à « Vérane » → pas d'updatedBy).
- [ ] **Step 8 : test d'écran** (`equipe-auteur.test.tsx`, jsdom) : session compte d'un membre « Vérane » dans l'espace d'une gérante dont `settings.gerant` vaut « Samuel » ; l'ajout rapide crée une tâche `createdBy: "Vérane"` ; « Pour moi » ne garde que les tâches `forWho` contenant « Vérane » ; la carte affiche « par Vérane ». Avec un prénom vide partout, aucune carte ne contient « par ».
- [ ] **Step 9 : `npx vitest run` et `npx tsc --noEmit`, puis commit** « Équipe : chaque appareil signe de son prénom, séances créées par, cartes pour et par ».

### Task 2 : changer l'échéance dans la fiche (I-046)

**Files :**
- Create : `lib/domain/echeance.ts`
- Modify : `app/(app)/equipe/page.tsx` (TaskSheet)
- Test : `tests/unit/domain/echeance.test.ts`, `tests/unit/app/equipe-echeance.test.tsx`

**Interfaces :**
- Produces : `lireEcheance(t: TeamTask): { date: ISODate | null; start: string | null; end: string | null }` ; `poserEcheance(t: TeamTask, e: { date: ISODate | null; start: string | null; end: string | null }): Partial<TeamTask>`.

- [ ] **Step 1 : tests de `poserEcheance`**
  - tâche sans date, `{date:"2026-12-03", start:null, end:null}` → `{ due: "2026-12-03" }`
  - avec heure `start:"14:00"` → `{ due: "2026-12-03T14:00" }`
  - `date:null` → `{ due: undefined, end: undefined }` (l'heure ne peut pas rester sans jour)
  - rendez-vous `kind:"rdv"`, heure retirée → `{ due: "2026-12-03", kind: "tache", end: undefined }`
  - rendez-vous, `start:"14:00", end:"15:30"` → `end: "15:30"` ; `end:"13:00"` → `end: undefined` (une fin avant ou au début est ignorée)
  - une tâche (`kind` absent ou `"tache"`) ne reçoit jamais `end`
  - `lireEcheance` sur `due:"2026-12-03T09:15"` → `{date:"2026-12-03", start:"09:15", end: t.end ?? null}`
- [ ] **Step 2 : lancer, échec attendu.**
- [ ] **Step 3 : écrire `lib/domain/echeance.ts`.**
- [ ] **Step 4 : la fiche.** Après « Pour qui ? », une rubrique « Quand ? » : puces « Sans date », « Aujourd'hui », « Demain », « Autre jour » (champ date natif), puis « À quelle heure ? » (champ heure facultatif, bouton « Sans heure ») ; pour un rendez-vous, « Jusqu'à » (champ heure). Chaque changement passe par `poserEcheance` puis `updateTask`, avec un message « Échéance : {jour en clair}{, à HH h MM} » et « Annuler » (même `snap()` que les autres gestes de la fiche). Les dates en clair passent par les fonctions de date déjà utilisées dans l'app (ne pas en écrire de nouvelles si une existe).
- [ ] **Step 5 : test d'écran** (jsdom) : ouvrir la fiche d'une tâche sans date, toucher « Demain » → `due` vaut le lendemain de `localToday()` ; poser 14:00 → `due` finit par `T14:00` ; « Annuler » rend la tâche d'avant ; « Sans date » → plus de `due`. La tâche datée apparaît alors dans le planning du jour (vérifier par la fonction du planning qui lit `due`, `lib/domain/seances.ts`).
- [ ] **Step 6 : `npx vitest run`, `npx tsc --noEmit`, commit** « Équipe : changer l'échéance d'une tâche dans sa fiche ».

### Task 3 : glisser au doigt dans le tableau (I-043)

**Files :**
- Create : `lib/glisser.ts` (automate pur), `components/bs/use-glisser-doigt.ts` (hook)
- Modify : `app/(app)/equipe/page.tsx`, `app/da.css` (ou la feuille qui porte `.jr-board`, `.jr-col`, `.jr-t`)
- Test : `tests/unit/lib/glisser.test.ts`, `tests/unit/app/equipe-glisser.test.tsx`

**Interfaces :**
- Produces : `type EtatGlisser = { phase: "repos" } | { phase: "attente"; id: string; x0: number; y0: number; t0: number } | { phase: "glisse"; id: string; x: number; y: number; col: string | null }` ; `pas(e: EtatGlisser, ev: EvGlisser): EtatGlisser` avec `EvGlisser = { k: "bas"; id; x; y; t } | { k: "bouge"; x; y; t; col: string | null } | { k: "temps"; t } | { k: "haut" } | { k: "annule" }` ; constantes `APPUI_LONG_MS = 350`, `TOLERANCE_PX = 8`, `BORD_PX = 40`.
- Consumes : `drop(listId)` du tableau (déjà là : message et « Annuler »).

- [ ] **Step 1 : tests de `pas`**
  - `bas` puis `temps` à t0 + 349 → toujours `attente` ; à t0 + 350 → `glisse` (col null)
  - `bas` puis `bouge` de 9 px avant 350 ms → `repos` (c'est un défilement)
  - `bas` puis `bouge` de 5 px puis `temps` 350 → `glisse`
  - en `glisse`, `bouge` met à jour x, y, col
  - `haut` en `attente` → `repos` (un simple toucher, la fiche s'ouvre comme avant)
  - `annule` en `glisse` → `repos`
- [ ] **Step 2 : lancer, échec attendu.**
- [ ] **Step 3 : écrire `lib/glisser.ts`.**
- [ ] **Step 4 : le hook `useGlisserDoigt({ actif, onLacher(id, listId) })`.** Seulement pour `pointerType === "touch"` et `actif` (téléphone, vue Tableau). Une minuterie envoie `temps` ; la colonne sous le doigt se trouve par `document.elementFromPoint` puis `closest("[data-col]")`. En `glisse` : `navigator.vibrate?.(10)`, la carte suit le doigt (`transform: translate`, classe `drag`), la colonne survolée prend la classe `over`, le tableau défile horizontalement seul quand le doigt est à moins de `BORD_PX` du bord, et le défilement natif est bloqué (écouteur `touchmove` non passif qui appelle `preventDefault` seulement en `glisse`). Au `haut` en `glisse` : `onLacher(id, col)` si `col` existe et diffère de la colonne de la carte ; le clic qui suit le lâcher n'ouvre pas la fiche.
- [ ] **Step 5 : brancher dans le tableau.** Chaque colonne porte `data-col={l.id}` ; la souris garde le glisser HTML actuel. Le texte d'aide sous le tableau dit, au téléphone : « Appuie longuement sur une tâche pour la glisser d'une colonne à l'autre. » (à l'ordinateur, la phrase actuelle). CSS : pendant le glisser, la carte au-dessus des autres (ombre de la charte), `touch-action: pan-x pan-y` sur les cartes, `user-select: none` et `-webkit-touch-callout: none` pour que l'appui long n'ouvre pas le menu du navigateur.
- [ ] **Step 6 : test d'écran** (jsdom, minuteries simulées, `elementFromPoint` simulé) : `pointerdown` touch sur une carte de « À faire », 350 ms, `pointermove` au-dessus de « En cours », `pointerup` → la tâche est dans « En cours » et le message propose « Annuler » ; même suite vers sa propre colonne → rien ne change et la fiche ne s'ouvre pas ; `pointermove` de 20 px avant 350 ms puis `pointerup` → rien ne bouge ; un toucher bref ouvre la fiche.
- [ ] **Step 7 : `npx vitest run`, `npx tsc --noEmit`, mesure du poids de l'Accueil (≤ 230 Ko), commit** « Équipe : glisser une tâche au doigt d'une colonne à l'autre ».

### Task 4 : essai à l'écran, inventaire, préprod (contrôleur)

- [ ] Préversion locale `da-quatre-demo` (port 3221), téléphone 375 x 812 : créer une tâche, la voir « par {prénom} » ; changer son échéance (Demain 14 h), la voir au planning de demain ; la glisser au doigt (appui long) de « À faire » à « En cours », puis en « Fait » avec un coût ; vérifier que faire défiler le tableau ne glisse rien ; feuille d'une séance créée : « Créée par ».
- [ ] Inventaire (I-007, I-043, I-046), page lisible, journal du wiki, pousser sur `preprod`.
