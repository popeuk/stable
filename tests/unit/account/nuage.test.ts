import { beforeEach, describe, expect, it, vi } from "vitest";

// Le canal d'erreur (vers Samuel), observé sans rien envoyer.
const erreurs = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/suivi-erreurs", () => ({ signalerErreur: async (...a: unknown[]) => (erreurs.push(a), true) }));

// Un localStorage minimal par appareil, comme dans le navigateur.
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
g.window = globalThis;

// Le serveur « tiroirs », tel que la fonction Supabase le fait.
interface Ligne {
  rev: number;
  contenu: string;
  modifie: string;
}
const serveur = {
  tiroirs: new Map<string, Ligne>(),
  versions: [] as { nom: string; contenu: string; raison: string }[],
  appels: 0,
  /** Les formats annoncés par le GET (sans « bs-enc2: » : le coffre de l'appareil n'en change pas). */
  formats: ["bs-enc1:", "bs-clair2:"],
  /** Un statut rendu aux copies gardées (POST), 0 : acceptées. */
  refusGarder: 0,
  /** Chaque appel reçu (méthode, et « sans en-tête » sans X-BS-Format). */
  methodes: [] as string[],
  /** Tout appel reçoit 426 (le serveur n'a pas vu l'en-tête). */
  force426: false,
};
g.fetch = (async (_url: string, init: RequestInit) => {
  serveur.appels++;
  const rep = (status: number, body: unknown) => ({ status, json: async () => body }) as Response;
  // Comme la fonction : sans l'en-tête X-BS-Format, 426 dès que la copie est en clair.
  const aJour = (init.headers as Record<string, string>)["X-BS-Format"] === "bs-clair2";
  serveur.methodes.push(`${init.method}${aJour ? "" : " sans en-tête"}`);
  if (serveur.force426) return rep(426, { code: "app_a_mettre_a_jour" });
  if (!aJour && [...serveur.tiroirs.values()].some((l) => l.contenu.startsWith("bs-clair2:"))) return rep(426, { code: "app_a_mettre_a_jour" });
  if (init.method === "GET") return rep(200, { tiroirs: [...serveur.tiroirs].map(([nom, l]) => ({ nom, ...l })), formats: serveur.formats });
  const b = JSON.parse(String(init.body)) as { nom: string; contenu: string; rev: number; modifie: string; garder?: boolean };
  if (init.method === "POST") {
    if (serveur.refusGarder) return rep(serveur.refusGarder, { code: "trop_d_envois" });
    serveur.versions.push({ nom: b.nom, contenu: b.contenu, raison: "conflit" });
    return rep(200, { ok: true });
  }
  const cur = serveur.tiroirs.get(b.nom);
  if ((cur?.rev ?? 0) !== b.rev) return rep(409, { tiroir: cur ? { nom: b.nom, ...cur } : null });
  if (cur) serveur.versions.push({ nom: b.nom, contenu: cur.contenu, raison: "remplacee" });
  serveur.tiroirs.set(b.nom, { rev: b.rev + 1, contenu: b.contenu, modifie: b.modifie });
  return rep(200, { rev: b.rev + 1 });
}) as unknown as typeof fetch;

const { vault } = await import("@/lib/account/vault");
const { setSession } = await import("@/lib/account/session");
const nuage = await import("@/lib/account/nuage");
const { depuisDistant } = await import("@/lib/account/format-clair");
const { etatNuage, TEXTE_TROP_ANCIEN } = await import("@/lib/account/etat-copie");

const cle = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const compte = { kind: "compte" as const, userId: 7, email: "g@x.fr", prenom: "Claire", token: "t", dataKey: cle, at: "" };

/** Un appareil : son propre stockage, la même session, la copie en ligne allumée. */
function appareil() {
  const m = new Mem();
  return {
    m,
    entrer() {
      g.localStorage = m;
      nuage._reinitialiser();
      setSession(compte);
      m.removeItem("bs-nuage");
    },
  };
}
const attendre = () => nuage.notesFaites();
/** Une synchronisation suivie de la relecture des tiroirs par l'écran, comme dans l'app. */
const sync = async () => {
  const c = await nuage.synchroniser();
  for (const n of nuage.TIROIRS) await vault.getItem(n);
  return c;
};
const donnees = (horses: string[], invoices: { id: string; year: number; seq: number }[] = []) => JSON.stringify({ state: { horses, invoices, invoiceSeq: {} }, version: 5 });
const lire = async () => JSON.parse((await vault.getItem("be-stable-data")) as string).state;

