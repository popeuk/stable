import type { Seance, TeamTask } from "@/lib/domain/types";

/** « pour Samuel · par Vérane » : chaque morceau seulement s'il existe. */
export function pourPar(t: Pick<TeamTask, "forWho" | "createdBy">): string {
  const pour = t.forWho.filter(Boolean).join(", ");
  return [pour ? `pour ${pour}` : "", t.createdBy ? `par ${t.createdBy}` : ""].filter(Boolean).join(" · ");
}

/** « Créée par Vérane · modifiée par Samuel » ; rien si personne n'a signé. */
export function signature(s: Pick<Seance, "createdBy" | "updatedBy">): string {
  const c = s.createdBy;
  const u = s.updatedBy;
  if (c && u && c !== u) return `Créée par ${c} · modifiée par ${u}`;
  if (c) return `Créée par ${c}`;
  if (u) return `Modifiée par ${u}`;
  return "";
}
