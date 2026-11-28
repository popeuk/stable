# Correspondance Clos vers Be Stable (StableData)

Recherche en lecture seule, 28 novembre 2026. Sources : `~/Dreadsprint-v2` (branche claude/be-stable-etape-1, version 98a99ec) et `~/stable-preprod` (branche claude/reprise-clos).

Limite importante : le dépôt du Clos ne contient AUCUNE migration SQL (`find -name '*.sql'` : rien, aucun `create table`). Les colonnes ci-dessous sont déduites du code (`lib/clos.ts`, `lib/demo.ts`, composants) et des `select`/`insert`/`update`. Une tentative de lecture du schéma réel via l'accès Supabase (projet ojcljyfsuekrqkodwwir, `list_tables`) a échoué (« connection timeout »). Avant d'écrire le convertisseur, il faut relire le vrai schéma (types exacts, colonnes que le code ne lit pas, contraintes).

Le projet Supabase du Clos est partagé avec Cadence (le carnet personnel) : même URL dans `lib/supa.ts`.

## 1. Les tables Supabase du Clos

Toutes réservées aux comptes de `clos_team` (RLS, fonction `clos_is_member`). Des colonnes serveur existent probablement partout (`created_at`, `updated_at`).

| Table | Colonnes (d'après le code) | Ce que c'est | Importée ? |
|---|---|---|---|
| clos_cours | id (uuid), title, prestation_id (text, null), prestation (libellé), format ('particulier'/'collectif'/null), places (1 à 6, null), clients (tableau de NOMS texte), date (AAAA-MM-JJ), start_time, end_time (HH:MM), lieu, notes, status ('planned'/'done'), series_id (uuid, null), created_by, updated_by (prénoms posés par le serveur), updated_at, rev (verrou optimiste) | Les séances du planning, une ligne par séance | Oui |
| clos_clients | id (uuid), name (unique sans casse, index `clos_clients_name_ci`, pas de virgule), active | La liste des clients | Oui |
| clos_prestations | id (text, slug comme `equitation`, `particulier`, ou `slug-xxxx`), label, prix (numeric TTC, null), active, sort | Les prestations vendues et leur prix | Oui |
| clos_client_fiches | client_id, telephone, email, notes (+ updated_at) | Coordonnées d'un client | Oui |
| clos_client_chevaux | client_id, cheval_id, lien ('proprietaire'/'demi-pension'/'cavalier') | Qui est lié à quel cheval | Oui |
| clos_client_prix | client_id, prestation_id, prix (TTC par séance) (+ updated_at) | Prix propre d'un client pour une prestation | Oui |
| clos_chevaux | id, name, robe, annee, role ('pension'/'club'/'demi-pension'/'proprio'), client (texte libre : propriétaire ou cavalier), notes, active, sort, formule (clé des tarifs publiés), pension_prix (numeric, prix propre) (+ updated_at) | La cavalerie | Oui |
| clos_pensions | id, client_id, cheval_id (null possible), label, prix (par mois, TTC), tva (% ou null), debut, fin (AAAA-MM-JJ, null = en cours) | Pensions saisies à la main (le payeur, le cheval, la période) | Oui |
| clos_mouvements | id, date, sens ('frais'/'recette'), categorie (clé), label, montant (numeric TTC), cheval_id (null = frais de l'écurie), mensuel (bool), fin (date, null), tva (% compris dans le montant, null = pas dit) | Frais et recettes, ponctuels ou mensuels | Oui |
| clos_soins | id, cheval_id, kind ('vaccin','vermifuge','ferrure','dentiste','osteo','veto','soin','autre'), date, note, montant (null) | Carnet de soins | Oui |
| clos_task_lists | id, title, sort, is_done | Colonnes du tableau d'équipe | Oui |
| clos_tasks | id, title, due_at (timestamptz), done_at, notes, for_who (tableau de prénoms), created_by, created_at, list_id, sort, labels (clés), checklist (jsonb [{id,text,done}]), comments (jsonb [{id,by,at,text}]), updated_at | Cartes du tableau d'équipe | Oui |
| clos_objectifs | id, mois (AAAA-MM), kind ('ca'/'vente'/'tache'), prestation_id, cible (numeric), title, done_at, sort, created_by (+ created_at) | Objectifs du mois : chiffre d'affaires, ventes d'une prestation, tâches importantes | Pas de place (voir 2) |
| clos_demandes | id, recu_le, canal, objet, nom, devenu_client, notes, created_by (+ created_at) | Demandes reçues notées à la main | Pas de place (voir 2) |
| clos_ecurie | id=1 (une seule ligne), capacite, places_libres, prochaine_arrivee, tarifs (jsonb formule vers prix), reponses (jsonb : réponses « Te faire vivre »), tva (jsonb prestation_id vers taux %), updated_at | L'offre publiée et la TVA des prestations | En partie |
| clos_team | email, prenom | L'équipe qui a accès | Non (comptes, pas des données d'écurie ; ne pas copier les e-mails) |
| clos_bilan_taches | key | Gestes de l'audit cochés (clés comme `avis`, `g-...`) | Non (suivi de l'audit du Clos) |
| clos_audits | id, created_at, created_by, cible (jsonb), statut ('en_cours'/'pret'/'erreur'), etapes, resultat (jsonb), erreur, termine_at | Audits faits avec Claude | Non (remplacé par le service d'audit du VPS) |
| RPC | `clos_is_member()`, `clos_rename_client(old_name,new_name)`, `clos_rename_prestation(p_id,new_label)` | Renommer répercute dans les séances (les noms sont du texte dans `clos_cours`) | Sans objet |

Tables du carnet personnel (Cadence), à NE PAS importer : `cadence_state` (user_id, payload jsonb, rev, updated_at ; contient flux, horizon, journal, mémoire, focus, canopée) et `gcal_tokens` (jetons Google, secrets : jamais copiés). Dans l'app, les écrans `app/flux`, `horizon`, `journal`, `memoire`, `taches` correspondent à ce carnet (décision 1 du 28 novembre). Les tâches PRIVÉES vivent dans `cadence_state`, pas dans `clos_tasks` (qui est le tableau d'équipe).

