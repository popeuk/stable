---
titre: "Fiches client et cheval du Clos : ce qu'il faut reprendre"
created: 2026-11-28
modified: 2026-11-28
tags:
  - sujet/bestable
---

# Fiches client et cheval du Clos : ce qu'il faut reprendre dans app.bestable.fr

Recherche en lecture seule. Clos : `~/Dreadsprint-v2` (branche `claude/be-stable-etape-1`). Be Stable : `~/stable-preprod` (branche `claude/reprise-clos`, 3 dossiers non suivis sans rapport : `deploiement/vps/rdv/`, `maquettes/presence/`, `maquettes/vitrine-presence/`).

## 1. Dans l'app du Clos

### 1.1 Où c'est

- Fiche client : `components/ClientLayer.tsx` (511 lignes). Les trois blocs sont rendus dans cet ordre, l. 189 à 191 : `SesPensions`, `SesPrix`, `SesChevaux`. Juste avant : le détail du mois (l. 158 à 187). Juste après : `ClientInfos` (« Ses coordonnées », l. 443) et `ClientGestes` (Renommer, Retirer de la liste, l. 485).
- Le haut de fiche (`FicheHaut`, `components/Fiche.tsx`) montre déjà les chevaux du client en puces vertes (l. 117 à 125) : initiale, nom, petit texte « propriétaire » / « demi-pension » / « cavalier », un toucher ouvre le cheval.
- Fonctions du magasin : `lib/clos.ts` : `addPension` l. 1251, `updatePension` l. 1263, `removePension` l. 1274, `lierCheval` l. 1309, `delierCheval` l. 1320, `setPrixClient` l. 1333. Types : `Pension` l. 257, `PrixClient` l. 269, `Lien`/`LIENS`/`ClientCheval` l. 129 à 139.
- Calculs : `lib/ticket.ts` : `pensionCompte` l. 215, `pensionsDuMois` l. 222, `ticketDuCheval` (lignes pension, l. 85 à 92), `cavaliersDe` l. 123. Prix propre : `lib/clos.ts` `prixCavalier` l. 1531 et `montantCours` l. 1544.
- Tables Supabase : `clos_pensions`, `clos_client_chevaux`, `clos_client_prix`.
- Styles : `app/presence.css` l. 705 à 723 (pen-*, prix-ligne) ; `app/globals.css` l. 7954 à 8090 (ec-list, ec-row, ec-inline, ec-btn, ec-choice, ec-price, ec-quote…).
- Aucune feuille du bas : tout se déplie dans la liste. Un composant `run(fn)` (l. 38 à 47) avale les erreurs du magasin et les affiche dans un `<p className="ec-msg" role="alert">` en haut de fiche (l. 156).

### 1.2 « Ses pensions » (`SesPensions`, l. 338 à 441)

Titre : `Ses pensions` (h2 dans `ec-sec-h`).

Liste (l. 348 à 350) : toutes les pensions du client, en cours d'abord (`fin == null` avant), puis par début décroissant.

Ligne (l. 370 à 393) :
- Ligne 1 : `{label || "Pension"} · {nom du cheval}`. Nom du cheval : « cheval retiré » si l'id est inconnu, « sans cheval » si `cheval_id` est nul (l. 364).
- Ligne 2 : `depuis le 12 sept. 2026` ou `du 12 sept. 2026 au 28 nov. 2026`, puis ` · TVA 20 %` (virgule pour 5,5) ou ` · TVA à renseigner` quand `tva == null` (l. 375).
- À droite : `150 €/mois` (`.pen-prix`, petit « /mois »).
- Pension en cours : bouton `Arrêter` (ghost). Un toucher l'échange contre deux boutons `Non` et `Arrêter` (confirmation en ligne, pas de phrase). « Arrêter » appelle `updatePension(id, { fin: today })` (l. 382).
- Pension finie : ligne grisée (`finie`, opacité 0,6) et croix, `aria-label="Supprimer cette pension"`, qui appelle `removePension`. Pas de confirmation.

Geste « Ajouter une pension » :
- Déclencheur : rangée `+ Ajouter une pension` (l. 431 à 434). Si l'écurie n'a aucun cheval actif, à la place : `Ajoute d'abord ses chevaux dans Mon écurie, Chevaux.` (l. 436).
- Champs du formulaire (`pen-form`, l. 395 à 429), valeurs par défaut (`vide`, l. 351) :
  1. `Cheval` : `<select>` des chevaux actifs ; ses chevaux liés d'abord, puis l'ordre alphabétique (l. 345 à 347) ; le premier est présélectionné (`f.cheval || chevaux[0]?.id`).
  2. `Formule` : champ texte libre avec `datalist` : « Pension écurie active », « Pension travail », « Retraite », « Demi-pension ». Placeholder : `Pension écurie active`. Vide accepté (enregistré à `null`, affiché « Pension »).
  3. `Prix par mois (TTC)` : `inputMode="decimal"`, placeholder `€`, virgule acceptée (`replace(",", ".")`).
  4. `Depuis le` : `type="date"`, défaut aujourd'hui (`isoDay(new Date())`).
  5. `TVA comprise` : choix radio parmi `20 %`, `10 %`, `5,5 %`, `0 %`, `?` (valeur null). Défaut : 20 %.
