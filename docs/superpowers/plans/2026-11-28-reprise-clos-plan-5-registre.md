# SDD ledger — plan: /Users/samkdkm/stable-preprod/docs/superpowers/plans/2026-11-28-reprise-clos-plan-5.md
Spec : docs/superpowers/specs/2026-11-28-reprise-clos-design.md
Préflight : tâches 1 à 3 touchent toutes app/(app)/equipe/page.tsx, en série, pas de conflit d'interface.
Ruling: usePrenom lit getSession() à chaque rendu (pas d'abonnement) — la session ne change qu'au rechargement — coût : un prénom périmé jusqu'au rechargement.
Task 1 BASE 8875c53
Task 1 impl : dd7527c (DONE_WITH_CONCERNS : test d'import écrit après coup ; ClientGate passe-plat dans le test d'écran ; anciennes séances updatedBy = « Modifiée par »).
Task 1 relecture : ✅, aucun Critique ni Important ; 3 mineurs (seance-form « Qui s'en occupe ? », commentaire by vide, updatedBy undefined) renvoyés à l'auteur.
Task 1 mineurs : 2be20d2, lus par le contrôleur.
Task 1: complete (commits 8875c53..2be20d2, review clean)
Task 2 BASE 2be20d2
Task 2 impl : 7472ca4 (DONE ; « mercredi 3 » sans mois dans le mois courant, réutilise jourLabel).
Task 2 relecture : ✅ brief ; Important x2 (puces « on » multiples ; Autre jour prérempli sans due) ; fix round 1 envoyé à l'implémenteur (+ mineur fin retirée, tests 31/12 et planning sans heure).
Ruling: Autre jour sans date ouvre le champ vide sans changer la tâche — évite une date affichée que la tâche n'a pas — coût : un toucher de plus.
Task 2 fix round 1 : e4d635a ; 1210 essais.
Task 2 re-relecture (contrôleur, diff 25 lignes) : une puce à la fois, champ vide sans date, showPicker dans un try, hooks avant le return. Accepté.
Task 2: complete (commits 2be20d2..e4d635a, review clean)
Task 3 BASE e4d635a
Task 3 impl : 0b8159e (1228 essais, poids 221,3 ; réserves : non essayé au téléphone, carte coupée en haut/bas, doigt coupé ≥1024 px).
Task 3 relecture : ✅ brief ; Important : défilement qui s'emballe (transform agrandit la zone) → round 1 : copie en position fixed + scrollLeft borné ; Important 2 (touch-action / pointercancel) → à vérifier à l'écran (essai), pas de changement sans preuve.
Ruling: touch-action gardé pan-x pan-y — preventDefault dès l'attente bloquerait le défilement de la page sur Chrome Android — coût : si Safari annule, glisser à revoir après l'essai.
Task 3 fix round 1 : 4da1244 (copie fixe en portail, scrollLeft borné, minuterie 600 ms annulée) ; 1230 essais ; lu par le contrôleur, accepté.
Task 3: complete (commits e4d635a..4da1244, review clean)
Task 4 essai : 8 étapes tiennent, aucun pointercancel en glisser engagé (seulement sur glissés rapides, attendu). À retoucher : bande morte de 15 px au bord droit ; « Créée par » de la séance en bas → en tête. Doute non reproduit : 14 h perdu une fois après un script interrompu.
Ruling: Annuler après l'heure revient à « Demain sans heure » (un geste annulé à la fois) — comme le reste de l'app — coût nul.
Retouches essai : fe2e89e (colonne la plus proche au bord ; signature de la séance en tête) ; 1232 essais.
Relecture finale : aucun Critique ; Important 1 (gérante absente de « Pour qui » chez un membre), 2 (prénom du compte prioritaire chez la gérante elle-même), 3 (frais en double si deux appareils passent en Fait) ; mineurs 4 à 9. Vague de correction unique : 1, 2, 3, 4, 5, 6, 7, 8. BASE fe2e89e.
Ruling: prenomActuel = prénom du compte seulement dans l'écurie d'une autre (session.espace), sinon gerant puis prénom du compte — la gérante garde son nom des réglages — coût : un nom qui diffère entre compte et réglages reste celui des réglages.
Vague finale : e175fa4, 12b62e4, 2bb40d2, ed32f20, 3e194ea ; 1250 essais ; poids 221,5 Ko. Acceptée (vague unique).
