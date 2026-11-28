import { describe, expect, it } from "vitest";
import { finDe, lireEcheance, poserEcheance, suiteEcheance } from "@/lib/domain/echeance";
import { dayItems } from "@/lib/domain/seances";
import type { TeamTask } from "@/lib/domain/types";

const t = (p: Partial<TeamTask> = {}): TeamTask => ({ id: "t", title: "T", listId: "l", labels: [], forWho: [], checklist: [], comments: [], sort: 1, ...p }) as TeamTask;
const sans = { start: null, end: null };

describe("poserEcheance", () => {
  it("un jour sans heure", () => {
    expect(poserEcheance(t(), { date: "2026-12-03", ...sans })).toEqual({ due: "2026-12-03" });
  });
  it("un jour avec heure", () => {
    expect(poserEcheance(t(), { date: "2026-12-03", start: "14:00", end: null })).toEqual({ due: "2026-12-03T14:00" });
  });
  it("sans jour, l'heure ne reste pas seule", () => {
    expect(poserEcheance(t({ due: "2026-12-03T14:00" }), { date: null, start: "14:00", end: null })).toEqual({ due: undefined, end: undefined });
  });
  it("un rendez-vous sans heure devient une tâche, sa fin disparaît", () => {
    expect(poserEcheance(t({ kind: "rdv", due: "2026-12-03T14:00", end: "15:00" }), { date: "2026-12-03", ...sans })).toEqual({ due: "2026-12-03", kind: "tache", end: undefined });
  });
  it("un rendez-vous sans date devient une tâche sans date", () => {
    expect(poserEcheance(t({ kind: "rdv", due: "2026-12-03T14:00", end: "15:00" }), { date: null, start: null, end: null })).toEqual({ due: undefined, kind: "tache", end: undefined });
  });
  it("un rendez-vous garde sa fin si elle est après le début", () => {
    expect(poserEcheance(t({ kind: "rdv" }), { date: "2026-12-03", start: "14:00", end: "15:30" })).toEqual({ due: "2026-12-03T14:00", end: "15:30" });
  });
  it("une fin avant ou au début est ignorée", () => {
    expect(poserEcheance(t({ kind: "rdv" }), { date: "2026-12-03", start: "14:00", end: "13:00" })).toEqual({ due: "2026-12-03T14:00", end: undefined });
    expect(poserEcheance(t({ kind: "rdv" }), { date: "2026-12-03", start: "14:00", end: "14:00" })).toEqual({ due: "2026-12-03T14:00", end: undefined });
  });
  it("une tâche ne reçoit jamais de fin", () => {
    expect(poserEcheance(t(), { date: "2026-12-03", start: "14:00", end: "15:30" })).not.toHaveProperty("end", "15:30");
    expect(poserEcheance(t({ kind: "tache" }), { date: "2026-12-03", start: "14:00", end: "15:30" })).toEqual({ due: "2026-12-03T14:00" });
  });
});

describe("lireEcheance", () => {
  it("sépare le jour et l'heure", () => {
    expect(lireEcheance(t({ due: "2026-12-03T09:15" }))).toEqual({ date: "2026-12-03", start: "09:15", end: null });
  });
  it("un jour seul", () => {
    expect(lireEcheance(t({ due: "2026-12-03" }))).toEqual({ date: "2026-12-03", start: null, end: null });
  });
  it("rien", () => {
    expect(lireEcheance(t())).toEqual({ date: null, start: null, end: null });
  });
  it("rend la fin d'un rendez-vous", () => {
    expect(lireEcheance(t({ kind: "rdv", due: "2026-12-03T09:15", end: "10:00" })).end).toBe("10:00");
  });
});

describe("finDe", () => {
  it("seul un rendez-vous a une fin", () => {
    expect(finDe(t({ kind: "rdv", end: "15:00" }))).toBe("15:00");
    expect(finDe(t({ kind: "tache", end: "15:00" }))).toBeNull();
    expect(finDe(t({ end: "15:00" }))).toBeNull();
    expect(finDe(t({ kind: "rdv" }))).toBeNull();
  });
  it("lireEcheance d'une tâche qui garde un vieux end n'a pas de fin", () => {
    expect(lireEcheance(t({ kind: "tache", due: "2026-12-03T14:00", end: "15:00" })).end).toBeNull();
  });
  it("le planning ne montre pas la fin d'une tâche", () => {
    const data = { tasks: [t({ kind: "tache", due: "2026-12-03T14:00", end: "15:00" }), t({ id: "r", kind: "rdv", due: "2026-12-03T10:00", end: "11:00" })], taskLists: [] } as never;
    const items = dayItems(data, "2026-12-03", "2026-12-03", "08:00");
    expect(items.find((i) => i.key === "t")?.end).toBeUndefined();
    expect(items.find((i) => i.key === "r")?.end).toBe("11:00");
  });
});

describe("suiteEcheance", () => {
  it("un rendez-vous qui perd son heure devient une tâche, et le message le dit", () => {
    const r = t({ kind: "rdv", due: "2026-12-03T14:00", end: "15:00" });
    const e = { date: "2026-12-03", start: null, end: "15:00" };
    expect(suiteEcheance(r, e, poserEcheance(r, e))).toBe(", devient une tâche");
  });
  it("une fin avant le nouveau début : fin retirée", () => {
    const r = t({ kind: "rdv", due: "2026-12-03T14:00", end: "15:00" });
    const e = { date: "2026-12-03", start: "16:00", end: "15:00" };
    expect(suiteEcheance(r, e, poserEcheance(r, e))).toBe(", fin retirée");
  });
  it("une tâche : rien de plus", () => {
    const e = { date: "2026-12-03", start: null, end: null };
    expect(suiteEcheance(t(), e, poserEcheance(t(), e))).toBe("");
  });
});
