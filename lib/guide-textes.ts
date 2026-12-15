import type { But, Partie } from "@/lib/guide";

/**
 * Les mots de l'accompagnement : à quoi ça sert, pourquoi, quoi faire. Aucune
 * promesse, aucun montant présenté comme celui du gérant (les gestes de la
 * visite sont marqués « exemple »).
 */
export const VISITE: { lieu: number; titre: string; texte: string; jeu?: "valider" | "cheval" | "mois" | "lettre"; geste?: string; apres?: string }[] = [
  { lieu: 0, titre: "Bienvenue chez toi.", texte: "Be Stable t’aide à savoir ce que ton écurie te rapporte, et à mieux en vivre." },
  { lieu: 1, titre: "Ton planning", texte: "Tu y notes tes cours, les soins et tes rendez-vous. Quand un cours a eu lieu, tu le valides.", jeu: "valider", geste: "Valider", apres: "Les 35 € sont comptés dans ton mois. Tu n’as rien d’autre à noter." },
  { lieu: 2, titre: "Tes chevaux", texte: "Pour chaque cheval, tu vois la pension qu’on te paie, et ce qu’il te coûte en foin et en soins.", jeu: "cheval", geste: "Touche pour voir", apres: "Voilà ce que Sirius te laisse, une fois son foin et ses soins payés." },
  { lieu: 3, titre: "Ton mois", texte: "Tu vois ce qui rentre, ce qui sort, et ce qu’il te manque pour atteindre ton objectif.", jeu: "mois", geste: "Regarde le mois", apres: "Tu sais où tu en es, sans ouvrir un tableur." },
  { lieu: 4, titre: "Les cavaliers qui te cherchent", texte: "Ils trouvent ta fiche sur bestable.fr et peuvent t’écrire.", jeu: "lettre", geste: "Ouvre le message", apres: "Tu retrouves les demandes dans l’enveloppe, en haut de l’écran. Tu réponds quand tu veux." },
];

export const BUTS: { k: But; titre: string; texte: string; image: "tenu" | "demande" | "boucle" }[] = [
  { k: "reste", titre: "Mieux gagner ma vie", texte: "Savoir ce que je gagne et ce qu’il me manque.", image: "tenu" },
  { k: "places", titre: "Remplir mes places", texte: "Me faire connaître et recevoir des demandes.", image: "demande" },
  { k: "semaine", titre: "Mieux m’organiser", texte: "Mon planning, les soins et les tâches au même endroit.", image: "boucle" },
];

/** Les trois parties du sommaire : les mots de l'entrée, choisis par Samuel. */
export const PARTIES: Record<Partie, { titre: string; fin: string }> = {
  trouve: { titre: "Qu’on te trouve", fin: "Un cavalier qui cherche près de chez toi trouve ton écurie." },
  choisisse: { titre: "Qu’on te choisisse", fin: "Il voit tes prix et tes places, et il peut t’écrire." },
  vives: { titre: "Que tu en vives", fin: "Tu sais ce que ton écurie te rapporte chaque mois." },
};

