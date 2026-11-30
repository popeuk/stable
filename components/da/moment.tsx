"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Ic } from "@/components/carnet/ui";
import { imgVoyage } from "@/components/da/voyage";

/**
 * Un moment (30 novembre 2026) : une grande scène papier là où l'on s'arrête
 * (l'arrivée, la journée bouclée, le mois tenu, le premier client, la première
 * demande). Avec `cle`, il se ferme et ne revient plus sur cet appareil.
 */
export function Moment({ image, titre, children, cle, href, lien }: { image: "accueil" | "boucle" | "tenu" | "client" | "demande"; titre: string; children?: ReactNode; cle?: string; href?: string; lien?: string }) {
  const [ferme, setFerme] = useState(() => {
    try {
      return !!cle && localStorage.getItem(`bs-moment-${cle}`) === "1";
    } catch {
      return false;
    }
  });
  if (ferme) return null;
  return (
    <section className="voy-moment" aria-label={titre}>
      <div className="voy-moment-t">
        <h2>{titre}</h2>
        {children && <p>{children}</p>}
        {href && lien && (
          <Link href={href} className="voy-moment-l">
            {lien} <Ic n="arrow" className="" />
          </Link>
        )}
      </div>
      {cle && (
        <button
          type="button"
          className="voy-moment-x"
          aria-label="Fermer"
          onClick={() => {
            try {
              localStorage.setItem(`bs-moment-${cle}`, "1");
            } catch {}
            setFerme(true);
          }}
        >
          <Ic n="x" className="" />
        </button>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imgVoyage(image)} alt="" width={900} height={500} loading="lazy" />
    </section>
  );
}
