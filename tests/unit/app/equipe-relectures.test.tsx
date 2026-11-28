// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const equipe = vi.fn();
const inviter = vi.fn();
vi.mock("@/lib/account/api", async (orig) => {
  const vrai = await orig<typeof import("@/lib/account/api")>();
  return { ...vrai, api: { ...vrai.api, equipe: () => equipe(), inviter: (e: string) => inviter(e) } };
});
vi.mock("@/lib/account/session", async (orig) => {
  const vrai = await orig<typeof import("@/lib/account/session")>();
  return { ...vrai, getSession: () => ({ kind: "compte", userId: 7, email: "g@exemple.test", prenom: "G", token: "t", dataKey: "k", at: "" }), updateAccount: vi.fn(), ouvrirEspace: vi.fn() };
});

import { ApiError } from "@/lib/account/api";
import { EquipeEcurie, RELECTURES_MS, refusPassager } from "@/components/bs/equipe-ecurie";

const vide = { membres: [], espaces: [], invitations: [] };
const avecClaire = { membres: [{ email: "claire@exemple.test", prenom: "Claire", accepte: true }], espaces: [], invitations: [] };
const trop = () => new ApiError("erreur", "Ça n’a pas marché. Réessaie dans un instant.", 429);

let racine: Root;
let boite: HTMLDivElement;
const monter = () => act(async () => racine.render(createElement(EquipeEcurie)));
const attendre = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const alerte = () => boite.querySelector('[role="alert"]')?.textContent ?? null;
const membres = () => [...boite.querySelectorAll(".eq-membres b")].map((b) => b.textContent);
const formulaire = () => boite.querySelector("form.eq-inviter");
const differe = <T,>() => {
  let tenir!: (v: T) => void;
  let lacher!: (e: unknown) => void;
  const promesse = new Promise<T>((a, b) => ((tenir = a), (lacher = b)));
  return { promesse, tenir, lacher };
};
const inviterPaul = async () => {
  const champ = boite.querySelector<HTMLInputElement>("#eq-email")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(champ, "paul@exemple.test");
    champ.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => formulaire()!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
};
const reessayer = () => [...boite.querySelectorAll("button")].find((b) => b.textContent === "Réessayer")!;

