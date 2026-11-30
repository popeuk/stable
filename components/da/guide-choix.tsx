"use client";

import { Ic } from "@/components/carnet/ui";
import { imgVoyage } from "@/components/da/voyage";
import { useMaFiche } from "@/lib/account/ma-fiche";
import { PAS, type But } from "@/lib/guide";
import { BUTS, TEXTES_PAS } from "@/lib/guide-textes";

/** Les trois raisons d'être là, et le premier pas de chacune. À la fin de la visite, et sur l'Accueil. */
export function Choix({ choisir }: { choisir: (b: But) => void }) {
  const fiche = useMaFiche((s) => !!s.fiche);
  const premier = (b: But) => PAS[b].find((id) => !(id === "fiche" && fiche))!;
  return (
    <>
      {BUTS.map((b) => (
        <button type="button" key={b.k} className="gd-but" onClick={() => choisir(b.k)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imgVoyage(b.image)} alt="" />
          <span>
            <b>{b.titre}</b>
            <small>{TEXTES_PAS[premier(b.k)].titre}</small>
          </span>
          <Ic n="arrow" className="" />
        </button>
      ))}
    </>
  );
}
