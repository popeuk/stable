# SDD ledger — plan: docs/superpowers/plans/2026-11-28-reprise-clos-plan-2.md

Spec: docs/superpowers/specs/2026-11-28-reprise-clos-design.md (+ correspondance-clos.md)
Pré-vol : T1 autonome ; T2 → T3 (types et convertirClos) ; T4 dépend de T3 et de la base du Clos (lecture seule) ; T5 dépend de la préprod (comptes de test 33, 34). Ruling: T4 et T5 sont faites par le contrôleur (accès en ligne) — coût si faux : aucun.

## Tâches
Task 1: lancée (base 13e543c), implémenteur sonnet.
Task 1: rendue (1b718a2), DONE_WITH_CONCERNS. Cause : les onglets d'EcurieTete font router.replace sans passer par choisir.
Ruling: Retour ne revient pas à l'onglet d'avant (les onglets font replace, pas d'historique) : gardé ainsi, un onglet n'est pas une page — coût si faux : passer EcurieTete à push, une ligne.
Task 1: minor (deferred): chemin Seg/versChevaux et anti-clignotement sans essai ; rapport inexact sur @testing-library.
Task 1: complete (commits 13e543c..1b718a2, review clean)
Task 2: lancée (base 1b718a2), implémenteur opus.
Task 2: rendue (4733d33), DONE_WITH_CONCERNS.
Ruling: pensionsAu posé au premier mois de pension (l'app rattrape les pensions passées) : accepté — sinon le CA des mois passés perd les pensions — coût si faux : une ligne à retirer.
Ruling: ecurieNeuve() recopie startEmpty avec un essai de non-dérive, plutôt que d'exporter du magasin (poids de l'Accueil) — coût si faux : aucun tant que l'essai tient.
Task 2: relecture 1 : conformité ✅, qualité : 5 importants, 8 mineurs.
Ruling: séance faite avec « Sans nom » => recette sans payeur au prix de la prestation par nom (comme le Clos), plus remarque — sinon le CA baisse sans le dire — coût si faux : une recette sans client à rattacher à la main.
Ruling: pensions en cours de mois => la règle de l'app (prorata) est gardée, remarque qui compte ces pensions et l'écart — coût si faux : écart de CA avec le Clos sur les mois de début et de fin.
Ruling: mineurs 6 (collision d'identifiants) et 13 (payeur inconnu retiré sans le dire) entrent dans le tour — ils touchent des données réelles — coût si faux : aucun.
Task 2: minor (deferred): plafond 24 mois du rattrapage ; essai de parité à sens unique ; estClient toujours vrai ; montant illisible classé vide ; catégorie Autre sans isDirect ; rapprochement des noms plus large qu'au Clos.
Task 2: fix round 1/5 lancé.
Task 2: fix round 1/5 (7 addressed, 0 open ; commits 4733d33..1c0956d). Attendus vérifiés à la main : sept. 420, oct. 615, nov. 815.
Task 2: minor (deferred): annuler puis revalider une séance « Sans nom » fait disparaître sa recette sans payeur (comportement normal de l'app).
Task 2: complete (commits 1b718a2..1c0956d, review clean après tour 1)
Task 3: lancée (base 1c0956d), implémenteur sonnet.
Task 3: rendue (f0e55a3), DONE_WITH_CONCERNS. Lanceur lancer.mjs ajouté (jiti ne résout pas @/).
Ruling: un montant sans nom (pension sans cheval) reste dans le rapport : le rapport ne quitte pas le Mac et ne nomme personne — coût si faux : une ligne à reformuler.
Task 3: review clean (3 mineurs, corrigés en 53e4733 : usage, LISEZMOI pas à pas, dansLeDepot).
Task 3: complete (commits 1c0956d..53e4733)
Ruling: T5 passe avant T4 — la base du Clos ne répond pas (même « select 1 » expire) — coût si faux : aucun, tâches indépendantes.
Task 3: évolution f81deef (lire-tout.sql, un seul fichier, trois formes).
Task 4: schéma réel relu (information_schema) : conforme à types.ts (pension_prix de clos_chevaux non repris, voulu). Ruling: les données ne passent pas par l'outil SQL de la conversation (centaines de lignes à recopier, non fiable) : Samuel exporte lire-tout.sql depuis l'éditeur Supabase — coût si faux : un aller-retour avec Samuel.
Task 5: compte de test 35 (essai-membre2@example.invalid) créé. Premier essai bloqué par le 429 d'o2switch (trop d'appels depuis le Mac) ; relance en attente.
Task 5: o2switch bloque l'adresse du Mac (429 sur /moi, /equipe, /demandes) après les essais du jour. Constat à garder : à l'ouverture des Réglages, l'app appelle /equipe et /demandes deux fois (montage double du mode dev ?) puis réessaie à 2 s et 4,5 s. Nouvel essai dans 40 minutes.
Task 4: en attente du fichier ~/clos-tables.json (Samuel) ; base du Clos : connexions coupées en boucle (journaux postgres : connection reset, SSL EOF).
Task 4 (contrôleur) : export de Samuel (presse-papiers, ~/clos-tables.json, 440 Ko). Repris : 436 séances, 28 clients, 2 chevaux, 19 prestations, 75 tâches / 4 listes, 156 recettes ; rien laissé de côté ; 7 objectifs sans place. CA identique au centime mois par mois (oct., nov.), séances identiques mois par mois. Reprise dans l'app locale (réseau extérieur coupé, 22 requêtes coupées) : 24 clients actifs, 1 cheval actif (l'autre archivé, inactif au Clos), CA nov. et 27 séances à valider justes. Copies effacées.
Task 4: complete
Revue finale plan 2 : prêt à fusionner ; 4 importants (historique entier « dû » faute de paiements ; rapprochement des noms qui peut donner les séances d'un client à un autre ; pension d'un cheval inactif postée ; reprise jamais essayée avec un vrai compte et la copie en ligne), mineurs.
Ruling: les mois clos (avant le mois de la conversion) sont réputés payés : un paiement par payeur et par mois clos, identifiants fixes, annoncé dans le rapport — le Clos ne suivait aucun paiement — coût si faux : la gérante marque à la main les impayés réels.
Ruling: I4 (reprise avec compte + copie en ligne + équipe) va au plan de mise en ligne, essai en préprod avant la production — coût si faux : aucun avant la mise en ligne.
Vague finale plan 2 : dbfd56c, 7f1fc26, de14d0f (date des paiements au dernier jour du mois) ; relecture : 8 points réglés. Poussé sur preprod.
Task 5 (contrôleur) : parcours par l'API du site, appels espacés (l'écran Réglages se fait couper par o2switch) : inviter OK ; le membre voit l'invitation ; accepter OK, clé de l'écurie remise (data_key) ; GET tiroirs de l'écurie 403 juste après l'acceptation (cache /moi de 2 min dans tiroirs), 200 deux minutes plus tard ; retirer OK, 403 ensuite. Membre retiré à la fin.
Constats portés au plan 3 (tâche 8) : (a) après l'acceptation, jusqu'à 2 min de 403 « Tu ne fais plus partie de cette équipe » (cache des jetons dans tiroirs) ; (b) un seul 429 d'o2switch sur GET /equipe vide la section Équipe des Réglages (ni formulaire ni liste, 2 réessais seulement), et en mode dev /equipe et /demandes partent deux fois.
Task 5: complete (parcours d'API ; l'écran d'invitation non essayé de bout en bout à cause d'o2switch)
