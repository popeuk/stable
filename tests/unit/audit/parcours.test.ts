import { describe, expect, it } from "vitest";
import { enResultats, type AuditEnLigne } from "@/lib/account/audit-en-ligne";
import { GRILLE } from "@/lib/audit/grille-criteres";
import type { Ligne } from "@/lib/audit/grille";
import { barresPrix, choixDe, corrections, leviers, lignesDuCavalier, progres, RETIRER, verdict, visite } from "@/lib/audit/parcours";
import { secteurDe } from "@/lib/prix-secteur";
import { CLOS } from "./clos-30-novembre";

const lignesDe = (a: AuditEnLigne): Ligne[] => {
  const r = enResultats(a);
  return GRILLE.map((c) => ({ ...c, r: r[c.id] ?? { points: null, constat: "À mesurer." } }));
};
const entree = (a: AuditEnLigne) => ({ audit: a, lignes: lignesDe(a), secteur: secteurDe("49430") });
const sans = (patch: Partial<AuditEnLigne>): AuditEnLigne => ({ ...CLOS, ...patch });

describe("les leviers", () => {
  it("suivent l'ordre où un cavalier les rencontre", () => {
    expect(leviers(entree(CLOS)).map((l) => l.k)).toEqual(["cherche", "compare", "version", "questions", "vie"]);
  });
  it("disent la ville, le prix et ce que personne d'autre ne propose", () => {
    const [a, b, c, d] = leviers(entree(CLOS));
    expect(a.titre).toBe("Sois là quand on tape « pension cheval Angers »");
    expect(b.titre).toBe("Dis pourquoi 390 €, à côté du prix");
    expect(b.faits[0]).toEqual({ ou: "Écurie active", valeur: "Aucun des 8 voisins renseignés à 15 km" });
    expect(b.gestes.find((g) => g.id === "c-compris")?.texte).toContain("Foin à volonté");
    expect(c.faits[0].valeur).toBe("490 € ou 690 €");
    // Ce que « compare » montre ne revient pas dans les questions.
    expect(d.gestes.map((g) => g.id)).toEqual(["c-conditions"]);
  });
  it("« à vérifier » ne fait jamais un levier", () => {
    const a = sans({ mesures: null, resultat: { resume: "x", desaccords: [], resultats: CLOS.resultat!.resultats.map((r) => ({ ...r, points: "a_verifier" as const })) } });
    expect(leviers(entree(a))).toEqual([]);
    expect(verdict(entree(a), 0).sous).toContain("Rien ne presse");
  });
  it("sans mesure des voisins ni de la ville, rien n'est inventé", () => {
    const l = leviers(entree(sans({ mesures: null })));
    expect(l.find((x) => x.k === "cherche")?.titre).toBe("Sois là quand on te cherche");
    expect(l.find((x) => x.k === "compare")).toBeUndefined();
    expect(JSON.stringify(l)).not.toContain("voisins renseignés");
  });
  it("une place non mesurée n'est pas une absence", () => {
    const m = { ...CLOS.mesures!, recherche_ville: { ...CLOS.mesures!.recherche_ville!, place_non_mesuree: "x" } };
    expect(leviers(entree(sans({ mesures: m })))[0].titre).toBe("Sois là quand on te cherche");
    expect(visite(entree(sans({ mesures: m }))).find((x) => x.k === "ville")!.verdict).toBe("On n’a pas pu lire toute la page de résultats.");
  });
  it("un prix sous les voisins ne demande pas de se justifier", () => {
    const m = { ...CLOS.mesures!, voisinage: { ...CLOS.mesures!.voisinage!, prix: { mediane: 400, voisins: 8, km: 20, le_tien: 390 } } };
    const b = leviers(entree(sans({ mesures: m }))).find((x) => x.k === "compare")!;
    expect(b.titre).toBe("Dis d’abord ce que personne d’autre ne propose");
    expect(b.barres).toBeUndefined();
  });
  it("le prix se compare aux voisins et au département", () => {
    expect(barresPrix(CLOS.mesures, secteurDe("49430")).map((b) => b.prix)).toEqual([390, 275, 250]);
    expect(barresPrix(null, null)).toEqual([]);
  });
});

