"use client";

import Link from "next/link";
import { useState } from "react";
import { FeuilleBas } from "@/components/bs/feuille-bas";
import { esc } from "@/components/bs/ui";
import { Ic, Seg, eurc } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { chevauxDe } from "@/lib/domain/liens";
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
/** « depuis le 12 sept. », ou « dès le 15 déc. » pour une pension qui commence plus tard. */
const depuis = (d: string, today: string) => `${d > today ? "dès" : "depuis"} le ${jour(d)}`;
const tvaDite = (v: number | null | undefined) => (v == null ? "TVA à renseigner" : `TVA ${String(v).replace(".", ",")} %`);
/** Le premier jour du mois d'il y a 23 mois : le rattrapage compte 24 mois, celui-ci compris. */
const plusTot = (today: string) => {
  const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - 23, 1));
  return d.toISOString().slice(0, 10);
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
  const person = (people ?? []).find((p) => cleClient(p.name) === cleClient(nom));
  const data = { horses, people, horseLinks };

  const presents = horses.filter((h) => !h.isArchived);
  // Ses chevaux : reliés à sa fiche, ou notés à son nom s'il n'a pas encore de fiche.
  const siens = new Set(person ? chevauxDe(data, person.id).map((l) => l.horseId) : presents.filter((h) => cleClient(h.ownerName ?? "") === cleClient(nom)).map((h) => h.id));
  const parNom = (a: Horse, b: Horse) => a.name.localeCompare(b.name, "fr");
  const choix = [...presents.filter((h) => siens.has(h.id)).sort(parNom), ...presents.filter((h) => !siens.has(h.id)).sort(parNom)];

  // Les siennes, et celles des chevaux dont il est propriétaire (ownerName) quand le payeur n'existe plus ou n'a jamais été dit : il les paie.
  const sansPayeur = (p: PensionContrat) => !p.personId || !(people ?? []).some((x) => x.id === p.personId);
  const proprio = (hid: string) => cleClient(horses.find((h) => h.id === hid)?.ownerName ?? "") === cleClient(nom);
  // Le jour de fin compte encore : finie (grisée) seulement le lendemain.
  const enCours = (p: PensionContrat) => !p.endDate || p.endDate >= today;
  const liste = (pensions ?? [])
    .filter((p) => (person && p.personId === person.id) || (sansPayeur(p) && proprio(p.horseId)))
    .sort((a, b) => Number(enCours(b)) - Number(enCours(a)) || b.startDate.localeCompare(a.startDate));
  const pris = recettesFacturees(invoices);
  const facturee = (p: PensionContrat) => revenues.some((r) => r.pensionId === p.id && pris.has(r.id));

  const cheval = (p: PensionContrat) => horses.find((h) => h.id === p.horseId)?.name ?? "cheval retiré";
  const titre = (p: PensionContrat) => `${p.label || "Pension"} · ${cheval(p)}`;

  const ajouter = (p: Omit<PensionContrat, "id" | "personId">) => {
    const id = useDataStore.getState().addPensionContrat({ ...p, personId: pid() }, today);
    setAjout(false);
    const t = `${p.label || "Pension"} · ${horses.find((h) => h.id === p.horseId)?.name ?? ""}`;
    say(`<strong>${esc(t)}</strong> : ${esc(eurc(p.amount))} par mois, ${esc(depuis(p.startDate, today))}.`, () => useDataStore.getState().retirerPensionContrat(id, localToday()));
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
        const payeur = sansPayeur(p) ? " · payée par le propriétaire du cheval" : "";
        return (
          <div key={p.id} className={`spn-li${finie ? " finie" : ""}`}>
            <div className="spn-ln">
              <div className="spn-t">
                <b>{titre(p)}</b>
                <small>
                  {!p.endDate ? depuis(p.startDate, today) : finie ? `du ${jour(p.startDate)} au ${jour(p.endDate)}` : `${depuis(p.startDate, today)} · jusqu’au ${jour(p.endDate)}`} · {tvaDite(p.vatRate)}
                  {payeur}
                </small>
              </div>
              <span className="spn-prix">
                {eurc(p.amount)}
                <small>/mois</small>
              </span>
              {!finie ? (
                <button type="button" className="btn line spn-stop" aria-label={`Arrêter ${titre(p)}`} onClick={() => (setASuppr(null), setArret(p))}>
                  Arrêter
                </button>
              ) : !facturee(p) ? (
                <button type="button" className="cl-rm" onClick={() => setASuppr(p.id)} aria-label={`Supprimer ${titre(p)}`}>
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
      {ajout && <Ajouter qui={qui} pid={person?.id} choix={choix} pensions={pensions ?? []} today={today} onClose={() => setAjout(false)} onOk={ajouter} />}
      {arret && <Arreter p={arret} titre={titre(arret)} today={today} onClose={() => setArret(null)} onOk={(fin) => arreter(arret, fin)} />}
    </div>
  );
}

function Ajouter({
  qui,
  pid,
  choix,
  pensions,
  today,
  onClose,
  onOk,
}: {
  qui: string;
  /** Sa fiche, s'il en a une : pour prévenir d'une seconde pension en cours sur le même cheval. */
  pid?: string;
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
  const min = plusTot(today);
  const ok = !!h && montant != null && montant > 0 && !!debut && debut >= min;
  // L'ancien prix de sa fiche est déjà posté pour les mois notés (le mois en cours compris) : la pension saisie ne s'y ajoute pas
  // (ensurePensionsContrats) et l'ancien prix ne se poste plus ensuite (ensurePensions).
  const ancien = h?.pension && h.pension > 0 && !pensions.some((p) => p.horseId === h.id) ? h.pension : 0;
  const deja = !!h && !!pid && pensions.some((p) => p.horseId === h.id && p.personId === pid && (!p.endDate || p.endDate >= today));

  return (
    <FeuilleBas titre={`Ajouter une pension à ${qui}`} onClose={onClose} premier="select">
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
        {deja && (
          <p className="cl-hint">
            {qui} a déjà une pension en cours sur {h.name}.
          </p>
        )}
        {ancien > 0 && (
          <p className="cl-hint spn-ancien">
            Sa fiche indique déjà {eurc(ancien)} de pension : les mois où ce prix est déjà noté le gardent, celle-ci compte pour les autres.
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
          <input className="input" type="date" value={debut} min={min} onChange={(e) => setDebut(e.target.value)} />
        </label>
        {!ancien && debut && debut < today.slice(0, 7) + "-01" && <p className="cl-hint">Les mois passés depuis cette date sont comptés aussi, le premier au prorata.</p>}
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
  const [fin, setFin] = useState(p.endDate ?? (p.startDate > today ? p.startDate : today));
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
