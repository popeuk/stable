/**
 * Le chemin : où l'on est sur le paysage (components/da/voyage.tsx). Tout est
 * en fraction de l'image (public/img/voyage/pays.webp, 2400 × 600).
 */
export const CLE_HEURE = "voyage-h";

/** 0 la maison, 1 la carrière, 2 le pré, 3 le foin, 4 la barrière ouverte. */
export function lieuDe(path: string): number {
  if (/^\/(planning|valider|equipe)/.test(path)) return 1;
  if (/^\/(chevaux|client|ticket|cheval|prestations|ecurie)/.test(path)) return 2;
  if (/^\/(argent|tva|depenses|mois|pilotage|seuil|part|scenarios)/.test(path)) return 3;
  if (/^\/(te-trouver|te-choisir|en-vivre|audit|ma-fiche|mon-site|demandes)/.test(path)) return 4;
  return 0;
}

/** Les écrans qui ont un en-tête vert ou le seuil de l'Accueil : le paysage s'y montre. */
export const aLePaysage = (path: string) => /^\/(accueil|planning|valider|equipe|chevaux|prestations|argent|tva|te-trouver|te-choisir|en-vivre|ma-fiche|mon-site|demandes|reglages)\/?$/.test(path);

/** Où l'on en est du trajet, de 0 (le bord gauche) à 1 (le bord droit) : chaque onglet avance d'autant. */
export const VUE = [0, 0.25, 0.5, 0.75, 1] as const;
/** Les pieds de la gérante, sur le chemin. */
export const PIED: readonly (readonly [number, number])[] = [
  [0.1, 0.775],
  [0.27, 0.87],
  [0.41, 0.87],
  [0.785, 0.755],
  [0.835, 0.63],
];

/** La nuit tombe à 20 h et finit à 6 h. */
export const estNuit = (heure: number) => heure >= 20 || heure < 6;

type Pose = "broute" | "debout";
/** Les places du pré, des plus visibles aux plus discrètes : x, y des pieds, hauteur, sens, pose. */
const PLACES: [number, number, number, 1 | -1, Pose][] = [
  [0.502, 0.775, 0.17, -1, "broute"],
  [0.588, 0.785, 0.17, 1, "broute"],
  [0.543, 0.715, 0.165, 1, "debout"],
  [0.618, 0.69, 0.12, 1, "broute"],
  [0.468, 0.69, 0.145, 1, "debout"],
  [0.506, 0.655, 0.095, 1, "broute"],
  [0.576, 0.65, 0.11, -1, "debout"],
];

/** Les chevaux de l'écurie au pré : sept au plus, toujours à la même place. */
export function placesAuPre<H extends { id: string }>(chevaux: H[]) {
  return chevaux
    .slice(0, PLACES.length)
    .map((cheval, i) => {
      const [x, y, h, sens, pose] = PLACES[i];
      return { id: cheval.id, cheval, x, y, h, sens, pose };
    })
    // Du plus loin au plus près : le cheval devant cache celui de derrière.
    .sort((a, b) => a.y - b.y);
}
