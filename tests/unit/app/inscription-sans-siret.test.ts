import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Décision de Samuel (30 novembre 2026) : la revendication ne bloque plus l'inscription. */
describe("L'inscription n'attend pas la revendication", () => {
  const arrivee = readFileSync("components/bs/arrivee-fiche.tsx", "utf8");
  const rejoindre = readFileSync("components/bs/rejoindre.tsx", "utf8");
  it("le SIRET, la raison sociale et la fonction sont facultatifs ; l'attestation reste", () => {
    const m = arrivee.slice(arrivee.indexOf("function manqueRev"), arrivee.indexOf("async function envoyer"));
    expect(m).toContain("if (s && s !== 14)");
    expect(m).not.toMatch(/raison\.trim|fonction\.trim/);
    expect(m).toContain("if (!atteste)");
  });
  it("aucun délai promis, et une porte quand un autre a déjà demandé la fiche", () => {
    expect(arrivee + rejoindre).not.toContain("jours ouvrés");
    expect(arrivee).toContain("Entrer dans l’app sans attendre");
  });
});
