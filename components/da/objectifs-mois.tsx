"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Ic, eur, eurc } from "@/components/carnet/ui";
import { FeuilleObjectif } from "@/components/bs/feuille-objectif";
import { esc } from "@/components/bs/ui";
import { PlanMois, detailPension, usePlanDuMois } from "@/components/da/plan-du-mois";
import { estPension, libelleFormule, pensionsDe } from "@/lib/domain/pensions-objectif";
import type { LignePlan } from "@/lib/domain/plan-du-mois";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { usePeriodStore } from "@/stores/period-store";
import { useUiStore } from "@/stores/ui-store";
import { monthBreakdown } from "@/lib/domain/ticket";
import { aRetirer, caViseDuMois, changerCible, cocher, dejaUnObjectif, enMois, messageReprise, nomDuMois, objectifFait, objectifsDuMois, poserCa, recopier, retirer, ventesDuMois } from "@/lib/domain/objectifs";
import type { Objectif } from "@/lib/domain/types";
import { enCours } from "@/lib/domain/programme-etat";
import { QUATRE_PARTIES } from "@/lib/fonctions";
import { addMonths, currentPeriod, periodKey } from "@/lib/utils/period";
import { lireMontant, montantEnTexte, montantOuZero } from "@/lib/utils/montant";

/**
 * Les objectifs du mois actif du Suivi (repris de l'app du Clos,
 * components/ObjectifsLayer.tsx, le 28 novembre 2026) : le chiffre
 * d'affaires visé dans le vert, les ventes par prestation, les tâches
 * importantes. Règles : lib/domain/objectifs.ts ; les écritures passent par
 * useDataStore.setState. Styles : app/da.css (.da-obj-).
 */

const pct = (a: number, b: number) => (b > 0 ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : 0);
/** « de novembre », « d’octobre ». */
const deNom = (nom: string) => `${/^[aeiouy]/i.test(nom) ? "d’" : "de "}${nom}`;
const ecrire = (f: (list: Objectif[]) => Objectif[]) => useDataStore.setState((s) => ({ objectifs: f(s.objectifs ?? []) }));
/**
 * Remet ce qu'a retiré la croix (le « Annuler » du message : une vente et ses
 * doublons, ou une tâche), sauf ce qui est déjà revenu. Une vente dont la
 * prestation a déjà repris une autre vente ce mois-là n'est pas remise (ce
 * serait un doublon) : faux.
 */
const remettre = (partis: Objectif[]): boolean => {
  const l = useDataStore.getState().objectifs ?? [];
  const manque = partis.filter((o) => !l.some((x) => x.id === o.id));
  const o = partis[0];
  if (!o || !manque.length) return true;
  if (o.kind === "vente" && l.some((x) => x.mois === o.mois && x.kind === "vente" && x.prestationId === o.prestationId && !partis.some((p) => p.id === x.id))) return false;
  useDataStore.setState({ objectifs: [...l, ...manque] });
  return true;
};
const aCible = (o: Objectif) => typeof o.cible === "number" && o.cible > 0;

