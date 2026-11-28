import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Une barre à 0 ne doit pas se lire comme pleine : la piste est neutre, jamais rose (le remplissage nul laisse voir la piste). */
const css = readFileSync("app/da.css", "utf8");
const regle = (sel: string) => css.split("\n").find((l) => l.startsWith(`.carnet ${sel} {`)) ?? "";

describe("barres de progression des objectifs", () => {
  it.each([".da-obj-barre", ".da-obj-vbarre", ".da-ob-barre"])("%s : la piste n'est pas rose", (sel) => {
    const r = regle(sel);
    expect(r).not.toBe("");
    expect(r).not.toMatch(/background:\s*var\(--rose\)/);
  });
});
