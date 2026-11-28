"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { DayBlock, moneyCls } from "@/components/bs/day-block";
import { ligneDe, retirer } from "@/components/bs/retirer";
import { Ic, Ill, eurc, sg } from "@/components/carnet/ui";
import { aCompteLe, demandePresence, estCollectif } from "@/lib/domain/compte-auto";
import { addDays } from "@/lib/domain/care";
import { scopedKey } from "@/lib/account/session";
import type { DayItem } from "@/lib/domain/seances";
import { localToday } from "@/lib/utils/local-date";
import { heure } from "@/lib/utils/heure";
import { useFinDuMois, useMaintenant } from "@/components/bs/fin-du-mois";

/**
 * Tout compte, tu retires : les morceaux d'écran partagés par l'accueil, la
 * tournée du matin et « Ce qui a compté ». Une ligne passée montre qu'elle a
 * compté, avec × pour la retirer si elle n'a pas eu lieu (ou « Qui était
 * là ? » pour un cours à plusieurs). Styles : app/carnet/accueil2.css (cp-).
 */

const pl = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// La barre d'onglets n'a besoin que de la fin du mois : elle vit à part (fin-du-mois.ts) pour que l'Accueil ne charge pas tout ce fichier.
export { useFinDuMois, useMaintenant };

/**
 * Les premiers jours d'usage (trois jours depuis la première ouverture sur
 * cet appareil) : le temps d'apprendre « Pas eu lieu ? Retire la ligne. ».
 * Après, l'indice se tait.
 */
export function useDebutant(jours = 3) {
  const [debut, setDebut] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDebut(premiersJours(jours));
  }, [jours]);
  return debut;
}

/**
 * Sommes-nous dans les `jours` premiers jours d'usage sur cet appareil ? Le
 * premier jour est noté à la première lecture. Sans stockage possible, on
 * fait comme si c'était le premier jour.
 */
export function premiersJours(jours: number): boolean {
  const today = localToday();
  let premier = today;
  try {
    const k = scopedKey("be-stable-premier-jour");
    premier = localStorage.getItem(k) ?? today;
    if (premier === today) localStorage.setItem(k, today);
  } catch {}
  return addDays(premier, jours) > today;
}

/** « Hier : +100 € ont compté » : la ligne de l'accueil qui ouvre la tournée du matin. Rien hier : rien. */
export function LigneHier() {
  const data = useDataStore();
  const { today, time } = useMaintenant();
  const openTournee = useUiStore((s) => s.openTournee);
  const veille = useMemo(() => aCompteLe(data, addDays(today, -1), today, time), [data, today, time]);
  if (!veille.length) return null;
  const total = veille.reduce((t, it) => t + (it.money ?? 0), 0);
  const n = veille.length;
  return (
    <button type="button" className="cp-hier rise" style={{ animationDelay: "0.08s" }} onClick={openTournee}>
      <span>
        <b>Hier :</b> {Math.round(total) !== 0 ? <><span className={moneyCls(total)}>{sg(total)}</span> de fait</> : `${pl(n, "chose")} ${n > 1 ? "faites" : "faite"}`}
      </span>
      <span className="cp-revoir">
        Revoir
        <Ic n="chev" className="chev" />
      </span>
    </button>
  );
}

/** « Fin du mois : 4 clients à faire payer », vers la liste des clients. */
export function BandeauFinDuMois({ className = "" }: { className?: string }) {
  const fin = useFinDuMois();
  if (!fin || !fin.count) return null;
  const jour = Number(fin.today.slice(8));
  const dernier = new Date(fin.period.year, fin.period.month, 0).getDate();
  const reste = dernier - jour;
  const quand = fin.enCours ? `${cap(fin.mois)} se termine ${reste === 0 ? "aujourd’hui" : reste === 1 ? "demain" : `dans ${reste} jours`}.` : `${cap(fin.mois)} est fini.`;
  return (
    <Link href="/chevaux?vue=clients" className={`cp-ban rise ${className}`}>
      <Ill n="gerant-buste" alt="" />
      <span>
        <b>
          Fin du mois : {pl(fin.count, "client")} te {fin.count > 1 ? "doivent" : "doit"} {eurc(fin.total)}
        </b>
        <small>{quand} Envoie à chacun ce qu’il te doit, puis touche « Il a payé ».</small>
      </span>
      <Ic n="chev" className="chev" />
    </Link>
  );
}

/**
 * Une ligne qui a compté : l'heure, ce que c'était, le montant signé, et ×
 * (« Pas eu lieu ? ») ou « Qui était là ? » pour un cours à plusieurs ou une
 * séance sans montant.
 */
export function LigneComptee({ it, time }: { it: DayItem; time?: string }) {
  const openSeance = useUiStore((s) => s.openSeance);
  const collectif = estCollectif(it);
  const presence = demandePresence(it);
  const open = () => it.seance && openSeance(it.seance.id, collectif ? "presence" : "fiche");
  return (
    <div className="row cp-row">
      {time ?? it.start ? <time>{heure(time ?? it.start)}</time> : <span aria-hidden="true" />}
      <span>
        <b>{it.title}</b>
        <small>
          <span className="cp-ok">
            <Ic n="ck" className="" />fait
          </span>
          {it.sub ? ` · ${it.sub}` : ""}
        </small>
      </span>
      <span className={`amt ${moneyCls(it.money)}`}>{it.money ? sg(it.money) : ""}</span>
      <span className="cp-act">
        {presence && (
          <button type="button" className="cp-who" onClick={open}>
            Qui était là ?
          </button>
        )}
        {!collectif && (
          <button type="button" className="cp-rm" onClick={() => retirer(ligneDe(it))} aria-label={`Pas eu lieu ? Retirer : ${it.title}`}>
            <Ic n="x" className="" />
          </button>
        )}
      </span>
    </div>
  );
}

/** Une ligne à venir : on la regarde, un toucher ouvre la séance. Les tâches gardent leur coche. */
export function LigneAVenir({ it }: { it: DayItem }) {
  const openSeance = useUiStore((s) => s.openSeance);
  if (it.type === "task") return <DayBlock it={it} />;
  const body = (
    <>
      <b>{it.title}</b>
      {it.sub && <small>{it.sub}</small>}
    </>
  );
  return (
    <div className="row cp-row cp-next">
      {it.start ? <time>{heure(it.start)}</time> : <span aria-hidden="true" />}
      {it.seance ? (
        <button type="button" className="jr-open" onClick={() => openSeance(it.seance!.id)}>
          {body}
        </button>
      ) : (
        <span>{body}</span>
      )}
      <span className="amt">{it.money ? sg(it.money) : ""}</span>
    </div>
  );
}

/** Une ligne de la journée : comptée (passée) ou à venir. */
export function LigneJour({ it }: { it: DayItem }) {
  return it.type !== "task" && it.done ? <LigneComptee it={it} /> : <LigneAVenir it={it} />;
}
