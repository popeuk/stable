import { describe, expect, it } from "vitest";

class Mem {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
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
const g = globalThis as unknown as { localStorage: Mem; window: object };
g.localStorage = new Mem();
g.window = globalThis;

const { contenuSauvegarde, FORMAT_SAUVEGARDE } = await import("@/lib/sauvegarde");
const { lireSauvegarde } = await import("@/lib/domain/valider");
const { VERSION_DONNEES, migrerDonnees } = await import("@/stores/data-store");
const { VERSION_REGLAGES, migrerReglages } = await import("@/stores/settings-store");
const v = await import("@/lib/version-donnees");

const max = { donnees: VERSION_DONNEES, reglages: VERSION_REGLAGES };
const etat = { horses: [{ id: "h1", name: "Sirius", pension: 400, entryDate: "2026-01-01", isArchived: false }], revenues: [], expenses: [], recurringExpenses: [] };

describe("la version des données dans la sauvegarde", () => {
  it("l'export dit la version des données et des réglages", () => {
    const out = contenuSauvegarde({ data: etat, settings: { stableName: "Le Clos" }, versionDonnees: VERSION_DONNEES, versionReglages: VERSION_REGLAGES, quand: new Date("2026-10-19T10:00:00Z") });
    expect(out.version).toBe(FORMAT_SAUVEGARDE);
    expect(out["be-stable-data"]).toMatchObject({ version: VERSION_DONNEES });
    expect(out["be-stable-settings"]).toMatchObject({ version: VERSION_REGLAGES, state: { stableName: "Le Clos" } });
  });

  it("la reprise lit cette version (et un fichier d'avant, sans version, compte comme la 4)", () => {
    const neuf = lireSauvegarde(JSON.stringify(contenuSauvegarde({ data: etat, settings: {}, versionDonnees: 5, versionReglages: 7 })), max);
    expect(neuf.ok && neuf.versionDonnees).toBe(5);
    expect(neuf.ok && neuf.versionReglages).toBe(7);
    const ancien = lireSauvegarde(JSON.stringify({ app: "be-stable", version: 2, "be-stable-data": { state: etat }, "be-stable-settings": { state: {} } }), max);
    expect(ancien.ok && ancien.versionDonnees).toBe(4);
    expect(ancien.ok && ancien.versionReglages).toBeNull();
    // Une sauvegarde en version 4 repasse par la migration (les séjours arrivent, v5).
    if (ancien.ok) expect(migrerDonnees(ancien.data, ancien.versionDonnees).horses[0].stays?.length).toBe(1);
  });

  it("les données sont en version 7 (les objectifs du mois) ; une sauvegarde en version 6 se lit et migre sans rien perdre", () => {
    expect(VERSION_DONNEES).toBe(7);
    const out = contenuSauvegarde({ data: etat, settings: {}, versionDonnees: VERSION_DONNEES, versionReglages: VERSION_REGLAGES });
    expect(out["be-stable-data"]).toMatchObject({ version: 7 });
    const prixClients = [{ id: "px1", personId: "p1", prestationId: "cours", price: 20 }];
    const six = lireSauvegarde(JSON.stringify(contenuSauvegarde({ data: { ...etat, prixClients }, settings: {}, versionDonnees: 6, versionReglages: VERSION_REGLAGES })), max);
    expect(six.ok && six.versionDonnees).toBe(6);
    if (!six.ok) return;
    const repris = migrerDonnees(six.data, six.versionDonnees);
    expect(repris.horses.map((h) => h.name)).toEqual(["Sirius"]);
    expect(repris.prixClients).toEqual(prixClients);
    // Les listes absentes d'une donnée version 6 sont posées vides.
    expect(repris.objectifs).toEqual([]);
    expect(repris.pensions).toEqual([]);
    expect(repris.horseLinks).toEqual([]);
    // Une sauvegarde version 7 garde ses objectifs.
    const objectifs = [{ id: "o1", mois: "2026-11", kind: "tache", title: "Foin", sort: 1 }];
    const sept = lireSauvegarde(JSON.stringify(contenuSauvegarde({ data: { ...etat, objectifs }, settings: {}, versionDonnees: 7, versionReglages: VERSION_REGLAGES })), max);
    expect(sept.ok && migrerDonnees(sept.data, sept.versionDonnees).objectifs).toEqual(objectifs);
  });

  it("un fichier fait par une version plus récente de l'app est refusé, rien ne change", () => {
    const futur = lireSauvegarde(JSON.stringify(contenuSauvegarde({ data: etat, settings: {}, versionDonnees: VERSION_DONNEES + 1, versionReglages: VERSION_REGLAGES })), max);
    expect(futur.ok).toBe(false);
    expect(!futur.ok && futur.raison).toContain("version plus récente");
    const reglagesFuturs = lireSauvegarde(JSON.stringify(contenuSauvegarde({ data: etat, settings: {}, versionDonnees: VERSION_DONNEES, versionReglages: VERSION_REGLAGES + 1 })), max);
    expect(reglagesFuturs.ok).toBe(false);
  });

  it("les réglages d'une version d'avant passent par leur migration", () => {
    const r = migrerReglages({ capacity: 12, openRouterKey: "x" }, 5);
    expect(r.openRouterKey).toBeUndefined();
    expect(r.capacity).toBe(0);
  });

  it("des données plus récentes dans le stockage : on le note, on recharge une fois par minute au plus", () => {
    v._oublierVersion();
    const s = new Mem();
    expect(v.noterVersionLue(5, 5, s, 1000)).toBe(false);
    expect(v.donneesPlusRecentes()).toBe(false);
    expect(v.noterVersionLue(6, 5, s, 1000)).toBe(true);
    expect(v.donneesPlusRecentes()).toBe(true);
    expect(s.getItem("be-stable-recharge-version")).toBe("1000");
    v.noterVersionLue(6, 5, s, 30_000);
    expect(s.getItem("be-stable-recharge-version")).toBe("1000");
    v._oublierVersion();
  });

  it("une reprise remplace tout : les objectifs et les pensions d'avant ne survivent pas", async () => {
    const { useDataStore } = await import("@/stores/data-store");
    const avant = () =>
      useDataStore.setState({
        objectifs: [{ id: "o1", mois: "2026-11", kind: "tache", title: "Foin", sort: 1 }],
        pensions: [{ id: "pe1", horseId: "h1", amount: 400, startDate: "2026-01-01" }] as never,
        horseLinks: [{ id: "l1", personId: "p1", horseId: "h1", role: "cavalier" }] as never,
        prixClients: [{ id: "px1", personId: "p1", prestationId: "cours", price: 20 }],
      });
    for (const version of [6, 7]) {
      avant();
      const lu = lireSauvegarde(JSON.stringify(contenuSauvegarde({ data: etat, settings: {}, versionDonnees: version, versionReglages: VERSION_REGLAGES })), max);
      if (!lu.ok) throw new Error(lu.raison);
      // La même écriture que components/bs/reprendre-sauvegarde : seules les clés rendues sont remplacées.
      useDataStore.setState(migrerDonnees(lu.data, lu.versionDonnees));
      const s = useDataStore.getState();
      expect([version, s.objectifs, s.pensions, s.horseLinks, s.prixClients]).toEqual([version, [], [], [], []]);
    }
    avant();
    useDataStore.getState().resetToDemo();
    expect(useDataStore.getState().objectifs).toEqual([]);
    expect(useDataStore.getState().pensions).toEqual([]);
    avant();
    useDataStore.getState().startEmpty();
    expect(useDataStore.getState().objectifs).toEqual([]);
    expect(useDataStore.getState().prixClients).toEqual([]);
  });

  it("le store ne réécrit jamais par-dessus des données plus récentes que lui", async () => {
    const { setSession, scopedKey } = await import("@/lib/account/session");
    const { useDataStore } = await import("@/stores/data-store");
    const { ecrituresFaites } = await import("@/lib/account/vault");
    v._oublierVersion();
    setSession({ kind: "locale", at: "x" });
    const futur = JSON.stringify({ state: { ...etat, nouveauChamp: 1 }, version: VERSION_DONNEES + 1 });
    localStorage.setItem(scopedKey("be-stable-data"), futur);
    await useDataStore.persist.rehydrate();
    expect(v.donneesPlusRecentes()).toBe(true);
    expect(useDataStore.getState().horses.map((h) => h.name)).toEqual(["Sirius"]);
    useDataStore.setState({ horses: [] });
    await ecrituresFaites("be-stable-data");
    expect(localStorage.getItem(scopedKey("be-stable-data"))).toBe(futur);
    v._oublierVersion();
  });
});
