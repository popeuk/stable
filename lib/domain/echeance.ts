import type { ISODate, TeamTask } from "./types";

/** L'échéance d'une tâche, découpée : le jour, l'heure de début, l'heure de fin (rendez-vous). */
export interface Echeance {
  date: ISODate | null;
  start: string | null;
  end: string | null;
}

export function lireEcheance(t: TeamTask): Echeance {
  const due = t.due;
  return {
    date: due ? due.slice(0, 10) : null,
    start: due && due.length > 10 ? due.slice(11, 16) : null,
    end: t.end ?? null,
  };
}

/**
 * Ce qu'il faut écrire dans la tâche pour poser cette échéance.
 * - Sans jour : plus de date, et l'heure ne reste pas seule.
 * - Un rendez-vous qui perd son heure ou son jour devient une tâche (sa fin disparaît).
 * - Seul un rendez-vous garde une fin, et seulement si elle est après le début.
 */
export function poserEcheance(t: TeamTask, e: Echeance): Partial<TeamTask> {
  const rdv = t.kind === "rdv";
  if (!e.date) return rdv ? { due: undefined, kind: "tache", end: undefined } : { due: undefined, end: undefined };
  const start = e.start || null;
  const due = start ? `${e.date}T${start}` : e.date;
  if (!rdv) return { due };
  if (!start) return { due, kind: "tache", end: undefined };
  const end = e.end && e.end > start ? e.end : undefined;
  return { due, end };
}
