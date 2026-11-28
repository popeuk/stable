import { describe, expect, it } from "vitest";
import { pourPar, signature } from "@/lib/utils/signature";

describe("signature d'une séance", () => {
  it("dit qui l'a créée et qui l'a changée", () => {
    expect(signature({ createdBy: "Vérane" })).toBe("Créée par Vérane");
    expect(signature({ createdBy: "Vérane", updatedBy: "Samuel" })).toBe("Créée par Vérane · modifiée par Samuel");
    expect(signature({ createdBy: "Vérane", updatedBy: "Vérane" })).toBe("Créée par Vérane");
    expect(signature({ updatedBy: "Samuel" })).toBe("Modifiée par Samuel");
  });
  it("ne dit rien sans signature", () => {
    expect(signature({})).toBe("");
    expect(signature({ createdBy: "", updatedBy: "" })).toBe("");
  });
});

describe("pour et par sous le titre d'une carte", () => {
  it("chaque morceau seulement s'il existe", () => {
    expect(pourPar({ forWho: [], createdBy: "Vérane" })).toBe("par Vérane");
    expect(pourPar({ forWho: ["Samuel"], createdBy: "Vérane" })).toBe("pour Samuel · par Vérane");
    expect(pourPar({ forWho: ["Samuel", "Claire"] })).toBe("pour Samuel, Claire");
    expect(pourPar({ forWho: [] })).toBe("");
  });
});
