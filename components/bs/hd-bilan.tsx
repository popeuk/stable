"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CountUp, eur } from "@/components/carnet/ui";
import { resteOuManque } from "@/lib/domain/lecture";
import { useDataStore } from "@/stores/data-store";
import { estEstimation } from "@/lib/domain/estimation";
import { monthBreakdown } from "@/lib/domain/ticket";
import { currentPeriod } from "@/lib/utils/period";
import { BILAN, under } from "@/components/bs/nav";

/**
 * « Mon bilan » et le chiffre du mois, en haut à droite (sorti de shell.tsx le
 * 28 novembre 2026). Il ne se montre qu'avec Mon argent ouvert : le calcul du
 * mois (ticket.ts) ne se charge qu'à ce moment-là, pas sur l'Accueil gratuit.
 */
export function HdBilan({ path }: { path: string }) {
  const net = useNet();
  const estime = useEstime();
  const ready = useDataStore((s) => s.hydrated);
  const tone = estime ? "" : Math.round(net) > 0 ? "in" : Math.round(net) < 0 ? "out" : "";
  const gain = useGain(net, ready);
  return (
    <Link href="/argent" className="hd2-bilan" aria-current={under(path, BILAN) ? "page" : undefined} aria-label={`Mon bilan : ${resteOuManque(net)} ${eur(Math.abs(net))}`}>
      <span>Mon bilan</span>
      <b className={`num ${tone}`}>{ready ? <CountUp value={Math.round(net)} ms={700} /> : "…"}</b>
      {gain > 0 && (
        <span className="chip-fly hd2-fly" aria-hidden="true">
          {`+${gain} €`}
        </span>
      )}
    </Link>
  );
}

/** Ce qui vient de rentrer, pour le « +X € » qui s'envole ; le chargement des données n'est pas un gain. */
function useGain(net: number, ready: boolean) {
  const avant = useRef(net);
  const pret = useRef(ready);
  const [gain, setGain] = useState(0);
  useEffect(() => {
    const d = Math.round(net - avant.current);
    avant.current = net;
    const etaitPret = pret.current;
    pret.current = ready;
    if (!ready || !etaitPret || d <= 0) return;
    setGain(d);
    const t = setTimeout(() => setGain(0), 1400);
    return () => clearTimeout(t);
  }, [net, ready]);
  return gain;
}

/** Le chiffre net du mois, pour « Voir mon bilan ». */
function useNet() {
  const data = useDataStore();
  return useMemo(() => monthBreakdown(data, currentPeriod()).net, [data]);
}
/** Le chiffre du mois n'est qu'une estimation (écurie neuve) : à l'encre. */
function useEstime() {
  const data = useDataStore();
  return useMemo(() => estEstimation(data, currentPeriod()), [data]);
}