export interface TextePas {
  titre: string;
  pourquoi: string;
  duree: string;
  /** Où il mène ; « + » ouvre le + sous le pouce. */
  href: string;
  bouton: string;
  image: "tenu" | "demande" | "boucle" | "accueil" | "client";
}
export const TEXTES_PAS: Record<string, TextePas> = {
  chevaux: { titre: "Ajoute tes chevaux", pourquoi: "L’app calcule ensuite ce que chacun te rapporte et te coûte.", duree: "2 minutes", href: "/saisie/cheval", bouton: "Ajouter un cheval", image: "accueil" },
  objectif: { titre: "Calcule ton objectif du mois", pourquoi: "Ce que l’écurie doit rapporter pour payer les frais et pour te payer.", duree: "Une dizaine de minutes", href: "/programme", bouton: "Calculer mon objectif", image: "tenu" },
  seance: { titre: "Valide ta première séance", pourquoi: "Une séance validée est comptée automatiquement dans ton mois.", duree: "Un geste", href: "/valider", bouton: "Voir les séances à valider", image: "boucle" },
  bilan: { titre: "Regarde ton mois", pourquoi: "Ce qui est rentré, ce qui est sorti et ce qu’il te reste.", duree: "1 minute", href: "/argent", bouton: "Voir mon mois", image: "tenu" },
  fiche: { titre: "Mets ta fiche à ton nom", pourquoi: "C’est elle que les cavaliers voient sur bestable.fr. Elle est gratuite.", duree: "5 minutes", href: "/compte/inscription?retrouver=1", bouton: "Trouver mon écurie", image: "accueil" },
  prix: { titre: "Indique tes prix et tes places", pourquoi: "Un cavalier sait tout de suite si ton écurie lui convient.", duree: "3 minutes", href: "/ma-fiche", bouton: "Compléter ma fiche", image: "client" },
  audit: { titre: "Regarde-toi comme un cavalier", pourquoi: "Ce qui tient déjà, et le premier geste utile.", duree: "2 minutes", href: "/te-trouver", bouton: "Voir mon audit", image: "boucle" },
  enveloppe: { titre: "Regarde où arrivent les demandes", pourquoi: "Elles arrivent dans l’enveloppe, en haut de l’écran.", duree: "Quelques secondes", href: "/demandes", bouton: "Voir les demandes", image: "demande" },
  photos: { titre: "Ajoute trois photos", pourquoi: "Le pré ou la cour, les abris, le foin. Prises au téléphone, c’est parfait.", duree: "5 minutes", href: "/ma-fiche?partie=photos", bouton: "Ajouter des photos", image: "accueil" },
  propose: { titre: "Dis ce que tu proposes", pourquoi: "Hébergement, installations, services : les cavaliers s’en servent pour chercher.", duree: "3 minutes", href: "/ma-fiche?partie=propose", bouton: "Compléter ma fiche", image: "client" },
  presentation: { titre: "Présente ton écurie", pourquoi: "Quelques lignes sur le lieu et la vie des chevaux. C’est ce qui te distingue.", duree: "5 minutes", href: "/ma-fiche?partie=contact", bouton: "Écrire ma présentation", image: "boucle" },
  email: { titre: "Indique ton e-mail", pourquoi: "Les demandes des cavaliers arrivent à cette adresse.", duree: "1 minute", href: "/ma-fiche?partie=contact", bouton: "Ajouter mon e-mail", image: "demande" },
  client: { titre: "Ajoute un client", pourquoi: "Son nom suffit pour commencer.", duree: "1 minute", href: "/chevaux?vue=clients", bouton: "Voir mes clients", image: "client" },
  note: { titre: "Note un rendez-vous", pourquoi: "Un cours, un soin, le maréchal : tout s’ajoute avec le bouton +.", duree: "Quelques secondes", href: "+", bouton: "Essayer le +", image: "accueil" },
  equipe: { titre: "Partage les tâches avec ton équipe", pourquoi: "Tu écris ce qu’il y a à faire, et chacun le voit.", duree: "2 minutes", href: "/equipe", bouton: "Voir les tâches", image: "boucle" },
};

