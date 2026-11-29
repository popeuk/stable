"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { esc } from "@/components/bs/ui";
import { Check, Ic, eur, sg } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { useParcours } from "@/components/bs/parcours-base";
import type { DayItem } from "@/lib/domain/seances";
import { ligneDe, retirer } from "@/components/bs/retirer";
import { localToday } from "@/lib/utils/local-date";
import { dernierMoyen, enMoyen } from "@/lib/domain/paiement";
import { placesPayeesSurPlace } from "@/lib/domain/prix-client";
import { FACTURATION } from "@/lib/fonctions";
import type { PaymentMethod } from "@/lib/domain/types";
import { vibrer } from "@/lib/utils/vibrer";
import { heure } from "@/lib/utils/heure";
import "@/app/carnet/client.css";

/** « Payé sur place » : la feuille se charge quand on la touche. */
const PayeSurPlaceSheet = dynamic(() => import("@/components/bs/moyen-paiement").then((m) => m.PayeSurPlaceSheet), { ssr: false });

/** Le pictogramme d'un élément de la journée (créneaux, semaine sur ordinateur). */
export function iconOf(it: DayItem): string {
  if (it.type === "seance") return (it.seance?.participants.length ?? 0) > 1 || it.seance?.format === "collectif" ? "user" : "horse";
  if (it.type === "task") return it.task?.kind === "rdv" ? "clock" : it.task?.cost ? "flag" : "list";
  const k = it.care?.[0].kind;
  if (k === "ferrure") return "shoe";
  if (k === "vaccin" || k === "vermifuge" || k === "veto" || k === "dentiste" || k === "osteo" || k === "soin") return "syringe";
  if (k === "concours") return "flag";
  if (k === "document") return "doc";
  if (k === "prestation") return "hay";
  return "horse";
}

/** La classe de l'argent : vert ce qui rentre, rose ce qui sort. Seulement pour de l'argent réel. */
export const moneyCls = (n?: number) => (!n ? "" : n > 0 ? "in" : "out");

/**
 * La classe d'une ligne de la journée : elle ne prend sa couleur qu'une fois
 * qu'elle a compté (séance ou soin passé) ou qu'elle est faite (tâche cochée).
 * Avant, c'est du prévu : à l'encre, le signe suffit.
 */
export const moneyClsIt = (it: DayItem) => (aCompte(it) || (it.type === "task" && it.done) ? moneyCls(it.money) : "");

/**
 * Cocher une tâche faite, avec « Annuler » pendant 6 secondes. Les séances
 * et les soins ne se cochent plus : passés, ils comptent tout seuls
 * (lib/domain/compte-auto.ts) et se retirent d'un × s'ils n'ont pas eu lieu.
 */
export function useCheck() {
  const say = useUiStore((s) => s.say);
  const { pass, parcours } = useParcours();
  return useCallback(
    (it: DayItem) => {
      if (it.done || !it.task) return;
      const st = useDataStore.getState();
      const snap = { tasks: st.tasks };
      const undo = () => useDataStore.setState(snap);
      const done = st.taskLists?.find((l) => l.isDone)?.id;
      if (done) st.moveTask(it.task.id, done);
      say(`Tâche faite : <strong>${esc(it.title)}</strong>.`, undo);
      // Le parcours : trois choses faites aujourd'hui passent la barre « ta première journée ».
      const after = useDataStore.getState();
      const today = localToday();
      const n =
        (after.seances ?? []).filter((x) => x.status === "done" && x.date === today).length +
        (after.careEvents ?? []).filter((e) => !e.pending && e.date === today).length;
      if (n >= 3 && parcours.factures) setTimeout(() => pass("journee"), 1200);
    },
    [say, pass, parcours.factures],
  );
}

/** Ce qui a compté : une séance validée, un soin passé (il compte tout seul). */
export const aCompte = (it: DayItem) => (it.type === "seance" ? it.done : it.type !== "task" && (it.done || it.late));

/** Une séance passée qui attend d'être validée (lib/domain/compte-auto). */
export const aValiderIt = (it: DayItem) => it.type === "seance" && !it.done && it.late;

/**
 * Une ligne de la journée, dans le carnet : l'heure, ce qui se passe, ce que
 * ça rapporte ou coûte. Une tâche garde sa coche. Une séance ou un soin
 * passé dit « a compté », avec × pour le retirer s'il n'a pas eu lieu (un
 * cours à plusieurs ouvre « qui était là ? »). À placer dans un `.rows`.
 */
