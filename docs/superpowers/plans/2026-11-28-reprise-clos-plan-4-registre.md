# SDD ledger — plan: docs/superpowers/plans/2026-11-28-reprise-clos-plan-4.md

Spec: reprise-clos-design.md + objectifs-clos.md. Décisions de Samuel : tâches en liste à part, un CA par mois (départ objectiveCa), cartes sur le CA.
Pré-vol : T1 avant tout ; T2, T3, T4 consomment T1 ; T5 contrôleur.

## Tâches
Task 1: lancée (base 7a2c506), implémenteur opus.
Task 1: rendue (67c4012), DONE ; poids 221,1 Ko inchangé.
Ruling: une sauvegarde reprise ou le retour à la démo doivent remplacer les objectifs (objectifs: d.objectifs ?? [] dans migrerDonnees) — sinon « Reprendre une sauvegarde » garde des objectifs d'avant — à faire dans le tour de correction.
Task 1: relecture 1 : conformité ✅ ; 1 important (reprise qui garde les objectifs d'avant, et aussi horseLinks, pensions, prixClients : défaut ancien, pris dans le tour), mineurs 2 à 8 dans le tour (recopier : seulement les prestations actives). Task 1: fix round 1/5 lancé.
Task 1: fix round 1/5 (8 addressed ; 67c4012..e4136ab). recopier(list, de, vers, actives, nouvelId?) ; l'import (T4) devra écrire sort et cible en nombres.
Task 1: complete (commits 7a2c506..e4136ab, review clean) ; poids 221,2 Ko.
Task 2: lancée (base e4136ab), implémenteur opus.
Task 2: rendue (f019427), DONE ; capture vue (conforme). Le net reste dans l'écran des objectifs (Mon bilan ne l'a plus en vue QUATRE).
Ruling: vider le chiffre d'un mois pose une ligne « ca » sans cible (« pas de chiffre ce mois-ci »), qui l'emporte sur le réglage de départ ; caViseDuMois rend 0 pour cette ligne — sinon on ne peut jamais dire « pas d'objectif ce mois » — à faire dans le tour.
Task 2: relecture 1 : conformité ✅ ; important 1 confirmé ; mineurs 2 à 8 dans le tour ; 9 (repère mois passé / à venir) reporté (la tête du Suivi situe le mois). Task 2: fix round 1/5 lancé.
Task 2: fix round 1/5 (8 addressed ; f019427..605fd2f) ; choix de l'implémenteur approuvés.
Task 2: minor (deferred): repère « mois passé / à venir » de l'écran (la tête du Suivi situe le mois).
Task 2: complete (commits e4136ab..605fd2f, review clean)
Task 3: lancée (base 605fd2f), implémenteur opus.
Task 3: rendue (6218f04), DONE ; poids 221,2 Ko ; une fonction teteDuMois pour les deux cartes.
Task 3: review clean (4 mineurs). Task 3: minor (deferred): pas d'essai de « {n} jours ce mois-là » ; le départ objectiveCa vaut aussi pour les mois passés sans ligne (décision 2 appliquée telle quelle, à dire à Samuel) ; carte fermée calcule la tête pour rien ; plafond 100 % non vérifié au Clos.
Task 3: complete (commits 605fd2f..6218f04, review clean)
Task 4: lancée (base 6218f04), implémenteur opus.
Task 4: rendue (edbfbec), DONE ; 1148 essais.
Task 4: relecture : conformité ✅ ; 1 important (vente d'une prestation archivée sans remarque) et mineur d'arrondi, corrigés dans un tour court.
Task 4: fix (824de04 : remarque des prestations en pause, cible comparée avant l'arrondi). Task 4: complete (commits 6218f04..824de04, review clean)
Revue finale plan 4 : 1 critique (montée 6 → 7 : fusion refusée entre versions, la plus récente gagne en entier), 3 importants (retirer une vente fait réapparaître son doublon ; import : objectiveCa d'avant survit ; départ valable pour les mois passés et non modifiable), 6 mineurs.
Décision de Samuel (28 nov.) : le chiffre de départ ne vaut que pour le mois en cours et les mois à venir ; un mois passé sans chiffre dit « Pas d'objectif ce mois-là ».
Ruling: pas de garde serveur sur la version des données : l'ancienne app de production est déjà refusée (426) dès que l'écurie passe en clair, et aucune app « clair + version 6 » n'est en production — coût si faux : une préprod ancienne pourrait écraser.
Ruling: vague unique : C1, I1, I2, I3 (décision de Samuel), M1, M2, M4, M5. M3 et M6 attendent.
Vague finale plan 4 : ad95dfc (C1), c0d8ea6 (le reste) ; 1161 essais ; poids 221,2 Ko.
Relecture de la vague : 7/8 réglés ; C1 scénario B ouvert (un appareil resté sur une app « clair, version 6 » envoie sa 6 ; un appareil à jour sans rien en attente la reprend sans fusion). Ruling: en production ce cas n'existe pas (l'ancienne app de production est en chiffré, refusée en 426 dès le passage en clair) ; on ajoute quand même la garde côté app : une copie en ligne de version plus basse ne prend jamais le chemin simple, elle passe par la fusion ; la garde serveur sur la version des données est notée pour la prochaine montée de version — coût si faux : une préprod d'avant pourrait encore écraser.
1842d56 : copie en ligne plus ancienne → fusion (essai qui échouait avant) ; 1163 essais ; poids 221,3 Ko. Accepté sans nouvelle relecture (disjoncteur), essai précis.
Task 5 essai à l'écran : étapes 1 à 8 tiennent. À corriger : « réalisés ce mois-ci » sur un autre mois ; toast « 3 objectifs repris » alors que la tête en compte 2 ; barres à 0 toutes roses ; vente perdue une fois après rechargement (non reproduite) ; « réalisés sur 4 000 € » sur deux lignes à l'Accueil.
Ruling: pourcentage affiché réel (136 %), barre plafonnée — le gérant veut le vrai chiffre — coût : un texte à changer.
Ruling: la pastille « Ce mois-ci » sur un autre mois est le bouton de retour, gardée — c'est son rôle — coût nul.
Ruling: toast compte les ventes et tâches reprises (« 2 objectifs repris, chiffre de 4 000 € repris ») — aligné sur la tête — coût : une phrase.
Fix wave essai : BASE 1842d56
Fix wave essai : f848ec8 (points 1 à 5 ; point 6 sans cause prouvée, fenêtres : écriture chiffrée asynchrone, écriture tenue en mémoire pendant remplacement d'un tiroir, pas vidée au pagehide).
Fix wave essai : relecture + écran acceptés (mineurs : libellé « (2, plus le chiffre) » gardé ; « ce mois-ci » d'autres pages hors périmètre). Task 5: complete.
