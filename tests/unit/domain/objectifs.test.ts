import { describe, expect, it } from "vitest";
import { aRetirer, ajouterTache, ajouterVente, caViseDuMois, changerCible, cocher, enMois, messageReprise, objectifFait, objectifsDuMois, poserCa, recopier, retirer, teteDuMois, tenus, ventesDuMois } from "@/lib/domain/objectifs";
import type { Objectif, Participant, Seance, SeanceStatus } from "@/lib/domain/types";
import { nettoyer } from "@/lib/domain/valider";

/** Des identifiants qui ne dépendent ni de l'heure ni du hasard. */
const ids = () => {
  let n = 0;
  return () => `obj-1000-${++n}`;
};

let k = 0;
const seance = (date: string, status: SeanceStatus, participants: Partial<Participant>[], horseIds: string[] = [], prestationId = "cours"): Seance => ({
  id: `s${++k}`,
  prestationId,
  title: "Cours",
  participants: participants.map((p, i) => ({ personId: `p${i}`, ...p })),
  horseIds,
  date,
  start: "10:00",
  end: "11:00",
  status,
  unitPrice: 25,
  rev: 1,
});

const ligne = (o: Partial<Objectif> & Pick<Objectif, "id" | "kind">): Objectif => ({ mois: "2026-11", sort: 1, ...o });

describe("ventesDuMois : ce qui est réalisé et ce qui est prévu", () => {
  it("une séance faite compte ses présents, forfait compris ; un absent ne compte pas", () => {
    const s = seance("2026-11-03", "done", [{ present: true }, { present: true, forfait: true }, { present: false }, {}, { present: true }]);
    expect(ventesDuMois({ seances: [s] }, "2026-11", "cours")).toEqual({ done: 4, planned: 0 });
  });

  it("une séance prévue compte tous ses inscrits", () => {
    const s = seance("2026-11-20", "planned", [{}, {}, { forfait: true }]);
    expect(ventesDuMois({ seances: [s] }, "2026-11", "cours")).toEqual({ done: 0, planned: 3 });
  });

  it("une séance annulée ne compte nulle part", () => {
    const s = seance("2026-11-03", "cancelled", [{ present: true }, { present: true }]);
    expect(ventesDuMois({ seances: [s] }, "2026-11", "cours")).toEqual({ done: 0, planned: 0 });
  });

  it("une séance de travail sans cavalier compte un par cheval", () => {
    const faite = seance("2026-11-04", "done", [], ["h1", "h2"]);
    const prevue = seance("2026-11-25", "planned", [], ["h3"]);
    expect(ventesDuMois({ seances: [faite, prevue] }, "2026-11", "cours")).toEqual({ done: 2, planned: 1 });
  });

  it("un créneau vide compte 0", () => {
    expect(ventesDuMois({ seances: [seance("2026-11-04", "planned", []), seance("2026-11-05", "done", [])] }, "2026-11", "cours")).toEqual({ done: 0, planned: 0 });
  });

  it("une autre prestation ou un autre mois ne comptent pas", () => {
    const seances = [seance("2026-10-31", "done", [{ present: true }]), seance("2026-12-01", "planned", [{}]), seance("2026-11-10", "done", [{ present: true }], [], "balade")];
    expect(ventesDuMois({ seances }, "2026-11", "cours")).toEqual({ done: 0, planned: 0 });
    expect(ventesDuMois({}, "2026-11", "cours")).toEqual({ done: 0, planned: 0 });
  });

  it("une séance dévalidée repasse en prévue", () => {
    const faite = seance("2026-11-03", "done", [{ present: true }, { present: false }]);
    expect(ventesDuMois({ seances: [faite] }, "2026-11", "cours")).toEqual({ done: 1, planned: 0 });
    // unvalidateSeance : retour à « prévue », la présence effacée.
    const devalidee: Seance = { ...faite, status: "planned", participants: faite.participants.map((p) => ({ personId: p.personId })) };
    expect(ventesDuMois({ seances: [devalidee] }, "2026-11", "cours")).toEqual({ done: 0, planned: 2 });
  });
});