- Boutons : `Annuler` (ghost) et `Ajouter la pension`, désactivé tant que `!(prix > 0)` ou sans cheval.
- À l'enregistrement : `addPension({ client_id, cheval_id: f.cheval || chevaux[0]?.id || null, label, prix, tva, debut: f.debut || today })`. Le magasin refuse un prix nul (`"Indique le prix de la pension par mois."`), met `label` à null si vide, `fin: null`. Insertion Supabase puis `refresh()`. Succès : le formulaire se ferme et se vide. Échec : le message s'affiche en haut de fiche.
- Effet sur les chiffres : une pension compte un mois si `debut <= dernier jour du mois` et (`fin` nul ou `fin >= premier jour`). Elle compte le mois ENTIER, sans prorata. Elle apparaît dans « Ce mois-ci, en détail » (groupe « pension », sous-titre « chaque mois », pastille « P »), dans le ticket du cheval (ligne « {formule} · {client} ») et dans le chiffre du client.

### 1.3 « Ses prix » (`SesPrix` + `PrixLigne`, l. 280 à 336)

- Titre : `Ses prix`. Une ligne par prestation ACTIVE (`clos.prestations.filter(active)`).
- Ligne : nom de la prestation ; sous-titre `prix habituel` ou, si un prix propre existe, `prix propre · habituel 25 €` (ou `non fixé`). À droite un champ `€`, placeholder = le prix habituel ou un tiret (le Clos). Une ligne avec prix propre est « rose » (`.prix-ligne.propre` : méta en `--rose-ink`, anneau rose autour du champ).
- Saisie : virgule acceptée. Enregistrement à la sortie du champ ou à Entrée. Vide = retire le prix propre (`setPrixClient(…, null)`). Valeur invalide ou négative : le champ revient à l'ancienne valeur, sans message. Valeur inchangée : rien.
- Phrase fixe sous la liste : `Laisse vide pour le prix habituel. Un prix propre compte dans tous ses cours, même collectifs.`
- Effet : `prixCavalier(prestations, prestation_id, nom)` rend le prix propre sinon celui de la prestation. Le Clos recalcule en direct, par NOM de client (`sameName`), jamais figé. `montantCours` additionne chaque cavalier à son prix.

### 1.4 « Ses chevaux » (`SesChevaux`, l. 202 à 278)

- Titre : `Ses chevaux`. Liste des liens du client vers des chevaux actifs.
- Ligne : portrait (tête de robe, un toucher ouvre le cheval, `aria-label="Ouvrir le ticket de {nom}"`), nom (lien), trois boutons radio `propriétaire` / `demi-pension` / `cavalier` (`LIENS`, groupe `aria-label="Lien avec {nom}"`) : un toucher change le lien tout de suite (`lierCheval` en upsert). Croix `Délier {nom}` : `delierCheval`, sans confirmation.
- Geste « Relier un cheval » : rangée `+ Relier un cheval` visible seulement s'il reste des chevaux libres (actifs et pas déjà reliés). Elle ouvre une ligne de formulaire : `<select aria-label="Cheval">` des chevaux libres (le premier par défaut), trois choix `aria-label="Lien"` (défaut `cavalier`), boutons `Annuler` et `Relier` (désactivé sans cheval libre). `relier()` appelle `lierCheval(clientId, hid, lien)` puis referme.
- Phrase vide : s'il n'y a ni lien ni cheval libre : `Ajoute d'abord tes chevaux dans Mon écurie, Chevaux.` (l. 273).
- Plusieurs cavaliers par cheval : OUI. La clé est (client, cheval). Rien n'empêche deux « propriétaire » sur le même cheval (aucune règle d'unicité).
- Phrase de l'onglet Chevaux de Mon écurie (`EcurieLayer.tsx` l. 321) : `Les cavaliers se relient depuis la fiche de chaque client : propriétaire, demi-pension ou cavalier. Un cheval peut en avoir plusieurs.`

### 1.5 Côté fiche cheval du Clos

- `ChevalLayer.tsx` : les cavaliers (`cavaliersDe`, l. 71 : propriétaire, puis demi-pension, puis cavalier, puis alphabétique, clients actifs seulement) ne sont que des puces dans le haut (l. 118 à 126) qui ouvrent le client. Aucun bouton pour lier depuis le cheval.
- Pensions du cheval : seulement les lignes du ticket du mois (« Il rapporte »). Phrase vide (l. 157) : `Aucune pension, aucun frais en {mois}. Ajoute sa pension depuis la fiche de son cavalier, ou un frais ici.`
- Liste des chevaux (`EcurieLayer.tsx` l. 259 à 280) : sous chaque cheval, les cavaliers en petit (nom + lien si différent de cavalier), ou `Aucun cavalier lié`.
- Retirer un client ou un cheval (`retireClient` l. 745, `retireCheval` l. 1003) : simple `active = false`. Rien n'est supprimé, les pensions et liens restent, et le Clos filtre les inactifs à l'affichage.

