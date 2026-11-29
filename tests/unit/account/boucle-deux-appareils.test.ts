import { describe, expect, it, vi } from "vitest";

/**
 * Le ping-pong vu en préproduction le 29 novembre 2026 : deux appareils
 * ouverts sur le même compte réécrivaient le tiroir des données toutes les
 * 4 à 5 secondes, chacun le sien, sans fin. Chaque appareil prend la copie
 * de l'autre, l'écran la relit, la récrit à sa façon (sans aucun geste), et
 * cette récriture repart en ligne.
 *
 * Deux appareils simulés, chacun avec ses propres modules (sa mémoire, son
 * magasin zustand), son propre stockage, et un serveur « tiroirs » en mémoire.
 * Un tour : l'appareil relit la copie en ligne (comme après un message du
 * canal), l'écran relit ses données, puis ce qui attend part (comme le
 * minuteur de 4 s).
 */
vi.mock("@/lib/suivi-erreurs", () => ({ signalerErreur: async () => true }));

class Mem {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  get length() {
    return this.m.size;
  }
}
const g = globalThis as unknown as { localStorage: Mem; window: object; fetch: typeof fetch };
g.localStorage = new Mem();
g.window = Object.assign(globalThis, { location: { assign: () => {}, search: "" } });

const serveur = { tiroirs: new Map<string, { rev: number; contenu: string; modifie: string; appareil?: string }>(), ecritures: [] as string[] };
g.fetch = (async (_url: string, init: RequestInit) => {
  const rep = (status: number, body: unknown) => ({ status, json: async () => body }) as Response;
  if (init.method === "GET") return rep(200, { tiroirs: [...serveur.tiroirs].map(([nom, l]) => ({ nom, ...l })), formats: ["bs-enc1:", "bs-clair2:"] });
  const b = JSON.parse(String(init.body)) as { nom: string; contenu: string; rev: number; modifie: string; appareil: string };
  if (init.method === "POST") return rep(200, { ok: true });
  const cur = serveur.tiroirs.get(b.nom);
  if ((cur?.rev ?? 0) !== b.rev) return rep(409, { tiroir: cur ? { nom: b.nom, ...cur } : null });
  serveur.tiroirs.set(b.nom, { rev: b.rev + 1, contenu: b.contenu, modifie: b.modifie, appareil: b.appareil });
  if (b.nom === "be-stable-data") serveur.ecritures.push(b.appareil);
  return rep(200, { rev: b.rev + 1 });
}) as unknown as typeof fetch;

const cle = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const compte = { kind: "compte" as const, userId: 7, email: "g@x.fr", prenom: "Julie", token: "t", dataKey: cle, at: "" };

/** Un appareil : son stockage et ses propres modules (la mémoire de l'app ouverte). */
async function appareil(nom: string) {
  const m = new Mem();
  m.setItem("bs-appareil", nom);
  g.localStorage = m;
  vi.resetModules();
  const session = await import("@/lib/account/session");
  const nuage = await import("@/lib/account/nuage");
  const vault = await import("@/lib/account/vault");
  const { useDataStore } = await import("@/stores/data-store");
  const { relireLesDonnees } = await import("@/components/bs/nuage-sync");
  session.setSession(compte);
  nuage.ecouterChangements(relireLesDonnees);
  /** Laisse l'écran finir de relire, et ses écritures se noter (le navigateur le fait en quelques millisecondes). */
  const ecrit = async () => {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 30; j++) await new Promise((r) => setImmediate(r));
      await vault.ecrituresFaites("be-stable-data");
      await nuage.notesFaites();
    }
  };
  return {
    m,
    useDataStore,
    vault: vault.vault,
    entrer: () => (g.localStorage = m),
    /** L'app s'ouvre : l'écran lit ses données. */
    async ouvrir() {
      this.entrer();
      await useDataStore.persist.rehydrate();
      await ecrit();
    },
    /** Un tour : relire la copie en ligne, laisser l'écran la relire, puis envoyer ce qui attend. */
    async tour() {
      this.entrer();
      await nuage.synchroniser(true);
      await ecrit();
      await nuage.envoyer();
    },
    ecrit,
  };
}