describe("caViseDuMois : un chiffre par mois, sinon le départ", () => {
  it("prend la ligne du mois, sinon le réglage de départ (0 = pas d'objectif)", () => {
    const objectifs = [ligne({ id: "a", kind: "ca", cible: 3500, sort: 0 })];
    expect(caViseDuMois({ objectifs }, "2026-11", 2000, "2026-11")).toBe(3500);
    expect(caViseDuMois({ objectifs }, "2026-12", 2000, "2026-11")).toBe(2000);
    expect(caViseDuMois({}, "2026-12", 0, "2026-11")).toBe(0);
  });

  it("le départ ne vaut que pour le mois en cours et les mois à venir : un mois passé sans ligne rend 0", () => {
    const objectifs = [ligne({ id: "a", kind: "ca", cible: 3000, mois: "2026-09", sort: 0 })];
    expect(caViseDuMois({ objectifs }, "2026-10", 2000, "2026-11")).toBe(0);
    expect(caViseDuMois({ objectifs }, "2025-12", 2000, "2026-11")).toBe(0);
    expect(caViseDuMois({ objectifs }, "2026-09", 2000, "2026-11")).toBe(3000);
    expect(caViseDuMois({ objectifs }, "2026-11", 2000, "2026-11")).toBe(2000);
    // Sans mois en cours donné : celui de l'horloge, en heure locale.
    const d = new Date();
    const ceMois = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    expect(caViseDuMois({ objectifs: [] }, ceMois, 2000)).toBe(2000);
    expect(caViseDuMois({ objectifs: [] }, "2000-01", 2000)).toBe(0);
  });

  it("poser décembre ne change pas novembre", () => {
    const nouvelId = ids();
    let list = poserCa([], "2026-11", 3500, nouvelId);
    list = poserCa(list, "2026-12", 4000, nouvelId);
    expect(caViseDuMois({ objectifs: list }, "2026-11", 2000, "2026-11")).toBe(3500);
    expect(caViseDuMois({ objectifs: list }, "2026-12", 2000, "2026-11")).toBe(4000);
    list = poserCa(list, "2026-12", 4200, nouvelId);
    expect(list.filter((o) => o.kind === "ca")).toHaveLength(2);
    expect(caViseDuMois({ objectifs: list }, "2026-11", 2000, "2026-11")).toBe(3500);
    expect(caViseDuMois({ objectifs: list }, "2026-12", 2000, "2026-11")).toBe(4200);
  });

  it("poser rien garde une ligne sans cible : « pas de chiffre ce mois-ci », même avec un départ", () => {
    const nouvelId = ids();
    const list = poserCa(poserCa([], "2026-11", 3500, nouvelId), "2026-11", null, nouvelId);
    expect(list).toEqual([{ id: "obj-1000-1", mois: "2026-11", kind: "ca", sort: 0 }]);
    expect(caViseDuMois({ objectifs: list }, "2026-11", 2000, "2026-11")).toBe(0);
    expect(caViseDuMois({ objectifs: list }, "2026-12", 2000, "2026-11")).toBe(2000);
    expect(poserCa([ligne({ id: "a", kind: "ca", cible: 10, sort: 0 })], "2026-11", 0)).toEqual([{ id: "a", mois: "2026-11", kind: "ca", sort: 0 }]);
    // Sans ligne : une ligne sans cible est posée ; déjà sans cible : rien ne change.
    expect(poserCa([], "2026-11", null, ids())).toEqual([{ id: "obj-1000-1", mois: "2026-11", kind: "ca", sort: 0 }]);
    expect(poserCa(list, "2026-11", 0)).toBe(list);
    // Poser à nouveau un chiffre remplit cette ligne.
    expect(poserCa(list, "2026-11", 4000)).toEqual([{ id: "obj-1000-1", mois: "2026-11", kind: "ca", cible: 4000, sort: 0 }]);
  });

  it("une ligne sans cible l'emporte sur le départ et rend 0", () => {
    expect(caViseDuMois({ objectifs: [ligne({ id: "a", kind: "ca", sort: 0 })] }, "2026-11", 2000, "2026-11")).toBe(0);
  });

  it("un chiffre illisible ne change rien", () => {
    const list = poserCa([], "2026-11", 3500, ids());
    expect(poserCa(list, "2026-11", Number.NaN)).toBe(list);
    expect(poserCa(list, "2026-11", Number.POSITIVE_INFINITY)).toBe(list);
  });

  it("l'identifiant par défaut porte l'horodatage, un rang et du hasard", () => {
    const [a, b] = [poserCa([], "2026-11", 1)[0].id, poserCa([], "2026-11", 1)[0].id];
    expect(a).toMatch(/^obj-\d+-\d+[a-z0-9]+$/);
    expect(a).not.toBe(b);
  });

  it("la ligne posée a sort 0 et l'identifiant donné", () => {
    expect(poserCa([], "2026-11", 3500, ids())).toEqual([{ id: "obj-1000-1", mois: "2026-11", kind: "ca", cible: 3500, sort: 0 }]);
  });
});

