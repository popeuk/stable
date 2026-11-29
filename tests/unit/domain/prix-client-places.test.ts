import { describe, expect, it } from "vitest";
import { aDesPrixPropres, placesPayeesSurPlace } from "@/lib/domain/prix-client";
import type { Person, Seance } from "@/lib/domain/types";

const gens: Person[] = [
  { id: "a", name: "Alix", role: "cavalier", active: true, paieALaSeance: true },
  { id: "b", name: "Basile", role: "cavalier", active: true, paieALaSeance: true },
  { id: "c", name: "Camille", role: "cavalier", active: true, paieALaSeance: true },
  { id: "d", name: "Dominique", role: "cavalier", active: true, paieALaSeance: true },
  { id: "e", name: "Eden", role: "cavalier", active: true },
];
const seance = (participants: Seance["participants"], unitPrice = 30): Pick<Seance, "participants" | "unitPrice"> => ({ participants, unitPrice });

describe("payé sur place : le prix de chaque place", () => {
  it("une séance à 30 € avec une place à 45 € propose 45 € pour cette personne et 30 € pour l'autre", () => {
    const l = placesPayeesSurPlace(seance([{ personId: "a", unitPrice: 45 }, { personId: "b" }]), gens);
    expect(l.map((x) => [x.personne.name, x.prix])).toEqual([
      ["Alix", 45],
      ["Basile", 30],
    ]);
  });
  it("sans les places au forfait, les absents, ceux qui ne paient pas à la séance ; une place à 0 € seule est masquée", () => {
    const l = placesPayeesSurPlace(
      seance([{ personId: "a", forfait: true }, { personId: "b", present: false }, { personId: "c", unitPrice: 0 }, { personId: "d" }, { personId: "e" }]),
      gens,
    );
    expect(l.map((x) => x.personne.name)).toEqual(["Dominique"]);
    // Une séance à 0 € dont une place a un prix : cette ligne reste.
    expect(placesPayeesSurPlace(seance([{ personId: "a", unitPrice: 45 }, { personId: "b" }], 0), gens).map((x) => [x.personne.name, x.prix])).toEqual([["Alix", 45]]);
  });
});

describe("la pastille de prix : des prix propres dans la séance", () => {
  it("vrai dès qu'une place payante a un prix différent de celui de la séance", () => {
    expect(aDesPrixPropres(seance([{ personId: "a", unitPrice: 45 }, { personId: "b" }]))).toBe(true);
    expect(aDesPrixPropres(seance([{ personId: "a", unitPrice: 30 }, { personId: "b" }]))).toBe(false);
    expect(aDesPrixPropres(seance([{ personId: "a", unitPrice: 45, forfait: true }]))).toBe(false);
    expect(aDesPrixPropres(seance([]))).toBe(false);
  });
});
