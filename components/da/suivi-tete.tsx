"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Ic, eur } from "@/components/carnet/ui";
import { Chiffres } from "@/components/da/tete-verte";
import { AValiderCarte } from "@/components/da/a-valider";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { usePeriodStore } from "@/stores/period-store";
import { monthBreakdown } from "@/lib/domain/ticket";
import { tvaDuMois } from "@/lib/domain/tva";
import { caViseDuMois, teteDuMois, tenus } from "@/lib/domain/objectifs";
import { ObjectifEncart, enJours } from "@/components/da/objectif-encart";
import { currentPeriod, periodKey, samePeriod } from "@/lib/utils/period";

/**
 * Le haut du Suivi, dans le vert (repris de l'app du Clos, SuiviLayer et
 * ObjectifDuMois, le 27 novembre 2026). L'objectif du mois avec ses flèches
 * (mois passés et à venir) : le chiffre d'affaires réalisé face au chiffre
 * visé du mois, puis les objectifs tenus (28 novembre 2026). Ensuite ce qui
 * attend d'être validé et trois chiffres TTC (chiffre d'affaires, frais, TVA
 * à reverser). Un taux de TVA qui manque est dit, jamais deviné. Styles :
 * app/da.css (.da-ob-nav) ; l'objectif est l'encart à l'encre de l'Accueil
 * (components/da/objectif-encart.tsx, 29 novembre 2026).
 */
export function SuiviTete() {
  const data = useDataStore();
  const objectiveCa = useSettingsStore((s) => s.objectiveCa);
  const active = usePeriodStore((s) => s.active);
  const step = usePeriodStore((s) => s.step);
  const now = currentPeriod();
  const ceMois = samePeriod(active, now);
  const mois = periodKey(active);
  const fait = useMemo(() => monthBreakdown(data, active).revenue, [data, active]);
  const tva = useMemo(() => tvaDuMois(data, active), [data, active]);
  // Le chiffre d'affaires du mois face au chiffre visé, puis les objectifs tenus (lib/domain/objectifs.ts, la même lecture que l'Accueil).
  const t = teteDuMois({ data, mois, depart: objectiveCa, fait, maintenant: new Date(), eur });
  // L'encart à l'encre, le même qu'à l'Accueil (29 novembre 2026), pour le mois choisi.
  const moisEnCours = periodKey(now);
  const faitCeMois = useMemo(() => monthBreakdown(data, now).revenue, [data, now.year, now.month]); // eslint-disable-line react-hooks/exhaustive-deps
  const auj = new Date();
  const jours = new Date(auj.getFullYear(), auj.getMonth() + 1, 0).getDate() - auj.getDate();
  const quand = ceMois ? enJours(jours) : mois < moisEnCours ? "mois terminé" : "à venir";
  const f = Math.max(0, Math.round(fait));

  return (
    <>
      <div className={`da-ob${t.sans ? " sans" : ""}`}>
        <div className="da-ob-nav">
          <button type="button" onClick={() => step(-1)} aria-label="Mois précédent">
            <Ic n="chevL" className="" />
          </button>
          <span>{t.titre}</span>
          <button type="button" onClick={() => step(1)} aria-label="Mois suivant">
            <Ic n="chev" className="" />
          </button>
          {!ceMois && (
            <button type="button" className="da-ob-auj" onClick={() => step(now.year * 12 + now.month - (active.year * 12 + active.month))}>
              Ce mois-ci
            </button>
          )}
        </div>
        <ObjectifEncart
          t={t}
          fait={f}
          cible={caViseDuMois(data, mois, objectiveCa)}
          nom={t.titre.replace(/^Objectif (de |d’)/, "")}
          mois={mois}
          quand={quand}
          peutFixer={mois >= moisEnCours}
          reference={mois > moisEnCours ? Math.max(0, Math.round(faitCeMois)) : f}
          tenus={tenus(data, mois)}
          suivi
        />
      </div>
      {ceMois && <AValiderCarte dansLeVert />}
      <Chiffres
        items={[
          { n: eur(Math.round(tva.caTTC)), l: "de recettes TTC", href: "/argent" },
          { n: eur(Math.round(tva.fraisTTC)), l: "de frais TTC", href: "/argent?vue=mouvements" },
          tva.recettesSansTaux > 0
            ? { n: "?", l: "TVA : taux à indiquer", href: "/tva" }
            : { n: eur(Math.abs(Math.round(tva.aReverser))), l: tva.aReverser >= 0 ? "de TVA à reverser" : "de TVA à récupérer", href: "/tva" },
        ]}
      />
      {tva.recettesSansTaux === 0 && tva.fraisSansTaux > 0 && (
        <Link href="/tva" className="da-tva-note-vert">
          <span>Certains frais n’ont pas de taux de TVA : leur TVA n’est pas déduite.</span>
          <Ic n="arrow" className="" />
        </Link>
      )}
    </>
  );
}