describe("objectifsDuMois : les ventes et les tâches du mois", () => {
  it("sans le chiffre d'affaires, triés par sort puis id, une vente par prestation (la première)", () => {
    const objectifs = [
      ligne({ id: "ca", kind: "ca", cible: 3500, sort: 0 }),
      ligne({ id: "t2", kind: "tache", title: "Foin", sort: 3 }),
      ligne({ id: "v2", kind: "vente", prestationId: "cours", cible: 40, sort: 2 }),
      ligne({ id: "v1", kind: "vente", prestationId: "cours", cible: 60, sort: 2 }),
      ligne({ id: "v3", kind: "vente", prestationId: "balade", cible: 5, sort: 1 }),
      ligne({ id: "x", kind: "tache", title: "Autre mois", mois: "2026-12", sort: 1 }),
    ];
    expect(objectifsDuMois({ objectifs }, "2026-11").map((o) => o.id)).toEqual(["v3", "v1", "t2"]);
  });
});

describe("objectifFait et tenus : « 1 sur 6 objectifs tenus »", () => {
  // Le jeu de la démo du Clos : un chiffre, trois ventes, trois tâches ; seule une tâche est faite.
  const objectifs: Objectif[] = [
    ligne({ id: "ca", kind: "ca", cible: 3500, sort: 0 }),
    ligne({ id: "v1", kind: "vente", prestationId: "cours", cible: 60, sort: 1 }),
    ligne({ id: "v2", kind: "vente", prestationId: "balade", cible: 8, sort: 2 }),
    ligne({ id: "v3", kind: "vente", prestationId: "retiree", cible: 4, sort: 3 }),
    ligne({ id: "t1", kind: "tache", title: "Commander le foin pour l'hiver", doneAt: "2026-11-10T09:00:00.000Z", sort: 4 }),
    ligne({ id: "t2", kind: "tache", title: "Refaire la clôture", sort: 5 }),
    ligne({ id: "t3", kind: "tache", title: "Vermifuger", sort: 6 }),
  ];
  const seances = [seance("2026-11-03", "done", [{ present: true }, { present: true }]), seance("2026-11-05", "done", [{ present: true }], [], "balade")];

  it("compte 1 tenu sur 6, le chiffre d'affaires à part", () => {
    expect(tenus({ objectifs, seances }, "2026-11")).toEqual({ tenus: 1, total: 6 });
  });

  it("une vente est tenue quand le réalisé atteint la cible ; une tâche quand elle est cochée", () => {
    const data = { objectifs, seances };
    expect(objectifFait(objectifs[1], data)).toBe(false);
    expect(objectifFait({ ...objectifs[2], cible: 1 }, data)).toBe(true);
    expect(objectifFait(objectifs[4], data)).toBe(true);
    expect(objectifFait(objectifs[5], data)).toBe(false);
  });

  it("une prestation retirée compte dans le total sans être tenue", () => {
    expect(objectifFait(objectifs[3], { seances })).toBe(false);
  });

  it("un doublon de vente ne compte qu'une fois", () => {
    const double = [...objectifs, ligne({ id: "v9", kind: "vente", prestationId: "cours", cible: 1, sort: 9 })];
    expect(tenus({ objectifs: double, seances }, "2026-11")).toEqual({ tenus: 1, total: 6 });
  });

  it("un mois sans objectif : 0 sur 0", () => {
    expect(tenus({ objectifs, seances }, "2026-10")).toEqual({ tenus: 0, total: 0 });
    expect(tenus({}, "2026-10")).toEqual({ tenus: 0, total: 0 });
  });
});

