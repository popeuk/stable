import { describe, expect, it } from "vitest";
import { lireEcheance, poserEcheance } from "@/lib/domain/echeance";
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
