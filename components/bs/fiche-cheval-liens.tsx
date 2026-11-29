"use client";

import Link from "next/link";
import { Ic, eurc } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { liensDuCheval } from "@/lib/domain/liens";
import { payeurDe } from "@/lib/domain/pensions-contrats";
import { adresseClient } from "@/lib/adresse-client";
import { prenomDe } from "@/lib/domain/clients";
import { localToday } from "@/lib/utils/local-date";
import type { LienRole, PensionContrat, StableData } from "@/lib/domain/types";
import "@/app/carnet/client.css";

/**
 * Côté fiche cheval (repris de l'app du Clos) : ses cavaliers en puces qui
 * ouvrent la fiche du client, ses pensions en cours qui ouvrent celle du
 * payeur, et, dans la liste des chevaux, ses cavaliers en petit. Lecture
 * seule : les liens se posent depuis la fiche du client.
 */

const DIT: Record<LienRole, string> = { proprietaire: "propriétaire", "demi-pension": "demi-pension", cavalier: "cavalier" };
type Donnees = Pick<StableData, "horses" | "people" | "horseLinks">;

/** Les cavaliers d'un cheval (propriétaire, demi-pension, cavalier), les clients retirés laissés de côté. */
export function cavaliersDe(data: Donnees, horseId: string): { id: string; nom: string; role: LienRole }[] {
  return liensDuCheval(data, horseId).flatMap((l) => {
    const p = (data.people ?? []).find((x) => x.id === l.personId);
    return p && p.active !== false ? [{ id: p.id, nom: p.name, role: l.role }] : [];
  });
}

/** Une pension est en cours si elle n'a pas de fin, ou si sa fin est aujourd'hui ou plus tard. */
const enCours = (p: PensionContrat, today: string) => !p.endDate || p.endDate >= today;
const jour = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/**
 * Dans la liste des chevaux : « Claire Martin, demi-pension · Léa Petit ». Le propriétaire
 * déjà écrit sur la ligne (ownerName) n'est pas redit ; « Aucun cavalier lié » seulement sans aucun lien.
 */
export function CavaliersEnPetit({ data, horseId }: { data: Donnees; horseId: string }) {
  const tous = cavaliersDe(data, horseId);
  const dit = data.horses.find((h) => h.id === horseId)?.ownerName?.trim().toLocaleLowerCase("fr");
  const liste = tous.filter((c) => !(c.role === "proprietaire" && dit && c.nom.trim().toLocaleLowerCase("fr") === dit));
  if (tous.length && !liste.length) return null;
  return (
    <small className="ch-cav">
      {liste.length ? liste.map((c) => (c.role === "cavalier" ? c.nom : `${c.nom}, ${DIT[c.role]}`)).join(" · ") : "Aucun cavalier lié"}
    </small>
  );
}

/** Sur la fiche du cheval : ses cavaliers en puces, puis ses pensions en cours. */
export function SesCavaliersEtPensions({ horseId }: { horseId: string }) {
  const horses = useDataStore((s) => s.horses);
  const people = useDataStore((s) => s.people);
  const horseLinks = useDataStore((s) => s.horseLinks);
  const pensions = useDataStore((s) => s.pensions);
  const data = { horses, people, horseLinks };
  const today = localToday();
  const cavaliers = cavaliersDe(data, horseId);
  const cheval = horses.find((h) => h.id === horseId);
  const parti = !!cheval?.isArchived;
  const siennes = (pensions ?? []).filter((p) => p.horseId === horseId && enCours(p, today)).sort((a, b) => a.startDate.localeCompare(b.startDate));

  return (
    <>
      {cavaliers.length > 0 && (
        <div className="cl-blk hc-blk">
          <h3>Ses cavaliers</h3>
          <div className="hc-puces">
            {cavaliers.map((c) => (
              <Link key={c.id} href={adresseClient(c.nom)} className="hc-puce" aria-label={`${c.nom}${c.role !== "cavalier" ? `, ${DIT[c.role]}` : ""}`}>
                <span className="hc-i" aria-hidden="true">
                  {prenomDe(c.nom).charAt(0).toLocaleUpperCase("fr")}
                </span>
                <b>{prenomDe(c.nom)}</b>
                {c.role !== "cavalier" && <small>{DIT[c.role]}</small>}
              </Link>
            ))}
          </div>
        </div>
      )}
      {(siennes.length > 0 || !parti) && (
        <div className="cl-blk hc-blk">
          <h3>Ses pensions</h3>
          {siennes.map((p) => {
            const payeur = payeurDe(p, data);
            const corps = (
              <>
                <span className="spn-t">
                  <b>{p.label || "Pension"}</b>
                  <small>
                    {payeur ?? "sans payeur"}
                    {p.endDate ? ` · jusqu’au ${jour(p.endDate)}` : ""}
                  </small>
                </span>
                <span className="spn-prix">
                  {eurc(p.amount)}
                  <small>/mois</small>
                </span>
                {payeur ? <Ic n="chev" className="chev" /> : <span />}
              </>
            );
            return payeur ? (
              <Link key={p.id} href={adresseClient(payeur)} className="spn-ln hc-pn">
                {corps}
              </Link>
            ) : (
              <div key={p.id} className="spn-ln hc-pn">
                {corps}
              </div>
            );
          })}
          {siennes.length === 0 && cheval?.pension ? (
            // Le contrat posé sur le cheval (postée chaque mois) : on le montre plutôt que « ajoute sa pension ».
            <div className="spn-ln hc-pn">
              <span className="spn-t">
                <b>{cheval.pensionType ? cheval.pensionType.charAt(0).toLocaleUpperCase("fr") + cheval.pensionType.slice(1) : "Pension"}</b>
                <small>comptée chaque mois</small>
              </span>
              <span className="spn-prix">
                {eurc(cheval.pension)}
                <small>/mois</small>
              </span>
              <span />
            </div>
          ) : null}
          {siennes.length === 0 && !cheval?.pension && <p className="cl-auto">Ajoute sa pension depuis la fiche de son cavalier.</p>}
        </div>
      )}
    </>
  );
}