describe("les réducteurs : une nouvelle liste à chaque geste", () => {
  it("ajouterVente crée la ligne, ou change la cible si la prestation en a déjà une ce mois", () => {
    const nouvelId = ids();
    const avant: Objectif[] = [];
    let list = ajouterVente(avant, "2026-11", "cours", 60, nouvelId);
    expect(avant).toEqual([]);
    expect(list).toEqual([{ id: "obj-1000-1", mois: "2026-11", kind: "vente", prestationId: "cours", cible: 60, sort: 1 }]);
    list = ajouterVente(list, "2026-11", "cours", 70, nouvelId);
    expect(list).toHaveLength(1);
    expect(list[0].cible).toBe(70);
    list = ajouterVente(list, "2026-12", "cours", 50, nouvelId);
    expect(list).toHaveLength(2);
    expect(ajouterVente(list, "2026-11", "balade", 0, nouvelId)).toBe(list);
  });

  it("ajouterTache prend le texte sans blancs, et refuse un texte vide", () => {
    const nouvelId = ids();
    const list = ajouterTache(poserCa([], "2026-11", 3500, nouvelId), "2026-11", "  Commander le foin ", nouvelId);
    expect(list[1]).toEqual({ id: "obj-1000-2", mois: "2026-11", kind: "tache", title: "Commander le foin", sort: 1 });
    expect(ajouterTache(list, "2026-11", "   ", nouvelId)).toBe(list);
    expect(ajouterTache(list, "2026-11", "Vermifuger", nouvelId)[2].sort).toBe(2);
  });

  it("changerCible pose la valeur, et refuse moins de 1", () => {
    const list = ajouterVente([], "2026-11", "cours", 60, ids());
    expect(changerCible(list, "obj-1000-1", 61)[0].cible).toBe(61);
    expect(changerCible(list, "obj-1000-1", 0)).toBe(list);
    expect(changerCible(list, "obj-1000-1", -3)).toBe(list);
    expect(changerCible(list, "inconnu", 12)).toBe(list);
    expect(list[0].cible).toBe(60);
  });

  it("cocher pose l'instant, puis le retire", () => {
    const list = ajouterTache([], "2026-11", "Foin", ids());
    const faite = cocher(list, "obj-1000-1", "2026-11-28T10:00:00.000Z");
    expect(faite[0].doneAt).toBe("2026-11-28T10:00:00.000Z");
    expect(list[0].doneAt).toBeUndefined();
    const defaite = cocher(faite, "obj-1000-1", "2026-11-28T11:00:00.000Z");
    expect("doneAt" in defaite[0]).toBe(false);
  });

  it("retirer une vente retire toutes celles de la même prestation ce mois-là : le doublon caché ne réapparaît pas", () => {
    const list = [
      ligne({ id: "v1", kind: "vente", prestationId: "cours", cible: 60, sort: 1 }),
      ligne({ id: "v2", kind: "vente", prestationId: "cours", cible: 40, sort: 2 }),
      ligne({ id: "v3", kind: "vente", prestationId: "balade", cible: 5, sort: 3 }),
      ligne({ id: "v4", kind: "vente", prestationId: "cours", cible: 8, mois: "2026-12", sort: 1 }),
      ligne({ id: "t1", kind: "tache", title: "Foin", sort: 4 }),
    ];
    expect(aRetirer(list, "v1").map((o) => o.id)).toEqual(["v1", "v2"]);
    const apres = retirer(list, "v1");
    expect(apres.map((o) => o.id)).toEqual(["v3", "v4", "t1"]);
    expect(objectifsDuMois({ objectifs: apres }, "2026-11").map((o) => o.id)).toEqual(["v3", "t1"]);
    expect(aRetirer(list, "t1").map((o) => o.id)).toEqual(["t1"]);
    expect(aRetirer(list, "inconnu")).toEqual([]);
  });

  it("retirer enlève la ligne", () => {
    const list = ajouterTache(ajouterTache([], "2026-11", "A", ids()), "2026-11", "B", () => "obj-1000-9");
    expect(retirer(list, "obj-1000-1").map((o) => o.title)).toEqual(["B"]);
  });

  it("recopier reprend le chiffre et les ventes, jamais les tâches, et saute ce qui existe déjà", () => {
    const nouvelId = ids();
    let list = poserCa([], "2026-10", 3000, nouvelId);
    list = ajouterVente(list, "2026-10", "cours", 60, nouvelId);
    list = ajouterVente(list, "2026-10", "balade", 8, nouvelId);
    list = ajouterTache(list, "2026-10", "Foin", nouvelId);
    list = ajouterVente(list, "2026-11", "balade", 10, nouvelId);
    const r = recopier(list, "2026-10", "2026-11", ["cours", "balade"], nouvelId);
    expect(r.n).toBe(2);
    expect(r.retirees).toBe(0);
    const nov = r.list.filter((o) => o.mois === "2026-11");
    expect(nov.map((o) => [o.kind, o.prestationId, o.cible])).toEqual([
      ["vente", "balade", 10],
      ["ca", undefined, 3000],
      ["vente", "cours", 60],
    ]);
    expect(nov.every((o) => o.kind !== "tache" && !o.doneAt)).toBe(true);
    expect(r.list.filter((o) => o.mois === "2026-10")).toHaveLength(4);
    // Une seconde fois : rien de neuf.
    expect(recopier(r.list, "2026-10", "2026-11", ["cours", "balade"], nouvelId).n).toBe(0);
  });

  it("recopier ne reprend que ce qui a une cible ; un « pas de chiffre » du mois d'arrivée prend le chiffre repris", () => {
    const nouvelId = ids();
    const sansChiffre = poserCa([], "2026-10", null, nouvelId);
    const r0 = recopier(sansChiffre, "2026-10", "2026-11", [], nouvelId);
    expect(r0.n).toBe(0);
    expect(r0.list).toBe(sansChiffre);

    let list = poserCa([], "2026-10", 3000, nouvelId);
    list = poserCa(list, "2026-11", null, nouvelId);
    const r = recopier(list, "2026-10", "2026-11", [], nouvelId);
    expect(r.n).toBe(1);
    expect(r.list.filter((o) => o.mois === "2026-11")).toEqual([{ id: "obj-1000-3", mois: "2026-11", kind: "ca", cible: 3000, sort: 0 }]);
  });
});