describe("deux appareils ouverts : pas de ping-pong sur une simple remise en forme", () => {
  it("une écurie reprise sur l'ordinateur, le téléphone ouvert à côté : quelques envois, puis plus rien", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    try {
      // Le téléphone est ouvert depuis le matin : son écurie a commencé vide (startEmpty pose ses listes dans son ordre).
      const tel = await appareil("iPhone-akdrz6");
      await tel.ouvrir();
      await tel.tour();

      // L'ordinateur, lui, a son écurie reprise d'une sauvegarde (Réglages, Avancé) : à l'ouverture,
      // l'écran pose les listes dans l'ordre où elles sont rangées sur l'appareil, celui du fichier.
      const mac = await appareil("MacIntel-bi6si8");
      mac.entrer();
      const vaultMac = await import("@/lib/account/vault");
      const repris = {
        pensionsAu: "2026-11",
        prixClients: [{ id: "pc1", personId: "p1", prestationId: "pr1", price: 18 }],
        objectifs: [],
        pensions: [],
        horseLinks: [],
        horses: [],
        revenues: [],
        directExpenses: [],
        sharedExpenses: [],
        revenueCategories: [{ id: "c1", name: "Cours" }],
        expenseCategories: [{ id: "c2", name: "Foin" }],
        people: [{ id: "p1", name: "Marie", role: "cavalier", active: true }],
        prestations: [{ id: "pr1", label: "Cours collectif", price: 20 }],
        seances: [{ id: "se1", date: "2026-12-02", time: "10:00", prestationId: "pr1", unitPrice: 20, horseIds: [], participants: [{ personId: "p1", unitPrice: 18 }] }],
      };
      await vaultMac.vault.setItem("be-stable-data", JSON.stringify({ state: repris, version: 7 }));
      await mac.ecrit();
      await mac.ouvrir();
      // L'ordinateur relit la copie en ligne (celle du téléphone), et envoie l'écurie reprise.
      await mac.tour();
      mac.useDataStore.setState(repris as never);
      await mac.ecrit();
      await mac.tour();

      // Le canal prévient l'autre à chaque envoi : on laisse tourner une dizaine de tours.
      const depart = serveur.ecritures.length;
      for (let i = 0; i < 6; i++) {
        await tel.tour();
        await mac.tour();
      }
      // Au plus un aller-retour de remise en forme, jamais une boucle.
      expect(serveur.ecritures.length - depart).toBeLessThanOrEqual(2);

      // Un vrai geste, lui, part toujours, et l'autre appareil le reçoit.
      tel.entrer();
      tel.useDataStore.setState({ people: [...(tel.useDataStore.getState().people ?? []), { id: "p2", name: "Hugo", role: "cavalier", active: true }] } as never);
      await tel.ecrit();
      const avant = serveur.ecritures.length;
      await tel.tour();
      expect(serveur.ecritures.length).toBe(avant + 1);
      await mac.tour();
      expect(mac.useDataStore.getState().people?.map((p) => p.name)).toEqual(["Marie", "Hugo"]);
      for (let i = 0; i < 3; i++) {
        await tel.tour();
        await mac.tour();
      }
      expect(serveur.ecritures.length).toBe(avant + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("deux façons de ranger qui diffèrent un peu (deux versions de l'app) : la copie reçue n'est pas renvoyée", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    serveur.tiroirs.clear();
    serveur.ecritures = [];
    try {
      /** Un appareil dont l'écran, en relisant, récrit les clés dans son ordre (sans aucun geste). */
      const ecran = async (nom: string, ordre: (a: string, b: string) => number, geste?: string) => {
        const m = new Mem();
        m.setItem("bs-appareil", nom);
        g.localStorage = m;
        vi.resetModules();
        const session = await import("@/lib/account/session");
        const nuage = await import("@/lib/account/nuage");
        const { vault } = await import("@/lib/account/vault");
        session.setSession(compte);
        const ranger = (v: string) => {
          const o = JSON.parse(v) as { state: Record<string, unknown>; version: number };
          const state = Object.fromEntries(Object.entries(o.state).sort(([a], [b]) => ordre(a, b)));
          return JSON.stringify({ state, version: o.version });
        };
        const d = {
          m,
          vault,
          gestes: [] as string[],
          entrer: () => (g.localStorage = m),
          async tour() {
            d.entrer();
            await nuage.synchroniser(true);
            await nuage.notesFaites();
            await nuage.envoyer();
          },
        };
        nuage.ecouterChangements(async (noms) => {
          if (!noms.has("be-stable-data")) return;
          // Un geste fait pendant le remplacement (mis de côté par le coffre), refusionné à la relecture.
          const g1 = d.gestes.shift();
          if (g1) await vault.setItem("be-stable-data", g1);
          const v = await vault.getItem("be-stable-data");
          if (v) await vault.setItem("be-stable-data", ranger(v));
        });
        return d;
      };
      const a = await ecran("MacIntel-bi6si8", (x, y) => x.localeCompare(y));
      const b = await ecran("iPhone-akdrz6", (x, y) => y.localeCompare(x));
      a.entrer();
      await a.tour();
      await a.vault.setItem("be-stable-data", JSON.stringify({ state: { horses: ["Sirius"], people: ["Marie"] }, version: 7 }));
      await a.tour();
      b.entrer();
      await b.tour();
      const depart = serveur.ecritures.length;
      for (let i = 0; i < 6; i++) {
        await a.tour();
        await b.tour();
      }
      expect(serveur.ecritures.length - depart).toBeLessThanOrEqual(1);

      // Un geste fait sur l'iPhone pendant que la copie de l'ordinateur arrive : il part quand même.
      a.entrer();
      await a.vault.setItem("be-stable-data", JSON.stringify({ state: { horses: ["Sirius", "Tonnerre"], people: ["Marie"] }, version: 7 }));
      await a.tour();
      b.gestes.push(JSON.stringify({ state: { people: ["Marie", "Hugo"], horses: ["Sirius"] }, version: 7 }));
      const avant = serveur.ecritures.length;
      await b.tour();
      await b.tour();
      expect(serveur.ecritures.length).toBe(avant + 1);
      a.entrer();
      await a.tour();
      const fin = JSON.parse((await a.vault.getItem("be-stable-data")) as string).state;
      expect(fin).toEqual({ horses: ["Sirius", "Tonnerre"], people: ["Marie", "Hugo"] });
    } finally {
      vi.useRealTimers();
    }
  });
});
