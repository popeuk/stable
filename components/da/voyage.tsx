"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { coatFilter } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { CLE_HEURE, aLePaysage, lieuDe, estNuit, placesAuPre, PIED, VUE } from "@/lib/voyage";

/**
 * Le chemin (30 novembre 2026, choix de Samuel) : un seul paysage de papier
 * traverse l'app, un lieu par onglet (la maison, la carrière, le pré, le foin,
 * la barrière ouverte). Il vit dans la coque (app/(app)/layout.tsx) et n'est
 * jamais démonté : toujours à la même hauteur, il glisse d'un lieu à l'autre
 * dès que le doigt touche l'onglet, sans attendre l'écran. Seuls des
 * `transform` bougent : le mouvement reste fluide pendant que l'écran se
 * prépare. Au pré, les chevaux de l'écurie, dans leur robe. La nuit tombe de
 * 20 h à 6 h. Nombres : lib/voyage.ts ; styles : app/voyage.css.
 */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const imgVoyage = (n: string) => `${BASE}/img/voyage/${n}.webp`;

/** L'heure de l'appareil ; hors production, `?h=21` la force pour voir la nuit. */
function heureIci(): number {
  if (process.env.NEXT_PUBLIC_PREPROD || process.env.NODE_ENV === "development")
    try {
      const q = new URLSearchParams(window.location.search).get("h");
      if (q !== null) sessionStorage.setItem(CLE_HEURE, q);
      const h = sessionStorage.getItem(CLE_HEURE);
      if (h) return Number(h);
    } catch {}
  return new Date().getHours();
}

const calme = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function Paysage() {
  const path = usePathname() ?? "";
  const ici = lieuDe(path);
  // L'onglet touché : le paysage part tout de suite, l'écran suit.
  const [vise, setVise] = useState<{ n: number; de: string } | null>(null);
  const n = vise && vise.de === path ? vise.n : ici;
  const [nuit, setNuit] = useState(false);
  const tous = useDataStore((s) => s.horses);
  const pre = useMemo(() => placesAuPre(tous.filter((h) => !h.isArchived)), [tous]);
  const cadre = useRef<HTMLDivElement>(null);
  const pays = useRef<HTMLDivElement>(null);
  const elle = useRef<HTMLDivElement>(null);
  const avant = useRef<number | null>(null);

  useLayoutEffect(() => {
    const lire = () => {
      const x = estNuit(heureIci());
      document.documentElement.dataset.moment = x ? "nuit" : "jour";
      setNuit(x);
    };
    lire();
    // L'app rouverte le soir : la nuit est tombée entre-temps.
    document.addEventListener("visibilitychange", lire);
    return () => document.removeEventListener("visibilitychange", lire);
  }, []);

  useEffect(() => {
    const clic = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.(".tb a[href]");
      if (a instanceof HTMLAnchorElement) setVise({ n: lieuDe(new URL(a.href).pathname.slice(BASE.length)), de: path });
    };
    document.addEventListener("click", clic, true);
    return () => document.removeEventListener("click", clic, true);
  }, [path]);

  useLayoutEffect(() => {
    const c = cadre.current, p = pays.current, e = elle.current;
    if (!c || !p || !e) return;
    const x = (k: number) => Math.round((c.clientWidth - p.clientWidth) * VUE[k]);
    const ou = (k: number) => `translate3d(${Math.round(PIED[k][0] * p.clientWidth)}px,${Math.round((PIED[k][1] - 1) * p.clientHeight)}px,0)`;
    const poser = () => {
      p.style.transform = `translate3d(${x(n)}px,0,0)`;
      e.style.transform = ou(n);
    };
    const de = avant.current;
    avant.current = n;
    if (de !== null && de !== n && c.clientWidth && !calme()) {
      const s = n < de ? -1 : 1;
      const t: KeyframeAnimationOptions = { duration: 620 + Math.abs(n - de) * 110, easing: "cubic-bezier(.35,.05,.15,1)" };
      // On repart d'où l'on est, même au milieu d'un trajet.
      const px = getComputedStyle(p).transform, pe = getComputedStyle(e).transform;
      [p, e].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
      poser();
      p.animate([{ transform: px }, { transform: p.style.transform }], t);
      const entre = Array.from({ length: Math.abs(n - de) - 1 }, (_, i) => ({ transform: ou(de + (i + 1) * s) }));
      e.animate([{ transform: pe }, ...entre, { transform: e.style.transform }], t);
      const silhouette = e.firstElementChild as HTMLElement;
      silhouette.style.transform = `scaleX(${s})`;
      silhouette.getAnimations().forEach((a) => a.cancel());
      // Le pas : la découpe se balance d'un rien, comme au théâtre de papier.
      silhouette.animate([0, 1.4, 0, -1.2, 0].map((d) => ({ transform: `scaleX(${s}) rotate(${d}deg)` })), { duration: 360, iterations: Math.round(Number(t.duration) / 360) });
    } else poser();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(poser);
    ro?.observe(c);
    return () => ro?.disconnect();
  }, [n]);

  return (
    <div className="voy-monde" data-vu={aLePaysage(path) ? "" : undefined} data-seuil={/^\/accueil\/?$/.test(path) ? "" : undefined} aria-hidden="true">
      <div className="voy-cadre" ref={cadre}>
        <i className="voy-ciel matin" />
        <i className="voy-ciel vert" />
        <i className="voy-astre" />
        <div className="voy-pays" ref={pays}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="voy-fond" src={imgVoyage(nuit ? "pays-nuit" : "pays")} alt="" width={2400} height={600} decoding="sync" fetchPriority="high" />
          {pre.map((c) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={c.id} className="voy-cheval" src={imgVoyage(c.pose)} alt="" style={{ left: `${c.x * 100}%`, bottom: `${(1 - c.y) * 100}%`, height: `${c.h * 100}%`, transform: `translateX(-50%) scaleX(${c.sens})`, filter: coatFilter(c.cheval) + (nuit ? " brightness(.55)" : "") }} />
          ))}
          <div className="voy-elle" ref={elle}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imgVoyage("marche")} alt="" width={300} height={187} decoding="sync" />
          </div>
        </div>
        {/* Deux fins : le papier découpé, ou le vert qui continue sous des chiffres. */}
        <svg className="voy-bord" viewBox="0 0 390 30" preserveAspectRatio="none">
          <path d="M0 14C60 2 120 4 190 14S330 26 390 8V30H0Z" />
        </svg>
        <i className="voy-suit" />
      </div>
    </div>
  );
}