describe("une prestation retirée", () => {
  // « balade » n'existe plus (supprimée) et « stage » est en pause : aucune n'est active.
  const actives = ["cours"];
  const nouvelId = ids();
  let list = poserCa([], "2026-10", 3000, nouvelId);
  list = ajouterVente(list, "2026-10", "cours", 60, nouvelId);
  list = ajouterVente(list, "2026-10", "balade", 8, nouvelId);
  list = ajouterVente(list, "2026-10", "stage", 2, nouvelId);

  it("recopier ne reprend pas ses ventes et les compte à part", () => {
    const r = recopier(list, "2026-10", "2026-11", actives, nouvelId);
    expect(r.n).toBe(2);
    expect(r.retirees).toBe(2);
    expect(r.list.filter((o) => o.mois === "2026-11").map((o) => o.prestationId ?? o.kind)).toEqual(["ca", "cours"]);
  });

  it("sa ligne compte dans le total sans être tenue, même sans aucune séance", () => {
    const seances = [seance("2026-10-03", "done", [{ present: true }])];
    expect(tenus({ objectifs: list, seances }, "2026-10")).toEqual({ tenus: 0, total: 3 });
    expect(objectifFait(list.find((o) => o.prestationId === "balade")!, { seances })).toBe(false);
  });
});