describe("la copie en ligne des tiroirs", () => {
  beforeEach(() => {
    serveur.tiroirs.clear();
    serveur.versions = [];
    serveur.appels = 0;
  });

  it("un téléphone neuf retrouve les chevaux de l'ordinateur", async () => {
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    expect(serveur.tiroirs.get("be-stable-data")?.rev).toBe(1);
    // Le serveur garde le contenu en clair, mais compressé : le nom n'y est pas lisible tel quel.
    expect(serveur.tiroirs.get("be-stable-data")?.contenu).not.toContain("Sirius");

    const tel = appareil();
    tel.entrer();
    const changes = await sync();
    expect(changes.has("be-stable-data")).toBe(true);
    expect((await lire()).horses).toEqual(["Sirius"]);
  });

  it("Mon compte voit les changements en attente, puis l'heure de la copie à jour", async () => {
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", donnees(["A"]));
    await attendre();
    await vault.setItem("be-stable-data", donnees(["A", "B"]));
    await attendre();
    await vault.setItem("be-stable-settings", JSON.stringify({ state: { stableName: "X" } }));
    await attendre();
    const avant = etatNuage();
    expect(avant.attente).toBe(true);
    expect(avant.changements).toBe(3);
    await nuage.envoyer();
    const apres = etatNuage();
    expect(apres.attente).toBe(false);
    expect(apres.changements).toBe(0);
    expect(apres.aJour).not.toBeNull();
  });

  it("rien ne part avant la première lecture du serveur", async () => {
    const tel = appareil();
    tel.entrer();
    await vault.setItem("be-stable-data", donnees([]));
    await attendre();
    await nuage.envoyer();
    expect(serveur.appels).toBe(0);
  });

  it("un appareil neuf ne remplace jamais la copie en ligne, et sa version est gardée", async () => {
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();

    const tel = appareil();
    tel.entrer();
    // L'app ouverte écrit une écurie vide avant d'avoir lu le serveur.
    await vault.setItem("be-stable-data", donnees([]));
    await attendre();
    await sync();
    expect((await lire()).horses).toEqual(["Sirius", "Opale"]);
    expect(serveur.tiroirs.get("be-stable-data")?.rev).toBe(1);
    expect(serveur.versions.some((v) => v.raison === "conflit")).toBe(true);
  });

  it("deux appareils modifiés hors ligne : le plus récent gagne, l'autre version reste au serveur", async () => {
    const pc = appareil();
    const tel = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    tel.entrer();
    await sync();

    // Hors ligne : le PC modifie d'abord, le téléphone ensuite.
    pc.entrer();
    nuage._reinitialiser();
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius", "Opale"]));
    await attendre();
    await new Promise((r) => setTimeout(r, 5));
    tel.entrer();
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius", "Tango"]));
    await attendre();

    pc.entrer();
    await sync();
    expect(serveur.tiroirs.get("be-stable-data")?.rev).toBe(2);

    tel.entrer();
    await sync();
    expect((await lire()).horses).toEqual(["Sirius", "Tango"]);
    expect(serveur.tiroirs.get("be-stable-data")?.rev).toBe(3);
    expect(serveur.versions.length).toBeGreaterThan(0);

    pc.entrer();
    await sync();
    expect((await lire()).horses).toEqual(["Sirius", "Tango"]);
  });

  it("les factures faites des deux côtés sont toutes gardées", async () => {
    const pc = appareil();
    const tel = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    tel.entrer();
    await sync();

    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius"], [{ id: "f-pc", year: 2026, seq: 1 }]));
    await attendre();
    await new Promise((r) => setTimeout(r, 5));
    tel.entrer();
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius"], [{ id: "f-tel", year: 2026, seq: 2 }]));
    await attendre();

    pc.entrer();
    await sync();
    tel.entrer();
    await sync();
    const st = await lire();
    expect(st.invoices.map((i: { id: string }) => i.id).sort()).toEqual(["f-pc", "f-tel"]);
    expect(st.invoiceSeq).toEqual({ "2026": 2 });
  });

  it("une écriture automatique sur un appareil en retard n'efface pas ce qui a été saisi ailleurs", async () => {
    const pc = appareil();
    const tel = appareil();
    const etat = (horses: string[], extra: Record<string, unknown> = {}) => JSON.stringify({ state: { horses: horses.map((n) => ({ id: n, name: n })), invoices: [], invoiceSeq: {}, ...extra }, version: 5 });
    const noms = async () => (await lire()).horses.map((h: { name: string }) => h.name);
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", etat(["Sirius"], { compte: 0 }));
    await attendre();
    await nuage.envoyer();
    tel.entrer();
    await sync();

    // Le téléphone ajoute un cheval et l'envoie.
    await vault.setItem("be-stable-data", etat(["Sirius", "Opale"], { compte: 0 }));
    await attendre();
    await nuage.envoyer();

    // Plus tard, l'ordinateur revient au premier plan : l'autopilote écrit sur ses données d'avant.
    await new Promise((r) => setTimeout(r, 5));
    pc.entrer();
    await vault.setItem("be-stable-data", etat(["Sirius"], { compte: 1 }));
    await attendre();
    await sync();

    expect(await noms()).toEqual(["Sirius", "Opale"]);
    expect((await lire()).compte).toBe(1);
    tel.entrer();
    await sync();
    expect(await noms()).toEqual(["Sirius", "Opale"]);
    expect((await lire()).compte).toBe(1);
  });

  it("une écriture faite avant que l'écran ait relu la copie arrivée est ignorée", async () => {
    const pc = appareil();
    const tel = appareil();
    const etat = (horses: string[]) => JSON.stringify({ state: { horses: horses.map((n) => ({ id: n, name: n })), invoices: [], invoiceSeq: {} }, version: 5 });
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", etat(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    tel.entrer();
    await sync();
    await vault.setItem("be-stable-data", etat(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();

    pc.entrer();
    await nuage.synchroniser();
    // L'écran a encore l'ancienne écurie en mémoire et l'écrit avant de relire.
    await vault.setItem("be-stable-data", etat(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    const st = await lire();
    expect(st.horses.map((h: { name: string }) => h.name)).toEqual(["Sirius", "Opale"]);
    // Relue, l'écran écrit de nouveau normalement.
    await vault.setItem("be-stable-data", etat(["Sirius", "Opale", "Tango"]));
    await attendre();
    expect((await lire()).horses.length).toBe(3);
  });

  it("éteinte, la copie en ligne ne contacte pas le serveur", async () => {
    const pc = appareil();
    pc.entrer();
    pc.m.setItem("bs-nuage", "0");
    await sync();
    await vault.setItem("be-stable-data", donnees(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    expect(serveur.appels).toBe(0);
  });
});

describe("la copie en ligne en clair (décision du 28 novembre 2026)", () => {
  beforeEach(() => {
    serveur.tiroirs.clear();
    serveur.versions = [];
    serveur.appels = 0;
  });

  /** Ce qui est rangé sur l'appareil pour le tiroir des données. */
  const range = (a: ReturnType<typeof appareil>) => [...a.m.m.entries()].find(([k]) => k.startsWith("be-stable-data@"))?.[1] ?? "";
  /** Le tiroir des données tel que le serveur le garde, relu. */
  const auServeur = async () => JSON.parse((await depuisDistant(serveur.tiroirs.get("be-stable-data")!.contenu, async () => null))!).state;
  const ecurie = (horses: string[], clients: string[] = []) =>
    JSON.stringify({ state: { horses: horses.map((n) => ({ id: n, name: n })), clients: clients.map((n) => ({ id: n, name: n })), invoices: [], invoiceSeq: {} }, version: 5 });
  /** Un contenu scellé comme le faisait le coffre en « bs-enc2: » (gzip puis AES-GCM), avec la clé du compte. */
  async function scelleV2(clair: string): Promise<string> {
    const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");
    const key = await crypto.subtle.importKey("raw", Buffer.from(cle, "base64"), "AES-GCM", false, ["encrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const gz = new Uint8Array(await new Response(new Blob([new TextEncoder().encode(clair)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, gz));
    return `bs-enc2:${b64(iv)}.${b64(ct)}`;
  }

  it("ce qui part est en clair compressé, jamais scellé", async () => {
    const a = appareil();
    a.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    expect(serveur.tiroirs.get("be-stable-data")!.contenu.startsWith("bs-clair2:")).toBe(true);
    expect((await auServeur()).horses.map((h: { name: string }) => h.name)).toEqual(["Sirius"]);
    // L'appareil, lui, reste scellé.
    expect(range(a).startsWith("bs-enc")).toBe(true);
  });

  it("B lit la copie en clair et l'écrit scellée sur son appareil", async () => {
    const a = appareil();
    a.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();
    const b = appareil();
    b.entrer();
    const changes = await sync();
    expect(changes.has("be-stable-data")).toBe(true);
    expect(range(b).startsWith("bs-enc")).toBe(true);
    expect((await lire()).horses.map((h: { name: string }) => h.name)).toEqual(["Sirius", "Opale"]);
    // Rien à renvoyer : B est aligné.
    expect(etatNuage().attente).toBe(false);
  });

  it("une copie distante encore chiffrée (bs-enc2) est lue, puis renvoyée en clair", async () => {
    serveur.tiroirs.set("be-stable-data", { rev: 4, contenu: await scelleV2(ecurie(["Câline"])), modifie: "2026-11-27T10:00:00Z" });
    const b = appareil();
    b.entrer();
    await sync();
    await nuage.envoyer();
    expect((await lire()).horses.map((h: { name: string }) => h.name)).toEqual(["Câline"]);
    expect(range(b).startsWith("bs-enc")).toBe(true);
    const l = serveur.tiroirs.get("be-stable-data")!;
    expect(l.contenu.startsWith("bs-clair2:")).toBe(true);
    expect(l.rev).toBe(5);
    expect((await auServeur()).horses.map((h: { name: string }) => h.name)).toEqual(["Câline"]);
  });

  it("un appareil déjà aligné sur une copie encore chiffrée la renvoie en clair", async () => {
    const a = appareil();
    a.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    // La copie en ligne est remise dans l'ancien format, même version (comme avant la bascule).
    const l = serveur.tiroirs.get("be-stable-data")!;
    serveur.tiroirs.set("be-stable-data", { ...l, contenu: await scelleV2(ecurie(["Sirius"])) });
    await sync();
    expect(serveur.tiroirs.get("be-stable-data")!.contenu.startsWith("bs-clair2:")).toBe(true);
    expect(serveur.tiroirs.get("be-stable-data")!.rev).toBe(l.rev + 1);
  });

  it("deux appareils qui écrivent hors ligne gardent les deux changements (fusion)", async () => {
    const a = appareil();
    const b = appareil();
    a.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    b.entrer();
    await sync();

    // Hors ligne : A ajoute un cheval, B un client.
    a.entrer();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
    await attendre();
    b.entrer();
    await vault.setItem("be-stable-data", ecurie(["Sirius"], ["Hugo"]));
    await attendre();

    a.entrer();
    await sync();
    b.entrer();
    await sync();
    a.entrer();
    await sync();
    const st = await auServeur();
    expect(st.horses.map((h: { name: string }) => h.name)).toEqual(["Sirius", "Opale"]);
    expect(st.clients.map((c: { name: string }) => c.name)).toEqual(["Hugo"]);
    expect(serveur.tiroirs.get("be-stable-data")!.contenu.startsWith("bs-clair2:")).toBe(true);
    expect((await lire()).clients.map((c: { name: string }) => c.name)).toEqual(["Hugo"]);
  });

  it("la copie perdante d'un conflit est gardée en clair dans les versions", async () => {
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();
    const tel = appareil();
    tel.entrer();
    await vault.setItem("be-stable-data", ecurie(["Tango"]));
    await attendre();
    await sync();
    const conflits = serveur.versions.filter((v) => v.raison === "conflit");
    expect(conflits.length).toBeGreaterThan(0);
    expect(conflits.every((v) => v.contenu.startsWith("bs-clair2:"))).toBe(true);
    expect(JSON.parse((await depuisDistant(conflits[0].contenu, async () => null))!).state.horses.map((h: { name: string }) => h.name)).toEqual(["Tango"]);
  });

  for (const manque of ["CompressionStream", "DecompressionStream"] as const) {
    it(`sans ${manque} (Safari iOS avant 16.4), rien ne se synchronise, les données restent sur l'appareil et c'est signalé`, async () => {
      // Une copie en ligne existe déjà, écrite par un appareil à jour.
      const pc = appareil();
      pc.entrer();
      await sync();
      await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
      await attendre();
      await nuage.envoyer();
      const enLigne = serveur.tiroirs.get("be-stable-data")!;
      const appels = serveur.appels;
      erreurs.length = 0;

      const g2 = globalThis as Record<string, unknown>;
      const garde = g2[manque];
      const tel = appareil();
      try {
        delete g2[manque];
        tel.entrer();
        await vault.setItem("be-stable-data", ecurie(["Tango"]));
        await attendre();
        await sync();
        await nuage.envoyer();
        await nuage.envoyerMaintenant();
        // Aucun appel au serveur, la copie en ligne n'a pas bougé, aucune version gardée.
        expect(serveur.appels).toBe(appels);
        expect(serveur.tiroirs.get("be-stable-data")).toEqual(enLigne);
        expect(serveur.versions.filter((v) => v.raison === "conflit")).toEqual([]);
        // Les données du téléphone restent les siennes, scellées.
        expect((await lire()).horses.map((h: { name: string }) => h.name)).toEqual(["Tango"]);
        expect(range(tel).startsWith("bs-enc")).toBe(true);
        // Signalé une fois, avec la phrase pour la gérante ; Mon compte le sait.
        await vi.waitFor(() => expect(erreurs).toEqual([["copie", TEXTE_TROP_ANCIEN]]));
        expect(TEXTE_TROP_ANCIEN).toBe("Ton téléphone est trop ancien pour la copie en ligne : mets-le à jour pour partager avec ton équipe.");
        expect(etatNuage()).toMatchObject({ allume: false, tropAncien: true });
      } finally {
        g2[manque] = garde;
      }
      // Remis à jour, le même téléphone synchronise de nouveau, sans écraser la copie en ligne d'un appareil neuf.
      tel.entrer();
      expect(etatNuage().tropAncien).toBe(false);
      await sync();
      expect(serveur.appels).toBeGreaterThan(appels);
    });
  }
});

describe("rien de noté ne se perd, pas de réessai en boucle (relecture, tour 1)", () => {
  beforeEach(() => {
    serveur.tiroirs.clear();
    serveur.versions = [];
    serveur.appels = 0;
  });
  const ecurie = (horses: string[], clients: string[] = []) =>
    JSON.stringify({ state: { horses: horses.map((n) => ({ id: n, name: n })), clients: clients.map((n) => ({ id: n, name: n })), invoices: [], invoiceSeq: {} }, version: 5 });
  const enClair = async (c: string) => (await depuisDistant(c, async () => null)) ?? "";

  it("un téléphone aligné, devenu trop ancien, garde ses changements jusqu'à sa remise à jour", async () => {
    const tel = appareil();
    tel.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    const pc = appareil();
    pc.entrer();
    await sync();

    // Le téléphone ne sait plus décompresser : la gérante ajoute Hugo, rien ne part.
    const g2 = globalThis as Record<string, unknown>;
    const garde = g2.DecompressionStream;
    tel.entrer();
    try {
      delete g2.DecompressionStream;
      await vault.setItem("be-stable-data", ecurie(["Sirius"], ["Hugo"]));
      await attendre();
      await sync();
      expect(etatNuage().attente).toBe(true);
    } finally {
      g2.DecompressionStream = garde;
    }
    // L'ordinateur écrit entre-temps.
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();

    // Le téléphone est remis à jour : Hugo et Opale sont partout.
    tel.entrer();
    await sync();
    const st = await lire();
    expect(st.clients.map((c: { name: string }) => c.name)).toEqual(["Hugo"]);
    expect(st.horses.map((h: { name: string }) => h.name)).toEqual(["Sirius", "Opale"]);
    const enLigne = JSON.parse(await enClair(serveur.tiroirs.get("be-stable-data")!.contenu)).state;
    expect(enLigne.clients.map((c: { name: string }) => c.name)).toEqual(["Hugo"]);
    expect(enLigne.horses.map((h: { name: string }) => h.name)).toEqual(["Sirius", "Opale"]);
  });

  it("un changement jamais noté n'est pas écrasé par une copie en ligne plus récente", async () => {
    const tel = appareil();
    tel.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();
    // Sur le téléphone, une écriture a échappé au suivi (Hugo est rangé, mais l'état dit « propre »).
    tel.entrer();
    const etat = (k: string) => [...tel.m.m.keys()].find((x) => x.startsWith(k))!;
    const cleEtat = etat("bs-nuage@");
    const avant = tel.m.getItem(cleEtat)!;
    await vault.setItem("be-stable-data", ecurie(["Sirius"], ["Hugo"]));
    await attendre();
    tel.m.setItem(cleEtat, avant);
    await sync();
    expect((await lire()).clients.map((c: { name: string }) => c.name)).toEqual(["Hugo"]);
    expect((await lire()).horses.map((h: { name: string }) => h.name)).toEqual(["Sirius", "Opale"]);
  });

  it("la copie en ligne qui gagne ne s'écrit pas (place pleine) : pas de réessai en boucle, la copie de l'appareil gardée une fois", async () => {
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();

    // Un téléphone neuf écrit avant d'avoir lu, puis n'a plus de place pour ranger la copie en ligne.
    const tel = appareil();
    tel.entrer();
    await vault.setItem("be-stable-data", ecurie(["Tango"]));
    await attendre();
    const ranger = tel.m.setItem.bind(tel.m);
    tel.m.setItem = (k: string, v: string) => {
      if (k.startsWith("be-stable-data@")) throw Object.assign(new Error("plein"), { name: "QuotaExceededError" });
      ranger(k, v);
    };
    try {
      await nuage.synchroniser();
      const appels = serveur.appels;
      await new Promise((r) => setTimeout(r, 1500));
      // Ni PUT ni POST de plus : le prochain essai est dans une minute.
      expect(serveur.appels).toBe(appels);
      expect(serveur.versions.filter((v) => v.raison === "conflit")).toHaveLength(1);
      expect(serveur.tiroirs.get("be-stable-data")!.rev).toBe(1);
      // Une relance tout de suite ne garde pas une seconde fois la même copie.
      await nuage.envoyer();
      expect(serveur.versions.filter((v) => v.raison === "conflit")).toHaveLength(1);
    } finally {
      tel.m.setItem = ranger;
      nuage._reinitialiser();
    }
  });
});

describe("revue finale : rien ne se perd, l'ancienne app à l'écart", () => {
  beforeEach(() => {
    serveur.tiroirs.clear();
    serveur.versions = [];
    serveur.appels = 0;
    serveur.methodes = [];
    serveur.formats = ["bs-enc1:", "bs-clair2:"];
    serveur.refusGarder = 0;
    serveur.force426 = false;
    erreurs.length = 0;
  });
  const ecurie = (horses: string[], clients: string[] = []) =>
    JSON.stringify({ state: { horses: horses.map((n) => ({ id: n, name: n })), clients: clients.map((n) => ({ id: n, name: n })), invoices: [], invoiceSeq: {} }, version: 5 });
  const noms = (xs: { name: string }[] | undefined) => (xs ?? []).map((x) => x.name);
  const enLigne = async () => JSON.parse((await depuisDistant(serveur.tiroirs.get("be-stable-data")!.contenu, async () => null))!).state;
  /** Un ordinateur qui envoie Sirius, et un téléphone aligné dessus. */
  async function deuxAppareils() {
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    const tel = appareil();
    tel.entrer();
    await sync();
    return { pc, tel };
  }
  /** L'ordinateur ajoute Opale et l'envoie. */
  async function opale(pc: ReturnType<typeof appareil>) {
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();
  }

  describe("C1, scénario B : une copie en ligne d'une version de données plus basse", () => {
    const objectif = { id: "o1", mois: "2026-11", kind: "tache", title: "Foin", sort: 1 };
    const copie = (version: number, seances: string[], objectifs?: unknown[]) =>
      JSON.stringify({ state: { horses: [{ id: "Sirius", name: "Sirius" }], seances: seances.map((id) => ({ id })), ...(objectifs ? { objectifs } : {}), invoices: [], invoiceSeq: {} }, version });
    /** A (à jour, en 7, avec un objectif) envoie ; un vieil appareil s'aligne dessus ; A n'a plus rien en attente. */
    async function enPlace() {
      const a = appareil();
      a.entrer();
      await sync();
      await vault.setItem("be-stable-data", copie(7, ["s1"], [objectif]));
      await attendre();
      await nuage.envoyer();
      const vieux = appareil();
      vieux.entrer();
      await sync();
      return { a, vieux };
    }
    /** Le vieil appareil écrit `contenu` et l'envoie. */
    async function envoiDe(vieux: ReturnType<typeof appareil>, contenu: string) {
      vieux.entrer();
      await sync();
      await vault.setItem("be-stable-data", contenu);
      await attendre();
      await nuage.envoyer();
    }

    it("une 6 qui ajoute une séance : la séance arrive, les objectifs restent, la copie renvoyée est en 7", async () => {
      const { a, vieux } = await enPlace();
      await envoiDe(vieux, copie(6, ["s1", "s2"]));
      a.entrer();
      await sync();
      await nuage.envoyer();
      const st = await lire();
      expect(st.seances.map((x: { id: string }) => x.id)).toEqual(["s1", "s2"]);
      expect(st.objectifs).toEqual([objectif]);
      const brut = JSON.parse((await depuisDistant(serveur.tiroirs.get("be-stable-data")!.contenu, async () => null))!);
      expect(brut.version).toBe(7);
      expect(brut.state.objectifs).toEqual([objectif]);
      expect(brut.state.seances.map((x: { id: string }) => x.id)).toEqual(["s1", "s2"]);
    });

    it("une copie de la même version prend toujours le chemin simple : elle remplace telle quelle", async () => {
      const { a, vieux } = await enPlace();
      const autre = copie(7, ["s1", "s2"], []);
      await envoiDe(vieux, autre);
      a.entrer();
      await sync();
      expect(await vault.getItem("be-stable-data")).toBe(autre);
      // Rien à renvoyer : la copie de l'appareil est celle en ligne.
      const avant = serveur.methodes.length;
      await nuage.envoyer();
      expect(serveur.methodes.slice(avant)).toEqual([]);
    });
  });

  it("C1 : chaque appel (GET, PUT, POST) dit au serveur que l'app lit le clair", async () => {
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    // Un téléphone neuf qui a écrit avant de lire : sa copie est gardée (POST) avant d'être remplacée.
    const tel = appareil();
    tel.entrer();
    await vault.setItem("be-stable-data", ecurie(["Tango"]));
    await attendre();
    await sync();
    expect(serveur.methodes).toEqual(expect.arrayContaining(["GET", "PUT", "POST"]));
    expect(serveur.methodes.filter((m) => m.includes("sans en-tête"))).toEqual([]);
  });

  it("C1 : un 426 est une erreur claire, rien n'est touché sur l'appareil ni en ligne", async () => {
    const { pc, tel } = await deuxAppareils();
    await opale(pc);
    tel.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"], ["Hugo"]));
    await attendre();
    const avant = serveur.tiroirs.get("be-stable-data")!.rev;
    serveur.force426 = true;
    await sync();
    await nuage.envoyer();
    expect(serveur.tiroirs.get("be-stable-data")!.rev).toBe(avant);
    expect(noms((await lire()).clients)).toEqual(["Hugo"]);
    expect(etatNuage().attente).toBe(true);
    expect(nuage.etatBrut().derniere?.ok).toBe(false);
    expect(erreurs).toContainEqual(["copie", "copie en ligne refusée : 426"]);
  });

  it("I1 : la copie de l'appareil qui ne peut pas être gardée (429) n'est pas remplacée, elle repart ensuite", async () => {
    const pc = appareil();
    pc.entrer();
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius", "Opale"]));
    await attendre();
    await nuage.envoyer();
    // Un téléphone neuf écrit avant d'avoir lu : la copie en ligne gagnera, la sienne doit d'abord être gardée.
    const tel = appareil();
    tel.entrer();
    await vault.setItem("be-stable-data", ecurie(["Tango"]));
    await attendre();
    serveur.refusGarder = 429;
    try {
      await sync();
      expect(noms((await lire()).horses)).toEqual(["Tango"]);
      expect(serveur.versions.filter((v) => v.raison === "conflit")).toHaveLength(0);
      expect(serveur.tiroirs.get("be-stable-data")!.rev).toBe(1);
      expect(etatNuage().attente).toBe(true);
      // Avant de numéroter, on ne dit pas « à jour » : la copie en ligne n'est pas prise ici.
      expect((await nuage.relireAvantNumero()).etat).toBe("hors-ligne");
    } finally {
      serveur.refusGarder = 0;
    }
    // Le réessai : gardée, puis remplacée.
    await nuage.envoyer();
    await lire();
    expect(serveur.versions.filter((v) => v.raison === "conflit")).toHaveLength(1);
    expect(noms((await lire()).horses)).toEqual(["Sirius", "Opale"]);
    nuage._reinitialiser();
  });

  it("I5 : rien ne part en clair tant que le dernier GET ne l'annonce pas, sans blocage d'une journée", async () => {
    const pc = appareil();
    pc.entrer();
    serveur.formats = ["bs-enc1:"];
    await sync();
    await vault.setItem("be-stable-data", ecurie(["Sirius"]));
    await attendre();
    await nuage.envoyer();
    expect(serveur.tiroirs.size).toBe(0);
    expect(serveur.methodes.filter((m) => m.startsWith("PUT"))).toEqual([]);
    expect(etatNuage().attente).toBe(true);
    expect(nuage.refusCopie()).toBeNull();
    // Annoncé au GET suivant : le changement part aussitôt.
    serveur.formats = ["bs-enc1:", "bs-clair2:"];
    await sync();
    expect(noms((await enLigne()).horses)).toEqual(["Sirius"]);
  });

  it("I2 : une écriture faite pendant que l'écran relit la copie arrivée n'est pas perdue", async () => {
    const { pc, tel } = await deuxAppareils();
    await opale(pc);
    tel.entrer();
    await nuage.synchroniser();
    // L'écran a encore Sirius seul en mémoire : la gérante ajoute Hugo avant la relecture.
    await vault.setItem("be-stable-data", ecurie(["Sirius"], ["Hugo"]));
    const st = await lire();
    expect(noms(st.horses)).toEqual(["Sirius", "Opale"]);
    expect(noms(st.clients)).toEqual(["Hugo"]);
    await attendre();
    await nuage.envoyer();
    expect(noms((await enLigne()).horses)).toEqual(["Sirius", "Opale"]);
    expect(noms((await enLigne()).clients)).toEqual(["Hugo"]);
  });

  it("I2 : une écriture glissée entre le GET et le remplacement (chemin simple) n'est pas perdue", async () => {
    const { pc, tel } = await deuxAppareils();
    await opale(pc);
    tel.entrer();
    // Le geste arrive pendant que l'app trie la copie reçue (premier calcul d'empreinte de la synchro).
    const vrai = crypto.subtle.digest.bind(crypto.subtle);
    let geste = true;
    const espion = vi.spyOn(crypto.subtle, "digest").mockImplementation(((algo: AlgorithmIdentifier, d: BufferSource) => {
      if (geste) {
        geste = false;
        void vault.setItem("be-stable-data", ecurie(["Sirius"], ["Hugo"]));
      }
      return vrai(algo, d);
    }) as typeof crypto.subtle.digest);
    try {
      await nuage.synchroniser();
    } finally {
      espion.mockRestore();
    }
    expect(geste).toBe(false);
    const st = await lire();
    expect(noms(st.horses)).toEqual(["Sirius", "Opale"]);
    expect(noms(st.clients)).toEqual(["Hugo"]);
  });

  it("I2 : une relecture faite pendant le tri ne fait pas perdre l'écriture mise de côté", async () => {
    const { pc, tel } = await deuxAppareils();
    await opale(pc);
    tel.entrer();
    const vrai = crypto.subtle.digest.bind(crypto.subtle);
    let geste = true;
    const espion = vi.spyOn(crypto.subtle, "digest").mockImplementation(((algo: AlgorithmIdentifier, d: BufferSource) => {
      if (geste) {
        geste = false;
        // Un geste, puis une relecture de l'écran venue d'ailleurs, avant que la synchro ait fini de trier.
        void vault.setItem("be-stable-data", ecurie(["Sirius"], ["Hugo"]));
        void vault.getItem("be-stable-data");
      }
      return vrai(algo, d);
    }) as typeof crypto.subtle.digest);
    try {
      await nuage.synchroniser();
    } finally {
      espion.mockRestore();
    }
    const st = await lire();
    expect(noms(st.horses)).toEqual(["Sirius", "Opale"]);
    expect(noms(st.clients)).toEqual(["Hugo"]);
  });

  it("I2 : l'écran est prévenu tiroir par tiroir, juste après le remplacement", async () => {
    const { pc, tel } = await deuxAppareils();
    await opale(pc);
    tel.entrer();
    const prevenus: string[] = [];
    const off = nuage.ecouterChangements((n) => prevenus.push(...n));
    // Le moment où la synchro passe au tiroir des réglages.
    let auxReglages: string[] | null = null;
    const lireVrai = tel.m.getItem.bind(tel.m);
    tel.m.getItem = (k: string) => {
      if (k.startsWith("be-stable-settings@") && !auxReglages) auxReglages = [...prevenus];
      return lireVrai(k);
    };
    try {
      await nuage.synchroniser();
    } finally {
      tel.m.getItem = lireVrai;
      off();
    }
    expect(auxReglages).toEqual(["be-stable-data"]);
    expect(prevenus).toEqual(["be-stable-data"]);
  });

  it("M6 : une écriture du coffre qui lève ne laisse pas le tiroir bloqué", async () => {
    const { pc, tel } = await deuxAppareils();
    await opale(pc);
    tel.entrer();
    const espion = vi.spyOn(crypto.subtle, "encrypt").mockRejectedValueOnce(new Error("chiffrement impossible"));
    try {
      await expect(nuage.synchroniser()).rejects.toThrow("chiffrement impossible");
    } finally {
      espion.mockRestore();
    }
    expect(nuage.ecritureBloquee("be-stable-data")).toBe(false);
    // L'écran écrit de nouveau normalement.
    await vault.setItem("be-stable-data", ecurie(["Sirius"], ["Hugo"]));
    await attendre();
    expect(noms((await lire()).clients)).toEqual(["Hugo"]);
  });
});
