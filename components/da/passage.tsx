"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { arriveDePleinEcran } from "@/lib/arrivee";
import { QUATRE_PARTIES } from "@/lib/fonctions";

/**
 * Toucher un cheval fait grandir son portrait jusqu'à sa fiche (30 novembre
 * 2026). Sans View Transitions, avec le mouvement réduit, ou si le lien ne
 * porte pas de portrait : la navigation ordinaire.
 */
const VERS = /\/ticket\/?\?id=/;

/**
 * Les en-têtes des onglets vivent dans la coque, au-dessus de la page : Next
 * croit devoir amener la page elle-même en haut et cache le paysage. Un écran
 * ouvert par un lien s'ouvre donc tout en haut, ou à son ancre dès qu'elle
 * existe (« Un autre chiffre » mène à #objectifs) ; le retour du navigateur
 * garde sa place. On s'arrête dès que le doigt ou la molette bouge.
 */
function useOuvrirEnHaut() {
  const path = usePathname();
  const avant = useRef(path);
  const retour = useRef(false);
  useEffect(() => {
    const pop = () => {
      retour.current = true;
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useLayoutEffect(() => {
    if (!QUATRE_PARTIES || (avant.current === path && !arriveDePleinEcran())) return;
    avant.current = path;
    if (retour.current) {
      retour.current = false;
      return;
    }
    let fini = false;
    const stop = () => {
      fini = true;
    };
    const debut = performance.now();
    const tenir = () => {
      if (fini) return;
      const ancre = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
      if (ancre) window.scrollTo(0, Math.max(0, window.scrollY + ancre.getBoundingClientRect().top - 76));
      else if (!location.hash) window.scrollTo(0, 0);
      if (performance.now() - debut < (location.hash ? 1500 : 450)) requestAnimationFrame(tenir);
    };
    tenir();
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    return () => {
      fini = true;
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("wheel", stop);
    };
  }, [path]);
}

export function Passage() {
  const router = useRouter();
  useOuvrirEnHaut();
  useEffect(() => {
    const clic = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !document.startViewTransition) return;
      if (matchMedia("(prefers-reduced-motion: reduce), (min-width: 1024px)").matches) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || !VERS.test(a.href) || a.target || /\/ticket/.test(location.pathname)) return;
      const face = a.querySelector<HTMLElement>(".face");
      if (!face) return;
      e.preventDefault();
      e.stopPropagation();
      const u = new URL(a.href);
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      face.style.viewTransitionName = "portrait";
      document.startViewTransition(async () => {
        face.style.viewTransitionName = "";
        router.push(u.pathname.slice(base.length) + u.search + u.hash);
        // On attend la fiche, sans jamais figer l'écran plus d'un instant.
        for (let i = 0; i < 40 && !document.querySelector(".da-fh-visuel"); i++) await new Promise((r) => setTimeout(r, 16));
      });
    };
    document.addEventListener("click", clic, true);
    return () => document.removeEventListener("click", clic, true);
  }, [router]);
  return null;
}