describe("la validation des objectifs à la lecture", () => {
  it("accepte une liste correcte", () => {
    const objectifs = [ligne({ id: "a", kind: "ca", cible: 3500, sort: 0 }), ligne({ id: "b", kind: "vente", prestationId: "cours", cible: 6 }), ligne({ id: "c", kind: "tache", title: "Foin" })];
    const n = nettoyer({ horses: [], objectifs });
    expect(n.problemes).toEqual([]);
    expect(n.data.objectifs).toEqual(objectifs);
  });

  it("écarte une ligne au mois mal formé, au genre inconnu, sans rang, sans texte ou à la cible fausse", () => {
    const objectifs = [
      ligne({ id: "a", kind: "tache", title: "Foin" }),
      { ...ligne({ id: "b", kind: "tache", title: "Foin" }), mois: "2026-11-01" },
      { ...ligne({ id: "c", kind: "tache", title: "Foin" }), kind: "autre" },
      { ...ligne({ id: "d", kind: "tache", title: "Foin" }), sort: "1" },
      ligne({ id: "e", kind: "tache" }),
      ligne({ id: "f", kind: "vente", prestationId: "cours", cible: 0 }),
      ligne({ id: "f2", kind: "vente", prestationId: "cours" }),
      ligne({ id: "f3", kind: "vente", cible: 4 }),
      ligne({ id: "f4", kind: "vente", prestationId: "cours", cible: 0.5 }),
      { ...ligne({ id: "g", kind: "ca" }), cible: "3500" },
      ligne({ id: "h", kind: "ca" }),
    ];
    const n = nettoyer({ horses: [], objectifs });
    expect(n.problemes).toEqual(["9 lignes dans les objectifs du mois"]);
    expect((n.data.objectifs as Objectif[]).map((o) => o.id)).toEqual(["a", "h"]);
  });
});

describe("teteDuMois : la ligne du bas", () => {
  const tete = (mois: string, jour: string, depart = 3000) => teteDuMois({ data: { objectifs: [] }, mois, depart, fait: 1200, maintenant: new Date(`${jour}T10:00:00`), eur: (n) => `${n} €` });

  it("le dernier jour du mois en cours dit « Dernier jour du mois », la veille « Encore 1 jour ce mois-ci »", () => {
    expect(tete("2026-11", "2026-11-30").bas).toBe("Dernier jour du mois");
    expect(tete("2026-11", "2026-11-29").bas).toBe("Encore 1 jour ce mois-ci");
    expect(tete("2026-11", "2026-11-28").bas).toBe("Encore 2 jours ce mois-ci");
  });

  it("un mois passé sans ligne ne prend pas le départ : « Pas d’objectif ce mois-là » ; le mois en cours et à venir, si", () => {
    const passe = tete("2026-10", "2026-11-28");
    expect([passe.sans, passe.pct, passe.petit, passe.bas, passe.lien]).toEqual([true, null, "réalisés", "Pas d’objectif ce mois-là", "Voir"]);
    expect(tete("2026-11", "2026-11-28").petit).toBe("réalisés sur 3000 €");
    expect(tete("2026-12", "2026-11-28").petit).toBe("réalisés sur 3000 €");
  });
});

