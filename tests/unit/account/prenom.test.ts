import { describe, expect, it } from "vitest";
import { prenomActuel } from "@/lib/account/prenom";
import type { Session } from "@/lib/account/session";

const compte = (prenom: string, gerant = "Samuel", espace = true): Session => ({
  kind: "compte",
  userId: 7,
  email: "v@exemple.test",
  prenom,
  token: "t",
  dataKey: "k",
  at: "",
  espace: espace ? { id: 1, nom: "Écurie de Samuel", gerant, dataKey: "k2" } : null,
});

describe("prenomActuel", () => {
  it("un membre dans l'écurie d'une gérante signe de son prénom", () => {
    expect(prenomActuel(compte("Vérane"), "Samuel")).toBe("Vérane");
  });
  it("chez soi, le prénom des réglages passe avant celui du compte", () => {
    expect(prenomActuel(compte("Samuel Durand", "", false), "Sam")).toBe("Sam");
  });
  it("chez soi, réglages vides : le prénom du compte", () => {
    expect(prenomActuel(compte("Samuel Durand", "", false), "")).toBe("Samuel Durand");
    expect(prenomActuel(compte(" Samuel ", "", false), "  ")).toBe("Samuel");
  });
  it("un compte sans prénom retombe sur celui des réglages", () => {
    expect(prenomActuel(compte(""), "Samuel")).toBe("Samuel");
    expect(prenomActuel(compte("   "), "Samuel")).toBe("Samuel");
  });
  it("la démo, l'essai local et l'absence de session gardent celui des réglages", () => {
    expect(prenomActuel({ kind: "demo" }, "Claire")).toBe("Claire");
    expect(prenomActuel({ kind: "demo" }, "")).toBe("");
    expect(prenomActuel({ kind: "locale", at: "" }, "Claire")).toBe("Claire");
    expect(prenomActuel(null, "Claire")).toBe("Claire");
  });
  it("retire les espaces autour", () => {
    expect(prenomActuel(compte("  Vérane "), "Samuel")).toBe("Vérane");
    expect(prenomActuel(null, " Claire ")).toBe("Claire");
  });
  it("vide partout : chaîne vide", () => {
    expect(prenomActuel(null, "")).toBe("");
  });
});
