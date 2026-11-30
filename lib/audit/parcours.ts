// Le parcours de l'audit (1er décembre 2026, choix de Samuel) : la visite du
// cavalier pour comprendre, trois leviers pour décider, la correction pour agir.
// La grille de 30 critères reste le moteur ; ici, aucune note nouvelle.
//
// LA RÈGLE DES LEVIERS, la même pour toutes les écuries :
//  1. Cinq familles, dans l'ordre où un cavalier les rencontre : il cherche, il
//     compare, il recoupe, il a des questions, il regarde si l'écurie vit.
//  2. Une famille devient un levier seulement si un fait mesuré le dit (un
//     critère à 0 ou 1, une place absente, un désaccord). « À vérifier » ne compte pas.
//  3. On montre les trois premières ; les autres attendent dans « Ensuite ».
// Aucun gain n'est promis : on ne sait pas ce que rapporte une correction.

import type { AuditEnLigne, Desaccord, Mesures, RechercheMesuree } from "@/lib/account/audit-en-ligne";
import { enResultats } from "@/lib/account/audit-en-ligne";
import type { Ligne } from "@/lib/audit/grille";
import type { Secteur } from "@/lib/prix-secteur";
import { MIN_RELEVES } from "@/lib/prix-secteur";

export type Famille = "cherche" | "compare" | "version" | "questions" | "vie";
export interface Barre {
  nom: string;
  prix: number;
  moi?: boolean;
}
export interface Fait {
  ou: string;
  valeur: string;
  mauvais?: boolean;
}
export interface GesteLevier {
  id: string;
  titre: string;
  qui: string;
  effort: string;
  texte?: string;
  pages: string[];
}
export interface Levier {
  k: Famille;
  titre: string;
  sous: string;
  sens: string;
  barres?: Barre[];
  note?: string;
  faits: Fait[];
  gestes: GesteLevier[];
}
export type Image = "trouve" | "google" | "choisit" | "ecrit" | "porte";
export interface Arret {
  k: string;
  image: Image;
  titre: string;
  faits: Fait[];
  barres?: Barre[];
  note?: string;
  verdict: string;
  avance: boolean;
}

export const FAMILLES: Famille[] = ["cherche", "compare", "version", "questions", "vie"];
const CRITERES: Record<Famille, string[]> = {
  cherche: ["t-google", "t-site", "t-bestable", "t-avis"],
  compare: ["c-atout", "c-prix", "c-compris"],
  version: ["c-memes-prix", "c-places", "c-capacite", "t-nap", "t-annonces"],
  questions: ["c-prix", "c-compris", "c-conditions", "c-photos", "c-joindre", "c-reponse"],
  vie: ["t-avis-recents", "t-facebook", "t-instagram", "t-lien"],
};
export const SOUS_FAMILLE: Record<Famille, string> = {
  cherche: "Quand on te cherche",
  compare: "Quand on te compare",
  version: "Quand on recoupe",
  questions: "Avant de t’écrire",
  vie: "Quand on regarde qui tu es",
};

const eur = (n: number) => `${n.toLocaleString("fr-FR")} €`;
const annonceAncienne = (d: Desaccord) => /^annonce ancienne/i.test(d.sujet);
const uniques = (d: Desaccord) => [...new Map(d.valeurs.map((v) => [v.valeur.toLowerCase(), v])).values()];
const versions = (d: Desaccord) => {
  const u = uniques(d);
  const t = u.map((v) => v.valeur).join(" ou ");
  return t.length > 34 ? `${u.length} versions différentes` : t;
};
const absent = (r?: RechercheMesuree) => !!r && !r.place_non_mesuree && r.place_du_site == null && r.carte_google != null && r.carte_google.place == null;
const visible = (r?: RechercheMesuree) => !!r && (r.carte_google?.place != null || (r.place_du_site != null && r.place_du_site <= 10));

