"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { coatFilter } from "@/components/carnet/ui";
import { QUATRE_PARTIES } from "@/lib/fonctions";
import { useDataStore } from "@/stores/data-store";
import { CLE_HEURE, lieuDe, estNuit, placesAuPre, PIED, VUE } from "@/lib/voyage";

/**
 * Le chemin (30 novembre 2026, choix de Samuel) : un seul paysage de papier
 * traverse l'app, un lieu par onglet (la maison, la carrière, le pré, le foin,
 * la barrière ouverte). Changer d'onglet fait glisser le paysage et marcher la
 * gérante jusqu'au lieu. Au pré, les chevaux de l'écurie, dans leur robe. La
 * nuit tombe de 20 h à 6 h. Les nombres (lieux, places) : lib/voyage.ts ;
 * styles : app/voyage.css. Seulement avec les cinq onglets (QUATRE_PARTIES).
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

/** Le lieu quitté : le prochain en-tête part de là. */
let dernier: number | null = null;

export function Voyage({ accueil }: { accueil?: boolean }) {
  return QUATRE_PARTIES ? <Chemin accueil={accueil} /> : null;
}

function Chemin({ accueil }: { accueil?: boolean }) {
  const n = lieuDe(usePathname() ?? "");
  const [nuit, setNuit] = useState(false);
  const tous = useDataStore((s) => s.horses);
  const pre = useMemo(() => placesAuPre(tous.filter((h) => !h.isArchived)), [tous]);
  const cadre = useRef<HTMLDivElement>(null);
  const pays = useRef<HTMLDivElement>(null);
  const elle = useRef<HTMLImageElement>(null);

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
    const c = cadre.current, p = pays.current, e = elle.current;
    if (!c || !p || !e) return;
    const x = (k: number) => Math.round(Math.max(Math.min(c.clientWidth / 2 - VUE[k] * p.clientWidth, 0), c.clientWidth - p.clientWidth));
    const poser = () => {
      p.style.transform = `translate3d(${x(n)}px,0,0)`;
    };
    const de = dernier ?? n;
    dernier = n;
    poser();
    e.style.left = `${PIED[n][0] * 100}%`;
    e.style.bottom = `${(1 - PIED[n][1]) * 100}%`;
    const s = n < de ? -1 : 1;
    e.style.transform = `translateX(-50%) scaleX(${s})`;
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(poser);
    ro?.observe(c);
    const anims: Animation[] = [];
    if (de !== n && c.clientWidth && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const duration = 1000 + Math.abs(n - de) * 220;
      const t = { duration, easing: "cubic-bezier(.45,.05,.2,1)" };
      anims.push(p.animate([{ transform: `translate3d(${x(de)}px,0,0)` }, { transform: `translate3d(${x(n)}px,0,0)` }], t));
      const lieux = Array.from({ length: Math.abs(n - de) + 1 }, (_, i) => PIED[de + i * s]);
      anims.push(e.animate(lieux.map(([l, b]) => ({ left: `${l * 100}%`, bottom: `${(1 - b) * 100}%` })), t));
      // Le pas : la découpe se balance d'un rien, comme au théâtre de papier.
      anims.push(e.animate([0, 1.4, 0, -1.2, 0].map((d) => ({ transform: `translateX(-50%) scaleX(${s}) rotate(${d}deg)` })), { duration: 420, iterations: Math.round(duration / 420) }));
    }
    return () => {
      ro?.disconnect();
      anims.forEach((a) => a.cancel());
    };
  }, [n]);

  return (
    <div className={`voy-cadre${accueil ? " voy-accueil" : ""}`} ref={cadre} aria-hidden="true">
      <i className="voy-astre" />
      <div className="voy-pays" ref={pays}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="voy-fond" src={imgVoyage(nuit ? "pays-nuit" : "pays")} alt="" width={2400} height={600} />
        {pre.map((c) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={c.id} className="voy-cheval" src={imgVoyage(c.pose)} alt="" style={{ left: `${c.x * 100}%`, bottom: `${(1 - c.y) * 100}%`, height: `${c.h * 100}%`, transform: `translateX(-50%) scaleX(${c.sens})`, filter: coatFilter(c.cheval) + (nuit ? " brightness(.55)" : "") }} />
        ))}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="voy-elle" ref={elle} src={imgVoyage("marche")} alt="" width={300} height={187} />
      </div>
      <svg className="voy-bord" viewBox="0 0 390 30" preserveAspectRatio="none">
        <path d="M0 14C60 2 120 4 190 14S330 26 390 8V30H0Z" />
      </svg>
    </div>
  );
}
