import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Horse, Invoice } from "@/lib/domain/types";

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: object }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
};

const { useDataStore } = await import("@/stores/data-store");
const { liensDuCheval } = await import("@/lib/domain/liens");
const { fusionner3 } = await import("@/lib/account/fusion");

const st = () => useDataStore.getState();
const TODAY = "2026-11-28";
const horse = (p: Partial<Horse> = {}): Horse => ({ id: "h1", stableId: "s", name: "Tornade", entryDate: "2026-01-01", exitDate: null, isArchived: false, ...p });
const pc = (pid: string) => st().revenues.filter((r) => r.pensionId === pid).map((r) => [r.date.slice(0, 7), r.amount]);
const facture = (ids: string[]) => ({ id: "f1", number: "2026-0001", kind: undefined, revenueIds: ids }) as unknown as Invoice;

describe("pensions, liens et prix dans le carnet (28 novembre 2026)", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  });
  afterAll(() => vi.useRealTimers());
  beforeEach(() => {
    st().startEmpty();
    useDataStore.setState({
      horses: [horse({ ownerName: "Claire" }), horse({ id: "h2", name: "Sirius" })],
      people: [
        { id: "p-claire", name: "Claire", role: "proprietaire", active: true },
        { id: "p-margot", name: "Margot", role: "cavalier", active: true },
      ],
      revenueCategories: [{ id: "cat-pension", name: "Pension" }],
      revenues: [],
      invoices: [],
      pensions: [],
      horseLinks: [],
      prixClients: [],
      autopilotDismissed: [],
      pensionsAu: undefined,
    });
  });

  it("rattrape les mois passés d'une pension ajoutée en retard", () => {
    const pid = st().addPensionContrat({ horseId: "h1", personId: "p-margot", amount: 300, startDate: "2026-09-15" }, TODAY);
    expect(pc(pid)).toEqual([["2026-09", 160], ["2026-10", 300], ["2026-11", 300]]);
    st().runAutopilot(TODAY);
    st().runAutopilot(TODAY);
    expect(pc(pid)).toHaveLength(3);
  });

  it("arrêter garde ce qui est facturé et compte le dernier mois au prorata", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-10-01" }, TODAY);
    useDataStore.setState({ invoices: [facture([`rev-pc-${pid}-2026-10`])] });
    st().arreterPensionContrat(pid, "2026-11-10", TODAY);
    expect(pc(pid)).toEqual([["2026-10", 300], ["2026-11", 100]]);
    expect(st().pensions?.[0].endDate).toBe("2026-11-10");
    // En décembre, l'autopilote ne poste rien.
    st().runAutopilot("2026-12-05");
    expect(pc(pid)).toEqual([["2026-10", 300], ["2026-11", 100]]);
    // Une recette facturée n'est jamais retirée, même après la fin.
    st().arreterPensionContrat(pid, "2026-09-30", TODAY);
    expect(pc(pid)).toEqual([["2026-10", 300]]);
  });

  it("une ligne de pension supprimée à la main ne revient pas", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-11-01" }, TODAY);
    st().deleteRevenue(`rev-pc-${pid}-2026-11`);
    st().runAutopilot(TODAY);
    expect(pc(pid)).toEqual([]);
  });

  it("supprimer un cheval arrête tout ce qui le concerne", () => {
    st().addPensionContrat({ horseId: "h1", personId: "p-margot", amount: 300, startDate: "2026-11-01" }, TODAY);
    st().setLien("p-margot", "h1", "cavalier");
    st().setLien("p-margot", "h2", "demi-pension");
    st().deleteHorse("h1");
    expect(st().pensions).toEqual([]);
    expect(st().horseLinks?.map((l) => l.horseId)).toEqual(["h2"]);
    st().runAutopilot(TODAY);
    expect(st().revenues.filter((r) => r.horseId === "h1")).toEqual([]);
  });

  it("supprimer un client détache ses pensions et retire ses liens et prix", () => {
    const pid = st().addPensionContrat({ horseId: "h1", personId: "p-margot", amount: 300, startDate: "2026-11-01" }, TODAY);
    st().setLien("p-margot", "h1", "demi-pension");
    st().setPrixClient("p-margot", "prest-1", 25);
    st().setPrixClient("p-claire", "prest-1", 30);
    st().deletePerson("p-margot");
    const p = st().pensions?.find((x) => x.id === pid);
    expect(p?.horseId).toBe("h1");
    expect(p && "personId" in p).toBe(false);
    expect(st().horseLinks).toEqual([]);
    expect(st().prixClients?.map((x) => x.personId)).toEqual(["p-claire"]);
    // Le mois suivant, elle se poste au propriétaire du cheval.
    st().runAutopilot("2026-12-02");
    expect(st().revenues.find((r) => r.id === `rev-pc-${pid}-2026-12`)?.payer).toBe("Claire");
  });

  it("archiver un cheval arrête ses pensions à sa sortie", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-10-01" }, TODAY);
    const fini = st().addPensionContrat({ horseId: "h1", amount: 50, startDate: "2026-10-01", endDate: "2026-10-20" }, TODAY);
    st().archiveHorse("h1", "2026-11-10");
    const p = st().pensions?.find((x) => x.id === pid);
    expect(p?.endDate).toBe(st().horses.find((h) => h.id === "h1")?.exitDate);
    expect(p?.endDate).toBe("2026-11-10");
    expect(st().pensions?.find((x) => x.id === fini)?.endDate).toBe("2026-10-20");
    expect(pc(pid)).toEqual([["2026-10", 300], ["2026-11", 100]]);
  });

  it("rouvrir une pension arrêtée refait le mois de la fin", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 310, startDate: "2026-09-01" }, TODAY);
    st().arreterPensionContrat(pid, "2026-10-10", TODAY);
    expect(pc(pid)).toEqual([["2026-09", 310], ["2026-10", 100]]);
    st().updatePensionContrat(pid, { endDate: null }, TODAY);
    expect(pc(pid).sort()).toEqual([["2026-09", 310], ["2026-10", 310], ["2026-11", 310]]);
  });

  it("avancer le début refait les mois passés", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-09-15" }, TODAY);
    expect(pc(pid)[0]).toEqual(["2026-09", 160]);
    st().updatePensionContrat(pid, { startDate: "2026-09-01" }, TODAY);
    expect(pc(pid).sort()).toEqual([["2026-09", 300], ["2026-10", 300], ["2026-11", 300]]);
  });

  it("corriger une pension garde ce qui est facturé, même ce mois-ci", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-09-15" }, TODAY);
    useDataStore.setState({ invoices: [facture([`rev-pc-${pid}-2026-09`, `rev-pc-${pid}-2026-11`])] });
    st().updatePensionContrat(pid, { startDate: "2026-09-01", amount: 320 }, TODAY);
    expect(pc(pid).sort()).toEqual([["2026-09", 160], ["2026-10", 300], ["2026-11", 300]]);
  });

  it("un cheval revenu après une absence ne paie pas son absence", () => {
    const pid = st().addPensionContrat({ horseId: "h1", personId: "p-margot", label: "Pension pré", amount: 300, vatRate: 10, startDate: "2026-08-01" }, TODAY);
    st().archiveHorse("h1", "2026-09-10");
    expect(pc(pid)).toEqual([["2026-08", 300], ["2026-09", 100]]);
    st().restoreHorse("h1", "2026-11-20");
    const [ancienne, nouvelle] = st().pensions ?? [];
    expect(ancienne).toMatchObject({ id: pid, endDate: "2026-09-10" });
    expect(nouvelle).toMatchObject({ horseId: "h1", personId: "p-margot", label: "Pension pré", amount: 300, vatRate: 10, startDate: "2026-11-20", endDate: null });
    expect(pc(pid)).toEqual([["2026-08", 300], ["2026-09", 100]]);
    expect(pc(nouvelle.id)).toEqual([["2026-11", 110]]);
  });

  it("une pension arrêtée par la gérante reste arrêtée au retour du cheval", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-10-01" }, TODAY);
    st().arreterPensionContrat(pid, "2026-11-10", TODAY);
    st().archiveHorse("h1", "2026-11-10");
    st().restoreHorse("h1", "2026-11-11");
    expect(st().pensions).toEqual([expect.objectContaining({ id: pid, endDate: "2026-11-10" })]);
    expect(pc(pid)).toEqual([["2026-10", 300], ["2026-11", 100]]);
  });

  it("un cheval revenu le lendemain retrouve ses pensions", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-10-01" }, TODAY);
    st().archiveHorse("h1", "2026-11-10");
    expect(pc(pid)).toEqual([["2026-10", 300], ["2026-11", 100]]);
    st().restoreHorse("h1", "2026-11-11");
    expect(st().pensions?.find((x) => x.id === pid)?.endDate).toBeNull();
    expect(st().pensions?.find((x) => x.id === pid)?.finSortie).toBeUndefined();
    expect(st().pensions).toHaveLength(1);
    expect(pc(pid)).toEqual([["2026-10", 300], ["2026-11", 300]]);
  });

  it("relier en propriétaire écrit aussi le propriétaire du cheval", () => {
    st().setLien("p-margot", "h2", "cavalier");
    st().relierCheval("p-margot", "h2", "proprietaire");
    expect(st().horses.find((h) => h.id === "h2")?.ownerName).toBe("Margot");
    expect(liensDuCheval(st(), "h2").map((l) => [l.personId, l.role])).toEqual([["p-margot", "proprietaire"]]);
    st().relierCheval("p-margot", "h1", "cavalier");
    expect(st().horses.find((h) => h.id === "h1")?.ownerName).toBe("Claire");
  });

  it("quitter le rôle de propriétaire le retire", () => {
    st().relierCheval("p-claire", "h1", "demi-pension");
    expect(st().horses.find((h) => h.id === "h1")?.ownerName).toBeUndefined();
    expect(liensDuCheval(st(), "h1").map((l) => [l.personId, l.role])).toEqual([["p-claire", "demi-pension"]]);
    st().relierCheval("p-claire", "h1", "proprietaire");
    st().relierCheval("p-claire", "h1", null);
    expect(st().horses.find((h) => h.id === "h1")?.ownerName).toBeUndefined();
    expect(liensDuCheval(st(), "h1")).toEqual([]);
  });

  it("relier se défait : liens et propriétaire d'avant", () => {
    st().setLien("p-margot", "h1", "cavalier");
    const avant = liensDuCheval(st(), "h1").map((l) => [l.personId, l.role]);
    const undo = st().relierCheval("p-margot", "h1", "proprietaire");
    expect(st().horses.find((h) => h.id === "h1")?.ownerName).toBe("Margot");
    undo();
    expect(st().horses.find((h) => h.id === "h1")?.ownerName).toBe("Claire");
    expect(liensDuCheval(st(), "h1").map((l) => [l.personId, l.role])).toEqual(avant);
    const delie = st().relierCheval("p-margot", "h1", null);
    expect(liensDuCheval(st(), "h1").map((l) => l.personId)).toEqual(["p-claire"]);
    delie();
    expect(liensDuCheval(st(), "h1").map((l) => [l.personId, l.role])).toEqual(avant);
  });

  it("supprimer une pension retire ses recettes non facturées, passé compris", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-09-01" }, TODAY);
    useDataStore.setState({ invoices: [facture([`rev-pc-${pid}-2026-09`])] });
    st().retirerPensionContrat(pid, TODAY);
    expect(st().pensions).toEqual([]);
    expect(pc(pid)).toEqual([["2026-09", 300]]);
    st().runAutopilot(TODAY);
    expect(pc(pid)).toEqual([["2026-09", 300]]);
  });
  /* ---- Revue finale (28 novembre 2026) ---- */

  it("devenir propriétaire puis ne plus l'être le même jour ne met pas le passé à sa charge", () => {
    const rec = (mois: string) => ({ id: `rev-pension-h2-${mois}`, stableId: "s", horseId: "h2", categoryId: "cat-pension", amount: 300, date: `${mois}-01`, source: "recurring" as const });
    useDataStore.setState({ revenues: [rec("2026-10"), rec("2026-11")] });
    st().relierCheval("p-margot", "h2", "proprietaire");
    expect(st().horses.find((h) => h.id === "h2")?.ownerName).toBe("Margot");
    st().relierCheval("p-margot", "h2", "demi-pension");
    expect(st().horses.find((h) => h.id === "h2")?.ownerName).toBeUndefined();
    expect(st().revenues.map((r) => [r.id, r.amount, r.payer])).toEqual([
      ["rev-pension-h2-2026-10", 300, undefined],
      ["rev-pension-h2-2026-11", 300, undefined],
    ]);
    expect(liensDuCheval(st(), "h2").map((l) => [l.personId, l.role])).toEqual([["p-margot", "demi-pension"]]);
  });

  it("une fin de pension prévue reste quand le cheval sort et revient le lendemain", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-10-01", endDate: "2026-12-31" }, TODAY);
    st().archiveHorse("h1", "2026-11-20");
    st().restoreHorse("h1", "2026-11-21");
    expect(st().pensions?.find((x) => x.id === pid)?.endDate).toBe("2026-12-31");
    st().runAutopilot("2027-01-05");
    expect(pc(pid)).toEqual([["2026-10", 300], ["2026-11", 300], ["2026-12", 300]]);
  });

  it("une fin de pension prévue suit la pension recréée au retour après une absence", () => {
    st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-08-01", endDate: "2026-12-31" }, TODAY);
    st().archiveHorse("h1", "2026-09-10");
    st().restoreHorse("h1", "2026-11-20");
    expect(st().pensions?.[1]).toMatchObject({ startDate: "2026-11-20", endDate: "2026-12-31" });
  });

  it("une pension notée avant ce changement (finSortie: true) se rouvre sans fin, comme avant", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-10-01" }, TODAY);
    st().archiveHorse("h1", "2026-11-10");
    useDataStore.setState({ pensions: st().pensions!.map((p) => ({ ...p, finSortie: true })) });
    st().restoreHorse("h1", "2026-11-11");
    const p = st().pensions?.find((x) => x.id === pid);
    expect(p?.endDate).toBeNull();
    expect(p && "finSortie" in p).toBe(false);
    expect(pc(pid)).toEqual([["2026-10", 300], ["2026-11", 300]]);
  });

  it("archiver ne pose pas de fin avant le début d'une pension qui commence après la sortie", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-11-20" }, TODAY);
    st().archiveHorse("h1", "2026-11-10");
    const p = st().pensions?.find((x) => x.id === pid);
    expect(p?.endDate ?? null).toBeNull();
    expect(p && "finSortie" in p).toBe(false);
    expect(pc(pid)).toEqual([]);
  });

  it("supprimer un cheval garde ses recettes facturées", () => {
    const rec = (id: string) => ({ id, stableId: "s", horseId: "h1", categoryId: "cat-pension", amount: 300, date: "2026-10-01", source: "manual" as const });
    useDataStore.setState({ revenues: [rec("r-facturee"), rec("r-libre")], invoices: [facture(["r-facturee"])] });
    st().deleteHorse("h1");
    expect(st().revenues.map((r) => r.id)).toEqual(["r-facturee"]);
  });

  it("deux appareils : l'arrêt de l'un et le prix de l'autre ne laissent pas de mois après la fin", () => {
    const pid = st().addPensionContrat({ horseId: "h1", amount: 300, startDate: "2026-10-01" }, TODAY);
    const copie = () => JSON.stringify({ version: 1, pensions: st().pensions, revenues: st().revenues });
    const base = copie();
    st().arreterPensionContrat(pid, "2026-10-10", TODAY);
    const a = copie();
    useDataStore.setState(JSON.parse(base));
    st().updatePensionContrat(pid, { amount: 400 }, TODAY);
    const b = copie();
    const f = JSON.parse(fusionner3(base, a, b, false)!);
    expect(f.pensions[0]).toMatchObject({ endDate: "2026-10-10", amount: 400 });
    useDataStore.setState({ pensions: f.pensions, revenues: f.revenues });
    st().runAutopilot(TODAY);
    expect(pc(pid)).toEqual([["2026-10", 96.77]]);
  });

  it("l'autopilote retire les recettes de pension hors de leur période, jamais celles facturées", () => {
    const rec = (id: string, pensionId: string, date: string) => ({ id, stableId: "s", horseId: "h1", categoryId: "cat-pension", amount: 300, date, source: "recurring" as const, pensionId });
    useDataStore.setState({
      pensions: [{ id: "pc1", horseId: "h1", amount: 300, startDate: "2026-10-01", endDate: "2026-10-31" }],
      revenues: [rec("rev-pc-pc1-2026-10", "pc1", "2026-10-01"), rec("rev-pc-pc1-2026-11", "pc1", "2026-11-01"), rec("rev-pc-pc1-2026-09", "pc1", "2026-09-01"), rec("rev-pc-disparue-2026-11", "disparue", "2026-11-01"), rec("rev-pc-disparue-2026-10", "disparue", "2026-10-01")],
      invoices: [facture(["rev-pc-pc1-2026-09", "rev-pc-disparue-2026-10"])],
    });
    st().runAutopilot(TODAY);
    expect(st().revenues.map((r) => r.id).sort()).toEqual(["rev-pc-disparue-2026-10", "rev-pc-pc1-2026-09", "rev-pc-pc1-2026-10"]);
  });
  /* ---- Propriétaire du jour : défaire sans toucher aux clients ni aux factures ---- */

  const recP = (h: string, mois: string) => ({ id: `rev-pension-${h}-${mois}`, stableId: "s", horseId: h, categoryId: "cat-pension", amount: 300, date: `${mois}-01`, source: "recurring" as const });
  const etat = (h: string) => st().revenues.filter((r) => r.horseId === h).map((r) => [r.id, r.amount, r.payer ?? null, r.note ?? null]);

  it("propriétaire du jour, cas simple : l'essai du matin défait, tout revient comme avant", () => {
    useDataStore.setState({ revenues: [recP("h2", "2026-10"), recP("h2", "2026-11")] });
    const avant = { revenues: etat("h2"), people: st().people, links: st().horseLinks };
    st().relierCheval("p-margot", "h2", "proprietaire");
    st().relierCheval("p-margot", "h2", null);
    expect(st().horses.find((h) => h.id === "h2")?.ownerName).toBeUndefined();
    expect(etat("h2")).toEqual(avant.revenues);
    expect(st().people).toEqual(avant.people);
    expect(st().horseLinks).toEqual(avant.links);
  });

  it("propriétaire du jour : les clients créés ou désactivés depuis le matin restent tels quels", () => {
    useDataStore.setState({ revenues: [recP("h2", "2026-10")] });
    st().relierCheval("p-margot", "h2", "proprietaire");
    const paul = st().ensurePerson("Paul Nouveau", "cavalier");
    st().updatePerson("p-claire", { active: false });
    st().relierCheval("p-margot", "h2", "cavalier");
    expect(st().horses.find((h) => h.id === "h2")?.ownerName).toBeUndefined();
    expect(st().people?.find((p) => p.id === paul)).toBeDefined();
    expect(st().people?.find((p) => p.id === "p-claire")?.active).toBe(false);
  });

  it("propriétaire du jour : une recette facturée depuis reste telle quelle", () => {
    useDataStore.setState({ horses: [horse({ ownerName: "Claire" }), horse({ id: "h2", name: "Sirius", ownerName: "Claire" })], revenues: [recP("h2", "2026-10"), recP("h2", "2026-11")] });
    st().relierCheval("p-margot", "h2", "proprietaire");
    const coupe = etat("h2");
    expect(coupe.map((r) => r[0])).toEqual(["rev-pension-h2-2026-10", "rev-pension-h2-2026-11", "rev-pension-h2-2026-11-suite"]);
    expect(coupe[1][1]).toBe(270);
    useDataStore.setState({ invoices: [facture(["rev-pension-h2-2026-10", "rev-pension-h2-2026-11", "rev-pension-h2-2026-11-suite"])] });
    st().relierCheval("p-margot", "h2", "cavalier");
    expect(st().horses.find((h) => h.id === "h2")?.ownerName).toBe("Claire");
    expect(etat("h2")).toEqual(coupe);
  });
  it("propriétaire du jour : novembre facturé à l'ancien, la part suivante non facturée lui revient, rien ne se perd", () => {
    useDataStore.setState({ horses: [horse({ ownerName: "Claire" }), horse({ id: "h2", name: "Sirius", ownerName: "Claire" })], revenues: [recP("h2", "2026-11")] });
    st().relierCheval("p-margot", "h2", "proprietaire");
    useDataStore.setState({ invoices: [facture(["rev-pension-h2-2026-11"])] });
    st().relierCheval("p-margot", "h2", "cavalier");
    expect(etat("h2").map((r) => [r[0], r[1], r[2]])).toEqual([
      ["rev-pension-h2-2026-11", 270, "Claire"],
      ["rev-pension-h2-2026-11-suite", 30, "Claire"],
    ]);
  });

  it("la part suivante porte le nouveau propriétaire dès sa création ; facturée, elle lui reste quand l'essai est défait", () => {
    useDataStore.setState({ horses: [horse({ ownerName: "Claire" }), horse({ id: "h2", name: "Sirius", ownerName: "Claire" })], revenues: [recP("h2", "2026-11")] });
    st().relierCheval("p-margot", "h2", "proprietaire");
    expect(st().revenues.find((r) => r.id === "rev-pension-h2-2026-11-suite")?.payer).toBe("Margot");
    useDataStore.setState({ invoices: [facture(["rev-pension-h2-2026-11-suite"])] });
    st().relierCheval("p-margot", "h2", "cavalier");
    expect(etat("h2").map((r) => [r[0], r[1], r[2]])).toEqual([
      ["rev-pension-h2-2026-11", 270, "Claire"],
      ["rev-pension-h2-2026-11-suite", 30, "Margot"],
    ]);
  });
  it("deux changements de propriétaire le même jour : le dernier paie la part suivante", () => {
    useDataStore.setState({ horses: [horse({ ownerName: "Claire" }), horse({ id: "h2", name: "Sirius", ownerName: "Claire" })], revenues: [recP("h2", "2026-11")] });
    st().setOwner("h2", "Margot");
    st().setOwner("h2", "Paul");
    expect(etat("h2").map((r) => [r[0], r[1], r[2]])).toEqual([
      ["rev-pension-h2-2026-11", 270, "Claire"],
      ["rev-pension-h2-2026-11-suite", 30, "Paul"],
    ]);
    // Facturée à Margot entre-temps, elle lui reste.
    useDataStore.setState({ revenues: [recP("h2", "2026-11")], horses: [horse({ ownerName: "Claire" }), horse({ id: "h2", name: "Sirius", ownerName: "Claire" })] });
    st().setOwner("h2", "Margot");
    useDataStore.setState({ invoices: [facture(["rev-pension-h2-2026-11-suite"])] });
    st().setOwner("h2", "Paul");
    expect(st().revenues.find((r) => r.id === "rev-pension-h2-2026-11-suite")?.payer).toBe("Margot");
  });
});