## 2. Dans app.bestable.fr

### 2.1 Les trois modèles

Types (`lib/domain/types.ts`) :
- `LienRole = "proprietaire" | "demi-pension" | "cavalier"` (l. 386). `HorseLink { id: "personId|horseId"; personId; horseId; role }` (l. 387).
- `PrixClient { id: "personId|prestationId"; personId; prestationId; price }` (l. 372).
- `PensionContrat { id; horseId; personId?; label?; amount; vatRate?: number | null; startDate; endDate?: ISODate | null }` (l. 402). `horseId` est OBLIGATOIRE (le validateur `valider.ts` l. 95 écarte une pension sans `horseId` texte, sans `amount` nombre ou sans `startDate` valide).
- `StableData.horseLinks?`, `pensions?`, `prixClients?` (l. 726 à 730). `Revenue.pensionId?`, `Revenue.vatRate?` (l. 94, 100). `Participant.unitPrice?` (l. 452).
- Format de sauvegarde : version 6 (data-store.ts l. 329), listes facultatives.

`lib/domain/liens.ts` :
- `lienId(personId, horseId): string`
- `liensDuCheval(data: Pick<StableData,"horses"|"people"|"horseLinks">, horseId): HorseLink[]` : les liens notés, plus le propriétaire déduit de `Horse.ownerName` s'il n'y a aucun lien « proprietaire » noté ; trié propriétaire, demi-pension, cavalier.
- `chevauxDe(data, personId): HorseLink[]`
- `avecLien(links: HorseLink[] | undefined, personId, horseId, role: LienRole | null): HorseLink[]` : un seul lien par (personne, cheval), `null` le retire.

`lib/domain/prix-client.ts` :
- `prixPropre(data: Pick<StableData,"prixClients">, personId, prestationId): number | undefined`
- `avecPrixClient(list, personId, prestationId, price: number | null): PrixClient[]` : retire si `null`, non fini ou négatif ; accepte 0.
- `figerPrixPropres(participants: Participant[], data, prestationId): Participant[]` : pose `unitPrice` sur les inscrits qui n'en ont pas et qui ont un prix propre ; rend la même liste si rien ne change.
- `prixDe(p: Pick<Participant,"unitPrice">, unitPrice: number): number`

`lib/domain/pensions-contrats.ts` :
- `pensionContratRevenueId(pensionId, monthKey): string` = `rev-pc-${pensionId}-${monthKey}`
- `pensionCourt(p: Pick<PensionContrat,"startDate"|"endDate">, monthKey): boolean`
- `pensionsDuMois(data: Pick<StableData,"pensions">, monthKey): PensionContrat[]` (filtre `amount > 0`) : exporté, appelé nulle part.
- `chevauxAvecContrat` : retiré le 28 novembre 2026 (doublon ; autopilot.ts fait le calcul lui-même). À sa place, `horsDePeriode(data, pris): Set<string>` : les recettes `rev-pc-` non facturées hors de la période de leur pension (ou sans pension), retirées par `runAutopilot`.
- `montantDuMois(p: Pick<PensionContrat,"amount"|"startDate"|"endDate">, monthKey): { amount; debut; note? } | null` : entier ou prorata des jours ; note « Pension du 15 au 30 septembre ».
- `payeurDe(p, data: Pick<StableData,"horses"|"people">): string | undefined` : la personne de la pension, sinon le propriétaire (`ownerName`, la seule règle depuis le 28 novembre 2026 ; un lien « proprietaire » qui le contredit est ignoré par `liensDuCheval`).
- `ensurePensionsContrats(data, today, dismissed = [], depuis?): Revenue[]`.

Déjà testé (`tests/unit/domain/modele-clos.test.ts`, 17 tests utiles) : déduction du propriétaire ; propriétaire noté + demi-pension, ordre ; un seul lien par personne et cheval ; prix propre posé, lu, retiré, figé sur l'inscrit ; recette d'une séance au prix de chacun avec le taux de la prestation ; `pensionCourt` et `montantDuMois` (prorata début 15 sept, fin 10 nov) ; `ensurePensionsContrats` (payeur, taux, sans doublon, ligne supprimée qui ne revient pas) ; payeur par défaut = propriétaire ; `ensurePensions` qui ne poste plus `Horse.pension` si une pension saisie existe ; non-doublon le mois de la bascule ; TVA du mois ; lecture des listes (`nettoyer`). Aussi `tests/unit/import/clos-convertir.test.ts`.
NON testé : toutes les actions du magasin (setLien, setPrixClient, les 4 actions de pension), tout écran, `payeurDe` avec `personId` pointant vers une personne supprimée, `pensionsDuMois`, `chevauxAvecContrat`. Pas de test d'écran (`tests/unit/app/` ne contient que des tests de pages techniques, dont `chevaux-vue.test.tsx` et `poids-accueil.test.ts`).

### 2.2 Les actions du magasin zustand (`stores/data-store.ts`)