export function DayBlock({ it, showTime = true }: { it: DayItem; showTime?: boolean }) {
  const check = useCheck();
  const openSeance = useUiStore((s) => s.openSeance);
  const open = () => {
    if (it.seance) openSeance(it.seance.id);
  };
  const compte = aCompte(it);
  const attend = aValiderIt(it);
  const say = useUiStore((s) => s.say);
  const valider = () => {
    if (!it.seance) return;
    // Un cours à plusieurs : on dit qui était là dans la feuille de la séance.
    if ((it.seance.participants.length ?? 0) > 1) return open();
    const st = useDataStore.getState();
    const snap = { seances: st.seances, revenues: st.revenues };
    st.validateSeance(it.seance.id, {});
    vibrer();
    say(`Validée : <strong>${esc(it.title)}</strong>${it.money ? `, ${sg(it.money)}` : ""}.`, () => useDataStore.setState(snap));
  };
  const sub = it.sub || (it.type === "task" ? (it.task?.kind === "rdv" ? "rendez-vous" : "tâche d’équipe") : "");
  const body = (
    <>
      <b>
        {it.task?.kind === "rdv" && (
          <span style={{ display: "inline-flex", verticalAlign: "-3px", marginRight: 4 }}>
            <Ic n="clock" className="cn-ic sm" />
          </span>
        )}
        {it.title}
      </b>
      {(compte || attend || sub) && (
        <small>
          {compte && (
            <span className="cp-ok">
              <Ic n="ck" className="" />fait
            </span>
          )}
          {attend && <span className="cp-attend">à valider</span>}
          {(compte || attend) && sub ? " · " : ""}
          {sub}
        </small>
      )}
    </>
  );
  return (
    <>
      <div className={`row jr-row${it.done && it.task ? " done" : ""}${showTime ? "" : " jr-notime"}`}>
        <time>{showTime ? heure(it.start) : ""}</time>
        {it.seance ? (
          <button type="button" className="jr-open" onClick={open} title="Ouvrir la séance">
            {body}
          </button>
        ) : (
          <span>{body}</span>
        )}
        <span className={`amt ${moneyClsIt(it)}`}>{it.money ? sg(it.money) : ""}</span>
        {it.task ? (
          <Check on={it.done} onClick={() => !it.done && check(it)} label={it.done ? `${it.title} : fait` : `C’est fait : ${it.title}`} />
        ) : attend ? (
          <button type="button" className="cp-valider" onClick={valider} aria-label={`Valider : ${it.title}`}>
            Valider
          </button>
        ) : compte ? (
          <button type="button" className="cp-rm" onClick={() => retirer(ligneDe(it))} aria-label={`Pas eu lieu ? Retirer : ${it.title}`}>
            <Ic n="x" className="" />
          </button>
        ) : (
          <span />
        )}
      </div>
      {FACTURATION && it.seance && <PayeSurPlace seance={it.seance} />}
    </>
  );
}

const hhmmNow = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const prenom = (n: string) => n.trim().split(/\s+/)[0] || n;

/**
 * Payé sur place : sous une séance passée, une ligne par cavalier qui paie à
 * la séance (réglé sur sa fiche client), à son prix (prixDe), avec « Payé sur place » d’un
 * toucher. Le paiement est lié à la séance : sur sa fiche, la ligne dit
 * « payé sur place ». Styles : app/carnet/client.css.
 */
export function PayeSurPlace({ seance: s }: { seance: NonNullable<DayItem["seance"]> }) {
  const people = useDataStore((st) => st.people);
  const paid = useDataStore(useShallow((st) => (st.payments ?? []).filter((p) => p.seanceId === s.id).map((p) => p.payer)));
  const say = useUiStore((st) => st.say);
  const [qui1, setQui1] = useState<{ name: string; prix: number } | null>(null);
  const today = localToday();
  const passee = s.status !== "cancelled" && (s.date < today || (s.date === today && s.end <= hhmmNow()));
  if (!passee) return null;
  // Chaque place à son prix (prixDe) : hors forfait, une ligne à 0 € est masquée, pas le bloc.
  const qui = placesPayeesSurPlace(s, people ?? []);
  if (!qui.length) return null;
  const payer = (name: string, prix: number, method: PaymentMethod, chequeNumber: string) => {
    setQui1(null);
    const id = useDataStore.getState().addPayment(name, s.date.slice(0, 7), prix, s.id, { method, chequeNumber });
    vibrer();
    say(`${esc(prenom(name))} t’a payé <strong>${eur(prix)}</strong> ${enMoyen(method)}.`, () => useDataStore.getState().removePayment(id));
  };
  return (
    <>
      {qui.map(({ personne: p, prix }) => (
        <div key={p.id} className="cl-who">
          <span>{prenom(p.name)}</span>
          <span className="in">{sg(prix)}</span>
          {paid.includes(p.name) ? (
            <span className="cl-paid">
              <Ic n="ck" className="" />
              payé sur place
            </span>
          ) : (
            <button type="button" className="btn line" onClick={() => setQui1({ name: p.name, prix })}>
              Payé sur place
            </button>
          )}
        </div>
      ))}
      {qui1 && (
        <PayeSurPlaceSheet
          titre={`${prenom(qui1.name)} a payé ${eur(qui1.prix)} sur place`}
          defaut={dernierMoyen(useDataStore.getState().payments, qui1.name)}
          onClose={() => setQui1(null)}
          onOk={(m, chq) => payer(qui1.name, qui1.prix, m, chq)}
        />
      )}
    </>
  );
}
