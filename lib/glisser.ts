/**
 * Le glisser au doigt d'une carte du tableau, en automate pur.
 *
 * Un appui long et immobile (350 ms, à 8 px près) prend la carte ; bouger
 * plus tôt, c'est faire défiler la page, et rien ne se passe. Pendant le
 * glisser, la position et la colonne sous le doigt suivent. Lever le doigt
 * ou annuler ramène toujours au repos : c'est l'appelant qui décide de
 * déplacer la carte, d'après l'état d'avant.
 */

export const APPUI_LONG_MS = 350;
export const TOLERANCE_PX = 8;
export const BORD_PX = 40;

export type EtatGlisser =
  | { phase: "repos" }
  | { phase: "attente"; id: string; x0: number; y0: number; t0: number }
  | { phase: "glisse"; id: string; x: number; y: number; col: string | null };

export type EvGlisser =
  | { k: "bas"; id: string; x: number; y: number; t: number }
  | { k: "bouge"; x: number; y: number; t: number; col: string | null }
  | { k: "temps"; t: number }
  | { k: "haut" }
  | { k: "annule" };

const REPOS: EtatGlisser = { phase: "repos" };

export function pas(e: EtatGlisser, ev: EvGlisser): EtatGlisser {
  if (ev.k === "haut" || ev.k === "annule") return REPOS;
  switch (e.phase) {
    case "repos":
      return ev.k === "bas" ? { phase: "attente", id: ev.id, x0: ev.x, y0: ev.y, t0: ev.t } : e;
    case "attente":
      if (ev.k === "bouge") {
        const loin = Math.hypot(ev.x - e.x0, ev.y - e.y0) > TOLERANCE_PX;
        return loin ? REPOS : e;
      }
      if (ev.k === "temps") return ev.t - e.t0 >= APPUI_LONG_MS ? { phase: "glisse", id: e.id, x: e.x0, y: e.y0, col: null } : e;
      return e;
    case "glisse":
      return ev.k === "bouge" ? { phase: "glisse", id: e.id, x: ev.x, y: ev.y, col: ev.col } : e;
  }
}