export function ObjectifsMois() {
  const data = useDataStore();
  const active = usePeriodStore((s) => s.active);
  const objectiveCa = useSettingsStore((s) => s.objectiveCa);
  const objective = useSettingsStore((s) => s.objective);
  const setObjective = useSettingsStore((s) => s.setObjective);
  const say = useUiStore((s) => s.say);
  const encours = useSettingsStore((s) => enCours(s.programme));
  const [nouveau, setNouveau] = useState(false);

  const mois = periodKey(active);
  const avant = periodKey(addMonths(active, -1));
  const nom = nomDuMois(mois);
  const deMois = deNom(nom);
  const fait = useMemo(() => monthBreakdown(data, active).revenue, [data, active]);
  const cible = caViseDuMois(data, mois, objectiveCa);
  const plan = usePlanDuMois(mois);
  const liste = objectifsDuMois(data, mois);
  const ventes = liste.filter((o) => o.kind === "vente");
  const taches = liste.filter((o) => o.kind === "tache");
  const prests = new Map((data.prestations ?? []).map((p) => [p.id, p]));
  const libelle = (o: Objectif) => {
    if (estPension(o)) return libelleFormule(o.prestationId!);
    const p = o.prestationId ? prests.get(o.prestationId) : undefined;
    return p && p.active ? p.label : "Prestation retirée";
  };
  const atteintes = ventes.filter((v) => (estPension(v) ? pensionsDe(data, v, periodKey(currentPeriod())).n >= (v.cible ?? 0) : objectifFait(v, data))).length;

  const tout = data.objectifs ?? [];
  // Un « pas de chiffre » posé (ligne ca sans cible) ne remplit pas le mois.
  const moisVide = !tout.some((o) => o.mois === mois && (o.kind !== "ca" || aCible(o)));
  // Ce que la reprise reprendrait vraiment : le chiffre posé, les ventes avec une cible d'une prestation active.
  const actives = new Set((data.prestations ?? []).filter((p) => p.active).map((p) => p.id));
  const caAvant = tout.some((o) => o.mois === avant && o.kind === "ca" && aCible(o)) ? 1 : 0;
  // Comme la tête : le chiffre ne compte pas parmi les objectifs, il est dit à part.
  const nAvant = objectifsDuMois(data, avant).filter((o) => o.kind === "vente" && aCible(o) && (estPension(o) || actives.has(o.prestationId ?? ""))).length;

  const retirerAvecRetour = (o: Objectif, quoi: string) => {
    const partis = aRetirer(useDataStore.getState().objectifs ?? [], o.id);
    ecrire((l) => retirer(l, o.id));
    say(`Objectif retiré : <strong>${esc(quoi)}</strong>.`, () => {
      // Le bouton « Annuler » ferme le message juste après : le nouveau passe ensuite.
      if (!remettre(partis)) setTimeout(() => say(`Cette prestation a ${dejaUnObjectif(mois)} : il est gardé.`), 0);
    });
  };
  const reprendre = () => {
    const r = recopier(useDataStore.getState().objectifs ?? [], avant, mois, actives);
    useDataStore.setState({ objectifs: r.list });
    const laisses = r.retirees ? ` ${r.retirees} prestation${r.retirees > 1 ? "s" : ""} retirée${r.retirees > 1 ? "s" : ""}, laissée${r.retirees > 1 ? "s" : ""} de côté.` : "";
    say(`${esc(messageReprise(r, eur, deNom(nomDuMois(avant))))}${laisses}`);
  };

  return (
    <section className="bm-carte da-obj" aria-label={`Objectifs ${deMois}`} id="objectifs">
      <h3 className="bm-phrase">Objectifs {deMois}</h3>
      <p className="bm-aide">Ton chiffre du mois, les prestations et les pensions qui le remplissent, tes tâches importantes</p>

      <ChiffreDuMois key={mois} mois={mois} fait={fait} cible={cible} />

      <div className="da-obj-sec">
        <div className="da-obj-h">
          <h4>Sous-objectifs</h4>
          {ventes.length > 0 && (
            <span>
              {atteintes} sur {ventes.length} atteint{atteintes > 1 ? "s" : ""}
            </span>
          )}
        </div>
        {ventes.length === 0 ? (
          <p className="da-obj-vide">Aucun sous-objectif pour ce mois. Ajoute-en un plus bas : tant de cours, tant de pensions.</p>
        ) : (
          ventes.map((v) => <LigneVente key={v.id} v={v} plan={plan.ventes.find((x) => x.id === v.id)} mois={mois} libelle={libelle(v)} onRetirer={() => retirerAvecRetour(v, libelle(v))} />)
        )}
        {/* Un mois passé ne se prépare plus. */}
        {mois >= periodKey(currentPeriod()) && (cible > 0 || ventes.length > 0) && <PlanMois p={plan} />}
      </div>

      <div className="da-obj-sec">
        <div className="da-obj-h">
          <h4>Tâches importantes du mois</h4>
          {taches.length > 0 && (
            <span>
              {taches.filter((t) => t.doneAt).length} sur {taches.length}
            </span>
          )}
        </div>
        {taches.length === 0 ? (
          <p className="da-obj-vide">Aucune tâche importante pour ce mois.</p>
        ) : (
          taches.map((t) => (
            <div key={t.id} className={`da-obj-tache${t.doneAt ? " fait" : ""}`}>
              <Check on={!!t.doneAt} onClick={() => ecrire((l) => cocher(l, t.id, new Date().toISOString()))} label={t.doneAt ? "Rouvrir" : "Fait"} />
              <span className="da-obj-titre">{t.title}</span>
              <button type="button" className="da-obj-x" onClick={() => retirerAvecRetour(t, t.title ?? "")} aria-label={`Retirer ${t.title ?? ""}`}>
                <Ic n="x" className="" />
              </button>
            </div>
          ))
        )}
      </div>

      {moisVide && nAvant + caAvant > 0 && (
        <button type="button" className="btn line da-obj-reprendre" onClick={reprendre}>
          {nAvant > 0 ? `Reprendre les objectifs ${deNom(nomDuMois(avant))} (${nAvant}${caAvant ? ", plus le chiffre" : ""})` : `Reprendre le chiffre ${deNom(nomDuMois(avant))}`}
        </button>
      )}

      <button type="button" className="da-obj-nouveau" onClick={() => setNouveau(true)}>
        <Ic n="plus" className="" /> Nouvel objectif
      </button>
      {nouveau && <FeuilleObjectif mois={mois} onClose={() => setNouveau(false)} />}

      <div className="da-obj-net">
        <label className="field">
          <span>Ce qu’il doit te rester chaque mois</span>
          <span className="input">
            <input inputMode="decimal" defaultValue={montantEnTexte(objective)} placeholder="0" onChange={(e) => setObjective(montantOuZero(e.target.value))} />
            <span className="u">€</span>
          </span>
        </label>
        <p className="bm-aide">Laisse vide si tu n’en as pas.</p>
      </div>
      {QUATRE_PARTIES && mois >= periodKey(currentPeriod()) && (
        <Link href="/programme" className="bm-lien">
          {encours ? "Reprendre les trois questions" : "Trouver mon objectif en trois questions"} <Ic n="arrow" className="" />
        </Link>
      )}
      <Link href="/argent?vue=leviers" className="bm-lien">
        Des idées pour gagner plus <Ic n="arrow" className="" />
      </Link>
    </section>
  );
}