describe("enMois, messageReprise, pourcentage réel", () => {
  const e = (n: number) => `${n} €`;
  it("enMois : « ce mois-ci » seulement pour le mois en cours, sinon « en octobre » (l'année si ce n'est pas l'année en cours)", () => {
    expect(enMois("2026-11", "2026-11")).toBe("ce mois-ci");
    expect(enMois("2026-10", "2026-11")).toBe("en octobre");
    expect(enMois("2026-12", "2026-11")).toBe("en décembre");
    expect(enMois("2027-04", "2026-11")).toBe("en avril 2027");
  });

  it("messageReprise : le chiffre est dit à part, il ne compte pas parmi les objectifs ; singulier pour 1", () => {
    expect(messageReprise({ n: 3, ca: 4000 }, e, "d’octobre")).toBe("2 objectifs repris d’octobre, montant visé de 4000 € repris.");
    expect(messageReprise({ n: 2, ca: 4000 }, e, "d’octobre")).toBe("1 objectif repris d’octobre, montant visé de 4000 € repris.");
    expect(messageReprise({ n: 2 }, e, "d’octobre")).toBe("2 objectifs repris d’octobre.");
    expect(messageReprise({ n: 1, ca: 4000 }, e, "d’octobre")).toBe("Montant visé de 4000 € repris d’octobre.");
  });

  it("recopier rend le chiffre repris (copié, ou posé dans un « pas de chiffre »)", () => {
    const list: Objectif[] = [
      { id: "c", mois: "2026-10", kind: "ca", cible: 4000, sort: 0 },
      { id: "v", mois: "2026-10", kind: "vente", prestationId: "cours", cible: 5, sort: 1 },
    ];
    expect(recopier(list, "2026-10", "2026-11", ["cours"], () => "n").ca).toBe(4000);
    expect(recopier([...list, { id: "z", mois: "2026-11", kind: "ca", sort: 0 }], "2026-10", "2026-11", ["cours"], () => "n").ca).toBe(4000);
    expect(recopier([list[1]], "2026-10", "2026-11", ["cours"], () => "n").ca).toBeUndefined();
  });

  it("teteDuMois : le pourcentage est le vrai (136 %), la barre reste à pleine largeur", () => {
    const t = teteDuMois({ data: { objectifs: [{ id: "c", mois: "2026-11", kind: "ca", cible: 4000, sort: 0 }], seances: [] }, mois: "2026-11", depart: 0, fait: 5440, maintenant: new Date("2026-11-28T10:00:00"), eur: e });
    expect([t.pct, t.barre]).toEqual([136, 100]);
  });
});

describe("ajouterVente : deux ajouts de suite gardent des identifiants distincts", () => {
  it("les deux ventes restent, même dans la même milliseconde", () => {
    const a = ajouterVente([], "2026-11", "cours", 10);
    const b = ajouterVente(a, "2026-11", "balade", 5);
    expect(new Set(b.map((o) => o.id)).size).toBe(2);
    expect(b).toHaveLength(2);
  });
});

describe("teteDuMois : « ce mois-ci » seulement sur le mois en cours", () => {
  const tete = (mois: string) => teteDuMois({ data: { objectifs: [{ id: "c", mois, kind: "ca", cible: 4000, sort: 0 }], seances: [] }, mois, depart: 0, fait: 100, maintenant: new Date("2026-11-28T10:00:00"), eur: (n) => `${n} €` });
  it("un mois passé ou à venir ne dit jamais « ce mois-ci »", () => {
    expect(tete("2026-11").bas).toBe("Encore 2 jours ce mois-ci");
    expect(tete("2026-10").bas).toBe("Mois terminé");
    expect(tete("2026-12").bas).toBe("31 jours ce mois-là");
  });
});
