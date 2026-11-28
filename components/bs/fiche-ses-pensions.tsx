"use client";

import Link from "next/link";
import { useState } from "react";
import { FeuilleBas } from "@/components/bs/feuille-bas";
import { esc } from "@/components/bs/ui";
import { Ic, Seg, eurc } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { chevauxDe } from "@/lib/domain/liens";
import { payeurDe } from "@/lib/domain/pensions-contrats";
import { recettesFacturees } from "@/lib/domain/factures-base";
import { cleClient } from "@/lib/domain/billing";
import { prenomDe } from "@/lib/domain/clients";
import { localToday } from "@/lib/utils/local-date";
import { lireMontant, saisieMontant } from "@/lib/utils/montant";
import type { Horse, PensionContrat } from "@/lib/domain/types";
import "@/app/carnet/client.css";
import "@/app/carnet/proprio.css";

/**
 * « Ses pensions » sur la fiche d'un client (repris de l'app du Clos) : les
 * pensions qu'il paie, en cours d'abord, avec leur prix par mois et leur TVA.
 * « Ajouter une pension » ouvre la feuille du bas (une date passée rattrape
 * les mois passés) ; « Arrêter » demande la date de fin, le dernier mois est
 * compté au prorata ; une pension finie se supprime tant qu'aucune de ses
 * recettes n'est facturée. Une TVA non dite reste non dite (« ? »).
 */

const FORMULES = ["Pension écurie active", "Pension travail", "Retraite", "Demi-pension"];
const TVAS: [string, string][] = [
  ["20", "20 %"],
  ["10", "10 %"],
  ["5.5", "5,5 %"],
  ["0", "0 %"],
  ["?", "?"],
];

const jour = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const tvaDite = (v: number | null | undefined) => (v == null ? "TVA à renseigner" : `TVA ${String(v).replace(".", ",")} %`);
/** Il y a 24 mois : le rattrapage ne remonte pas plus loin. */
const plusTot = (today: string) => {
  const y = Number(today.slice(0, 4)) - 2;
  return `${y}${today.slice(4, 8)}01`;
};