/** À côté de toi : ce que chaque écran sert à faire. `bulle` : la phrase de la première fois. */
export interface Lieu {
  id: string;
  bulle?: string;
  titre: string;
  sert: string;
  gestes: string[];
  image: "accueil" | "client" | "boucle" | "tenu" | "demande";
  chiffres?: "mois" | "ecurie" | "cheval" | "client";
}
const LIEUX: [RegExp, Lieu][] = [
  [/^\/accueil/, { id: "accueil", bulle: "Voici ton accueil. Tu veux que je t’explique ?", titre: "L’accueil", sert: "Voir où tu en es dès que tu ouvres l’app.", gestes: ["En haut, tu vois où en est ton mois.", "Juste après, les séances à valider.", "Le bouton + sert à ajouter tout le reste."], image: "accueil", chiffres: "mois" }],
  [/^\/planning/, { id: "planning", bulle: "Voici ton planning. Tu ajoutes avec le +, puis tu valides.", titre: "Le planning", sert: "Retrouver tes cours, les soins et tes rendez-vous.", gestes: ["Touche un jour pour voir sa journée.", "Une fois la séance passée, valide-la.", "Elle est alors comptée dans ton mois."], image: "boucle" }],
  [/^\/valider/, { id: "valider", titre: "À valider", sert: "Confirmer les séances qui ont eu lieu, pour les compter dans ton mois.", gestes: ["Touche « Valider » si la séance a eu lieu.", "Sinon, ouvre-la pour l’annuler.", "Pour un cours en groupe, indique qui était là."], image: "boucle" }],
  [/^\/equipe/, { id: "equipe", titre: "Les tâches", sert: "Noter ce qu’il y a à faire, pour que toute l’équipe le voie.", gestes: ["Ajoute une tâche et choisis qui s’en occupe.", "Garde le doigt sur une tâche pour la déplacer.", "Si elle a un coût, il est compté quand elle est faite."], image: "boucle" }],
  [/^\/chevaux.*vue=chevaux/, { id: "chevaux", titre: "Tes chevaux", sert: "Voir ce que chaque cheval te laisse, une fois ses frais payés.", gestes: ["Un montant en plus : il te rapporte de l’argent.", "Un montant en moins : il te coûte ce mois-ci.", "Touche un cheval pour voir le détail."], image: "client", chiffres: "ecurie" }],
  [/^\/chevaux/, { id: "clients", bulle: "Voici tes clients. Touche un nom pour voir sa fiche.", titre: "Tes clients", sert: "Voir ce que chaque client te rapporte, du plus au moins.", gestes: ["Touche un nom pour voir ses pensions, ses cours et ses prix.", "Un nom noté dans une séance s’ajoute à tes clients.", "À côté, tu trouves tes chevaux et tes prestations."], image: "client", chiffres: "ecurie" }],
  [/^\/prestations/, { id: "prestations", titre: "Tes prestations", sert: "Noter ce que tu proposes et à quel prix.", gestes: ["Tu la retrouves ensuite dans le bouton +.", "Tu peux fixer un prix différent dans la fiche d’un client.", "Un nouveau prix s’applique aux prochaines séances."], image: "client" }],
  [/^\/ticket/, { id: "ticket", titre: "La fiche d’un cheval", sert: "Comprendre ce que ce cheval te rapporte et te coûte.", gestes: ["En haut, les flèches permettent de changer de mois.", "« Argent » : ce qui rentre et ce qui sort.", "« Carnet » : ses soins passés et à venir."], image: "client", chiffres: "cheval" }],
  [/^\/client/, { id: "client", titre: "La fiche d’un client", sert: "Retrouver tout ce qui concerne un client.", gestes: ["En haut, ce qu’il te rapporte ce mois-ci.", "Ensuite, ses pensions, ses séances et ses prix.", "Et ses chevaux, avec leur fiche."], image: "client", chiffres: "client" }],
  [/^\/argent.*vue=mouvements/, { id: "mouvements", titre: "Revenus et frais", sert: "Retrouver ou corriger un montant.", gestes: ["Touche une ligne pour la modifier.", "Les frais réguliers se notent une seule fois.", "Le bouton + ajoute une recette ou une dépense."], image: "tenu", chiffres: "mois" }],
  [/^\/argent/, { id: "argent", bulle: "Voici ton mois. Tu veux que je t’explique un chiffre ?", titre: "Le suivi", sert: "Voir ce que l’écurie rapporte ce mois-ci, et ce qu’il manque.", gestes: ["En haut, ton objectif.", "En dessous, d’où vient l’argent.", "À côté, tout ce qui est noté."], image: "tenu", chiffres: "mois" }],
  [/^\/tva/, { id: "tva", titre: "La TVA", sert: "Indiquer tes taux pour connaître la TVA à reverser.", gestes: ["Tes montants sont notés TVA comprise.", "Choisis le taux de chaque vente.", "Un doute ? Demande à ton comptable."], image: "tenu" }],
  [/^\/te-trouver/, { id: "te-trouver", bulle: "Ici, tu te vois comme un cavalier te voit.", titre: "Te trouver", sert: "Savoir si un cavalier tombe sur toi quand il cherche.", gestes: ["Commence par ce qui tient déjà.", "Choisis un seul geste à faire.", "« À mesurer » : pas encore lu, ce n’est pas une faute."], image: "demande" }],
  [/^\/te-choisir/, { id: "te-choisir", titre: "Te choisir", sert: "Savoir ce qu’un cavalier compare avant de t’écrire.", gestes: ["Les prix, les places, les photos, l’offre.", "Chaque critère dit sa règle et pourquoi.", "Tout se corrige dans la Vitrine."], image: "demande" }],
  [/^\/en-vivre/, { id: "en-vivre", titre: "En vivre", sert: "Vérifier que tes pensions et tes cours te font vivre.", gestes: ["Chaque critère se lit sur tes chiffres.", "Ouvre-en un pour voir la règle.", "Réponds aux questions qu’on ne peut pas deviner."], image: "tenu" }],
  [/^\/(ma-fiche|mon-site)/, { id: "vitrine", titre: "Ta vitrine", sert: "Montrer ton écurie aux cavaliers.", gestes: ["Remplis tes prix, tes places et tes photos.", "Ce que tu changes se voit sur bestable.fr.", "Ton site est fait à partir de ta fiche."], image: "demande" }],
  [/^\/demandes/, { id: "demandes", titre: "Les demandes", sert: "Répondre aux cavaliers qui t’écrivent depuis ta fiche.", gestes: ["« À répondre » d’abord.", "Ta réponse part par bestable.fr.", "Tu retrouves tes réponses à côté."], image: "demande" }],
  [/^\/(reglages|moi)/, { id: "reglages", titre: "Les réglages", sert: "Modifier ton compte, ton équipe et ton écurie.", gestes: ["Mon écurie : son nom et tes places.", "Mon équipe, les pros et tes papiers.", "Affichage : la taille du texte."], image: "accueil" }],
];
export const lieuDuGuide = (adresse: string): Lieu | null => LIEUX.find(([re]) => re.test(adresse))?.[1] ?? null;
export const TOUS_LES_LIEUX = LIEUX.map(([, l]) => l);
