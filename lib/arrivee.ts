/**
 * On arrive dans la coque depuis un écran plein (le programme « ton objectif ») :
 * la coque vient de se monter, elle doit ouvrir l'écran en haut ou à son ancre
 * comme pour un lien (components/da/passage.tsx). Vrai une seule fois.
 */
let depuisPleinEcran = false;
export const quitterPleinEcran = () => {
  depuisPleinEcran = true;
};
export const arriveDePleinEcran = () => {
  const v = depuisPleinEcran;
  depuisPleinEcran = false;
  return v;
};
