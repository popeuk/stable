"use client";

import { useMemo } from "react";
import { coatFilter } from "@/components/carnet/ui";
import { imgVoyage } from "@/components/da/voyage";
import { PIED, VUE, placesAuPre } from "@/lib/voyage";
import { useDataStore } from "@/stores/data-store";

/** Le paysage du chemin, arrêté sur un lieu (0 la maison, 1 la carrière, 2 le pré), avec les chevaux de l'écurie au pré. */
export function ProgrammeScene({ lieu }: { lieu: 0 | 1 | 2 }) {
  const tous = useDataStore((s) => s.horses);
  const pre = useMemo(() => placesAuPre(tous.filter((h) => !h.isArchived)), [tous]);
  return (
    <div className="pg-scene" aria-hidden="true">
      <div className="pg-pays" style={{ left: `${VUE[lieu] * 100}%`, transform: `translateX(-${VUE[lieu] * 100}%)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="fd" src={imgVoyage("pays")} alt="" width={2400} height={600} />
        {pre.map((c, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={c.id} className="ch" src={imgVoyage(c.pose)} alt="" style={{ left: `${c.x * 100}%`, bottom: `${(1 - c.y) * 100}%`, height: `${c.h * 100}%`, transform: `translateX(-50%) scaleX(${c.sens})`, filter: coatFilter(c.cheval), animationDelay: `${0.2 + i * 0.08}s` }} />
        ))}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="el" src={imgVoyage("marche")} alt="" style={{ left: `${PIED[lieu][0] * 100}%`, bottom: `${(1 - PIED[lieu][1]) * 100}%` }} />
      </div>
      <svg viewBox="0 0 390 30" preserveAspectRatio="none">
        <path d="M0 14C60 2 120 4 190 14S330 26 390 8V30H0Z" />
      </svg>
    </div>
  );
}
