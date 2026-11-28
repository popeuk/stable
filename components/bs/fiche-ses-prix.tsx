"use client";

import { useId, useState } from "react";
import { esc } from "@/components/bs/ui";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { prixPropre } from "@/lib/domain/prix-client";
import { prenomDe } from "@/lib/domain/clients";
import { eurc } from "@/components/carnet/ui";
import { lireMontant, montantEnTexte, saisieMontant } from "@/lib/utils/montant";
import type { Prestation } from "@/lib/domain/types";
import "@/app/carnet/client.css";

/**
 * « Ses prix » sur la fiche d'un client (repris de l'app du Clos) : une ligne
 * par prestation active, avec un champ pour son prix propre. Vide, il paie le
 * prix habituel ; 0 est accepté (séance offerte). L'enregistrement se fait à la
 * sortie du champ ou à Entrée, avec Annuler ; une saisie illisible (le signe moins est avalé à la frappe)
 * remet l'ancienne valeur sans rien écrire. Les séances à venir prennent le
 * nouveau prix, les séances validées gardent le leur (setPrixClient).
 */

const texte = (n: number | undefined) => (n === 0 ? "0" : montantEnTexte(n));

export function SesPrix({ nom, pid }: { nom: string; /** L'id du client, créé au premier geste s'il n'existe que par son nom. */ pid: () => string }) {
  const prestations = (useDataStore((s) => s.prestations) ?? []).filter((p) => p.active);
  const people = useDataStore((s) => s.people);
  const prixClients = useDataStore((s) => s.prixClients);
  const say = useUiStore((s) => s.say);
  const qui = prenomDe(nom);
  const person = (people ?? []).find((p) => p.name === nom);
  if (!prestations.length) return null;

  const poser = (p: Prestation, ancien: number | undefined, prix: number | null) => {
    const id = pid();
    useDataStore.getState().setPrixClient(id, p.id, prix);
    const dit =
      prix == null ? `retour au prix habituel pour ${esc(qui)}.` : prix === 0 ? `${esc(qui)} l’a offert.` : `${esc(qui)} paie ${esc(eurc(prix))}.`;
    say(`<strong>${esc(p.label)}</strong> : ${dit}`, () => useDataStore.getState().setPrixClient(id, p.id, ancien ?? null));
  };

  return (
    <div className="cl-blk sp-blk">
      <h3>Ses prix</h3>
      {prestations.map((p) => (
        <Ligne key={p.id} p={p} qui={qui} propre={person ? prixPropre({ prixClients }, person.id, p.id) : undefined} onPoser={(prix) => poser(p, person ? prixPropre({ prixClients }, person.id, p.id) : undefined, prix)} />
      ))}
      <p className="cl-auto">Laisse vide pour le prix habituel. Un prix propre compte dans tous ses cours, même collectifs.</p>
    </div>
  );
}

function Ligne({ p, qui, propre, onPoser }: { p: Prestation; qui: string; propre: number | undefined; onPoser: (prix: number | null) => void }) {
  const idSous = useId();
  const [txt, setTxt] = useState(texte(propre));
  // Un prix qui change d'ailleurs (Annuler) se relit dans le champ.
  const [vu, setVu] = useState(propre);
  if (vu !== propre) {
    setVu(propre);
    setTxt(texte(propre));
  }
  const habituel = p.price ? montantEnTexte(p.price) : "";
  const sous =
    propre == null ? "prix habituel" : `prix propre · ${propre === 0 ? "offert · " : ""}habituel ${p.price ? eurc(p.price) : "non fixé"}`;

  const valider = () => {
    const brut = txt.trim();
    if (!brut) {
      if (propre != null) onPoser(null);
      return;
    }
    const n = lireMontant(brut);
    if (n == null) return setTxt(texte(propre));
    setTxt(texte(n));
    if (n !== propre) onPoser(n);
  };

  return (
    <div className={`sp-ln${propre != null ? " propre" : ""}`}>
      <div className="sp-t">
        <b>{p.label}</b>
        <small id={idSous}>{sous}</small>
      </div>
      <label className="input sp-amt">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={txt}
          placeholder={habituel}
          aria-label={`Prix propre de ${qui} pour ${p.label}`}
          aria-describedby={idSous}
          onChange={(e) => setTxt(saisieMontant(e.target.value) || (e.target.value.trim() ? e.target.value : ""))}
          onBlur={valider}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <span className="u">€</span>
      </label>
    </div>
  );
}
