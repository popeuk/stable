"use client";

/**
 * L'encart objectif de l'Accueil (choix de Samuel du 29 novembre 2026,
 * proposition « E · Encre ») : une carte aubergine qui tranche avec le vert,
 * le chiffre qui reste à faire en grand, et le mois comme une règle graduée
 * où l'objectif est un repère. Sans objectif, trois montants ronds à toucher
 * posent le chiffre visé du mois (poserCa), avec « Annuler ».
 * Les phrases et le pourcentage restent ceux de teteDuMois (Suivi).
 */
import Link from "next/link";
import { Ic, eur } from "@/components/carnet/ui";
import { esc } from "@/components/bs/ui";
import { useDataStore } from "@/stores/data-store";
import { usePeriodStore } from "@/stores/period-store";
import { useUiStore } from "@/stores/ui-store";
import { poserCa, type TeteDuMois } from "@/lib/domain/objectifs";
import { currentPeriod, periodKey } from "@/lib/utils/period";
import "@/app/carnet/objectif-encart.css";

const versObjectifs = () => usePeriodStore.getState().reset();
export const enJours = (j: number) => (j ? `encore ${j} jour${j > 1 ? "s" : ""}` : "dernier jour du mois");
/** « de novembre », « d’octobre », « de janvier 2027 ». */
const deMois = (nom: string) => `${/^[aeiouyâ]/i.test(nom) ? "d’" : "de "}${nom}`;

/** Trois montants ronds au-dessus de ce qui est déjà fait : 5 475 € donne 6 000, 7 000, 8 000 €. */
export function paliersDe(fait: number): number[] {
  const base = Math.ceil((Math.max(0, fait) + 1) / 1000) * 1000;
  return [base, base + 1000, base + 2000];
}

