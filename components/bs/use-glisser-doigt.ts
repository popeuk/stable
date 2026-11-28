"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as PE, type RefObject } from "react";
import { BORD_PX, pas, APPUI_LONG_MS, type EtatGlisser, type EvGlisser } from "@/lib/glisser";

/** Ce que l'écran dessine pendant un glisser au doigt. */
export type VueGlisser = { id: string; dx: number; dy: number; col: string | null };

/** Pas du défilement automatique du tableau, par image. */
const PAS_DEFILE_PX = 12;

const colSous = (x: number, y: number): string | null =>
  (typeof document.elementFromPoint === "function" ? document.elementFromPoint(x, y) : null)?.closest?.("[data-col]")?.getAttribute("data-col") ?? null;

/**
 * Glisser une carte au doigt (téléphone) : appui long, déplacement, lâcher.
 * La souris garde le glisser HTML ; ici seuls les pointeurs « touch » comptent.
 * `onLacher(id, listId)` reçoit la colonne sous le doigt au lâcher (jamais
 * appelé hors de toute colonne) ; c'est lui qui ignore la colonne d'origine.
 */
export function useGlisserDoigt({
  actif,
  plateau,
  onLacher,
}: {
  actif: boolean;
  plateau: RefObject<HTMLElement | null>;
  onLacher: (id: string, listId: string) => void;
}) {
  const etat = useRef<EtatGlisser>({ phase: "repos" });
  const origine = useRef({ x: 0, y: 0, sl: 0, pointeur: -1 });
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const image = useRef<number | null>(null);
  const avaleClic = useRef(false);
  const lacher = useRef(onLacher);
  const [vue, setVue] = useState<VueGlisser | null>(null);

  function arreter() {
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = null;
    if (image.current != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(image.current);
    image.current = null;
  }

  // Le doigt près d'un bord du tableau : il défile seul, 12 px par image.
  function defiler() {
    if (typeof requestAnimationFrame !== "function") return;
    const tic = () => {
      const e = etat.current;
      if (e.phase !== "glisse") return;
      const b = plateau.current;
      if (b) {
        const r = b.getBoundingClientRect();
        if (r.width > 0) {
          const avant = b.scrollLeft;
          if (e.x < r.left + BORD_PX) b.scrollLeft -= PAS_DEFILE_PX;
          else if (e.x > r.right - BORD_PX) b.scrollLeft += PAS_DEFILE_PX;
          if (b.scrollLeft !== avant) envoi.current({ k: "bouge", x: e.x, y: e.y, t: Date.now(), col: colSous(e.x, e.y) });
        }
      }
      image.current = requestAnimationFrame(tic);
    };
    image.current = requestAnimationFrame(tic);
  }

  function envoyer(ev: EvGlisser) {
    const avant = etat.current;
    const apres = pas(avant, ev);
    etat.current = apres;
    if (apres.phase === "glisse") {
      if (avant.phase !== "glisse") {
        navigator.vibrate?.(10);
        avaleClic.current = true;
        defiler();
      }
      const sl = plateau.current?.scrollLeft ?? 0;
      setVue({ id: apres.id, dx: apres.x - origine.current.x + (sl - origine.current.sl), dy: apres.y - origine.current.y, col: apres.col });
      return;
    }
    if (apres.phase === "repos") {
      arreter();
      if (avant.phase === "glisse") {
        setVue(null);
        // Le clic qui suit le lâcher est avalé ; s'il ne vient pas, on oublie.
        setTimeout(() => (avaleClic.current = false), 600);
        if (ev.k === "haut" && avant.col) lacher.current(avant.id, avant.col);
      }
    }
  }
  const envoi = useRef(envoyer);
  // Les écouteurs posés une fois lisent toujours la dernière version.
  useLayoutEffect(() => {
    lacher.current = onLacher;
    envoi.current = envoyer;
  });

  // Suivre le doigt, le lâcher, l'interruption ; la page en arrière-plan annule.
  useEffect(() => {
    if (!actif) return;
    const sien = (e: PointerEvent) => e.pointerType === "touch" && e.pointerId === origine.current.pointeur;
    const move = (e: PointerEvent) => {
      if (etat.current.phase === "repos" || !sien(e)) return;
      envoi.current({ k: "bouge", x: e.clientX, y: e.clientY, t: Date.now(), col: colSous(e.clientX, e.clientY) });
    };
    const up = (e: PointerEvent) => {
      if (etat.current.phase === "repos" || !sien(e)) return;
      envoi.current({ k: "haut" });
    };
    const cancel = (e: PointerEvent) => {
      if (etat.current.phase === "repos" || !sien(e)) return;
      envoi.current({ k: "annule" });
    };
    const cache = () => {
      if (document.visibilityState === "hidden") envoi.current({ k: "annule" });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    document.addEventListener("visibilitychange", cache);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.removeEventListener("visibilitychange", cache);
      envoi.current({ k: "annule" });
    };
  }, [actif]);

  // Bloquer le défilement natif, seulement pendant le glisser.
  useEffect(() => {
    const b = plateau.current;
    if (!actif || !b) return;
    const f = (e: TouchEvent) => {
      if (etat.current.phase === "glisse" && e.cancelable) e.preventDefault();
    };
    b.addEventListener("touchmove", f, { passive: false });
    return () => b.removeEventListener("touchmove", f);
  }, [actif, plateau]);

  useEffect(() => () => arreter(), []);

  /** À poser sur chaque carte. */
  const surCarte = (id: string) => ({
    onPointerDown: (e: PE<HTMLElement>) => {
      if (!actif || e.pointerType !== "touch" || e.isPrimary === false) return;
      if (etat.current.phase !== "repos") return;
      avaleClic.current = false;
      origine.current = { x: e.clientX, y: e.clientY, sl: plateau.current?.scrollLeft ?? 0, pointeur: e.pointerId };
      envoyer({ k: "bas", id, x: e.clientX, y: e.clientY, t: Date.now() });
      if (minuterie.current) clearTimeout(minuterie.current);
      minuterie.current = setTimeout(() => {
        minuterie.current = null;
        envoi.current({ k: "temps", t: Date.now() });
      }, APPUI_LONG_MS);
    },
    // L'appui long ne doit pas ouvrir le menu du navigateur.
    onContextMenu: (e: { preventDefault: () => void }) => {
      if (actif && etat.current.phase !== "repos") e.preventDefault();
    },
  });

  /** Vrai une fois si le clic qui arrive suit un glisser : la fiche ne s'ouvre pas. */
  const clicAvale = () => {
    const v = avaleClic.current;
    avaleClic.current = false;
    return v;
  };

  return { vue, surCarte, clicAvale };
}
