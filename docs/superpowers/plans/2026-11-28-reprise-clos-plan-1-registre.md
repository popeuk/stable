# SDD ledger — plan: /Users/samkdkm/stable-preprod/docs/superpowers/plans/2026-11-28-reprise-clos-plan-1.md
Spec : docs/superpowers/specs/2026-11-28-reprise-clos-design.md
Branche : claude/reprise-clos (partie de claude/da-clos, 28 novembre 2026)

## Pré-vol
| Tâches | Partage | Constat |
|---|---|---|
| 2 → 3 | `versClair`, `depuisDistant`, `estClair`, `PREFIXE_CLAIR` | cohérent |
| 3 ↔ 5 | `lib/account/nuage.ts` (3 : format ; 5 : canal, délai d'envoi) | séquentiel, sans conflit |
| 4 → 5 | champ `canal` du GET, message Realtime `rev {nom, rev, appareil}` | cohérent |
| 2 ↔ 4 | `PREFIXE_CLAIR = "bs-clair2:"` côté app et côté Deno | doublon voulu (Deno n'importe pas lib/) ; mêmes valeurs |
| 3 ↔ prod | l'app n'envoie plus que du clair | la fonction tiroirs de production refuserait : l'app ne part en production qu'après la fonction (plan de mise en ligne) |
| 5 → 6 | préprod sur tiroirs-preprod | cohérent |
| 1 | autonome | cohérent |
| 2, 3, 4, 5 | tests ↔ code | chaque tâche teste ce qu'elle code ; T5 demande `appareil()` exporté de nuage.ts |
| 6 | comptes de la préprod du site | il faut deux comptes en équipe : créer des comptes demande l'accord de Samuel |

Ruling: la fonction `tiroirs` de production et l'app de production partent ensemble, fonction d'abord — sinon les copies seraient refusées — coût si faux : copies en attente côté gérants.
Ruling: T4 étape 5 (tables et fonction dans le projet Supabase) attend le oui de Samuel ; T6 attend ses comptes ou son accord pour des comptes de test — sinon parqué.
Ruling: travail sur la branche claude/reprise-clos dans ~/stable-preprod (pas d'arbre à part : la préversion locale tourne depuis ce dossier) — coût si faux : aucun, branche dédiée.

## Tâches
Task 1: lancée (base 395ac14), implémenteur opus.
Ruling: l'étape 5 de la tâche 1 (page lisible) est faite par le contrôleur, pas par l'implémenteur — publier une page suit des règles propres à l'Artifact — coût si faux : aucun.
Task 1: rendue (4a6b103), DONE_WITH_CONCERNS : 102 lignes (64 présente, 23 partielle, 11 absente, 1 cassée, 3 voulue autrement). Constats à porter dans les plans suivants : I-048 cassée (onglet Chevaux de Mon écurie, useState figé, chevaux/page.tsx:61-62) ; I-057/058/059 modèle sans écran ; lignes « lu dans le code » qui demandent un vrai compte. Relecture lancée (sonnet).
Task 1: complete (commits 395ac14..d6156cf, review clean ; correction I-103 et note relue par le contrôleur)
Inventaire publié : https://claude.ai/artifact/ELDG9o35B1bYDFL3zNWFqR
Task 2: lancée (base 4ef9b16), implémenteur sonnet.
Task 2: rendue (bbf4db8), DONE.
Task 2: complete (commits 4ef9b16..bbf4db8, review clean ; 3 mineurs).
Ruling: le mineur 1 (versClair lève sans CompressionStream, iOS < 16.4) passe à la tâche 3 : nuage.ts attrape l'erreur et garde l'ancien envoi chiffré dans ce cas — coût si faux : un vieil iPhone n'envoie plus rien.
Task 3: lancée (base bbf4db8), implémenteur opus. Ruling: illisible (null) => ne jamais écraser le distant, garder le comportement actuel — coût si faux : perte de la copie d'un autre appareil.
Task 3: rendue (5f93cb5), DONE_WITH_CONCERNS.
Ruling: navigateur sans CompressionStream/DecompressionStream => plus de synchro du tout, erreur affichée (remplace le repli scellé) — un vieil iPhone écraserait sinon la copie claire des autres — coût si faux : un vieil iPhone reste seul.
Ruling (parqué pour plus tard): copie distante illisible => comportement existant gardé (écrasée, ancienne copie dans les versions serveur) ; un état « bloqué » viendra dans un plan suivant — coût si faux : récupération manuelle dans les versions.
Task 3: correction demandée à l'implémenteur.
Samuel (28 nov.) : « Oui, vas-y » pour ajouter au projet Supabase bestable les deux tables de préprod et la fonction tiroirs-preprod (T4 étape 5). Production non touchée.
Task 3: corrections b820719 (navigateur trop ancien) et 15f2d20 (Mon compte le dit). Parqués pour plus tard : numéros de facture en double sur navigateur trop ancien en équipe ; changements d'un appareil remis à jour perdus sur l'appareil (gardés dans les versions serveur). Relecture lancée.
Task 3: relecture 1 : conformité ✅, qualité ❌ (1 critique, 2 importants, 4 mineurs).
Task 3: minor (deferred): POST garder non contrôlé / pourServeur null avant adopterDistant (nuage.ts:395) ; coffre.ecrire vide puis envoi de l'ancien clair (nuage.ts:401) ; refus « invalide » bloque 24 h, l'app ne part jamais avant le serveur (nuage.ts:445) ; course entre GET et marquerARelire en chemin simple (nuage.ts:380).
Ruling: Important 2 (onglet resté sur l'ancienne app lit bs-clair2 comme du clair) => réglé à la mise en ligne, pas ici : forcer la mise à jour des clients (api/version, service worker) avant le premier envoi en clair ; à porter dans le plan de mise en ligne — coût si faux : écran vide sur un ancien onglet, trace « remplacee » sur le serveur.
Task 3: fix round 1/5 lancé (critique trop-ancien perd sans trace ; boucle 500 ms sur échec d'adoption).
Task 3: minor (deferred): repère « copie déjà gardée » limité à la session ; PUT 409 chaque minute tant que la place manque.
Task 3: fix round 1/5 (2 addressed, 0 open; commits 15f2d20..47d0979)
Task 3: complete (commits bbf4db8..47d0979, review clean après tour 1 ; Important 2 et mineurs reportés)
Task 4: lancée (base 47d0979), implémenteur opus. Ruling: étapes 5-6 (migration, déploiement tiroirs-preprod, vérif) faites par le contrôleur après relecture — action en ligne, gardée hors du sous-agent — coût si faux : aucun.
Task 4: rendue (553f981), DONE_WITH_CONCERNS.
Ruling: secret du canal en préprod = clé + "|tiroirs_preprod" (écart au brief accepté) — sinon l'écurie 32 de préprod écouterait la 32 réelle — coût si faux : aucun, une ligne.
Ruling: origine de préprod dans ORIGINES partagée acceptée (jeton toujours exigé) — à noter au redéploiement de production.
Task 4: relecture : conformité ✅, qualité approuvée (2 mineurs).
Task 4: minor (deferred): commentaire périmé regles.ts:6 (« toujours chiffré »).
Ruling: mineur 2 (canal public, faux messages rev) porté à la tâche 5 : l'app ignore un rev <= celui connu et freine les relectures déclenchées par le canal — coût si faux : relectures en boucle sur faux messages.
Task 4 étapes 5-6 (contrôleur) : migration 0004_tiroirs_preprod appliquée ; tiroirs-preprod déployée (v1, verify_jwt false comme tiroirs, fichiers de 553f981) ; curl tiroirs-preprod = 401, tiroirs = 401 ; tables tiroirs_preprod et tiroirs_versions_preprod vides, RLS. tiroirs de production non redéployée (toujours v5).
Task 4: complete (commits 47d0979..553f981, review clean)
Task 5: lancée (base 553f981), implémenteur opus. Ruling: le push sur preprod est fait par le contrôleur après relecture — coût si faux : aucun.
Task 5: rendue (9cdfff5), DONE_WITH_CONCERNS. Poids 229,9 Ko (base mesurée 230,2 avant la tâche ; departager et format-clair chargés à la demande).
Task 5: relecture 1 : conformité ✅, qualité : 1 important (morceau chargé à la demande raté => synchro cassée jusqu'au rechargement, en silence), 5 mineurs.
Ruling: mineurs 2 (relecture du canal fondue dans un GET en cours) et 3 (pas de relecture après reconnexion du canal) entrent dans le tour de correction — ils touchent l'anti-objectif « l'équipe ne voit pas ce que l'autre a noté » — coût si faux : un tour un peu plus long.
Task 5: minor (deferred): unsubscribe asynchrone et reprise du même nom (canal.ts:103/165) ; envoyer/resoudre sans verrou (nuage.ts:433/389), à essayer à la tâche 6.
Task 5: fix round 1/5 lancé.
Task 5: fix round 1/5 (4 addressed, 1 open — nouvel Important : catch de synchroniser saute notifier(changes) => écritures bloquées puis perdues ; commits 9cdfff5..5daffbc)
Task 5: minor (deferred): fausse alerte « recharger » si seul supabase-js manque ; synchroniser avale toutes les erreurs une fois manque vrai.
Task 5: fix round 2/5 lancé.
Task 5: fix round 2/5 (1 addressed, 0 open ; commits 5daffbc..3db425f)
Task 5: minor (deferred): essai ecritureBloquee peu probant ; aucun essai « rien envoyé après synchro interrompue » ; erreur d'écouteur dans finally masquerait l'erreur ; erreur entre marquerARelire et changes.add.
Task 5: complete (commits 553f981..3db425f, review clean après tour 2). Poids 229,93 Ko.
Task 6 (contrôleur) : comptes de test 33 (essai-gerant@example.invalid) et 34 (essai-membre@example.invalid) créés par WP-CLI sur la préprod du site, accord de Samuel (« Crée des comptes de test »). App locale (essai-a-deux, port 3222) branchée sur la préprod du site (CORS par Playwright) et tiroirs-preprod, la préprod de l'app étant derrière le mot de passe. Mesures : 1,4 à 1,8 s six fois sur six, deux sens ; coupure Supabase chez le membre puis retour : les deux ajouts des deux côtés en 51 s ; tiroirs_preprod : bs-clair2 seulement, 1 version « conflit ». Écart : un client ajouté au lieu d'un cheval et d'une séance validée (même tiroir be-stable-data).
Task 6: complete (commit inventaire + journal du wiki)
Revue finale (f74d2a5..9973f0b) : prête pour la préprod, pas pour la production. C1 (ancienne app qui lit bs-clair2 peut vider l'écurie ; « forcer la mise à jour » n'existe pas), I1 (POST garder raté => copie perdue), I2 (écritures pendant une relecture ignorées, plus fréquent avec le canal), I3 (30 versions = trace courte), I4 (800 ms contre 6 envois/min), I5 (clair envoyé sans vérifier formats), mineurs M1 à M7.
Ruling: la vague de correction prend C1, I1, I2, I4, I5, M2, M6, M7 ; I3 (instantané, rétention) va au plan de mise en ligne (opération sur la production) ; M1, M3, M4, M5 attendent — coût si faux : un plan suivant un peu plus long.
Ruling: le constat « forcer la mise à jour des anciens onglets » (Ruling de la tâche 3) est remplacé par la porte serveur de C1 — l'ancienne app n'a aucun mécanisme de mise à jour forcée.
Vague finale : rendue (9973f0b..143b43c), DONE_WITH_CONCERNS ; poids 229,975 Ko ; fonction à redéployer AVANT l'app (en-tête X-BS-Format).
Relecture de la vague finale : 8 constats réglés, aucune casse ; condition : fonction avant l'app.
tiroirs-preprod redéployée (v2) avec serveur.ts/regles.ts de 143b43c : sans X-BS-Format 426 (GET et PUT), avec 200, CORS autorise X-BS-Format. Essai à deux refait : 1,5 à 1,9 s, coupure 51 s, les deux ont les deux. Poussé sur preprod (143b43c).
Déploiement préprod 143b43c : success. Plan 1 terminé.