describe("Équipe : la section tient face à un refus de l'hébergeur (28 novembre 2026)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    equipe.mockReset();
    inviter.mockReset();
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
    vi.useRealTimers();
  });

  it("un refus passager : 429, 503 ou une coupure ; pas une erreur du site", () => {
    expect(refusPassager(new ApiError("x", "", 429))).toBe(true);
    expect(refusPassager(new ApiError("x", "", 503))).toBe(true);
    expect(refusPassager(new ApiError("hors_ligne", "", 0))).toBe(true);
    expect(refusPassager(new ApiError("x", "", 500))).toBe(false);
    expect(refusPassager(new ApiError("x", "", 401))).toBe(false);
    expect(refusPassager(new Error("x"))).toBe(false);
    // Au moins 4 relectures, sur environ une minute.
    expect(RELECTURES_MS.length).toBeGreaterThanOrEqual(4);
    const total = RELECTURES_MS.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThanOrEqual(50_000);
    expect(total).toBeLessThanOrEqual(75_000);
  });

  it("à l'ouverture, /equipe ne part qu'une fois", async () => {
    equipe.mockResolvedValue(vide);
    await monter();
    await attendre(120_000);
    expect(equipe).toHaveBeenCalledTimes(1);
  });

  it("un 429 à l'ouverture : pas de message, le formulaire reste, la relecture affiche l'équipe", async () => {
    equipe.mockRejectedValueOnce(trop()).mockResolvedValueOnce(avecClaire);
    await monter();
    expect(alerte()).toBeNull();
    expect(formulaire()).not.toBeNull();
    await attendre(RELECTURES_MS[0] - 1);
    expect(equipe).toHaveBeenCalledTimes(1);
    await attendre(1);
    expect(equipe).toHaveBeenCalledTimes(2);
    expect(membres()).toEqual(["Claire"]);
    expect(alerte()).toBeNull();
  });

  it("« Ça n'a pas marché » seulement après le dernier essai, avec « Réessayer »", async () => {
    equipe.mockRejectedValue(trop());
    await monter();
    for (const ms of RELECTURES_MS.slice(0, -1)) {
      await attendre(ms);
      expect(alerte()).toBeNull();
    }
    await attendre(RELECTURES_MS.at(-1)!);
    expect(equipe).toHaveBeenCalledTimes(RELECTURES_MS.length + 1);
    expect(alerte()).toContain("Ça n’a pas marché");
    expect(formulaire()).not.toBeNull();
    // Plus rien ne part tout seul ; « Réessayer » relance la lecture.
    await attendre(120_000);
    expect(equipe).toHaveBeenCalledTimes(RELECTURES_MS.length + 1);
    // Au clic, le message s'efface tout de suite, avant même la réponse.
    const enRoute = differe<typeof avecClaire>();
    equipe.mockReturnValueOnce(enRoute.promesse);
    await act(async () => reessayer().click());
    expect(alerte()).toBeNull();
    await act(async () => enRoute.tenir(avecClaire));
    expect(membres()).toEqual(["Claire"]);
    expect(alerte()).toBeNull();
  });

  it("une invitation pendant un essai en route : une seule série de relectures ensuite", async () => {
    const enRoute = differe<typeof vide>();
    equipe.mockReturnValueOnce(enRoute.promesse).mockRejectedValue(trop());
    inviter.mockResolvedValue({ ok: true });
    await monter();
    await inviterPaul();
    expect(equipe).toHaveBeenCalledTimes(2);
    // L'ancien essai échoue à son tour : il ne pose aucune relecture.
    await act(async () => enRoute.lacher(trop()));
    await attendre(120_000);
    // L'essai en route, puis la nouvelle série : 1 + 5 essais, pas deux séries.
    expect(equipe).toHaveBeenCalledTimes(1 + RELECTURES_MS.length + 1);
    expect(alerte()).toContain("Ça n’a pas marché");
  });

  it("l'écran se ferme pendant une série : plus aucun appel", async () => {
    const enRoute = differe<typeof vide>();
    equipe.mockRejectedValueOnce(trop()).mockReturnValueOnce(enRoute.promesse).mockRejectedValue(trop());
    await monter();
    await attendre(RELECTURES_MS[0]);
    expect(equipe).toHaveBeenCalledTimes(2);
    act(() => racine.unmount());
    await act(async () => enRoute.lacher(trop()));
    await attendre(120_000);
    expect(equipe).toHaveBeenCalledTimes(2);
    racine = createRoot(boite);
  });

  it("un ancien essai qui revient après le nouveau ne réaffiche pas une liste périmée", async () => {
    const ancien = differe<typeof avecClaire>();
    const avecPaul = { membres: [...avecClaire.membres, { email: "paul@exemple.test", prenom: "Paul", accepte: false }], espaces: [], invitations: [] };
    equipe.mockReturnValueOnce(ancien.promesse).mockResolvedValueOnce(avecPaul);
    inviter.mockResolvedValue({ ok: true });
    await monter();
    await inviterPaul();
    expect(membres()).toEqual(["Claire", "Paul"]);
    await act(async () => ancien.tenir(avecClaire));
    expect(membres()).toEqual(["Claire", "Paul"]);
  });

  it("une coupure après une invitation : ce qui était affiché reste", async () => {
    equipe.mockResolvedValueOnce(avecClaire).mockRejectedValue(new ApiError("hors_ligne", "Impossible de joindre bestable.fr.", 0));
    inviter.mockResolvedValue({ ok: true });
    await monter();
    expect(membres()).toEqual(["Claire"]);
    await inviterPaul();
    expect(inviter).toHaveBeenCalledWith("paul@exemple.test");
    await attendre(RELECTURES_MS[0] + RELECTURES_MS[1]);
    expect(membres()).toEqual(["Claire"]);
    expect(alerte()).toBeNull();
  });

  it("une vraie erreur du site (500) se dit tout de suite, sans relecture", async () => {
    equipe.mockRejectedValue(new ApiError("erreur", "Ça n’a pas marché. Réessaie dans un instant.", 500));
    await monter();
    expect(alerte()).toContain("Ça n’a pas marché");
    await attendre(120_000);
    expect(equipe).toHaveBeenCalledTimes(1);
  });
});
