import type { But } from "@/lib/guide";

/**
 * Les mots de l'accompagnement : à quoi ça sert, pourquoi, quoi faire. Aucune
 * promesse, aucun montant présenté comme celui du gérant (les gestes de la
 * visite sont marqués « exemple »).
 */
export const VISITE: { lieu: number; titre: string; texte: string; jeu?: "valider" | "cheval" | "mois" | "lettre"; geste?: string; apres?: string }[] = [
  { lieu: 0, titre: "Bienvenue chez toi.", texte: "Be Stable t’aide à vivre de ton écurie : voir ce qu’elle te rapporte, et quoi faire pour qu’il t’en reste plus." },
  { lieu: 1, titre: "Ici, ta semaine.", texte: "Tes cours, tes soins, tes rendez-vous. Une séance faite, tu la valides.", jeu: "valider", geste: "Valide cette séance", apres: "Elle vient de se ranger dans ton mois. Tu n’as rien d’autre à noter." },
  { lieu: 2, titre: "Ici, tes chevaux.", texte: "Chacun paie sa pension, chacun coûte son foin et ses soins.", jeu: "cheval", geste: "Touche-le", apres: "Tu sais ce qu’il te laisse, une fois tout payé. Pareil pour tes clients." },
  { lieu: 3, titre: "Ici, ton mois.", texte: "Ce qui rentre, ce qui sort, et le chiffre à atteindre pour en vivre.", jeu: "mois", geste: "Remplis le mois", apres: "D’un coup d’œil, tu sais où tu en es. Sans tableur." },
  { lieu: 4, titre: "Ici, ceux qui te cherchent.", texte: "Ce qu’un cavalier voit de ton écurie, et ce qui lui manque pour t’écrire.", jeu: "lettre", geste: "Ouvre la lettre", apres: "Elle arrive dans l’enveloppe, en haut. Tu réponds à ton rythme." },
];

