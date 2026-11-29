"use client";

/**
 * L'état des lieux des objectifs, dans le Bilan du Suivi juste sous « Sur
 * 10 € encaissés… » (30 novembre 2026) : une ligne par objectif, où le gérant
 * en est, et pour le mois en cours un repère « aujourd'hui » sur chaque barre
 * (où il faudrait en être à cette date). En lecture : on règle les objectifs
 * plus bas, dans « Objectifs du mois » (#objectifs). Calcul : lib/domain/etat-du-mois.ts.
 */
import { useMemo } from "react";
import { Ic, eur } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { etatDuMois, type Statut } from "@/lib/domain/etat-du-mois";
import "@/app/carnet/etat-du-mois.css";

const DIT: Record<Statut, string> = {
  atteint: "atteint",
  avance: "en avance",
  rythme: "dans le rythme",
  retard: "en retard",
  manque: "pas atteint",
  avenir: "à venir",
  fait: "fait",
  afaire: "à faire",
};

export function EtatDuMois({ mois, fait, reste, nom }: { mois: string; fait: number; reste: number; nom: string }) {
  const data = useDataStore();
  const objectiveCa = useSettingsStore((s) => s.objectiveCa);
  const objective = useSettingsStore((s) => s.objective);
  const e = useMemo(() => etatDuMois({ data, mois, depart: objectiveCa, objectifNet: objective, fait, reste, maintenant: new Date(), eur }), [data, mois, objectiveCa, objective, fait, reste]);
  const de = `${/^[aeiouy]/i.test(nom) ? "d’" : "de "}${nom}`;
  const chiffrees = e.lignes.filter((l) => l.kind !== "tache");
  const taches = e.lignes.filter((l) => l.kind === "tache");

  return (
    <section className="bm-carte em" aria-label={`Objectif ${de}`}>
      <div className="em-tete">
        <h3 className="bm-phrase">Objectif {de}</h3>
        <p className="em-resume">{e.phrase}</p>
        {e.quand === "encours" && (
          <p className="em-jour">
            <span className="em-jour-barre" aria-hidden="true">
              <i style={{ width: `${Math.round((e.jour / e.jours) * 100)}%` }} />
            </span>
            {e.jour === e.jours ? "Dernier jour du mois" : `Jour ${e.jour} sur ${e.jours}`}
          </p>
        )}
      </div>

      {e.lignes.length === 0 ? (
        <a href="#objectifs" className="btn full em-fixer">
          Fixer mes objectifs <Ic n="arrow" className="" />
        </a>
      ) : (
        <>
          {chiffrees.length > 0 && (
            <ul className="em-lignes">
              {chiffrees.map((l) => (
                <li key={l.id} className={`em-ligne s-${l.statut}`}>
                  <div className="em-l-haut">
                    <b>{l.libelle}</b>
                    <span className="em-l-n">
                      {l.fait} <small>sur {l.sur}</small>
                    </span>
                  </div>
                  <div className="em-barre" role="img" aria-label={`${l.pct} %${l.attendu !== null ? `, il faudrait ${l.attendu} % aujourd’hui` : ""}`}>
                    <i style={{ width: `${l.pct}%` }} />
                    {l.attendu !== null && <span className="em-auj" style={{ left: `${l.attendu}%` }} />}
                  </div>
                  <div className="em-l-bas">
                    <em>{DIT[l.statut]}</em>
                    <span>{l.detail}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {taches.length > 0 && (
            <ul className="em-taches" aria-label="Tâches importantes du mois">
              {taches.map((l) => (
                <li key={l.id} className={`s-${l.statut}`}>
                  <span className="em-ck" aria-hidden="true">
                    {l.statut === "fait" && <Ic n="ck" className="" />}
                  </span>
                  <span className="em-t">{l.libelle}</span>
                  <em>{DIT[l.statut]}</em>
                </li>
              ))}
            </ul>
          )}
          <div className="em-pied">
            {e.quand === "encours" && chiffrees.some((l) => l.attendu !== null) && (
              <span className="em-legende">
                <i aria-hidden="true" /> où il faudrait en être aujourd’hui
              </span>
            )}
            <a href="#objectifs" className="em-lien">
              Régler mes objectifs <Ic n="chev" className="" />
            </a>
          </div>
        </>
      )}
    </section>
  );
}