## 2. Table par table : où ça va dans StableData

Conventions communes : les deux apps comptent en EUROS (nombre décimal, pas de centimes entiers) et en TTC. Dates en AAAA-MM-JJ locales dans les deux. Les `numeric` de Supabase peuvent revenir en chaîne : toujours `Number()` (le Clos le fait). Stable écrit `stableId: "demo-stable"` (constante `STABLE_ID` de `stores/data-store.ts`) sur horses, revenues, directExpenses, sharedExpenses, careEvents.

### clos_clients + clos_client_fiches vers `people: Person[]`
- id vers `id` (garder l'uuid : sert de clé aux liens, pensions et prix) ; name vers `name` ; active vers `active`.
- fiche.telephone vers `phone`, fiche.email vers `email`.
- fiche.notes vers `notes: [{id, at, text}]` : une seule note, `at` = date d'import (ou updated_at de la fiche), pas de date par note au Clos.
- `role` (obligatoire dans Stable, absent au Clos) : « proprietaire » si le client a un lien proprietaire, un cheval dont `client` porte son nom, ou une pension ; sinon « cavalier ».
- Pas de place : rien (pas d'adresse, statut, etc. : ces champs de Stable restent vides, la facture les demandera).

### clos_prestations vers `prestations: Prestation[]`
- label vers `label` ; prix vers `price` (null devient 0, comme Stable le fait pour ses prestations d'exemple) ; active vers `active` ; l'ordre se fait par `sort` (Stable n'a pas de champ sort : trier le tableau).
- `hasFormat: true` seulement pour l'id `equitation` (constante EQUITATION du Clos : « seul Cours d'équitation a un format »).
- `vatRate` vient de `clos_ecurie.tva[prestation_id]` (5.5, 10, 20 ou 0). Absent si non renseigné (même convention : absent = pas dit).
- Pas de place : le prix de la prestation « propre à un client » est ailleurs (prixClients). `forfaitMois`, `forfaitAnnee`, `saisonMois` : rien au Clos.

### clos_cours vers `seances: Seance[]`
- id vers `id` (uuid conservé : réimport idempotent) ; title vers `title` ; prestation_id vers `prestationId` (table de correspondance, voir 4) ; format vers `format` ; places vers `places` ; date vers `date` ; start_time/end_time vers `start`/`end` ; lieu/notes vers `lieu`/`notes` (null devient absent) ; series_id vers `seriesId` ; status ('planned'/'done') vers `status` (Stable a en plus 'cancelled', absent au Clos) ; `rev` : mettre 1 (ou le rev Clos) ; updated_by (ou created_by) vers `updatedBy`.
- `clients` (NOMS texte) vers `participants: [{personId, ...}]` : chercher la personne par nom sans casse/espaces ; créer la personne si absente (le Clos le fait aussi à l'enregistrement, `ensureClients`). Pas de `horseId` (le Clos ne dit jamais quel cheval) ; `horseIds: []`.
- `unitPrice` (obligatoire, FIGÉ dans Stable) : le Clos ne fige rien, le prix est relu à chaque affichage. Mettre le prix actuel de la prestation. Le prix propre du client (clos_client_prix) va dans `participants[].unitPrice`.
- Présence : pas de notion au Clos (tout client listé compte). Pour une séance « done », mettre `present: true` à chacun. `chargeAbsent: false`.
- Une séance « done » doit aussi créer ses recettes (voir le piège 4, point 6).

### clos_chevaux vers `horses: Horse[]`
- id vers `id` ; name vers `name` ; annee vers `birthYear` ; robe vers `coat` (vocabulaire Stable : alezan, bai, noir, gris, isabelle, pie ; le Clos est libre, par exemple « alezane » : normaliser au masculin, sinon mettre dans `notes`) ; notes vers `notes` ; active vers `isArchived = !active`.
- `ownerName` : clos_chevaux.client (texte libre « propriétaire ou cavalier »), sinon le nom du client au lien proprietaire.
- `entryDate` OBLIGATOIRE : le Clos n'a aucune date d'arrivée. Prendre la plus ancienne date connue pour ce cheval (début de pension, premier mouvement, premier soin), sinon la date d'import. Elle pilote les jours de présence et la répartition des frais communs.
- `pensionType` : formule (« Pension écurie active »...). Le rôle du Clos n'a pas de champ : `club` vers « À moi » (c'est `estAuGerant`, `lib/domain/ticket.ts`), `demi-pension` vers « Demi-pension », `pension`/`proprio` vers la formule.
- `pension` (€/mois) : voir le piège « pension_prix » en 4. Par défaut ne pas le renseigner.
- Pas de place : `sort`, `role` club/pension en tant que tel (filtres par rôle absents de Stable, I-051).

### clos_client_chevaux vers `horseLinks: HorseLink[]`
- Un à un : `{ id: "${personId}|${horseId}", personId: client_id, horseId: cheval_id, role: lien }`. Les trois valeurs de lien sont identiques dans les deux apps. (Ligne `ligneLisible` : role doit être dans proprietaire/demi-pension/cavalier.)

### clos_client_prix vers `prixClients: PrixClient[]`
- `{ id: "${client_id}|${prestation_id}", personId, prestationId (table de correspondance), price: prix }`.

### clos_pensions vers `pensions: PensionContrat[]`
- id vers `id` ; cheval_id vers `horseId` (OBLIGATOIRE chez Stable ; une pension sans cheval n'a pas de place, la signaler) ; client_id vers `personId` ; label vers `label` ; prix vers `amount` (par mois, TTC) ; tva vers `vatRate` ; debut vers `startDate` ; fin vers `endDate`.

### clos_mouvements vers revenus et frais
Choisir selon sens, cheval_id, mensuel :
- frais, avec cheval, ponctuel vers `directExpenses` : `{horseId, categoryId, label (obligatoire : label ou libellé de la catégorie), amount: montant, date, source: "manual", vatRate: tva}`.
- frais, sans cheval, ponctuel vers `sharedExpenses` : `{categoryId, label, totalAmount, periodMonth/periodYear (de la date), date, distributionMode: "equal" (le Clos répartit à parts égales entre chevaux actifs), allocations: [...] à calculer (obligatoire, tableau non vide attendu par les écrans), vatRate}`.
- frais mensuel vers `recurringExpenses` : `{label, amount, categoryId, isShared: cheval_id == null, horseId, distributionMode "equal", frequency "monthly", startDate: date, endDate: fin, source "manual", vatRate}`.
- recette ponctuelle vers `revenues` : `{horseId: cheval_id ?? "" (un horseId vide est accepté : recette hors tickets), categoryId, amount, date, note: label, source "manual"}`. Les recettes du Clos ont `tva` null (le formulaire n'en saisit pas pour les recettes).
- recette mensuelle vers `recurringRevenues` : exige un `horseId` ; sans cheval, pas de place (les poster en recettes ponctuelles mois par mois, ou les signaler).
- Catégories (clé Clos vers catégorie Stable existante, sinon à créer) : foin vers « Foin » ; aliment vers « Granulés » ; litiere vers « Paille et litière » ; marechal vers « Maréchal-ferrant » ; veto vers « Vétérinaire » ; pres vers « Entretien » ; materiel vers « Équipement » (cheval) ou « Fournitures » ; assurance vers « Assurance » ; autre vers une catégorie « Autre » à créer. Recettes : pension vers « Pension » ; demi-pension vers « Demi-pension » ; travail vers « Sport » (à valider) ; concours vers « Sport » (à valider) ; autre vers « Autre » à créer.

### clos_soins vers `careEvents: CareEvent[]`
- `{id, stableId, horseId: cheval_id, kind, date, note, cost: montant}`. Les 7 premiers `kind` (vaccin, vermifuge, ferrure, dentiste, osteo, veto, soin) existent à l'identique dans `CareKind` (les cadences sont les mêmes) ; « autre » vers « soin ».
- Un soin avec `montant` : Stable attend aussi une dépense directe liée (`expenseId`, « quand il est saisi, une dépense directe liée existe »). Créer ce `DirectExpense` (catégorie Maréchal-ferrant pour ferrure, sinon Vétérinaire) et poser `expenseId`. Sinon le coût ne sort pas dans les tickets de Stable alors qu'il sort dans ceux du Clos.

### clos_task_lists + clos_tasks vers `taskLists` et `tasks`
- Listes : `{id, title, isDone: is_done}` ; l'ordre du tableau = `sort`.
- Cartes : id, title, notes, `forWho` = for_who (prénoms), `checklist` identique `{id,text,done}`, `comments` `{by, at, text}` (le Clos a un `id` en plus et `by` peut être null : mettre ""), `sort`, `createdBy` = created_by, `listId` = list_id (si vide : première colonne ouverte, ou la colonne « fait » si done_at, comme `listOf` du Clos).
- `labels` : le Clos stocke des CLÉS (urgent, chevaux, ecurie, clients, travaux, admin), Stable stocke des LIBELLÉS libres (« Urgent », « Chevaux », « Écurie », « Clients »). Convertir par le libellé de TASK_LABELS (`lib/clos.ts` l. 105 à 112).
- `due` : `due_at` est un instant UTC (timestamptz), Stable veut `AAAA-MM-JJTHH:MM` LOCAL. Convertir en Europe/Paris.
- done_at : pas de champ, une carte est « faite » parce qu'elle est dans la colonne `isDone`.
- Pas de place pour les cartes : `updated_at`. `kind` absent = tâche (OK).

### clos_ecurie (une ligne)
- `capacite` vers le réglage `capacity` (settings, pas StableData) ; `reponses` (clé = id du critère de grille, identiques dans les deux apps : vérifié, `lib/grille-criteres.ts` et `lib/audit/grille-criteres.ts` ont les mêmes id) vers `reponsesAudit`.
- `tva[prestation_id]` vers `Prestation.vatRate` (voir plus haut).
- `tarifs` (formule vers prix publié) : pas de place directe (`Tariffs` de Stable est un autre objet : pension, cours_collectif, cours_individuel, entrainement). Servirait à renseigner `Horse.pension`, voir pièges.
- `places_libres`, `prochaine_arrivee` : pas de place (I-053).

### clos_objectifs : REPRIS (liste `objectifs`, 28 novembre 2026)
- Chaque ligne devient un `Objectif` (`lib/domain/types.ts`, `lib/domain/objectifs.ts`) d'identifiant `clos-objectifs-<id du Clos>` : `mois` (AAAA-MM), `kind`, `prestationId` (la prestation reprise), `cible`, `title`, `doneAt` (l'horodatage du Clos tel quel), `sort`, `createdBy`. `created_at` n'a pas de place. `cible` et `sort` sont écrits en nombres (Supabase rend `numeric` en texte).
- kind 'ca' : tous les mois vont dans la liste, cible arrondie à l'euro ; celui du mois en cours fixe aussi le réglage de départ `objectiveCa`. Une ligne sans cible est laissée de côté.
- kind 'vente' : cible arrondie à l'entier ; une prestation non reprise ou une cible ≤ 0 est laissée de côté.
- kind 'tache' : une tâche sans titre est laissée de côté.
- Doublons (deux 'ca' le même mois, deux 'vente' du même mois et de la même prestation) : la première par `sort` puis `id` est gardée, l'autre comptée « doublon ». Un mois mal formé ou une sorte inconnue : laissé de côté. Le rapport compte les objectifs repris par sorte, sans titre de tâche.

### clos_demandes : PAS DE PLACE
- Les « demandes » de Stable (`lib/account/demandes.ts`, page /demandes) sont celles du formulaire du site, côté serveur, pas un tableau StableData. I-086 « absente ». Prévoir un champ (par exemple `demandesNotees?: {id, recuLe, canal, objet, nom?, devenuClient, notes?}`) avant d'importer.

### Ce qui n'a aucune place aujourd'hui (liste)
demandes notées ; `places_libres`, `prochaine_arrivee` ; `tarifs` publiés par formule ; rôle du cheval (club, demi-pension) hors de `pensionType` ; `clos_bilan_taches` ; `clos_audits` ; e-mails de `clos_team` ; `updated_at`, `rev` d'origine ; `done_at` des cartes.

## 3. Les boutons « Exporter les prestations (JSON) » et « Importer l'ancien planning »

Code : `components/ReglagesLayer.tsx` l. 300 à 340 (section « Prestations du Clos »), `exportAll()` l. 1387 et `importLegacy()` l. 1399 de `lib/clos.ts`.

Export : crée dans le navigateur le fichier `clos-cours-AAAA-MM-JJ.json` (JSON indenté de 2 espaces, type application/json). Contenu exact (`exportAll`) :
```
{ "exportedAt": "<ISO>", "cours": [...], "clients": [...], "prestations": [...] }
```
- `cours` : les lignes `clos_cours` en entier (toutes les colonnes lues par `select("*")` : id, title, prestation_id, prestation, format, places, clients[], date, start_time, end_time, lieu, notes, status, series_id, created_by, updated_by, updated_at, rev).
- `clients` : `{id, name, active}`.
- `prestations` : `{id, label, prix (nombre ou null), active, sort}`.
- Il lit l'état en mémoire de l'app (ce que Supabase a renvoyé au dernier rafraîchissement), pas la base directement.

Il ne contient PAS : chevaux, liens client-cheval, pensions, mouvements (frais et recettes), soins, fiches clients, prix propres, objectifs, demandes, tâches d'équipe, `clos_ecurie` (TVA des prestations, capacité, réponses). Donc il ne peut pas servir de source unique : c'est un export des séances, des clients et des prestations seulement.

Il peut en revanche être la source de la partie séances (la plus volumineuse), avec une limite : il n'a pas le taux de TVA des prestations, ni les prix propres des clients.

Import (« Importer l'ancien planning ») : lit un JSON avec beaucoup de tolérance (cherche un tableau de cours sous cours/courses/lessons/events/sessions/items/planning, accepte plusieurs noms de champs : title/titre, start/startTime/debut..., clients en tableau ou en texte « A, B »), crée les prestations et clients manquants, puis fait un `upsert` sur `clos_cours` par `id` (relancer met à jour, ne duplique pas). Il écrit dans Supabase du Clos, donc ce bouton ne sert pas pour Be Stable ; il lit pourtant très bien le fichier d'export du Clos. Son nom « ancien planning » vient de l'ancienne app (Netlify Blobs).

Existe-t-il déjà un import JSON côté Be Stable ? Oui, un seul : « Reprendre une sauvegarde » (`components/bs/reprendre-sauvegarde.tsx`, Réglages, Avancé ; et le lien « J'ai une sauvegarde » à l'arrivée sans compte). Il lit le fichier de « Faire une sauvegarde » (`lib/sauvegarde.ts`) :
```
{ "app": "be-stable", "version": 3, "exportedAt": "...",
  "be-stable-data": { "state": <StableData>, "version": 6 },
  "be-stable-settings": { "state": {...}, "version": 8 } }
```
`lireSauvegarde` (`lib/domain/valider.ts`) refuse un fichier d'une version plus récente, écarte et signale les lignes illisibles (`nettoyer`), puis `reprendreSauvegarde` REMPLACE tout ce qui est ouvert (avec une confirmation qui dit ce qui change sur la facturation), passe par `migrerDonnees`, et recalcule les factures. Les VERSIONS à respecter : données 6 (`VERSION_DONNEES`), réglages 8 (`VERSION_REGLAGES`).

Conséquence pratique : le plus simple et le plus sûr est un convertisseur Clos vers fichier `be-stable-…json` au format ci-dessus (état `StableData` + réglages `capacity`, `objectiveCa`, `stableName`), repris par ce bouton existant. Il bénéficie du contrôle de lisibilité déjà là. Le revers : il remplace tout, donc à faire sur une écurie vide, ce qui est le cas (décision 4 : l'import part de zéro, rien du Clos en production).

## 4. Les pièges

1. Identifiants qui se référencent.
   - `clos_cours.clients` ne contient PAS d'identifiants de clients, seulement des NOMS. Le lien séance-client se fait par nom sans casse (`sameName`). Renommer un client passe par la RPC `clos_rename_client`, qui réécrit les noms dans `clos_cours` : un nom qui ne correspond à aucun client (fautes, anciens noms) crée des personnes en trop. Rapprocher d'abord : lister les noms de séances absents de `clos_clients`.
   - Valeur parasite : l'ancien import met `["Sans nom"]` quand une séance n'a pas de client, et crée un client « Sans nom ». À filtrer (ne pas créer la personne ; `participants: []`).
   - `clos_chevaux.client` est du TEXTE libre (propriétaire ou cavalier), sans lien d'identifiant ; la vraie relation est `clos_client_chevaux`.
   - Garder les uuid du Clos pour people, horses, pensions, prix et liens : tous les identifiants composites de Stable (`personId|horseId`, `personId|prestationId`) en dépendent. Les prestations ont des identifiants texte (`equitation`, `particulier-ab12`) qui ne correspondent pas à ceux de Stable (`prest-cours`...) : faire une table de correspondance et l'appliquer sur `seances[].prestationId`, `prixClients[].prestationId`.
   - Une pension peut avoir `cheval_id` null : Stable n'a pas de place pour elle (`horseId` requis).
2. Séances répétées. Une série = plusieurs lignes `clos_cours` qui partagent `series_id` (jamais de règle de répétition stockée). Stable fait pareil (`seriesId` par séance). Importer ligne à ligne en gardant `series_id` suffit ; ne pas régénérer de série. Plafond : 60 séances, un an (présent dans les deux apps, `MAX_SEANCES = 60`). Le « modifier les suivantes » de Stable repose sur `seriesId` et la date, donc il fonctionnera.
3. TVA.
   - Clos : TTC partout. Taux par prestation dans `clos_ecurie.tva` (relu à chaque calcul, jamais figé sur la séance), taux par pension (`clos_pensions.tva`), taux par frais (`clos_mouvements.tva`, `null` = inconnu). Les recettes ponctuelles n'ont pas de taux.
   - Stable : TTC aussi. `vatRate` est FIGÉ sur la recette à sa création (`revenuesForSeance` copie `Prestation.vatRate`). Les séances « done » importées doivent donc recevoir des recettes avec le taux de la prestation à l'import. `null` ou absent veut dire « pas dit », et 0 veut dire « sans TVA » dans les deux apps : ne jamais remplacer null par 0.
   - Les taux du Clos sont 5.5, 10, 20, 0. Le type `VatRate` de Stable (pour la facture) ne contient que 5.5/10/20, mais le champ `vatRate` des lignes accepte un nombre quelconque.
4. Montants.
   - Pas de centimes entiers : euros décimaux des deux côtés (`numeric` converti par `Number`). Arrondir avec `r2` au besoin.
   - Pension : le Clos compte le mois ENTIER dès qu'une pension couvre un jour du mois (`pensionCompte`, pas de prorata) ; Stable fait un PRORATA au jour pour le premier et le dernier mois (`montantDuMois`, `lib/domain/pensions-contrats.ts`). Le « Arrêter » du Clos met `fin = aujourd'hui` : le mois d'arrêt est compté plein au Clos, au prorata dans Stable. Les chiffres des mois de début et de fin ne retomberont pas à l'euro. À dire à Samuel (ou aligner `debut` sur le 1er et `fin` sur le dernier jour du mois pour que les deux apps donnent la même chose).
   - Stable POSTE LUI-MÊME les recettes de pension chaque mois depuis `pensions` (autopilote : `ensurePensionsContrats`, rattrapage des mois non ouverts, ids `rev-pc-<pensionId>-<AAAA-MM>`). Ne PAS créer ces recettes à l'import, sinon doublon. Le Clos, lui, ne stocke aucune recette de pension : il la calcule. Vérifier jusqu'où remonte le rattrapage (`premierMoisARattraper`, `pensionsAu`) : les mois d'avant l'import peuvent ne pas être postés.
   - Si un `clos_mouvements` de sens recette est en catégorie « pension » ET qu'il existe une `clos_pensions` pour le même cheval/mois, les deux comptent au Clos déjà ; en l'important comme `Revenue` en plus de l'autopilote, on garde le même total qu'au Clos, mais c'est probablement un doublon réel à demander à Samuel.
   - `pension_prix` et `ecurie.tarifs[formule]` : au Clos ils ne servent qu'à un total sur l'écran écurie (`pensionDe`, `ClosLayer.tsx` l. 298), PAS aux tickets ni au CA mensuel (ceux-ci lisent seulement `clos_pensions`). Mettre `Horse.pension` dans Stable ferait poster une pension chaque mois depuis `entryDate` : le CA de Stable dépasserait celui du Clos. Ne renseigner `Horse.pension` que si Samuel le veut.
   - Séances « done » : le Clos calcule le CA à la lecture (prix actuel de la prestation) ; Stable fige `unitPrice`. Si un prix a changé au Clos, le passé sera au prix d'aujourd'hui (seule information disponible).
5. Doublons des prestations par défaut de Be Stable. Une écurie neuve reçoit les prestations d'exemple (`stores/data-store.ts` l. 1336 : celles de `demo-data.ts` avec `price: 0`) : « Cours d’équitation » (id `prest-cours`, hasFormat), « Cours particulier » (`prest-particulier`), « Travail du cheval » (`prest-travail`), « Balade encadrée » (`prest-balade`). Le Clos a des prestations de mêmes noms (`equitation` « Cours d’équitation », `particulier` « Cours particulier »). Rapprocher par libellé normalisé (apostrophe ’ contre ', casse, accents, comme `importLegacy` le fait) : le prix, le taux et `active` du Clos écrasent ceux de l'exemple, en gardant l'id Stable ; les prestations d'exemple sans équivalent au Clos et sans séance sont à retirer (ou désactiver). Faire de même pour les colonnes du tableau : une écurie neuve a déjà « À faire / En cours / Fait » (`list-todo`, `list-doing`, `list-done`) : remplacer par celles du Clos (ou rapprocher « Fait » par `isDone`) pour ne pas avoir deux « Fait ». Les catégories de recettes/dépenses sont aussi préremplies (`DEFAULT_REVENUE_CATEGORIES`, 8 ; `DEFAULT_EXPENSE_CATEGORIES`) : rapprocher plutôt que recréer (« Pension », « Cours », « Demi-pension », « Foin », « Assurance »...).
6. Séances « done » : pour Stable, une séance faite = séance + recettes (`validateSeance` fait `revenuesForSeance`). Importer seulement `seances[].status = "done"` sans les recettes donnerait un CA à 0 dans Stable. Générer les recettes avec `revenuesForSeance` (catégorie « Cours », `payer`, `seanceId`, `vatRate`), avec des identifiants déterministes (par exemple `rev-clos-<seanceId>-<n>`) pour pouvoir rejouer l'import. Règle de Stable : pas de recette si prix 0 (`unitPrice <= 0` et aucun prix propre). Prestations à prix null au Clos donneraient 0 € : à signaler.
7. Séances « planned » dans le passé : au Clos elles s'affichent « À valider » ; Stable fait pareil (`seanceToValidate`). Elles ne créent pas de recette tant qu'on ne valide pas. Cohérent, mais le nombre peut surprendre le jour de l'import.
8. Données de démo à ne pas importer. Le mode démo du Clos (`lib/demo.ts`, `?demo`, seulement en `NODE_ENV=development`) charge des données en mémoire sans aucune écriture : il n'écrit pas dans Supabase. Mais ses identifiants (`demo-…`, `cl-0`, `h-3`, `pe-1`, noms Claire, Hugo, Ulysse, Tornade...) montrent ce qu'il faut reconnaître. Au moment de lire la base : ne rien prendre dont l'id commence par `demo-`. Côté Stable, l'écurie d'exemple (« Les Trois Pommiers », 12 mois de données générées, `buildDemoData`) ne doit pas rester sous l'import : vérifier que la session est un compte (ou « locale ») vierge, pas la démo, avant de reprendre le fichier. Le garde-fou : pas de `rev-`/`demo-stable` d'exemple dans le résultat sauf le `stableId` constant.
9. Données d'audit et de suivi : `clos_audits.resultat` et `clos_bilan_taches` ne sont pas importés ; `clos_audits.cible` contient des infos publiques (nom, site, Facebook) sans secret ; `gcal_tokens` ne doit jamais sortir.
10. Rien d'autre que du texte : le Clos interdit la virgule dans un nom de client (champ `clients` séparé par virgule dans l'ancien format) ; Stable aussi traite une virgule comme non-nom (`proprio.ts`). Les noms viennent donc propres.
11. Fuseau : `due_at` (clos_tasks), `created_at`, `done_at` sont des instants UTC ; les dates de séance sont des chaînes locales sans fuseau (le Clos évite UTC exprès, `isoDay`). Ne convertir que les instants.
12. Doublon d'identité du compte : `clos_team` (e-mails) contient les accès de l'équipe ; les comptes de Samuel, Vérane, Fabien viennent de bestable.fr, pas de cet import.

## 5. Le bug de l'onglet Chevaux (`~/stable-preprod/app/(app)/chevaux/page.tsx`)

Lecture exacte, lignes 56 à 90 :
```
57  type Vue = "chevaux" | "clients";
59  function Vues() {
60    const router = useRouter();
61    const brut = useSearchParams().get("vue");
62    const [vue, setVue] = useState<Vue>(brut === "chevaux" ? "chevaux" : "clients");
63    const choisir = (v: Vue) => {
64      setVue(v);
65      router.replace(`/chevaux?vue=${v}`, { scroll: false });
66    };
67    const bascule = ( <Seg<Vue> value={vue} onChange={choisir} ... options clients, chevaux /> );
79    const poser = useAideIci((s) => s.poser);
80    useEffect(() => { poser(vue); return () => poser(null); }, [vue, poser]);
84    useTitreOnglet(vue === "chevaux" ? "Chevaux" : null);
85    const versChevaux = () => { choisir("chevaux"); window.scrollTo({ top: 0 }); };
89    return vue === "clients" ? <Clients bascule={bascule} versChevaux={versChevaux} /> : <Chevaux bascule={bascule} />;
```
- Comment la vue est lue : `useSearchParams().get("vue")` (ligne 61) donne `brut`, mais `brut` n'est consulté QU'À L'INITIALISATION de `useState` (ligne 62) : l'initialiseur ne tourne qu'au montage du composant. Après, la vue est la variable d'état `vue`, jamais resynchronisée avec l'adresse (aucun `useEffect` ne regarde `brut`).
- Comment les onglets changent l'adresse : `Seg` (`components/carnet/ui.tsx` l. 322) appelle `onChange` au clic ou aux flèches ; `choisir` fait `setVue(v)` puis `router.replace('/chevaux?vue=…', { scroll: false })` (remplace l'entrée d'historique, sans défilement). `versChevaux` (bouton « voir les chevaux » de la vue Clients) passe par le même `choisir`.
- Conséquence lue dans le code : l'adresse est écrite par l'état, jamais l'inverse. Toute navigation qui change `?vue=` sans passer par `choisir` (lien du menu `Link href="/chevaux?vue=clients"` dans `shell.tsx` l. 197 et `desk.tsx` l. 91, 282, 304, 440 ; Retour du navigateur ; lien externe) ne change pas `vue` si la page reste montée ; `/clients` (page de redirection, `app/(app)/clients/page.tsx`) envoie vers `/chevaux?vue=clients`.
- Le symptôme décrit par l'inventaire (I-048) : le toucher sur « Chevaux » change l'adresse mais la liste reste celle des clients, un rechargement montre les chevaux. Point d'attention : dans le code lu, `choisir` appelle bien `setVue(v)` avant `router.replace`, donc l'état local DEVRAIT basculer à lui seul. Le symptôme implique donc qu'un remontage du composant suit le `router.replace` (l'initialiseur est alors relancé et relit `brut`, éventuellement encore à l'ancienne valeur « clients » le temps que `useSearchParams` se mette à jour, ou `Suspense` de la ligne 52 se suspend de nouveau sur le changement de paramètre) et remet `vue` à « clients ». Je n'ai pas pu l'exécuter pour trancher entre ces explications ; c'est à vérifier à l'écran (par exemple en journalisant le montage de `Vues` et la valeur de `brut`).
- Correction qui supprime la cause dans les deux cas : ne plus avoir d'état séparé, dériver la vue de l'adresse (`const vue: Vue = brut === "chevaux" ? "chevaux" : "clients"`) et faire de `choisir` seulement un `router.replace` (ou `push`). Variante si on veut garder la réactivité immédiate : garder l'état et ajouter `useEffect(() => setVue(brut === "chevaux" ? "chevaux" : "clients"), [brut])`. Le test qui le prouve : toucher Chevaux puis Clients puis Chevaux, puis Retour du navigateur, puis cliquer « Mon écurie » du menu pendant qu'on est sur Chevaux, et vérifier à chaque fois que la liste, le titre d'onglet (`useTitreOnglet`) et l'aide (`useAideIci`) suivent.