export const BUTS: { k: But; titre: string; texte: string; image: "tenu" | "demande" | "boucle" }[] = [
  { k: "reste", titre: "Qu’il m’en reste plus", texte: "Savoir ce que je gagne, et ce qui manque.", image: "tenu" },
  { k: "places", titre: "Remplir mes places", texte: "Qu’on me trouve, et qu’on m’écrive.", image: "demande" },
  { k: "semaine", titre: "Souffler dans ma semaine", texte: "Tout au même endroit, rien dans la tête.", image: "boucle" },
];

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
  chevaux: { titre: "Dis-moi qui vit chez toi", pourquoi: "Chaque cheval paie et coûte. C’est de là que partent tous tes chiffres.", duree: "2 minutes", href: "/saisie/cheval", bouton: "Ajouter un cheval", image: "accueil" },
  objectif: { titre: "Trouve ton chiffre du mois", pourquoi: "Combien il doit rentrer pour payer l’écurie, et toi avec.", duree: "Une dizaine de minutes", href: "/programme", bouton: "Trouver mon chiffre", image: "tenu" },
  seance: { titre: "Valide ta première séance", pourquoi: "Une séance validée se range toute seule dans ton mois.", duree: "Un geste", href: "/valider", bouton: "Voir ce qui attend", image: "boucle" },
  bilan: { titre: "Lis ton premier mois", pourquoi: "Ce qui rentre, ce qui sort, ce qu’il te reste.", duree: "1 minute", href: "/argent", bouton: "Voir mon mois", image: "tenu" },
  fiche: { titre: "Mets ta fiche à ton nom", pourquoi: "C’est là qu’un cavalier te découvre. Elle est gratuite.", duree: "5 minutes", href: "/compte/inscription?retrouver=1", bouton: "Trouver mon écurie", image: "accueil" },
  prix: { titre: "Dis tes prix et tes places", pourquoi: "Pour qu’un cavalier sache tout de suite si c’est pour lui.", duree: "3 minutes", href: "/ma-fiche", bouton: "Compléter ma fiche", image: "client" },
  audit: { titre: "Regarde-toi comme un cavalier", pourquoi: "Ce qui tient déjà, et le premier geste utile.", duree: "2 minutes", href: "/te-trouver", bouton: "Voir mon audit", image: "boucle" },
  enveloppe: { titre: "Vois où arrivent les demandes", pourquoi: "L’enveloppe en haut de l’app : tu lis, tu réponds.", duree: "Un coup d’œil", href: "/demandes", bouton: "Ouvrir l’enveloppe", image: "demande" },
  client: { titre: "Ajoute un client", pourquoi: "Son nom suffit. Le reste viendra en travaillant.", duree: "1 minute", href: "/chevaux?vue=clients", bouton: "Aller à mes clients", image: "client" },
  note: { titre: "Note ce qui t’attend", pourquoi: "Un cours, un soin, le maréchal : le + le retient pour toi.", duree: "Trois touches", href: "+", bouton: "Essayer le +", image: "accueil" },
  equipe: { titre: "Partage les tâches", pourquoi: "Ce qu’il y a à faire, écrit une fois, vu par toute l’équipe.", duree: "2 minutes", href: "/equipe", bouton: "Voir les tâches", image: "boucle" },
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
  [/^\/accueil/, { id: "accueil", bulle: "Ici, ta journée en un coup d’œil. Je t’explique ?", titre: "L’accueil", sert: "Ouvrir l’app le matin et savoir où tu en es, sans chercher.", gestes: ["Regarde où en est ton mois.", "Valide les séances qui attendent.", "Le + en bas note tout le reste."], image: "accueil", chiffres: "mois" }],
  [/^\/planning/, { id: "planning", bulle: "Ici, ta semaine. Le + note, tu valides après.", titre: "Le planning", sert: "Ne rien garder dans la tête : cours, soins, rendez-vous.", gestes: ["Touche un jour pour voir sa journée.", "Une séance passée attend d’être validée.", "Validée, elle compte dans ton mois."], image: "boucle" }],
  [/^\/valider/, { id: "valider", titre: "À valider", sert: "Dire ce qui a vraiment eu lieu. C’est ce qui entre dans ton mois.", gestes: ["« Valider » : la séance compte.", "Pas eu lieu ? Ouvre-la pour l’annuler.", "Un cours à plusieurs : dis qui était là."], image: "boucle" }],
  [/^\/equipe/, { id: "equipe", titre: "Les tâches", sert: "Écrire une fois ce qu’il y a à faire, pour que chacun le voie.", gestes: ["Ajoute une tâche, choisis pour qui.", "Appuie longtemps sur une carte pour la glisser.", "Une tâche avec un coût compte une fois faite."], image: "boucle" }],
  [/^\/chevaux.*vue=chevaux/, { id: "chevaux", titre: "Tes chevaux", sert: "Savoir ce que chaque cheval te laisse, une fois tout payé.", gestes: ["Le plus : il te laisse de l’argent.", "Le moins : il t’en coûte ce mois-ci.", "Touche-le pour voir d’où ça vient."], image: "client", chiffres: "ecurie" }],
  [/^\/chevaux/, { id: "clients", bulle: "Ici, qui te fait vivre. Touche un nom pour voir.", titre: "Tes clients", sert: "Savoir ce que chaque client t’apporte, du plus au moins.", gestes: ["Touche un nom : ses pensions, ses cours, ses prix.", "Un nom noté dans une séance devient un client.", "À côté : tes chevaux, et ce que tu vends."], image: "client", chiffres: "ecurie" }],
  [/^\/prestations/, { id: "prestations", titre: "Tes prestations", sert: "Dire une fois ce que tu vends et à quel prix.", gestes: ["Une prestation se choisit ensuite dans le +.", "Un client peut avoir son propre prix, dans sa fiche.", "Un nouveau prix compte pour la suite."], image: "client" }],
  [/^\/ticket/, { id: "ticket", titre: "La fiche d’un cheval", sert: "Comprendre ce qu’il te laisse, ligne par ligne.", gestes: ["En haut, le mois. Les flèches remontent le temps.", "Argent : ce qui entre, ce qui sort.", "Carnet : ses soins et ses échéances."], image: "client", chiffres: "cheval" }],
  [/^\/client/, { id: "client", titre: "La fiche d’un client", sert: "Tout ce que tu sais d’une personne, au même endroit.", gestes: ["En haut, ce qu’elle te rapporte ce mois.", "Ses pensions, ses séances, ses prix.", "Ses chevaux, reliés à leur fiche."], image: "client", chiffres: "client" }],
  [/^\/argent.*vue=mouvements/, { id: "mouvements", titre: "Revenus et frais", sert: "Retrouver chaque somme notée, et la corriger.", gestes: ["Touche une ligne pour la changer.", "Les frais qui reviennent se notent une fois.", "Le + ajoute une rentrée ou une dépense."], image: "tenu", chiffres: "mois" }],
  [/^\/argent/, { id: "argent", bulle: "Ici, ton mois. Un chiffre t’échappe ? Demande-moi.", titre: "Le suivi", sert: "Voir si l’écurie te fait vivre ce mois-ci, et combien il manque.", gestes: ["En haut, ton chiffre visé.", "En dessous, d’où vient l’argent.", "À côté, tout ce qui est noté."], image: "tenu", chiffres: "mois" }],
  [/^\/tva/, { id: "tva", titre: "La TVA", sert: "Dire tes taux une fois, pour savoir ce qui est vraiment à toi.", gestes: ["Tes montants sont notés TVA comprise.", "Choisis le taux de chaque vente.", "Un doute ? Demande à ton comptable."], image: "tenu" }],
  [/^\/te-trouver/, { id: "te-trouver", bulle: "Ici, tu te vois comme un cavalier te voit.", titre: "Te trouver", sert: "Savoir si un cavalier tombe sur toi quand il cherche.", gestes: ["Commence par ce qui tient déjà.", "Choisis un seul geste à faire.", "« À mesurer » : pas encore lu, ce n’est pas une faute."], image: "demande" }],
  [/^\/te-choisir/, { id: "te-choisir", titre: "Te choisir", sert: "Savoir ce qu’un cavalier compare avant de t’écrire.", gestes: ["Les prix, les places, les photos, l’offre.", "Chaque critère dit sa règle et pourquoi.", "Tout se corrige dans la Vitrine."], image: "demande" }],
  [/^\/en-vivre/, { id: "en-vivre", titre: "En vivre", sert: "Vérifier que tes pensions et tes cours te font vivre.", gestes: ["Chaque critère se lit sur tes chiffres.", "Ouvre-en un pour voir la règle.", "Réponds aux questions qu’on ne peut pas deviner."], image: "tenu" }],
  [/^\/(ma-fiche|mon-site)/, { id: "vitrine", titre: "Ta vitrine", sert: "Montrer ton écurie aux cavaliers, telle qu’elle est.", gestes: ["Tes prix, tes places, tes photos.", "Ce que tu changes se voit sur bestable.fr.", "Ton site se fait à partir de ta fiche."], image: "demande" }],
  [/^\/demandes/, { id: "demandes", titre: "Les demandes", sert: "Répondre aux cavaliers qui t’écrivent depuis ta fiche.", gestes: ["« À répondre » d’abord.", "Ta réponse part par bestable.fr.", "Tu retrouves tes réponses à côté."], image: "demande" }],
  [/^\/(reglages|moi)/, { id: "reglages", titre: "Les réglages", sert: "Régler l’app à ta main : ton compte, ton équipe, ton écurie.", gestes: ["Mon écurie : son nom, tes places.", "Mon équipe, les pros, tes papiers.", "Affichage : la taille du texte."], image: "accueil" }],
];
export const lieuDuGuide = (adresse: string): Lieu | null => LIEUX.find(([re]) => re.test(adresse))?.[1] ?? null;
export const TOUS_LES_LIEUX = LIEUX.map(([, l]) => l);