/** La règle : le fait en plein, l'objectif en repère ; sans objectif, un trait par montant proposé. */
function Regle({ fait, cible, marques }: { fait: number; cible: number; marques: number[] }) {
  const max = Math.max(cible || marques[marques.length - 1] || 1000, fait) * 1.06;
  const pas = max > 12000 ? 2000 : 1000;
  const traits = Array.from({ length: Math.floor(max / pas) + 1 }, (_, i) => i * pas);
  const pos = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div className="oe-regle" aria-hidden="true">
      <div className="oe-piste">
        <i className="oe-fait" style={{ width: pos(fait) }} />
        {cible > 0 && <span className="oe-repere" style={{ left: pos(cible) }} />}
      </div>
      {!cible && marques.map((p) => <span key={p} className="oe-marque" style={{ left: pos(p) }} />)}
      <div className="oe-traits">
        {traits.map((v) => (
          <span key={v} style={{ left: pos(v) }}>
            {(traits.length <= 6 || v % (pas * 2) === 0) && <small>{v ? `${v / 1000} k` : "0"}</small>}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * `nom` : « novembre » (« janvier 2027 » hors de l'année) ; `quand` : en haut à
 * droite (« encore 2 jours », « mois terminé ») ; `peutFixer` : le mois en cours
 * ou à venir (un mois passé ne propose pas de montants) ; `reference` : ce sur
 * quoi s'appuient les montants proposés (le mois en cours pour un mois à venir) ;
 * `suivi` : en tête du Suivi, le mois est déjà dit au-dessus (flèches) et l'objectif
 * se lit toujours en euros, « 5 475 € sur 7 000 € », jamais en nombre d'objectifs
 * tenus (demande de Samuel, 30 novembre 2026 ; le détail est dans etat-du-mois.tsx).
 */
export function ObjectifEncart({ t, fait, cible, nom, mois, quand, peutFixer, reference, tenus, className = "", suivi = false }: { t: TeteDuMois; fait: number; cible: number; nom: string; mois: string; quand: string; peutFixer: boolean; reference: number; tenus: { tenus: number; total: number }; className?: string; suivi?: boolean }) {
  const say = useUiStore((s) => s.say);
  const pct = cible ? Math.round((fait / cible) * 100) : 0;
  const manque = Math.max(0, cible - fait);
  const paliers = paliersDe(reference);

  const choisir = (p: number) => {
    const avant = useDataStore.getState().objectifs ?? [];
    useDataStore.setState({ objectifs: poserCa(avant, mois, p) });
    say(`Objectif ${esc(deMois(nom))} : <strong>${esc(eur(p))}</strong>.`, () => useDataStore.setState({ objectifs: avant }));
  };

  // Depuis l'Accueil, on ramène le Suivi au mois en cours ; dans le Suivi, on reste sur le mois choisi.
  const auClic = suivi ? undefined : versObjectifs;
  const lien = (
    <Link href="/argent#objectifs" className="oe-lien" onClick={auClic}>
      Mes objectifs <Ic n="chev" className="" />
    </Link>
  );

  return (
    <section className={`oe ${className}`} aria-label={t.titre}>
      <div className="oe-haut">
        {suivi ? <span>{cible > 0 ? (manque ? `plus que ${eur(manque)}` : fait > cible ? `c’est fait, +${eur(fait - cible)}` : "c’est fait") : ""}</span> : <h2>{cible ? `Pour tes ${eur(cible)} ${deMois(nom)}` : t.titre}</h2>}
        <span>{quand}</span>
      </div>

      {cible > 0 ? (
        <>
          <p className="oe-grand">
            {suivi ? (
              <>
                <b>{eur(fait)}</b> sur {eur(cible)}
              </>
            ) : manque ? (
              <>
                plus que <b>{eur(manque)}</b>
              </>
            ) : (
              <>
                c’est fait, <b>+{eur(fait - cible)}</b>
              </>
            )}
          </p>
          <div role="img" aria-label={`${eur(fait)} réalisés, ${pct} % de ton objectif`}>
            <Regle fait={fait} cible={cible} marques={[]} />
          </div>
          <div className="oe-bas">
            <span>
              {suivi ? (
                `${pct} % de l’objectif`
              ) : (
                <>
                  <b>{eur(fait)}</b> réalisés · {pct} %{tenus.total ? ` · ${tenus.tenus} sur ${tenus.total} tenus` : ""}
                </>
              )}
            </span>
            {lien}
          </div>
        </>
      ) : tenus.total > 0 && !suivi ? (
        <>
          <p className="oe-grand">
            <b>
              {tenus.tenus} sur {tenus.total}
            </b>{" "}
            objectif{tenus.total > 1 ? "s" : ""} tenu{tenus.total > 1 ? "s" : ""}
          </p>
          <div className="oe-piste seule" role="img" aria-label={`${t.barre} % de tes objectifs tenus`}>
            <i className="oe-fait" style={{ width: `${t.barre}%` }} />
          </div>
          <div className="oe-bas">
            <span>
              <b>{eur(fait)}</b> encaissés
            </span>
            {lien}
          </div>
        </>
      ) : !peutFixer ? (
        <>
          <p className="oe-grand">
            <b>{eur(fait)}</b> encaissés
          </p>
          <Regle fait={fait} cible={0} marques={[]} />
          <div className="oe-bas">
            <span>{tenus.total ? "Pas de chiffre visé ce mois-là" : "Pas d’objectif ce mois-là"}</span>
            {lien}
          </div>
        </>
      ) : (
        <>
          <p className="oe-grand">
            <b>{eur(fait)}</b> encaissés
          </p>
          <Regle fait={fait} cible={0} marques={paliers} />
          <div className="oe-paliers" role="group" aria-label={`Choisis ton objectif ${deMois(nom)}`}>
            {paliers.map((p, i) => (
              <button key={p} type="button" className={i === 0 ? "proche" : undefined} onClick={() => choisir(p)}>
                {eur(p)}
              </button>
            ))}
          </div>
          <p className="oe-q">
            Touche le chiffre que tu vises {mois === periodKey(currentPeriod()) ? "ce mois-ci" : `en ${nom}`}.{" "}
            <Link href="/argent#objectifs" onClick={auClic}>
              Un autre chiffre
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
