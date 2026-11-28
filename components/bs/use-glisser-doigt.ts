"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as PE, type RefObject } from "react";
import { BORD_PX, pas, APPUI_LONG_MS, type EtatGlisser, type EvGlisser } from "@/lib/glisser";

/**
 * Ce que l'écran dessine pendant un glisser au doigt : la copie de la carte,
 * en position fixe (gauche, haut, largeur en px de la fenêtre), et la
 * colonne sous le doigt.
 */
export type VueGlisser = { id: string; left: number; top: number; width: number; col: string | null };

/** Pas du défilement automatique du tableau, par image. */
const PAS_DEFILE_PX = 12;

/**
 * La colonne sous le doigt. Dans le tableau mais hors de toute colonne (entre
 * deux colonnes, ou à droite de la dernière), la plus proche en horizontal ;
 * hors du tableau, aucune.
 */
function colSous(x: number, y: number, plateau: HTMLElement | null): string | null {
  const sous = (typeof document.elementFromPoint === "function" ? document.elementFromPoint(x, y) : null)?.closest?.("[data-col]");
  if (sous) return sous.getAttribute("data-col");
  if (!plateau) return null;
  const r = plateau.getBoundingClientRect();
  if (r.width <= 0 || x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
  let meilleure: string | null = null;
  let ecart = Infinity;
  for (const c of plateau.querySelectorAll<HTMLElement>("[data-col]")) {
    const b = c.getBoundingClientRect();
    const d = x < b.left ? b.left - x : x > b.right ? x - b.right : 0;
    if (d < ecart) {
      ecart = d;
      meilleure = c.getAttribute("data-col");
    }
  }
  return meilleure;
}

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
  // Point d'appui, cadre de la carte touchée, doigt suivi, bout du tableau.
  const origine = useRef({ x: 0, y: 0, left: 0, top: 0, width: 0, pointeur: -1, max: 0 });
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const image = useRef<number | null>(null);
  const avaleClic = useRef(false);
  const oubli = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lacher = useRef(onLacher);
  const [vue, setVue] = useState<VueGlisser | null>(null);

  function oublier() {
    if (oubli.current) clearTimeout(oubli.current);
    oubli.current = null;
  }

  function arreter() {
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = null;
    if (image.current != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(image.current);
    image.current = null;
  }

  // Le doigt près d'un bord du tableau : il défile seul, 12 px par image,
  // sans dépasser le bout relevé au début du glisser. La boucle s'arrête au
  // bout ou loin des bords ; le prochain mouvement du doigt la relance.
  function defiler() {
    if (image.current != null || typeof requestAnimationFrame !== "function") return;
    const tic = () => {
      image.current = null;
      const e = etat.current;
      const b = plateau.current;
      if (e.phase !== "glisse" || !b) return;
      const r = b.getBoundingClientRect();
      if (r.width <= 0) return;
      const sens = e.x < r.left + BORD_PX ? -1 : e.x > r.right - BORD_PX ? 1 : 0;
      if (!sens) return;
      const avant = b.scrollLeft;
      const apres = Math.min(origine.current.max, Math.max(0, avant + sens * PAS_DEFILE_PX));
      if (apres === avant) return;
      b.scrollLeft = apres;
      envoi.current({ k: "bouge", x: e.x, y: e.y, t: Date.now(), col: colSous(e.x, e.y, plateau.current) });
      // Ce « bouge » a pu déjà relancer la boucle : une seule image à la fois.
      if (image.current == null) image.current = requestAnimationFrame(tic);
    };
    image.current = requestAnimationFrame(tic);
  }

  function envoyer(ev: EvGlisser) {
    const avant = etat.current;
    const apres = pas(avant, ev);
    etat.current = apres;
    if (apres.phase === "glisse") {
      const o = origine.current;
      if (avant.phase !== "glisse") {
        navigator.vibrate?.(10);
        avaleClic.current = true;
        const b = plateau.current;
        o.max = b ? Math.max(0, b.scrollWidth - b.clientWidth) : 0;
      }
      setVue({ id: apres.id, left: o.left + apres.x - o.x, top: o.top + apres.y - o.y, width: o.width, col: apres.col });
      defiler();
      return;
    }
    if (apres.phase === "repos") {
      arreter();
      if (avant.phase === "glisse") {
        setVue(null);
        // Le clic qui suit le lâcher est avalé ; s'il ne vient pas, on oublie.
        oublier();
        oubli.current = setTimeout(() => {
          oubli.current = null;
          avaleClic.current = false;
        }, 600);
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
      envoi.current({ k: "bouge", x: e.clientX, y: e.clientY, t: Date.now(), col: colSous(e.clientX, e.clientY, plateau.current) });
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
  }, [actif, plateau]);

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

  useEffect(
    () => () => {
      arreter();
      oublier();
    },
    [],
  );

  /** À poser sur chaque carte. */
  const surCarte = (id: string) => ({
    onPointerDown: (e: PE<HTMLElement>) => {
      if (!actif || e.pointerType !== "touch" || e.isPrimary === false) return;
      if (etat.current.phase !== "repos") return;
      oublier();
      avaleClic.current = false;
      const r = e.currentTarget.getBoundingClientRect();
      origine.current = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, width: r.width, pointeur: e.pointerId, max: 0 };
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