function faitsRecherche(r: RechercheMesuree): Fait[] {
  const f: Fait[] = [];
  if (r.carte_google) f.push({ ou: "La carte Google", valeur: r.carte_google.place ? rang(r.carte_google.place) : "Absent", mauvais: !r.carte_google.place });
  f.push({ ou: "Les résultats sous la carte", valeur: r.place_non_mesuree ? "Pas mesuré" : r.place_du_site ? rang(r.place_du_site) : "Absent", mauvais: !r.place_non_mesuree && !(r.place_du_site && r.place_du_site <= 10) });
  return f;
}
const rang = (n: number) => (n === 1 ? "1er" : `${n}e`);

/** Ton prix face aux voisins et au département : seulement ce qui est mesuré. */
export function barresPrix(m: Mesures | null | undefined, s: Secteur | null): Barre[] {
  const p = m?.voisinage?.prix;
  if (!p?.le_tien) return [];
  const b: Barre[] = [
    { nom: "Toi", prix: p.le_tien, moi: true },
    { nom: `${p.voisins} voisins à moins de ${p.km} km, prix médian`, prix: p.mediane },
  ];
  if (s && s.releves >= MIN_RELEVES) b.push({ nom: `${s.nom}, prix médian (${s.releves} prix)`, prix: s.mediane });
  return b;
}
const NOTE_PRIX = "Prix d’entrée affichés sur bestable.fr, tous types de pension mélangés.";

function seuls(m: Mesures | null | undefined): Fait[] {
  return (m?.voisinage?.seuls ?? []).slice(0, 2).map((x) => ({ ou: x.fait, valeur: `Aucun des ${x.voisins} voisins renseignés à ${x.km} km` }));
}

