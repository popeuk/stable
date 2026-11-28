import { describe, expect, it, vi } from "vitest";

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: object }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
};

const { aRepondu, nonVues, quandDemande } = await import("@/lib/account/demandes");

describe("les demandes des cavaliers", () => {
  it("la pastille compte les demandes pas encore vues", () => {
    const d = [
      { id: 1, vue: false },
      { id: 2, vue: true },
      { id: 3, vue: false },
    ];
    expect(nonVues(d)).toBe(2);
  });
  it("une demande vue sur cet appareil (site injoignable à ce moment) ne fait plus la pastille", () => {
    expect(nonVues([{ id: 1, vue: false }, { id: 3, vue: false }], [3])).toBe(1);
    expect(nonVues([])).toBe(0);
  });
  it("la date se dit comme à l'oral", () => {
    const now = new Date(2026, 9, 19, 10, 0);
    expect(quandDemande(new Date(2026, 9, 19, 8, 0).toISOString(), now)).toBe("aujourd’hui");
    expect(quandDemande(new Date(2026, 9, 18, 23, 0).toISOString(), now)).toBe("hier");
    expect(quandDemande(new Date(2026, 9, 12, 9, 0).toISOString(), now)).toBe("le 12 octobre");
    expect(quandDemande(new Date(2025, 11, 2, 9, 0).toISOString(), now)).toBe("le 2 décembre 2025");
    expect(quandDemande("pas une date", now)).toBe("");
  });
});

describe("la sonde du site", () => {
  it("en ligne, un site qui refuse cache le Contact ; hors ligne, on ne sait pas", async () => {
    const { routesSite } = await import("@/lib/account/demandes");
    const f = globalThis.fetch;
    const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    globalThis.fetch = (() => Promise.reject(new TypeError("refusé"))) as typeof fetch;
    Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
    expect(await routesSite()).toBe(false);
    Object.defineProperty(globalThis, "navigator", { value: { onLine: false }, configurable: true });
    expect(await routesSite()).toBe(null);
    globalThis.fetch = f;
    if (nav) Object.defineProperty(globalThis, "navigator", nav);
  });
});

describe("une seule lecture de /demandes à l'ouverture d'un écran (28 novembre 2026)", () => {
  const avecCompte = async (reponse: () => Promise<Response>) => {
    vi.resetModules();
    // getSession ne lit la session que dans un navigateur.
    (globalThis as { window?: unknown }).window = globalThis;
    mem.set("be-stable-session", JSON.stringify({ kind: "compte", userId: 7, email: "g@exemple.test", prenom: "G", token: "7.t", dataKey: "k", at: "" }));
    const appels: string[] = [];
    const f = globalThis.fetch;
    globalThis.fetch = ((u: string) => {
      appels.push(String(u));
      return reponse();
    }) as typeof fetch;
    const m = await import("@/lib/account/demandes");
    const fin = () => {
      globalThis.fetch = f;
      mem.delete("be-stable-session");
      delete (globalThis as { window?: unknown }).window;
    };
    return { m, appels, fin };
  };

  it("les demandes et la sonde de Contact partagent la même lecture", async () => {
    const { m, appels, fin } = await avecCompte(async () => new Response(JSON.stringify({ fiche: null, demandes: [] }), { status: 200 }));
    const [, dispo] = await Promise.all([m.useDemandes.getState().charger(), m.routesSite(), m.useDemandes.getState().charger()]);
    expect(dispo).toBe(true);
    expect(appels.filter((u) => u.includes("/demandes"))).toHaveLength(1);
    expect(m.useDemandes.getState().etat).toBe("pret");
    fin();
  });

  it("une coupure avec un compte : false en ligne, null hors ligne, et la sonde se refait", async () => {
    const { m, appels, fin } = await avecCompte(() => Promise.reject(new TypeError("coupé")));
    const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
    expect(await m.routesSite()).toBe(false);
    Object.defineProperty(globalThis, "navigator", { value: { onLine: false }, configurable: true });
    expect(await m.routesSite()).toBe(null);
    // Chaque sonde a relu les demandes (la coupure ne bloque pas 5 minutes), une fois chacune.
    expect(appels).toHaveLength(2);
    if (nav) Object.defineProperty(globalThis, "navigator", nav);
    fin();
  });

  it("la sonde seule lit les demandes une fois, et un 404 cache le Contact", async () => {
    const { m, appels, fin } = await avecCompte(async () => new Response(JSON.stringify({ code: "rest_no_route" }), { status: 404 }));
    expect(await m.routesSite()).toBe(false);
    await m.useDemandes.getState().charger();
    expect(appels).toHaveLength(1);
    expect(m.useDemandes.getState().etat).toBe("absent");
    fin();
  });
});

describe("aRepondu (site 1.8.6)", () => {
  it("compte ce que le site a noté, réponse écrite ou appel", () => {
    expect(aRepondu({ id: 1, reponses: [{ quand: "2026-10-28T10:00:00Z", comment: "appel" }] })).toBe(true);
    expect(aRepondu({ id: 1, reponses: [] })).toBe(false);
  });
  it("garde ce que l'appareil se rappelle d'avant 1.8.6", () => {
    expect(aRepondu({ id: 7 }, [7])).toBe(true);
    expect(aRepondu({ id: 8 }, [7])).toBe(false);
  });
});
