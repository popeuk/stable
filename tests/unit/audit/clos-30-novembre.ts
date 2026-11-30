import type { AuditEnLigne } from "@/lib/account/audit-en-ligne";
import { GRILLE } from "@/lib/audit/grille-criteres";

/** L'audit du Clos du 30 novembre 2026, avec les mesures d'après la correction (voisins, grande ville, désaccords). */
const POINTS: Record<string, "0" | "1" | "2" | "a_verifier"> = { "t-google": "2", "t-avis": "2", "t-avis-recents": "a_verifier", "t-site": "0", "t-facebook": "1", "t-instagram": "a_verifier", "t-annonces": "1", "t-bestable": "2", "t-nap": "0", "t-lien": "1", "c-prix": "1", "c-memes-prix": "1", "c-compris": "1", "c-places": "1", "c-capacite": "1", "c-photos": "2", "c-atout": "2", "c-conditions": "1", "c-joindre": "2" };
export const CLOS: AuditEnLigne = {
  id: "clos", statut: "pret", cree: "2026-11-30T22:31:45Z", termine: "2026-11-30T22:36:29Z", etapes: [], erreur: null,
  mesures: {
    fiche_google: { note: 5, nombre_avis: 23 },
    recherche: { mots: "pension cheval Huillé-Lézigné", place_du_site: null, carte_google: { place: 1, fiches: ["Écuries du Clos de la Motte"] } },
    recherche_ville: { mots: "pension cheval Angers", place_du_site: null, carte_google: { place: null, fiches: [] }, ville: "Angers", km: 27 },
    voisinage: { seuls: [{ fait: "Écurie active", voisins: 8, km: 15 }, { fait: "Van, camion", voisins: 6, km: 15 }], prix: { mediane: 275, voisins: 8, km: 20, le_tien: 390 }, url: "https://bestable.fr/directory/ecuries-du-clos-de-la-motte/" },
  },
  resultat: {
    resume: "Ta fiche Google est complète.",
    resultats: GRILLE.filter((c) => POINTS[c.id]).map((c) => ({ id: c.id, points: POINTS[c.id], constat: `Constat ${c.id}.`, vu: [], geste_titre: POINTS[c.id] === "2" || POINTS[c.id] === "a_verifier" ? "" : `Geste ${c.id}`, geste_qui: "Toi", geste_effort: "10 min", sources: ["https://www.closdelamotte.com/pension/"], texte_pret: c.id === "c-compris" ? "Pension en écurie active, 390 € par mois. Foin à volonté, ration, sorties 7 jours sur 7." : "" })),
    desaccords: [
      { sujet: "Pension travail", question: "Ta pension travail commence à combien ?", valeurs: [{ valeur: "490 €", ou: "Ton site", url: "https://www.closdelamotte.com/pension/" }, { valeur: "690 €", ou: "pension-chevaux.com", url: "https://www.pension-chevaux.com/fiche-detail-pension-44894.html" }] },
      { sujet: "Capacité", question: "Combien de chevaux peux-tu accueillir ?", valeurs: [{ valeur: "15", ou: "Be Stable", url: "https://bestable.fr/directory/ecuries-du-clos-de-la-motte/" }, { valeur: "20", ou: "pension-chevaux.com", url: "https://www.pension-chevaux.com/fiche-detail-pension-44894.html" }] },
      { sujet: "Annonce ancienne", question: "Cette annonce du 17 mai 2023 est-elle encore bonne ?", valeurs: [{ valeur: "17 mai 2023", ou: "Chevalannonce", url: "https://www.chevalannonce.com/460603-les-ecuries-du-clos-de-la-motte" }] },
    ],
  },
};