Elles EXISTENT toutes (déclarations l. 218 à 228, code l. 961 à 1011) mais aucun composant ne les appelle :
- `setLien(personId, horseId, role | null)` : `avecLien`. Rien d'autre (ne touche pas `Horse.ownerName`).
- `setPrixClient(personId, prestationId, price | null)` : `avecPrixClient`, puis les séances `planned` à venir (`date >= aujourd'hui`) de cette prestation où le client est inscrit reçoivent ou perdent leur `unitPrice`, `rev + 1`.
- `addPensionContrat(p: Omit<PensionContrat,"id">, today): string` : génère l'id `pension-…`, puis `runAutopilot(today)`.
- `updatePensionContrat(id, patch, today)` : supprime les recettes de cette pension du mois courant et des suivants, puis `runAutopilot(today)`.
- `arreterPensionContrat(id, fin)` : pose `endDate = fin`, supprime les recettes `pensionId` dont le mois est >= au mois de `fin`. Ne relance pas l'autopilote.
- `retirerPensionContrat(id, today)` : supprime la pension et ses recettes du mois courant et des suivants (le passé reste).
- Utiles autour : `ensurePerson(name, role): string` (l. 891), `updatePerson`, `setOwner(horseId, name|null)` (l. 914, rend une fonction d'annulation), `deleteHorse` (l. 475), `archiveHorse` (l. 447), `deletePerson` (l. 948), `runAutopilot` (l. 706).
- Il n'existe pas d'action pour supprimer en bloc les pensions, liens ou prix d'un client ou d'un cheval.

### 2.3 La fiche client actuelle (`app/(app)/client/page.tsx`, 760 lignes)

- Route `/client?c=<nom>&mois=AAAA-MM` (ancien `?nom=` accepté). Enveloppe `ClientGate` puis `Suspense` puis `FicheRoute` (l. 40 à 90). Layout : `layout.tsx` (titre « Fiche client »).
- La fiche est identifiée par le NOM, pas par l'id : `Fiche({nom, mois})` (l. 104). Le client est `person = people.find(name === nom)` ; il peut ne pas exister (un propriétaire noté seulement sur son cheval). Écrire dans le magasin passe par `pid()` (l. 157) : `person?.id ?? ensurePerson(nom, role)`. Les nouveaux blocs doivent faire pareil.
- Style de la DA du Clos : `QUATRE_PARTIES` (`NEXT_PUBLIC_QUATRE=1`, préprod seulement, `lib/fonctions.ts` l. 52) affiche `FicheHaut` (l. 226) et la classe `da-fiche` (l. 285). `FACTURATION` masque la facturation. Sans QUATRE, l'ancienne carte `cl-id` / `cl-due`.
- Structure dans l'ordre :
  1. `FicheHaut` (aplat vert : visuel, nom, méta, gestes Appeler/Message/E-mail/Notes, mois, phrase, chiffre, 6 barres), l. 226 à 283.
  2. Ancien haut (si pas QUATRE), carte « due » ou « te rapporte », gestes (`cl-qa`).
  3. `cl-key` (l. 416) : téléphone, chevaux (liens `/ticket?id=` + bouton « Ajouter un cheval » qui ouvre la feuille `chevaux`), dernière note.
  4. `<SaFormule nom role />` (l. 451, `components/bs/formule.tsx`) : bloc « Sa formule », rien si aucun forfait.
  5. `cl-blk` du mois (l. 453) : lignes `Ligne` (× pour retirer sauf pension, `fixe()` l. 76), paiements, facture.
  6. « Les mois d'avant » (l. 506), lien « Revenir à … » (l. 530).
  7. `cl-blk cl-infos` « Ses infos » (l. 537) : nom, téléphone, e-mail, adresse, « Paie à la séance ».
  8. Feuilles portail : `part`, `chevaux` (`ChevauxDuClient`, l. 595), `facturee`, `notes`. Le type `Ouverte = null | "part" | "notes" | "chevaux"` (l. 101) est l'endroit où ajouter les nouvelles feuilles.
- Où insérer : trois blocs `cl-blk` entre `<SaFormule>` (l. 451) et le bloc du mois (l. 453), ou entre les mois d'avant et « Ses infos » (avant l. 537). Le Clos les met sous le détail du mois et avant les coordonnées : l'équivalent est juste avant « Ses infos ».
- Composants disponibles :
  - Feuille du bas : `Feuille` privée dans `client/page.tsx` l. 677, copie dans `choisir-proprio.tsx` l. 140, et `FeuilleMoyen` exportée de `components/bs/moyen-paiement.tsx` l. 59. Toutes : portail `.carnet.carnet-portal > .sheet-wrap.open > .scrim + .sheet[role=dialog]`, `.grab`, `.shd` (titre + `x`), contenu en `.pad`, et `useFeuille(onClose, { verrou: true, premier? })` (`components/bs/feuille.ts` : focus, Tab piégé, Échap, retour Android). Aussi `feuille-confirmer.tsx` et `feuille-question.tsx` (non lues en détail).
  - Champs : `<label className="field"><span>…</span><input className="input" …/></label>`, `select.input`, `textarea.input`. Montants : `saisieMontant`, `lireMontant`, `montantOuZero`, `montantEnTexte` (`lib/utils/montant`). Exemple de montant avec « € » : `<label className="input cl-amtin"><input …/><span className="u">€</span></label>` (PartSheet, l. 719 environ).
  - Choix : `Seg<T>` (`components/carnet/ui.tsx` l. 322, radiogroup avec flèches), `Chips<T>` (l. 343), `.chip.on` + `aria-pressed`. Choix de jour : `JourChoix` (`jour-paiement.tsx`, Aujourd'hui / Hier / Avant-hier / Autre jour, mais son `max={today}` interdit une date future : pas fait pour « depuis quand » à venir).
  - Boutons : `.btn`, `.btn.line`, `.btn.ghost`, `.btn.danger`, `.btn.full`.
  - Sélecteur de cheval `components/bs/choisir-proprio.tsx` : `ChoisirProprio` (champ « Son propriétaire », puces de clients) et `ChevauxDuClient` (feuille « Les chevaux de {prénom} »). ATTENTION : `ChevauxDuClient` relie par `setOwner` (donc `Horse.ownerName`, propriétaire seulement), regroupe en « Son cheval / Ses chevaux », « Sans propriétaire », « Chez d'autres propriétaires » (confirmation pour prendre un cheval à un autre), et « Nouveau cheval ». Il ne connaît ni demi-pension, ni cavalier, ni `horseLinks`. Il est utilisé par la fiche client (l. 595) et par `chevaux/page.tsx` l. 293.
  - Retour utilisateur : `useUiStore().say(html, undo)` (toast avec Annuler) ; `esc()` pour échapper.
  - Formatage : `eur`, `eurc`, `sg`, `sgc`, `ini`, `Face`, `Ic`.
- À prendre côté Clos mais absent ici : le formulaire de pension en cinq champs, la liste d'une ligne par prestation avec champ prix, les trois boutons de lien par cheval.

### 2.4 La fiche cheval (`/ticket`, `app/(app)/ticket/page.tsx`, 461 lignes ; `/cheval` redirige vers `/ticket`)

- Montre : `horse.pensionType`, `propriétaire {ownerName}` dans la méta (l. 130 à 131), un geste « {prénom du propriétaire} » (lien vers `/client?c=`) l. 370, « Sa fiche » (`/saisie/cheval?edit=`), trois onglets Argent / Carnet / Planning, puis `<Identite>` (l. 337, 410, 435).
- Ne montre PAS : les liens (`horseLinks`), les cavaliers, les pensions saisies (seulement les recettes déjà postées dans le ticket du mois). Une phrase vide (l. 166) dit : « Rien de noté ce mois-ci. Ajoute sa pension ou un soin pour remplir sa fiche. »
- Aucun consommateur de `liensDuCheval` ni `chevauxDe` hors `payeurDe`.
- La liste Chevaux de Mon écurie (`chevaux/page.tsx` l. 682 et 740) ne montre que `ownerName`.

### 2.5 Pensions par payeur : comment elles se postent, et l'arrêt

- Autopilote : `components/ed/autopilot.tsx` appelle `runAutopilot(localToday())` à l'ouverture et à chaque retour au premier plan. `runAutopilot` (data-store l. 706 à 735) calcule `depuis = premierMoisARattraper(s, today, s.pensionsAu)` puis ajoute `ensurePensions` (Horse.pension) + `ensurePensionsContrats` + `ensureForfaits`, et pose `pensionsAu = mois courant`.
- `premierMoisARattraper` (autopilot.ts l. 132) : `vuJusquA` s'il est antérieur au mois courant, sinon le mois courant. `moisEntre` plafonne à 24 mois. Donc une pension ajoutée avec un début passé ne génère que le mois courant, ni les mois passés.
- `ensurePensionsContrats` : une recette par (pension, mois) avec id `rev-pc-{pensionId}-{AAAA-MM}`, catégorie « Pension » (rien si elle n'existe pas), `source: "recurring"`, `payer` (nom), `pensionId`, `vatRate` seulement si non nul (TVA non dite reste non dite), `date` = premier jour compté du mois, `note` = note de prorata sinon `label`. Saute le mois courant tant que `startDate > today`. Prorata : début ET fin de mois comptés au jour.
- Arrêt : `arreterPensionContrat(id, fin)` : met `endDate = fin` et supprime les recettes de mois >= mois de `fin`, y compris celles déjà facturées (aucun contrôle `recettesFacturees`, alors que `setPension` de `Horse.pension` en fait un). Le mois de `fin` n'est reposté (au prorata jusqu'à `fin` incluse) qu'au prochain passage de l'autopilote, et seulement si ce mois est le mois courant.
- Comparaison Clos : `fin = aujourd'hui`, et le Clos compte le mois entier même après `fin`. Be Stable comptera au prorata (le convertisseur l'a déjà noté, `convertir.ts` l. 536).

### 2.6 Prix propre figé dans une séance

- `addSeances` (data-store l. 1052) : `figerPrixPropres(base.participants, s, base.prestationId)` à la création. `updateSeance` (l. 1073) : seulement si `patch.participants` change. `setPrixClient` (l. 963) : réécrit les séances `planned` à venir (celles d'aujourd'hui ou après).
- Lecture : `prixDe(p, s.unitPrice)` dans `seances.ts` l. 62 (`seanceAmount`) et l. 89 à 99 (`revenuesForSeance`, qui rend une recette par payant avec le `vatRate` de la prestation), `components/bs/seance-sheet.tsx` l. 99 (montant de l'appel), `components/da/journee-temps.tsx` l. 93 (le prix par cavalier dans la journée).
- Le prix est donc figé À L'INSCRIPTION (changer un prix ne réécrit pas le passé validé) ; le Clos recalcule toujours en direct, par nom.
- Trous : une séance passée encore `planned` (non validée) garde l'ancien prix (la condition `x.date < today` l'exclut) ; changer la prestation d'une séance (`prestationId`) garde le `unitPrice` de l'ancienne ; `setPrixClient(null)` efface aussi un `unitPrice` posé à la main (mais aucun écran n'en pose).

### 2.7 L'ancien `Horse.pension` et les pensions par payeur

- `ensurePensions` (autopilot.ts l. 53 et 66) ignore tout cheval qui a AU MOINS une `PensionContrat`, peu importe ses dates. `Horse.pension` reste affiché partout (ticket l. 85, chevaux/page.tsx l. 609, leviers, scénario, bilan, `vault.ts`, `saisie/cheval/page.tsx` l. 84 qui permet de le modifier).
- Règle de non-doublon à la bascule (`ensurePensionsContrats`) : le mois où une recette « Pension » sans `pensionId` existe déjà pour le cheval, et que le cheval n'a QU'UNE pension saisie, la pension saisie n'est pas postée. Avec deux pensions saisies, les deux sont postées EN PLUS de l'ancienne recette : double comptage ce mois-là.
- Après la fin d'une pension (ou toutes), `Horse.pension` ne reprend pas : le cheval reste dans `avecContrat`. Perte silencieuse, pas un doublon.
- Les chiffres lisent `Horse.pension` comme « prix de la place » (leviers, bilan) : avec deux payeurs à 200 et 190, `Horse.pension` peut rester 390 ou valoir autre chose.

### 2.8 DA

- `app/da.css` (539 l.) : en-tête (l. 1 à 14) : « Les champs (saisie, listes, formulaires) gardent le style du carnet : c'est ce que Samuel garde de l'app d'avant. Rien ici ne touche .field, input, select ni textarea. » Spec : `docs/superpowers/specs/2026-11-28-reprise-clos-design.md` l. 64 à 65.
- Variables : `--da-ombre-carte`, `--da-ombre-haute`, `--da-ease` (sous `.carnet`), plus `--vert`, `--vert-deep`, `--rose`, `--on-vert`, `--sheet`, `--paper`, `--mist`, `--line`, `--line2`, `--ink`, `--ink2`, `--ink3`, `--bloc-r`, `--ctl-r`, `--gut`.
- Classes pour les blocs de fiche :
  - `.carnet .da-fh` + `.da-fh-id`, `-meta`, `-visuel`, `-avatar`, `-gestes` (`.principal`, `.pointille`), `-mois`, `-nav`, `-phrase`, `-chiffre` (`.neg`), `-detail`, `-barres` (l. 40 à 120 de da.css).
  - Corps de fiche : `.carnet .da-fiche .cl-blk { margin: 14px var(--gut) 0; padding: 14px 16px 10px; border-radius: var(--bloc-r); background: var(--sheet); box-shadow: var(--da-ombre-carte); }`, `.da-fiche .cl-blk h3` (18px, 760), `.da-fiche .cl-key` (l. 247 à 250), et en ≥1024 px marges nulles.
  - Cartes et listes : `.da-carte` (l. 83), `.da-sec-h` (l. 84), `.da-onglets` (l. 75), `.da-ec .sec`, `.cl-rows`, `.cl-row` (l. 164 à 202).
- Les nouveaux blocs doivent donc être des `<div className="cl-blk">` dans un écran `da-fiche` : ils prennent la carte du Clos sans CSS en plus. Pour les lignes : `.cl-ln` (client.css l. 40), `.cl-auto` (texte gris explicatif, l. 39), `.cl-hint` (l. 46), `.cl-pd` (ligne libellé / montant, l. 47), `.cl-acts` (deux boutons, l. 32). « Sa formule » est déjà le modèle d'un bloc à choix (`fo-blk`, `fo-row`, `Seg`, `chip` dans `formule.tsx`). `pp-*` (proprio.css) pour les lignes avec tête de cheval (`pp-row`, `pp-rt`, `pp-x`, `pp-h`, `pp-conf`, `pp-cacts`).
- Règle appliquée : l'aspect (carte, titre h3, couleurs, rose du prix propre) vient de la DA du Clos ; les champs, `select`, listes de choix (`Seg`, `chip`, `radio`), boutons `.btn` et le formulaire de la feuille gardent le style carnet. On ne reprend donc ni `ec-inline`, ni `ec-choice`, ni `ec-price`, ni `ec-btn` du Clos. Pour la couleur du prix propre : utiliser une classe nouvelle dans `client.css` ou `da.css` (par exemple `.cl-ln.propre`) avec `--rose` / `--rose-ink`, sans toucher `.input`.

## 3. Pièges

1. Identifiants. Les liens et prix portent des id composites (`personId|horseId`, `personId|prestationId`), les pensions un id `pension-…`. Le Clos utilise `client_id` et un UUID. La fiche Be Stable est par nom : toujours passer par `pid()` (ensurePerson) avant d'écrire, sinon un client sans fiche n'a pas d'id. Un renommage ne casse rien (id) mais `renommerClient` change `Revenue.payer` : les recettes déjà postées suivent.
2. TVA non dite doit rester non dite. Le Clos met 20 % par défaut ; Be Stable doit proposer « ? » (valeur absente) par défaut, écrire `vatRate` seulement si une valeur est choisie, et n'écrire jamais 0 pour « pas dit ». Affichage : `TVA à renseigner` comme le Clos quand `vatRate == null`. `0 %` est un vrai choix (sans TVA).
3. Pension sans cheval. `PensionContrat.horseId` est obligatoire et le validateur écarte les pensions sans cheval ; l'import les laisse de côté et les compte. Le Clos, lui, accepte `cheval_id` nul (« sans cheval »). Le formulaire doit exiger un cheval (désactiver sans cheval, comme le Clos désactive sans chevaux) et la phrase vide doit pointer vers Mon écurie, Chevaux. Si on veut offrir « ajouter un cheval » depuis le formulaire, passer par `/saisie/cheval`.
4. Pension sur un cheval supprimé. `deleteHorse` (l. 475) retire recettes et frais du cheval mais pas ses pensions ni ses liens. `ensurePensionsContrats` ne vérifie pas que le cheval existe : il reposterait des recettes avec `horseId` fantôme et `stableId: ""`. À corriger (nettoyer ou filtrer) avant d'exposer l'écran.
5. Cheval parti (archivé) avec pension en cours. `ensurePensionsContrats` n'utilise pas les séjours (`exitDate`) : la pension continue d'être postée. À décider : arrêter la pension à la sortie, ou ne poster que si le cheval est présent.
6. Client supprimé. `retirerClient` (proprio.ts l. 261) supprime la personne et détache ses chevaux, sans toucher `horseLinks`, `pensions` (personId), `prixClients`. Effets : `payeurDe` rend `undefined` (la pension continue sans payeur, retombe sur le propriétaire du cheval ou personne) ; liens et prix orphelins ; `nettoyer`/`valider` ne les purge pas. À nettoyer à la suppression (ou à demander).
7. Cheval relié deux fois. `avecLien` empêche le doublon (un lien par personne et cheval, le rôle est remplacé). Mais deux « propriétaire » différents sur un cheval sont possibles (aucune règle) : `payeurDe` prend le premier de la liste triée ; `liensDuCheval` ne dédoublonne pas. Aussi : un lien « proprietaire » dans `horseLinks` n'écrit PAS `Horse.ownerName`, alors que facturation, ticket, liste des chevaux, `billOf` et `ChevauxDuClient` lisent `ownerName`. Pour « propriétaire », appeler `setOwner` (qui gère passé et partage) ; pour les deux autres rôles, `setLien`. Sinon la fiche client dira « propriétaire » et le ticket du cheval dira autre chose. Lien « proprietaire » stocké puis `ownerName` changé : le stocké l'emporte (liens.ts), il faut le retirer.
8. Rattrapage des mois passés. Cf. 2.5 : un « depuis » passé ne poste que le mois courant. Il faut soit passer `depuis` à l'autopilote pour cette pension (le test le fait : `ensurePensionsContrats(d, today, [], "2026-09")`), soit limiter le champ à aujourd'hui, soit assumer que les mois passés sont saisis autrement. Plafond : 24 mois.
9. Arrêt d'une pension. Cf. 2.5 : recettes déjà facturées supprimées sans contrôle ; mois de fin non reposté si passé ; `arreter` ne rappelle pas `runAutopilot`. Dire à l'écran que le dernier mois est au prorata. `endDate` = dernier jour COMPTÉ (inclus). Arrêter à aujourd'hui compte donc aujourd'hui.
10. Supprimer une recette de pension saisie. `deleteRevenue` ne mémorise que les préfixes `rev-pension-` et `rev-forfait-` : une ligne `rev-pc-…` supprimée revient au prochain passage. À ajouter dans la liste des préfixes avant de livrer.
11. Double comptage avec `Horse.pension` : cf. 2.7. À l'ajout d'une pension, dire (ou proposer de vider) `Horse.pension` du cheval ; vérifier le cas deux payeurs dans le mois de la bascule.
12. `updatePensionContrat` supprime aussi les recettes déjà facturées du mois courant ; changer le payeur d'une pension en cours efface et reposte au nouveau nom.
13. Prix propre : `Prestation.price` vaut 0 quand non fixé (le Clos a `null`, « non fixé ») ; un prix propre de 0 est accepté par `avecPrixClient` (séance offerte) : décider si 0 est autorisé (le Clos accepte 0). Prix figé à l'inscription, cf. 2.6.
14. Prestations inactives et prestations à format/forfait. Le Clos liste les prestations actives. Les prestations à forfait (« Sa formule ») : un participant `forfait: true` ne paie rien, le prix propre ne s'y applique pas.
15. Deux copies de `Feuille` plus `FeuilleMoyen` : en créer une quatrième serait de la dette ; réutiliser `FeuilleMoyen` (exportée) ou extraire.
16. `FACTURATION` masqué et `QUATRE_PARTIES` : tester les deux affichages. `JourChoix` ne convient pas à une date future.

## 4. Poids

- `scripts/poids-accueil.mjs` : lit `out/accueil/index.html`, relève les `<script src>` (hors `noModule`, dédoublonnés), additionne leur taille gzip niveau 9. Usage : `node scripts/poids-accueil.mjs 230 out`. Contrôlé par le job vps de `.github/workflows/pages.yml` après `npm run build` (`tests/unit/app/poids-accueil.test.ts`). Plafond 230 Ko.
- La fiche client n'est pas dans ce paquet : `app/(app)/client/page.tsx` est un chunk à part (`out/_next/static/chunks/app/(app)/client/page-*.js`, absent de la liste de l'Accueil). `components/bs/choisir-proprio.tsx`, `formule.tsx` et les futurs blocs n'y entrent que s'ils sont importés par l'Accueil.
- ATTENTION : sont dans le paquet de l'Accueil `stores/data-store.ts` et les `lib/domain/*` qu'il importe (`liens.ts`, `prix-client.ts`, `pensions-contrats.ts` y sont déjà), ainsi que `components/carnet/ui.tsx` si l'Accueil l'utilise. Ajouter du code à ces fichiers (nettoyage à la suppression d'un cheval ou d'un client, rattrapage `depuis`, nouveaux préfixes) alourdit l'Accueil. Les nouveaux composants des trois blocs, eux, peuvent rester dans la page client ou un nouveau fichier `components/bs/…` importé seulement par elle.
- Mesure : sur le `out/` présent, 222,1 Ko (marge 7,9 Ko), mais ce dossier date du 31 octobre (périmé : `index.html` du 31/10). Le plan 2 (`docs/superpowers/plans/2026-11-28-reprise-clos-plan-2.md` l. 29) donnait une marge de 25 octets à la fin du plan 1. Il faut donc refaire un build de production (dans un arbre de travail à part, comme pour les étapes d'avant) et remesurer AVANT d'écrire quoi que ce soit dans `data-store.ts` ou `lib/domain`.

## 5. Fichiers de référence

Clos : `/Users/samkdkm/Dreadsprint-v2/components/ClientLayer.tsx`, `/Users/samkdkm/Dreadsprint-v2/components/ChevalLayer.tsx`, `/Users/samkdkm/Dreadsprint-v2/components/EcurieLayer.tsx`, `/Users/samkdkm/Dreadsprint-v2/lib/clos.ts`, `/Users/samkdkm/Dreadsprint-v2/lib/ticket.ts`, `/Users/samkdkm/Dreadsprint-v2/app/presence.css`, `/Users/samkdkm/Dreadsprint-v2/app/globals.css`.
Be Stable : `/Users/samkdkm/stable-preprod/lib/domain/{liens,prix-client,pensions-contrats,autopilot,proprio,seances,valider,types}.ts`, `/Users/samkdkm/stable-preprod/stores/data-store.ts`, `/Users/samkdkm/stable-preprod/app/(app)/client/page.tsx`, `/Users/samkdkm/stable-preprod/app/(app)/ticket/page.tsx`, `/Users/samkdkm/stable-preprod/components/bs/{choisir-proprio,formule,feuille,moyen-paiement,seance-sheet}.tsx|ts`, `/Users/samkdkm/stable-preprod/components/da/{fiche-haut,journee-temps}.tsx`, `/Users/samkdkm/stable-preprod/components/ed/autopilot.tsx`, `/Users/samkdkm/stable-preprod/components/carnet/ui.tsx`, `/Users/samkdkm/stable-preprod/app/da.css`, `/Users/samkdkm/stable-preprod/app/carnet/{client,proprio}.css`, `/Users/samkdkm/stable-preprod/app/carnet.css`, `/Users/samkdkm/stable-preprod/scripts/poids-accueil.mjs`, `/Users/samkdkm/stable-preprod/tests/unit/domain/modele-clos.test.ts`, `/Users/samkdkm/stable-preprod/docs/superpowers/specs/2026-11-28-{inventaire-reprise,correspondance-clos,reprise-clos-design}.md` (les lignes I-057, I-058, I-059 de l'inventaire sont les trois blocs).
