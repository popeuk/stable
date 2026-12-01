"use client";

/**
 * Ce que les sous-objectifs apportent à l'objectif du mois, en direct
 * (30 novembre 2026). Calcul : lib/domain/plan-du-mois.ts.
 */
import { useMemo } from "react";
import { eur } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { caViseDuMois } from "@/lib/domain/objectifs";
import { encaisseParPrestation, planDuMois, type LignePlan, type PlanDuMois } from "@/lib/domain/plan-du-mois";
import { monthBreakdown } from "@/lib/domain/ticket";
import { currentPeriod, periodKey } from "@/lib/utils/period";
import "@/app/carnet/plan-du-mois.css";

export function usePlanDuMois(mois: string): PlanDuMois {
  const data = useDataStore();
  const objectiveCa = useSettingsStore((s) => s.objectiveCa);
  return useMemo(() => {
    const [year, month] = mois.split("-").map(Number);
    return planDuMois({ data, mois, ceMois: periodKey(currentPeriod()), fait: monthBreakdown(data, { year, month }).revenue, cible: caViseDuMois(data, mois, objectiveCa), retirees: data.autopilotDismissed });
  }, [data, mois, objectiveCa]);
}

/** Ce qu'une prestation a déjà rapporté ce mois-là. */
export function useEncaisse(mois: string, prestationId?: string): number {
  const data = useDataStore();
  return useMemo(() => (prestationId ? (encaisseParPrestation(data, mois).get(prestationId) ?? 0) : 0), [data, mois, prestationId]);
}

/** « 9 en cours », « 9 en cours + 2 × 490 € ». */
export const detailPension = (v: LignePlan) => `${v.dejaLa} en cours${v.quantite > (v.dejaLa ?? 0) && v.prix > 0 ? ` + ${v.quantite - (v.dejaLa ?? 0)} × ${eur(v.prix)}` : ""}`;

const COUL = ["v0", "v1", "v2", "v3"];

/** La barre qui se remplit, puis chaque apport, puis ce qu'il reste à couvrir. */
export function PlanMois({ p }: { p: PlanDuMois }) {
  const parts = [
    { id: "pensions", l: p.ventes.some((v) => v.dejaLa !== undefined) ? "Autres pensions" : "Pensions du mois", n: p.pensions, d: "", c: "pe" },
    { id: "autres", l: "Autres recettes déjà comptées", n: p.autres, d: "", c: "au" },
    ...p.ventes.map((v, i) => ({ id: v.id, l: v.libelle, n: v.apport, d: v.dejaLa !== undefined ? detailPension(v) : v.prix > 0 ? `${v.quantite} × ${eur(v.prix)}${v.encaisse > v.vise ? ", dépassé" : ""}` : "", c: COUL[i % COUL.length] })),
  ].filter((x) => x.n > 0);
  const echelle = Math.max(p.cible, p.total, 1);
  return (
    <div className="pm" aria-live="polite">
      <h4>{p.cible > 0 ? `Comment atteindre tes ${eur(p.cible)}` : "Ce que tu vises au minimum"}</h4>
      <p className="pm-total">
        <b>{eur(p.total)}</b> {p.cible > 0 ? `prévus sur ${eur(p.cible)}` : "prévus au minimum"}
      </p>
      <div className="pm-barre" aria-hidden="true">
        {parts.map((x) => (
          <i key={x.id} className={x.c} style={{ width: `${(x.n / echelle) * 100}%` }} />
        ))}
      </div>
      <ul className="pm-lignes">
        {parts.map((x) => (
          <li key={x.id}>
            <i className={x.c} aria-hidden="true" />
            <span>
              {x.l}
              {x.d && <small>{x.d}</small>}
            </span>
            <b>{eur(x.n)}</b>
          </li>
        ))}
      </ul>
      {p.cible > 0 && (
        <p className={`pm-fin${p.manque > 0 ? "" : " ok"}`}>
          <span>{p.manque > 0 ? "Encore à trouver" : p.marge > 0 ? "Objectif atteint sur le papier, avec en plus" : "Objectif atteint sur le papier"}</span>
          {(p.manque > 0 || p.marge > 0) && <b>{eur(p.manque || p.marge)}</b>}
        </p>
      )}
    </div>
  );
}