export function SesPensions({ nom, pid }: { nom: string; /** L'id du client, créé au premier geste s'il n'existe que par son nom. */ pid: () => string }) {
  const horses = useDataStore((s) => s.horses);
  const people = useDataStore((s) => s.people);
  const horseLinks = useDataStore((s) => s.horseLinks);
  const pensions = useDataStore((s) => s.pensions);
  const revenues = useDataStore((s) => s.revenues);
  const invoices = useDataStore((s) => s.invoices);
  const say = useUiStore((s) => s.say);
  const [ajout, setAjout] = useState(false);
  const [arret, setArret] = useState<PensionContrat | null>(null);
  const [aSuppr, setASuppr] = useState<string | null>(null);
  const today = localToday();
  const qui = prenomDe(nom);
  const person = (people ?? []).find((p) => p.name === nom);
  const data = { horses, people, horseLinks };

  const presents = horses.filter((h) => !h.isArchived);
  // Ses chevaux : reliés à sa fiche, ou notés à son nom s'il n'a pas encore de fiche.
  const siens = new Set(person ? chevauxDe(data, person.id).map((l) => l.horseId) : presents.filter((h) => cleClient(h.ownerName ?? "") === cleClient(nom)).map((h) => h.id));
  const parNom = (a: Horse, b: Horse) => a.name.localeCompare(b.name, "fr");
  const choix = [...presents.filter((h) => siens.has(h.id)).sort(parNom), ...presents.filter((h) => !siens.has(h.id)).sort(parNom)];

  // Les siennes, et celles de ses chevaux dont le payeur n'existe plus (ou n'a jamais été dit).
  const sansPayeur = (p: PensionContrat) => !p.personId || !(people ?? []).some((x) => x.id === p.personId);
  // Comme au Clos : une pension qui a une date de fin est finie (grisée), même si ce jour n'est pas encore passé.
  const enCours = (p: PensionContrat) => !p.endDate;
  const liste = (pensions ?? [])
    .filter((p) => (person && p.personId === person.id) || (sansPayeur(p) && siens.has(p.horseId)))
    .sort((a, b) => Number(enCours(b)) - Number(enCours(a)) || b.startDate.localeCompare(a.startDate));
  const pris = recettesFacturees(invoices);
  const facturee = (p: PensionContrat) => revenues.some((r) => r.pensionId === p.id && pris.has(r.id));

  const cheval = (p: PensionContrat) => horses.find((h) => h.id === p.horseId)?.name ?? "cheval retiré";
  const titre = (p: PensionContrat) => `${p.label || "Pension"} · ${cheval(p)}`;

  const ajouter = (p: Omit<PensionContrat, "id" | "personId">) => {
    const id = useDataStore.getState().addPensionContrat({ ...p, personId: pid() }, today);
    setAjout(false);
    const t = `${p.label || "Pension"} · ${horses.find((h) => h.id === p.horseId)?.name ?? ""}`;
    say(`<strong>${esc(t)}</strong> : ${esc(eurc(p.amount))} par mois, depuis le ${esc(jour(p.startDate))}.`, () => useDataStore.getState().retirerPensionContrat(id, localToday()));
  };
  const arreter = (p: PensionContrat, fin: string) => {
    useDataStore.getState().arreterPensionContrat(p.id, fin, today);
    setArret(null);
    say(`<strong>${esc(titre(p))}</strong> s’arrête le ${esc(jour(fin))}.`, () => useDataStore.getState().updatePensionContrat(p.id, { endDate: p.endDate ?? null }, localToday()));
  };
  const supprimer = (p: PensionContrat) => {
    useDataStore.getState().retirerPensionContrat(p.id, today);
    setASuppr(null);
    say(`<strong>${esc(titre(p))}</strong> est supprimée.`);
  };

  return (
    <div className="cl-blk spn-blk">
      <h3>Ses pensions</h3>
      {liste.map((p) => {
        const finie = !enCours(p);
        const payeur = sansPayeur(p) ? (payeurDe({ ...p, personId: undefined }, data) ? " · payée par le propriétaire du cheval" : " · sans payeur") : "";
        return (
          <div key={p.id} className={`spn-li${finie ? " finie" : ""}`}>
            <div className="spn-ln">
              <div className="spn-t">
                <b>{titre(p)}</b>
                <small>
                  {p.endDate ? `du ${jour(p.startDate)} au ${jour(p.endDate)}` : `depuis le ${jour(p.startDate)}`} · {tvaDite(p.vatRate)}
                  {payeur}
                </small>
              </div>
              <span className="spn-prix">
                {eurc(p.amount)}
                <small>/mois</small>
              </span>
              {!finie ? (
                <button type="button" className="btn line spn-stop" onClick={() => (setASuppr(null), setArret(p))}>
                  Arrêter
                </button>
              ) : !facturee(p) ? (
                <button type="button" className="cl-rm" onClick={() => setASuppr(p.id)} aria-label="Supprimer cette pension">
                  <Ic n="x" className="" />
                </button>
              ) : (
                <span />
              )}
            </div>
            {aSuppr === p.id && (
              <div className="pp-conf" role="alert">
                <p>Supprimer cette pension ? Ses recettes non facturées seront retirées.</p>
                <div className="pp-cacts">
                  <button type="button" className="btn" onClick={() => supprimer(p)}>
                    Supprimer
                  </button>
                  <button type="button" className="btn line" onClick={() => setASuppr(null)}>
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {choix.length > 0 ? (
        <button type="button" className="btn line full sc-add" onClick={() => (setASuppr(null), setAjout(true))}>
          <Ic n="plus" className="" />
          Ajouter une pension
        </button>
      ) : (
        <p className="cl-auto">
          Ajoute d’abord ses chevaux dans <Link href="/chevaux?vue=chevaux">Mon écurie, Chevaux</Link>.
        </p>
      )}
      {ajout && <Ajouter qui={qui} choix={choix} pensions={pensions ?? []} today={today} onClose={() => setAjout(false)} onOk={ajouter} />}
      {arret && <Arreter p={arret} titre={titre(arret)} today={today} onClose={() => setArret(null)} onOk={(fin) => arreter(arret, fin)} />}
    </div>
  );
}

function Ajouter({
  qui,
  choix,
  pensions,
  today,
  onClose,
  onOk,
}: {
  qui: string;
  choix: Horse[];
  pensions: PensionContrat[];
  today: string;
  onClose: () => void;
  onOk: (p: Omit<PensionContrat, "id" | "personId">) => void;
}) {
  const [hid, setHid] = useState(choix[0]?.id ?? "");
  const [label, setLabel] = useState("");
  const [prix, setPrix] = useState("");
  const [debut, setDebut] = useState(today);
  const [tva, setTva] = useState("?");
  const h = choix.find((x) => x.id === hid) ?? choix[0];
  const montant = lireMontant(prix);
  const ok = !!h && montant != null && montant > 0 && !!debut;
  // L'ancien prix de pension de sa fiche ne se poste plus dès qu'une pension saisie existe pour lui.
  const ancien = h?.pension && h.pension > 0 && !pensions.some((p) => p.horseId === h.id) ? h.pension : 0;

  return (
    <FeuilleBas titre={`Ajouter une pension à ${qui}`} onClose={onClose}>
      <div className="pad sc-form">
        <label className="field">
          <span>Cheval</span>
          <select className="input" value={h?.id ?? ""} onChange={(e) => setHid(e.target.value)}>
            {choix.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        {ancien > 0 && (
          <p className="cl-hint spn-ancien">
            Sa fiche indique déjà {eurc(ancien)} de pension : ce mois-ci et les suivants, seule celle-ci sera comptée. Les mois déjà notés restent tels quels.
          </p>
        )}
        <label className="field">
          <span>Formule</span>
          <input className="input" list="spn-formules" autoComplete="off" value={label} placeholder="Pension écurie active" onChange={(e) => setLabel(e.target.value)} />
          <datalist id="spn-formules">
            {FORMULES.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Prix par mois (TTC)</span>
          <span className="input spn-amt">
            <input type="text" inputMode="decimal" autoComplete="off" value={prix} placeholder="0" onChange={(e) => setPrix(saisieMontant(e.target.value))} />
            <span className="u">€</span>
          </span>
        </label>
        <label className="field">
          <span>Depuis le</span>
          <input className="input" type="date" value={debut} min={plusTot(today)} onChange={(e) => setDebut(e.target.value)} />
        </label>
        {debut && debut < today.slice(0, 7) + "-01" && <p className="cl-hint">Les mois passés depuis cette date sont comptés aussi, le premier au prorata.</p>}
        <div className="field">
          <span>TVA comprise</span>
          <Seg<string> label="TVA comprise" value={tva} onChange={setTva} options={TVAS} />
        </div>
        <div className="cl-acts">
          <button type="button" className="btn line" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ok}
            onClick={() =>
              ok &&
              onOk({
                horseId: h.id,
                ...(label.trim() ? { label: label.trim() } : {}),
                amount: montant,
                ...(tva !== "?" ? { vatRate: Number(tva) } : {}),
                startDate: debut,
                endDate: null,
              })
            }
          >
            Ajouter la pension
          </button>
        </div>
      </div>
    </FeuilleBas>
  );
}

function Arreter({ p, titre, today, onClose, onOk }: { p: PensionContrat; titre: string; today: string; onClose: () => void; onOk: (fin: string) => void }) {
  const [fin, setFin] = useState(p.startDate > today ? p.startDate : today);
  const ok = !!fin && fin >= p.startDate;
  return (
    <FeuilleBas titre="Arrêter cette pension" onClose={onClose}>
      <div className="pad sc-form">
        <p className="spn-quoi">
          <b>{titre}</b>
        </p>
        <label className="field">
          <span>Dernier jour</span>
          <input className="input" type="date" value={fin} min={p.startDate} onChange={(e) => setFin(e.target.value)} />
        </label>
        <p className="cl-hint">Le dernier mois est compté jusqu’à ce jour.</p>
        <div className="cl-acts">
          <button type="button" className="btn line" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="btn" disabled={!ok} onClick={() => ok && onOk(fin)}>
            Arrêter
          </button>
        </div>
      </div>
    </FeuilleBas>
  );
}
