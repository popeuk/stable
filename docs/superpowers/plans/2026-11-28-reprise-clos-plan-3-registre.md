# SDD ledger — plan: docs/superpowers/plans/2026-11-28-reprise-clos-plan-3.md

Spec: docs/superpowers/specs/2026-11-28-reprise-clos-design.md (+ fiches-clos.md)
Pré-vol : T1 avant T2 (poids) ; T2 avant T3-T6 (relierCheval, arreterPensionContrat(id, fin, today)) ; T3 crée la feuille partagée reprise par T5 ; T7 contrôleur.
Ruling: TVA « ? » par défaut, prorata au début et à la fin (règles d'app.bestable.fr) — annoncé à Samuel avec le plan.

## Tâches
Task 1: lancée (base 1b82738), implémenteur opus.
Task 1: rendue (32edbe2), DONE ; 230,0 → 219,8 Ko. Tâche 8 ajoutée au plan (défauts d'équipe vus au plan 2).
Task 1: minor (deferred): « Mon bilan » chargé à la demande ne réessaie pas ; court « … » au démarrage (construction ARGENT sans QUATRE seulement, déployée nulle part).
Task 1: complete (commits 1b82738..32edbe2, review clean)
Task 2: lancée (base b0f224a), implémenteur opus.
Task 2: rendue (f8d0749), DONE ; poids 220,0 Ko. Essai modele-clos adapté (rattrapage de septembre).
Task 2: relecture 1 : conformité ✅ ; 2 importants (rattrapage qui double avec deux pensions saisies sur une ancienne recette « Pension » ; modifier le début ou rouvrir laisse les mois passés faux), 6 mineurs.
Ruling: règle du non-doublon : un mois qui a déjà une recette « Pension » sans pensionId pour ce cheval ne reçoit aucune pension saisie, quel que soit leur nombre (la gérante a déjà noté ce mois) — coût si faux : un mois à corriger à la main.
Ruling: mineurs 1 (cheval restauré : rouvrir les pensions fermées par l'archive), 4 (ne rien poster après la sortie d'un cheval archivé), 5 (lint) et 6 (essai décembre) entrent dans le tour ; 2 (confirmation et annulation de relierCheval) et 3 (payeur disparu) vont aux écrans (tâches 3 et 5).
Task 2: fix round 1/5 lancé.
Task 2: fix round 1/5 (6 addressed ; 1 important nouveau : la réouverture au retour d'un cheval facture le trou ; mineurs H et I ; commits f8d0749..a9f3543)
Ruling: retour d'un cheval => la pension finie à la sortie reste finie ; une pension de mêmes termes commence au retour (réouverture seulement si le retour est le lendemain de la sortie) — le trou reste vide, arrêt voulu jamais défait — coût si faux : une pension en deux morceaux dans la fiche.
Ruling: le non-doublon ne joue qu'avec une recette postée par l'ancien prix de pension du cheval (identifiant rev-pension-) ; une recette « Pension » notée à la main (journée en plus) s'ajoute — sinon 40 € notés effacent 300 € — coût si faux : un doublon possible le mois de la bascule pour qui notait ses pensions à la main.
Task 2: fix round 2/5 lancé.
Task 2: fix round 2/5 (3 addressed, 0 open ; commits a9f3543..e5d4850)
Task 2: minor (deferred): jour de sortie compté deux fois si sortie le dernier jour du mois et retour le même jour le mois suivant (K) ; retour daté dans le passé rattrape les mois passés (le séjour, lui, compte depuis le mois en cours) ; variable pensionSautee mal nommée ; pensions fermées avant e5d4850 non reprises au retour.
Task 2: complete (commits b0f224a..e5d4850, review clean après tour 2) ; poids 220,3 Ko.
Task 3: lancée (base e5d4850), implémenteur opus.
Task 3: rendue (2bb467c), DONE ; FeuilleBas extraite, les deux copies remplacées ; poids 220,4 Ko ; capture vue par le contrôleur (bloc conforme à la DA).
Ruling: la ligne des chevaux en haut de la fiche (propriétaire seulement) reste à côté du bloc pour l'instant — à revoir avec les journées types — coût si faux : un doublon d'information visible.
Task 3: minor (deferred): flèches du clavier qui écrivent à chaque pas (Seg) ; focus perdu quand la croix, le bouton ou « Relier » disparaissent ; confirmation qui revient sans nouveau toucher (conf non remis à zéro) ; Annuler laisse la fiche créée par pid() ; essais (une seule personne créée, confirmation dans la liste, partage remis) ; espaces doubles dans ownerName.
Task 3: complete (commits e5d4850..2bb467c, review clean)
Task 4: lancée (base 2bb467c), implémenteur sonnet.
Task 4: rendue (b614545), DONE ; capture vue (conforme). Le placeholder « : » vient d'une coquille de l'annexe (tiret cadratin remplacé) : à corriger en placeholder vide.
Task 4: relecture 1 : conformité ✅ ; 2 importants (placeholder « : », format maison au lieu de eurc), mineurs. Ruling: mineur 3 (le signe moins avalé, 5 posé) : assumé par un essai, pas de prix négatif possible à l'écran ; mineur 4 (essai des deux saisies) et 6 (libellé plus précis, aria-describedby) dans le tour ; 5 (prestation archivée avec prix propre) reporté.
Task 4: fix round 1/5 lancé.
Task 4: fix round 1/5 (5 addressed ; b614545..76f58ac)
Task 4: minor (deferred): prestation archivée avec prix propre invisible mais toujours appliqué.
Task 4: complete (commits 2bb467c..76f58ac, review clean)
Task 5: lancée (base d4a53bd), implémenteur opus.
Task 5: rendue (4e3755c), DONE_WITH_CONCERNS ; captures vues (conformes ; date au format US à cause du navigateur d'essai en anglais). Arbre propre après la fausse manœuvre git (vérifié).
Ruling: retirerPensionContrat retire toutes les recettes non facturées, passé compris (changement du magasin) : accepté — sinon la phrase de confirmation serait fausse — coût si faux : une pension retirée efface son historique non facturé.
Ruling: une pension avec une date de fin à venir reste « en cours, jusqu'au … » avec « Arrêter » (pour changer la date), pas « finie » — à corriger dans le tour.
Task 5: relecture 1 : conformité ❌ (fin à venir affichée finie, avec croix ; mot sur Horse.pension faux pour le mois en cours), mineurs.
Ruling: fin à venir ou du jour = en cours (« jusqu'au … », Arrêter propose la date posée, pas de croix) ; mot sur Horse.pension : « les mois déjà notés gardent ce prix, celle-ci compte à partir du mois prochain » (et phrase de rattrapage ajustée) ; payeurDe retombe sur le propriétaire si la personne n'existe plus ; plafond 23 mois et contrôle de la date tapée ; aria-label nommés, premier focus en haut ; essais manquants ajoutés. Mineur 6 (même client deux fois sur un cheval) reporté.
Task 5: fix round 1/5 lancé.
Task 5: fix round 1/5 (6 addressed ; 4e3755c..575ced3) ; phrase de l'ancien prix rendue exacte (f865984, essai).
Task 5: minor (deferred): même client deux fois sur un cheval sans avertissement ; focus perdu après Supprimer.
Task 5: complete (commits d4a53bd..f865984, review clean)
Task 6: lancée (base f865984), implémenteur sonnet.
Task 6: rendue (2e81462), DONE_WITH_CONCERNS ; captures vues (fiche cheval conforme ; liste : le propriétaire répété sous la ligne de la formule).
Ruling: dans la liste, la ligne des cavaliers ne répète pas le propriétaire déjà dit par la ligne de la formule ; « Aucun cavalier lié » seulement sans aucun lien ; l'erreur eslint set-state-in-effect (chevaux/page.tsx:66, plan 2) est corrigée dans ce tour.
Task 6: relecture 1 : conformité ✅ ; 2 importants (propriétaire répété, eslint), mineurs 3 (indentation), 4 (cheval archivé), 6 (aria-label), 7 (essais) dans le tour ; 5 (pension future) reporté. Task 6: fix round 1/5 lancé.
Task 6: fix round 1/5 (6 addressed, 2 partiels mineurs refaits en 38e710c)
Task 6: minor (deferred): pension future comptée « en cours » sans « dès le … ».
Task 6: complete (commits f865984..38e710c, review clean)
Ruling: tâche 8 avant la tâche 7 (l'essai à l'écran et l'inventaire couvrent les deux).
Task 8: lancée (base 38e710c), implémenteur opus.
Task 8: rendue (53de1a8), DONE ; poids 220,5 Ko ; /equipe simple en production, /demandes doublé en production (sonde Contact) corrigé.
Task 8: relecture 1 : conformité ✅, sécurité de la relecture /moi sans défaut ; 1 important (séries de relectures en parallèle, minuterie orpheline au démontage) ; mineurs (essais : démontage, coupure avec compte ; message d'échec qui reste pendant Réessayer) dans le tour. ⚠️ x-forwarded-for (défaut ancien) reporté au plan de mise en ligne. Task 8: fix round 1/5 lancé.
Task 8: fix round 1/5 (addressed ; 53de1a8..ec1ba96). Task 8: complete (commits 38e710c..ec1ba96, review clean)
Task 8 (contrôleur, par un sous-agent) : tiroirs-preprod redéployée (v3, fichiers d'ec1ba96) ; production non touchée (401) ; membre 403 avant, 200 huit secondes après l'acceptation (correctif vérifié en direct), retiré ensuite, 403 après 130 s. Contenu déployé non comparé octet par octet, mais le comportement nouveau est observé.
Task 7 (essai à l'écran, sous-agent) : étapes 1, 2, 4, 5, 6 conformes. Étape 3 : sur l'écurie d'exemple, octobre et novembre comptent l'ancien prix ET la pension saisie, alors que la feuille annonce le contraire : les recettes de pension de l'exemple ont l'identifiant rev-<cheval>-<date> (source « recurring »), pas rev-pension-, donc le non-doublon ne les reconnaît pas. Message « Câline n'est plus relié à Sophie » (accord). Séance à 22,50 € affichée +23 € au planning (arrondi de eur, ancien).
Ruling: le non-doublon reconnaît une recette « Pension » du cheval sans pensionId et de source « recurring » (posée automatiquement depuis la fiche du cheval, quel que soit son identifiant) ; une recette notée à la main (autre source) s'ajoute toujours — coût si faux : une recette automatique d'un autre type confondue.
Ruling: messages de lien sans accord de genre (« Le lien entre Câline et Sophie est retiré. ») ; arrondi des séances au planning reporté (ancien, hors plan).
Correction après l'essai : 6e2ffa2 (non-doublon sur source « recurring », messages de lien sans accord) ; poids 220,5 Ko.
Ruling: le libellé « Cavalier / Cavalière » deviné d'après le prénom passe au libellé fixe « Cavalier » (on ne devine pas un genre d'après un prénom) — à faire dans la vague finale.
Revue finale plan 3 : pas prête pour la production en l'état ; 6 importants (propriétaire d'essai qui porte le passé ; fin prévue perdue au retour ; ligne redatée qui double ; fusion qui laisse un mois après la fin ; deux règles du propriétaire ; tiroirs : relecture /moi à chaque 403), mineurs.
Ruling: vague unique : I1 à I6 (I6 : mémoire des relectures refusées ; l'en-tête d'IP de confiance reste à vérifier au plan de mise en ligne), M1, M2, M3, M5, M6, les flèches du Seg, l'avertissement « même client deux fois », « dès le … » d'une pension future, « Cavalier » fixe partout. Les accords il/elle anciens : à demander à Samuel. M4 (remise manuelle écrasée) et les autres reportés attendent.
Vague finale plan 3 : 38e1cca (I6), aa85c71 (le reste) ; 1081 essais ; poids 220,8 Ko. Limites annoncées : I1(b) mémoire « propriétaire du jour » perdue au rechargement ; M3 pension future d'un cheval parti gardée.
Relecture de la vague : 16 points réglés ; casse nouvelle critique C1, C2 (l'annulation complète de setOwner rejouée le soir efface des clients et touche des recettes facturées). Ruling: correction ciblée malgré la règle d'une seule vague (critique) : la mémoire du jour ne rejoue que la partie « propriétaire » (ownerName rendu, -suite non facturées retirées, payeurs et montants des seules recettes non facturées), jamais les clients ; la phrase de confirmation dit ce qui arrive aux mois passés — coût si faux : un propriétaire du jour défait laisse une trace sur une recette facturée (gardée telle quelle).
C1, C2 : 62e0ded ; écart accepté : le client retrouve son rôle d'avant s'il n'est propriétaire d'aucun autre cheval. Poids 221,0 Ko.
I-a, I-b : b0250eb ; 1086 essais ; poids 221,1 Ko.
Deux changements le même jour : 9f91169 (le dernier propriétaire paie la part -suite non facturée ; facturée, elle reste). Ruling (disjoncteur) : accepté sur l'essai qui échouait avant, sans nouvelle relecture — correctif d'une règle, essais existants verts — coût si faux : un cas de propriétaire corrigé deux fois mal compté, visible à l'écran.
tiroirs-preprod v4 : la mémoire des refus se repose à chaque 403 : un membre qui vient d'accepter et dont l'app relit toutes les quelques secondes peut rester refusé indéfiniment (observé 91 s avec un appel toutes les 8 s). Correction : ne poser la clé que si elle n'existe pas.
9cca222 : mémoire des refus non prolongée. Poussé.
tiroirs-preprod v5 = 9cca222 (diff vide sur les trois fichiers) ; essai : 403 avant, accepté, 200 à +42 s (un refus avait été posé juste avant exprès ; sans refus récent l'accès est immédiat), retiré, 403. Plan 3 terminé.