function gestesDe(lignes: Ligne[], n = 2): GesteLevier[] {
  return lignes
    .filter((l) => l.r.geste)
    .sort((a, b) => (a.r.points as number) - (b.r.points as number))
    .slice(0, n)
    .map((l) => ({ id: l.id, titre: l.r.geste!.titre, qui: l.r.geste!.qui, effort: l.r.geste!.effort, texte: l.r.texte, pages: (l.r.sources ?? []).filter((u) => /^https?:\/\//.test(u)).slice(0, 2) }));
}

/**
 * Les lignes vues par un cavalier : pour Te trouver et Te choisir, ce que l'audit
 * a lu partout en ligne passe avant ce que l'appareil lit sur la seule fiche.
 */
export function lignesDuCavalier(audit: AuditEnLigne, lignes: Ligne[]): Ligne[] {
  const r = enResultats(audit);
  return lignes.map((l) => (l.volet !== "vivre" && r[l.id] && r[l.id].points != null ? { ...l, r: r[l.id] } : l));
}

export interface EntreeParcours {
  audit: AuditEnLigne;
  lignes: Ligne[];
  secteur: Secteur | null;
}

/** Les leviers, dans l'ordre de la règle. Les trois premiers se montrent, les autres attendent. */
export function leviers({ audit, lignes, secteur }: EntreeParcours): Levier[] {
  const m = audit.mesures;
  const parId = new Map(lignes.map((l) => [l.id, l]));
  const manque = (ids: string[]) => ids.map((i) => parId.get(i)).filter((l): l is Ligne => !!l && l.r.points != null && l.r.points < 2);
  const faits = (l: Ligne[]): Fait[] => l.slice(0, 3).map((x) => ({ ou: x.titre, valeur: x.r.constat }));
  const out: Levier[] = [];

  // 1. Quand on te cherche.
  const ville = m?.recherche_ville;
  const horsVille = absent(ville) && visible(m?.recherche);
  const c1 = manque(CRITERES.cherche);
  if (c1.length || absent(ville)) {
    const vus = [m?.recherche, ville].filter((r): r is RechercheMesuree => !!r).flatMap((r) => faitsRecherche(r).filter((f) => f.ou === "La carte Google").map((f) => ({ ...f, ou: `« ${r.mots} », sur la carte` })));
    out.push({
      k: "cherche",
      titre: absent(ville) ? `Sois là quand on tape « ${ville!.mots} »` : "Sois là quand on te cherche",
      sous: horsVille ? "On te voit sur ta commune, pas sur la grande ville" : (c1[0]?.r.constat ?? "Ta place sur Google"),
      sens: horsVille
        ? `${ville!.ville} est à ${ville!.km} km à vol d’oiseau. Quand on tape le nom de la ville, ton écurie n’est pas dans ce qu’on a relevé. Google décide de l’ordre : on mesure, on ne promet pas.`
        : "Avant de te comparer, il faut tomber sur toi. C’est le premier passage, les autres viennent après.",
      faits: vus.length ? vus : faits(c1),
      gestes: gestesDe(c1),
    });
  }

  // 2. Quand on te compare.
  const barres = barresPrix(m, secteur);
  const ecart = barres.length ? barres[0].prix - barres[1].prix : 0;
  const s = seuls(m);
  const c2 = manque(CRITERES.compare);
  const atout = c2.some((l) => l.id === "c-atout");
  const compare = c2.length > 0 && (s.length > 0 || ecart > 0 || atout);
  if (compare) {
    out.push({
      k: "compare",
      titre: ecart > 0 ? `Dis pourquoi ${eur(barres[0].prix)}, à côté du prix` : s.length ? "Dis d’abord ce que personne d’autre ne propose" : "Dis ton atout dès la première phrase",
      sous: s.length ? `${s[0].ou} : aucun voisin renseigné n’en propose` : ecart > 0 ? `${eur(ecart)} de plus que le prix médian des voisins` : "Ce qui te distingue se lit trop tard",
      sens: ecart > 0 && s.length
        ? "Ton prix est plus haut que le prix médian des voisins, et tu offres ce qu’aucun voisin renseigné ne propose. Les deux vont ensemble : lus loin l’un de l’autre, il ne reste que l’écart."
        : ecart > 0
          ? "Ton prix est plus haut que le prix médian des voisins. Ce n’est pas un défaut : il se comprend si ce qu’il comprend est écrit juste à côté."
          : "Entre deux écuries, on retient ce qu’on lit en premier.",
      barres: ecart > 0 ? barres : undefined,
      note: ecart > 0 ? NOTE_PRIX : undefined,
      faits: s.length ? s : ecart > 0 ? [] : faits(c2),
      gestes: gestesDe(c2),
    });
  }

  // 3. Quand on recoupe.
  const d = audit.resultat?.desaccords ?? [];
  const c3 = manque(CRITERES.version);
  if (d.length || c3.length) {
    out.push({
      k: "version",
      titre: "Une seule version de toi, partout",
      sous: d.length ? d.slice(0, 3).map((x) => x.sujet).join(", ") : c3[0].r.constat,
      sens: "Deux réponses différentes pour la même question, et on ne sait plus laquelle croire. Tout est entre tes mains : rien ne dépend de Google.",
      faits: d.length ? d.slice(0, 4).map((x) => ({ ou: x.sujet, valeur: versions(x), mauvais: true })) : faits(c3),
      // Avec des désaccords, la correction guidée remplace les gestes.
      gestes: d.length ? [] : gestesDe(c3, 3),
    });
  }

  // 4. Avant de t'écrire. Ce que le levier « compare » montre déjà ne se répète pas.
  const c4 = manque(CRITERES.questions.filter((id) => !compare || !CRITERES.compare.includes(id)));
  if (c4.length) {
    out.push({
      k: "questions",
      titre: c4.every((l) => l.id === "c-reponse") ? "Réponds à ceux qui attendent" : "Réponds avant qu’on te demande",
      sous: c4[0].r.constat,
      sens: "Une question sans réponse oblige à appeler. Beaucoup cherchent le soir, sur leur téléphone.",
      faits: faits(c4),
      gestes: gestesDe(c4),
    });
  }

  // 5. Quand on regarde qui tu es.
  const c5 = manque(CRITERES.vie);
  if (c5.length) out.push({ k: "vie", titre: "Montre que l’écurie vit", sous: c5[0].r.constat, sens: "Un avis récent, une photo de la semaine : on voit qu’il y a quelqu’un derrière.", faits: faits(c5), gestes: gestesDe(c5) });

  return out;
}

/** La visite : seulement les arrêts qui ont été mesurés. */
export function visite({ audit, lignes, secteur }: EntreeParcours): Arret[] {
  const m = audit.mesures;
  const parId = new Map(lignes.map((l) => [l.id, l]));
  const out: Arret[] = [];
  if (m?.recherche) {
    const v = visible(m.recherche);
    out.push({ k: "commune", image: "trouve", titre: `Un cavalier tape « ${m.recherche.mots} »`, faits: faitsRecherche(m.recherche), verdict: v ? "Il tombe sur toi." : m.recherche.place_non_mesuree ? "On n’a pas pu lire toute la page de résultats." : "Il voit d’autres écuries avant la tienne.", avance: v });
  }
  if (m?.recherche_ville) {
    const v = visible(m.recherche_ville);
    out.push({ k: "ville", image: "google", titre: `Un autre tape « ${m.recherche_ville.mots} »`, faits: faitsRecherche(m.recherche_ville), verdict: v ? "Lui aussi tombe sur toi." : m.recherche_ville.place_non_mesuree ? "On n’a pas pu lire toute la page de résultats." : `Lui ne te voit pas. ${m.recherche_ville.ville} est à ${m.recherche_ville.km} km à vol d’oiseau.`, avance: v });
  }
  const g = m?.fiche_google;
  if (g && g.note != null && g.nombre_avis) {
    const bon = g.note >= 4.5 && g.nombre_avis >= 10;
    out.push({ k: "avis", image: "porte", titre: "Il lit tes avis", faits: [{ ou: "Ta note Google", valeur: `${g.note.toLocaleString("fr-FR")} sur 5` }, { ou: "Nombre d’avis", valeur: String(g.nombre_avis), mauvais: g.nombre_avis < 3 }], verdict: bon ? "Ceux qui te connaissent parlent bien de toi." : g.note < 4 ? "La note le fait hésiter." : "Peu d’avis pour se faire une idée.", avance: bon });
  }
  const barres = barresPrix(m, secteur);
  const s = seuls(m);
  if (barres.length || s.length) {
    const ecart = barres.length ? barres[0].prix - barres[1].prix : 0;
    out.push({
      k: "prix",
      image: "choisit",
      titre: "Il compare avec les voisins",
      faits: s,
      barres: barres.length ? barres : undefined,
      note: barres.length ? NOTE_PRIX : undefined,
      verdict: s.length ? (ecart > 0 ? `${eur(ecart)} de plus que le prix médian des voisins, et ce qu’aucun voisin renseigné ne propose.` : "Tu offres ce qu’aucun voisin renseigné ne propose.") : ecart > 0 ? `${eur(ecart)} de plus que le prix médian des voisins : il se demande pourquoi.` : "Ton prix ne l’arrête pas.",
      avance: s.length > 0 || ecart <= 0,
    });
  }
  const d = audit.resultat?.desaccords;
  if (d) {
    const f: Fait[] = d.slice(0, 4).map((x) => ({ ou: x.sujet, valeur: versions(x), mauvais: true }));
    out.push({ k: "recoupe", image: "choisit", titre: "Il recoupe ce qu’il a lu", faits: f, verdict: d.length ? "Il ne sait plus quoi croire." : "Il lit la même chose partout.", avance: !d.length });
  }
  const q = ["c-prix", "c-compris", "c-places", "c-conditions", "c-joindre"].map((i) => parId.get(i)).filter((l): l is Ligne => !!l && l.r.points != null);
  if (q.length) {
    const tient = q.filter((l) => l.r.points === 2).length;
    const MOTS: Record<string, string> = { "c-prix": "Le prix", "c-compris": "Ce qui est compris", "c-places": "Les places", "c-conditions": "Les conditions d’entrée", "c-joindre": "Comment te joindre" };
    out.push({ k: "questions", image: "ecrit", titre: "Avant de t’écrire, il cherche", faits: q.map((l) => ({ ou: MOTS[l.id], valeur: l.r.points === 2 ? "Trouvé" : l.r.points === 1 ? "En partie" : "Rien", mauvais: l.r.points !== 2 })), verdict: tient === q.length ? "Il a toutes ses réponses." : `Il trouve ${tient} réponse${tient > 1 ? "s" : ""} sur ${q.length}.`, avance: tient === q.length });
  }
  return out;
}

/** La phrase du haut : ce qui marche, d'abord. */
export function verdict({ audit, lignes }: EntreeParcours, n: number): { titre: string; sous: string } {
  const g = audit.mesures?.fiche_google;
  const suite = n ? `${["", "Un levier", "Deux leviers", "Trois leviers"][Math.min(n, 3)]} pour la suite.` : "Rien ne presse : tout ce qu’on a pu mesurer tient.";
  if (g && g.note != null && g.note >= 4.5 && (g.nombre_avis ?? 0) >= 10) return { titre: "Ceux qui te connaissent parlent bien de toi", sous: `${g.nombre_avis} avis Google, ${g.note.toLocaleString("fr-FR")} sur 5. ${suite}` };
  const en = lignes.filter((l) => l.volet !== "vivre" && l.r.points != null);
  const tient = en.filter((l) => l.r.points === 2);
  return { titre: tient.length ? `Déjà solide : ${tient.length} point${tient.length > 1 ? "s" : ""} sur ${en.length}` : "On commence ici", sous: suite };
}

export interface Correction {
  ou: string;
  url: string;
  texte: string;
}
export const GARDER = "garder";
export const RETIRER = "retirer";

/** Ce qu'il faut changer, page par page, une fois les réponses touchées. */
export function corrections(d: Desaccord[], reponses: Record<number, string | undefined>): Correction[] {
  const out: Correction[] = [];
  d.forEach((x, i) => {
    const r = reponses[i]?.trim();
    if (!r) return;
    if (annonceAncienne(x) && x.valeurs.length === 1) {
      const v = x.valeurs[0];
      out.push({ ou: v.ou, url: v.url, texte: r === RETIRER ? `Retirer l’annonce du ${v.valeur}` : `Republier l’annonce du ${v.valeur}, avec le prix et les places d’aujourd’hui` });
      return;
    }
    for (const v of x.valeurs) if (v.valeur.toLowerCase() !== r.toLowerCase()) out.push({ ou: v.ou, url: v.url, texte: `${x.sujet} : ${r}` });
  });
  return out;
}
export const choixDe = (d: Desaccord): { valeur: string; sous: string; cle: string }[] =>
  annonceAncienne(d) && d.valeurs.length === 1
    ? [
        { cle: GARDER, valeur: "Oui", sous: "la republier à jour" },
        { cle: RETIRER, valeur: "Non", sous: "la retirer" },
      ]
    : uniques(d).map((u) => ({ cle: u.valeur, valeur: u.valeur, sous: `lu sur ${[...new Set(d.valeurs.filter((v) => v.valeur.toLowerCase() === u.valeur.toLowerCase()).map((v) => v.ou.replace(/^(Ton|Ta|Tes) /, (x) => x.toLowerCase())))].join(", ")}` }));

/** Ce qui a bougé depuis l'audit d'avant (points de la grille, les deux derniers audits finis). */
export function progres(h: { points: Record<string, string> }[] | undefined, lignes: Ligne[]): { mieux: string[]; moins: string[] } {
  const mieux: string[] = [];
  const moins: string[] = [];
  if (h && h.length >= 2)
    for (const l of lignes) {
      const a = Number(h[1].points[l.id]);
      const b = Number(h[0].points[l.id]);
      if (Number.isNaN(a) || Number.isNaN(b)) continue;
      if (b > a) mieux.push(l.titre);
      else if (b < a) moins.push(l.titre);
    }
  return { mieux, moins };
}

/** Où se gardent les réponses du parcours : avec les données de l'écurie, par audit. */
export const cle = {
  visite: (id: string) => `visite:${id}`,
  levier: (id: string, k: Famille) => `levier:${id}:${k}`,
  desaccord: (id: string, i: number) => `accord:${id}:${i}`,
};
