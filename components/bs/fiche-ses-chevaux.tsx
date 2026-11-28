"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FeuilleBas } from "@/components/bs/feuille-bas";
import { esc } from "@/components/bs/ui";
import { Face, Ic, Seg } from "@/components/carnet/ui";
import { proprioRecuAujourdhui, useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { chevauxDe, liensDuCheval } from "@/lib/domain/liens";
import { prenomDe } from "@/lib/domain/clients";
import { cleClient } from "@/lib/domain/billing";
import type { Horse, LienRole } from "@/lib/domain/types";
import "@/app/carnet/client.css";
import "@/app/carnet/proprio.css";

/**
 * « Ses chevaux » sur la fiche d'un client (repris de l'app du Clos) : chaque
 * cheval relié, avec son lien (propriétaire, demi-pension, cavalier) changé
 * d'un toucher, une croix pour délier, et « Relier un cheval » dans une
 * feuille du bas. Le propriétaire passe par relierCheval (Horse.ownerName) :
 * le ticket du cheval et la facturation disent le même. Prendre ou quitter
 * le rôle de propriétaire se confirme d'abord : les flèches du clavier
 * déplacent le choix, rien ne s'écrit avant « Oui ».
 */

/** Le changement à confirmer : vers quel lien (null : délier), avec sa phrase et son bouton. */
type Vise = { h: Horse; role: LienRole | null; texte: string; oui: string };

export function SesChevaux({ nom, pid }: { nom: string; /** L'id du client, créé au premier geste s'il n'existe que par son nom. */ pid: () => string }) {
  const horses = useDataStore((s) => s.horses);
  const people = useDataStore((s) => s.people);
  const horseLinks = useDataStore((s) => s.horseLinks);
  const say = useUiStore((s) => s.say);
  const [ouverte, setOuverte] = useState(false);
  const [conf, setConf] = useState<Vise | null>(null);
  const qui = prenomDe(nom);
  const person = (people ?? []).find((p) => cleClient(p.name) === cleClient(nom));
  const data = { horses, people, horseLinks };
  const presents = horses.filter((h) => !h.isArchived);
  // Sans fiche, le client n'existe que par son nom, noté propriétaire sur ses chevaux.
  const liens = new Map<string, LienRole>(person ? chevauxDe(data, person.id).map((l) => [l.horseId, l.role]) : presents.filter((h) => cleClient(h.ownerName ?? "") === cleClient(nom)).map((h) => [h.id, "proprietaire"]));
  const siens = presents.filter((h) => liens.has(h.id)).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const libres = presents.filter((h) => !liens.has(h.id)).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  const LIENS: [LienRole, string][] = [
    ["proprietaire", "Propriétaire"],
    ["demi-pension", "Demi-pension"],
    ["cavalier", "Cavalier"],
  ];
  // Des phrases sans accord : ni le genre du cheval ni celui du client ne se devinent.
  const dit = (h: string, role: LienRole) =>
    role === "cavalier" ? `${esc(qui)} monte <strong>${h}</strong>.` : `<strong>${h}</strong> : ${esc(qui)} ${role === "proprietaire" ? "en est propriétaire" : "l’a en demi-pension"}.`;

  /** Le propriétaire d'aujourd'hui, si c'est quelqu'un d'autre. */
  const autreProprio = (h: Horse) => {
    const l = liensDuCheval(data, h.id).find((x) => x.role === "proprietaire" && x.personId !== person?.id);
    const n = l ? people?.find((p) => p.id === l.personId)?.name : h.ownerName?.trim();
    return n && cleClient(n) !== cleClient(nom) ? n : "";
  };

  const relier = (h: Horse, role: LienRole | null) => {
    const undo = useDataStore.getState().relierCheval(pid(), h.id, role);
    setConf(null);
    say(role ? dit(esc(h.name), role) : `Le lien entre <strong>${esc(h.name)}</strong> et ${esc(qui)} est retiré.`, undo);
  };
  const prendre = (h: Horse): Vise => {
    const ancien = autreProprio(h);
    return { h, role: "proprietaire", oui: `Oui, à ${qui}`, texte: ancien ? `${ancien} en est propriétaire aujourd’hui ; ce ne sera plus le cas.` : `${qui} en sera propriétaire à partir d’aujourd’hui.` };
  };
  /** Dans la feuille : prendre la place d'un autre propriétaire se confirme d'abord (« Relier » vaut validation sinon). */
  const vouloir = (h: Horse, role: LienRole, apres?: () => void) => {
    if (role === "proprietaire" && autreProprio(h)) return setConf(prendre(h));
    relier(h, role);
    apres?.();
  };
  /** Sur la ligne : un lien qui touche au rôle de propriétaire attend « Oui » ; revenir au lien d'avant n'écrit rien. */
  const choisir = (h: Horse, role: LienRole | null) => {
    const cur = liens.get(h.id);
    if (role === cur) return setConf(null);
    if (role !== "proprietaire" && cur !== "proprietaire") return relier(h, role);
    // Quitter : reçu aujourd'hui, le changement est défait (relierCheval) ; sinon changerProprio laisse le passé à son nom.
    const texte = proprioRecuAujourdhui(h.id, nom) ? `${qui} n’en sera plus propriétaire : le changement d’aujourd’hui est défait, les mois passés ne bougent pas.` : `${qui} n’en sera plus propriétaire à partir d’aujourd’hui. Les mois déjà comptés restent à son nom.`;
    setConf(role === "proprietaire" ? prendre(h) : { h, role, oui: "Oui", texte });
  };

  const confirme = (h: Horse, apres?: () => void) =>
    conf?.h.id === h.id ? (
      <div className="pp-conf" role="alert">
        <p>{conf.texte}</p>
        <div className="pp-cacts">
          <button
            type="button"
            className="btn"
            onClick={() => {
              relier(h, conf.role);
              apres?.();
            }}
          >
            {conf.oui}
          </button>
          <button type="button" className="btn line" onClick={() => setConf(null)}>
            Annuler
          </button>
        </div>
      </div>
    ) : null;

  return (
    <div className="cl-blk sc-blk">
      <h3>Ses chevaux</h3>
      {siens.map((h) => (
        <div key={h.id} className="sc-li">
          <div className="pp-row">
            <Link href={`/ticket?id=${h.id}`} aria-label={`Ouvrir le ticket de ${h.name}`}>
              <Face horse={h} />
            </Link>
            <Link href={`/ticket?id=${h.id}`} className="pp-rt" tabIndex={-1}>
              <b>{h.name}</b>
              {h.pensionType && <small>{h.pensionType}</small>}
            </Link>
            <button type="button" className="pp-x" onClick={() => choisir(h, null)} aria-label={`Délier ${h.name}`}>
              <Ic n="x" className="" />
            </button>
          </div>
          <Seg<LienRole> label={`Lien avec ${h.name}`} value={(conf?.h.id === h.id && conf.role) || liens.get(h.id)!} onChange={(r) => choisir(h, r)} options={LIENS} />
          {confirme(h)}
        </div>
      ))}
      {libres.length > 0 ? (
        <button type="button" className="btn line full sc-add" onClick={() => (setConf(null), setOuverte(true))}>
          <Ic n="plus" className="" />
          Relier un cheval
        </button>
      ) : (
        !siens.length && (
          <p className="cl-auto">
            Ajoute d’abord tes chevaux dans <Link href="/chevaux?vue=chevaux">Mon écurie, Chevaux</Link>.
          </p>
        )
      )}
      {ouverte && <Relier qui={qui} libres={libres} liens={LIENS} conf={conf} confirme={confirme} onClose={() => (setConf(null), setOuverte(false))} onOk={vouloir} />}
    </div>
  );
}

function Relier({
  qui,
  libres,
  liens,
  conf,
  confirme,
  onClose,
  onOk,
}: {
  qui: string;
  libres: Horse[];
  liens: [LienRole, string][];
  conf: Vise | null;
  confirme: (h: Horse, apres?: () => void) => ReactNode;
  onClose: () => void;
  onOk: (h: Horse, role: LienRole, apres?: () => void) => void;
}) {
  const [hid, setHid] = useState(libres[0]?.id ?? "");
  const [role, setRole] = useState<LienRole>("cavalier");
  const h = libres.find((x) => x.id === hid) ?? libres[0];
  return (
    <FeuilleBas titre={`Relier un cheval à ${qui}`} onClose={onClose}>
      <div className="pad sc-form">
        <label className="field">
          <span>Cheval</span>
          <select className="input" aria-label="Cheval" value={h?.id ?? ""} onChange={(e) => setHid(e.target.value)}>
            {libres.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>Son lien</span>
          <Seg<LienRole> label="Lien" value={role} onChange={setRole} options={liens} />
        </div>
        {h && role === "proprietaire" && conf?.h.id === h.id ? (
          confirme(h, onClose)
        ) : (
          <div className="cl-acts">
            <button type="button" className="btn line" onClick={onClose}>
              Annuler
            </button>
            <button type="button" className="btn" disabled={!h} onClick={() => h && onOk(h, role, onClose)}>
              Relier
            </button>
          </div>
        )}
      </div>
    </FeuilleBas>
  );
}