describe("la visite", () => {
  it("ne s'arrête que là où on a mesuré", () => {
    expect(visite(entree(CLOS)).map((a) => a.k)).toEqual(["commune", "ville", "avis", "prix", "recoupe", "questions"]);
    expect(visite(entree(sans({ mesures: null, resultat: { ...CLOS.resultat!, desaccords: undefined } }))).map((a) => a.k)).toEqual(["questions"]);
  });
  it("dit où il avance et où il hésite", () => {
    expect(visite(entree(CLOS)).map((a) => a.avance)).toEqual([true, false, true, true, false, false]);
  });
});

describe("les corrections", () => {
  const d = CLOS.resultat!.desaccords!;
  it("ne concernent que les pages qui disent autre chose", () => {
    expect(corrections(d, { 0: "490 €", 1: "20", 2: RETIRER })).toEqual([
      { ou: "pension-chevaux.com", url: "https://www.pension-chevaux.com/fiche-detail-pension-44894.html", texte: "Pension travail : 490 €" },
      { ou: "Be Stable", url: "https://bestable.fr/directory/ecuries-du-clos-de-la-motte/", texte: "Capacité : 20" },
      { ou: "Chevalannonce", url: "https://www.chevalannonce.com/460603-les-ecuries-du-clos-de-la-motte", texte: "Retirer l’annonce du 17 mai 2023" },
    ]);
  });
  it("une autre réponse corrige toutes les pages, sans réponse rien", () => {
    expect(corrections(d, { 0: "500 €" }).map((c) => c.texte)).toEqual(["Pension travail : 500 €", "Pension travail : 500 €"]);
    expect(corrections(d, {})).toEqual([]);
  });
  it("proposent les valeurs lues, ou garder et retirer", () => {
    expect(choixDe(d[0]).map((c) => c.sous)).toEqual(["lu sur ton site", "lu sur pension-chevaux.com"]);
    expect(choixDe(d[2]).map((c) => c.valeur)).toEqual(["Oui", "Non"]);
  });
});

it("le cavalier lit tout en ligne : l'audit passe avant la fiche seule", () => {
  const fiche: Ligne[] = lignesDe(CLOS).map((l) => ({ ...l, r: { points: 0, constat: "Lu sur la fiche." } }));
  const v = new Map(lignesDuCavalier(CLOS, fiche).map((l) => [l.id, l.r]));
  expect(v.get("c-compris")!.points).toBe(1);
  // « À vérifier » en ligne : la lecture de l'appareil reste.
  expect(v.get("t-instagram")!.constat).toBe("Lu sur la fiche.");
  expect(v.get("v-couvre")!.constat).toBe("Lu sur la fiche.");
});

it("un désaccord trop long se dit en nombre de versions", () => {
  const d = [{ sujet: "Adresse", question: "?", valeurs: ["131 chemin de la Motte, Huillé", "131 La Motte, Huillé-Lézigné"].map((valeur) => ({ valeur, ou: "x", url: "" })) }];
  const a = sans({ resultat: { ...CLOS.resultat!, desaccords: d } });
  expect(leviers(entree(a)).find((l) => l.k === "version")!.faits[0].valeur).toBe("2 versions différentes");
});

it("le progrès compare les deux derniers audits, sans compter « à vérifier »", () => {
  const p = progres([{ points: { "t-google": "2", "t-avis": "a_verifier", "t-nap": "0" } }, { points: { "t-google": "1", "t-avis": "0", "t-nap": "1" } }], lignesDe(CLOS));
  expect(p.mieux).toEqual([GRILLE.find((c) => c.id === "t-google")!.titre]);
  expect(p.moins).toHaveLength(1);
  expect(progres([], lignesDe(CLOS))).toEqual({ mieux: [], moins: [] });
});