/** Le bloc vert : le réalisé du mois, la cible, et la cible qui se change ici, pour ce mois seulement. */
function ChiffreDuMois({ mois, fait, cible }: { mois: string; fait: number; cible: number }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState("");
  // Après Enregistrer, Entrée ou Échap, le focus revient sur « Modifier » / « Fixer le chiffre du mois ».
  const lien = useRef<HTMLButtonElement>(null);
  const rendre = useRef(false);
  useEffect(() => {
    if (edit || !rendre.current) return;
    rendre.current = false;
    lien.current?.focus();
  }, [edit]);
  const fermer = () => {
    rendre.current = true;
    setEdit(false);
  };
  const enregistrer = () => {
    const t = v.trim();
    const x = t === "" ? null : lireMontant(t);
    if (t !== "" && (x === null || x < 0)) return;
    ecrire((l) => poserCa(l, mois, x));
    fermer();
  };
  return (
    <div className="da-obj-ca">
      <div className="da-obj-fig">
        <b>{eur(fait)}</b>
        <small>{cible > 0 ? `sur ${eur(cible)} visés` : `réalisés ${enMois(mois)}`}</small>
      </div>
      {cible > 0 && (
        <div className="da-obj-barre" role="img" aria-label={`${Math.round((fait / cible) * 100)} % de l’objectif`}>
          <i style={{ width: `${pct(fait, cible)}%` }} />
        </div>
      )}
      {edit ? (
        <div className="da-obj-edit">
          <input
            className="da-obj-montant"
            inputMode="decimal"
            autoComplete="off"
            placeholder="ex. 3500"
            aria-label="Chiffre d’affaires visé"
            value={v}
            autoFocus
            onChange={(e) => setV(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                enregistrer();
              }
              if (e.key === "Escape") fermer();
            }}
          />
          <span aria-hidden="true">€</span>
          <button type="button" onClick={enregistrer}>
            Enregistrer
          </button>
        </div>
      ) : (
        <div className="da-obj-pied">
          <p>Seul le réalisé compte : chaque prestation validée fait avancer la barre.</p>
          <button
            type="button"
            ref={lien}
            onClick={() => {
              setV(cible > 0 ? montantEnTexte(cible) : "");
              setEdit(true);
            }}
          >
            {cible > 0 ? "Modifier" : "Fixer le chiffre du mois"}
          </button>
        </div>
      )}
    </div>
  );
}

function LigneVente({ v, plan, mois, libelle, onRetirer }: { v: Objectif; plan?: LignePlan; mois: string; libelle: string; onRetirer: () => void }) {
  const data = useDataStore();
  const { done, planned } = estPension(v) ? { done: pensionsDe(data, v, periodKey(currentPeriod())).n, planned: 0 } : ventesDuMois(data, mois, v.prestationId ?? "");
  const cible = v.cible ?? 0;
  const reste = Math.max(0, cible - done);
  return (
    <div className="da-obj-vente">
      <div className="da-obj-l">
        <b>{libelle}</b>
        <span className="da-obj-n">
          {done} <small>sur</small>
          <span className="da-obj-pas">
            <button type="button" aria-label="Viser un de moins" disabled={cible <= 1} onClick={() => cible > 1 && ecrire((l) => changerCible(l, v.id, cible - 1))}>
              −
            </button>
            <em>{cible}</em>
            <button type="button" aria-label="Viser un de plus" onClick={() => ecrire((l) => changerCible(l, v.id, cible + 1))}>
              +
            </button>
          </span>
        </span>
      </div>
      {plan && plan.prix > 0 && (
        <p className="da-obj-euros">
          {plan.dejaLa !== undefined ? detailPension(plan) : `${cible} × ${eurc(plan.prix)}`} = <b>{eur(plan.vise)}</b>
        </p>
      )}
      <div className="da-obj-vbarre">
        <i style={{ width: `${pct(done, cible)}%` }} />
      </div>
      <div className="da-obj-s">
        {done >= cible ? (
          <span className="gagne">
            <Ic n="ck" className="" /> atteint{done > cible ? `, ${done - cible} de plus` : ""}
          </span>
        ) : (
          <span>
            encore {reste}
            {planned > 0 ? ` · ${planned} déjà prévue${planned > 1 ? "s" : ""} dans le planning` : ""}
          </span>
        )}
        <button type="button" className="da-obj-x" onClick={onRetirer} aria-label={`Retirer l’objectif ${libelle}`}>
          <Ic n="x" className="" />
        </button>
      </div>
    </div>
  );
}
