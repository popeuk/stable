"use client";

import { AUDIT_VISIBLE } from "@/lib/fonctions";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { Ic, eur } from "@/components/carnet/ui";
import { useSettingsStore } from "@/stores/settings-store";
import { useDataStore } from "@/stores/data-store";
import { useBriques } from "@/components/bs/briques";
import { estOuverte } from "@/lib/briques";
import { dayItems } from "@/lib/domain/seances";
import { localToday } from "@/lib/utils/local-date";
import { heure } from "@/lib/utils/heure";
import { caViseDuMois, nomDuMois, recopier, teteDuMois, tenus } from "@/lib/domain/objectifs";
import { ObjectifEncart, enJours } from "@/components/da/objectif-encart";
import { usePeriodStore } from "@/stores/period-store";
import { useUiStore } from "@/stores/ui-store";
import { monthBreakdown } from "@/lib/domain/ticket";
import { addMonths, currentPeriod, periodKey } from "@/lib/utils/period";
import { usePresence } from "@/components/bs/presence";
import { useEcurieVide, useVuDuGuide } from "@/components/da/guide";
import { estMembre } from "@/lib/guide";
import { getSession } from "@/lib/account/session";
import type { Fiche } from "@/lib/account/api";
import { jaugeFiche } from "@/lib/fiche-jauge";
import { withBase } from "@/components/bs/ui";
import { Moment } from "@/components/da/moment";
import { PhraseDuJour } from "@/components/da/phrase-du-jour";
import { AValiderCarte } from "@/components/da/a-valider";
import { useGrille } from "@/components/da/grille-audit";
import { noteDe, premiersGestes } from "@/lib/audit/grille";

const CheminCarte = dynamic(() => import("@/components/da/chemin-carte").then((m) => m.CheminCarte), { ssr: false });

/**
 * L'accueil des cinq onglets (26 novembre 2026, décision de Samuel), dans
 * l'ordre : l'encart de la fiche bestable.fr, les rendez-vous du jour, où en
 * est l'objectif de rentabilité, puis la visibilité (en ouvrant sur ce qui
 * marche déjà). Chaque carte mène à son onglet.
 */
export function AccueilQuatre() {
  const gerant = useSettingsStore((s) => s.gerant);
  const { etat, fiche, etapes } = usePresence();
  // Un compte qui vient de donner son nom : les réglages ne le connaissent pas encore.
  const session = getSession();
  const prenom = (gerant.trim() || (session?.kind === "compte" ? session.prenom : "") || "").split(/\s+/)[0];
  const bonjour = prenom ? `Bonjour ${prenom}.` : "Bonjour.";

  const chevaux = useDataStore((s) => s.horses.filter((h) => !h.isArchived).length);
  const clients = useDataStore((s) => (s.people ?? []).length);
  const pret = useDataStore((s) => s.hydrated);
  const argent = estOuverte(useBriques().etat.argent);
  const vide = pret && chevaux + clients === 0;

  // L'accompagnement : le chemin choisi, ou la question tant que l'écurie est vide. Un seul départ à la fois.
  const chemin = useSettingsStore((s) => s.chemin);
  const neuve = useEcurieVide();
  const vuGuide = useVuDuGuide();
  const question = neuve && argent && !estMembre() && !!vuGuide.visite;
  const guide = argent && !estMembre() && !chemin?.ferme && (!!chemin?.but || question);

  const sansFiche = etat !== "inconnu" && etat !== "erreur" && (etat === "aucune" || !fiche || !etapes);
  // On ouvre sur le lieu et ceux qu'il abrite (30 novembre 2026), avant tout chiffre d'argent.
  const chezToi = [chevaux && `${chevaux} ${chevaux > 1 ? "chevaux" : "cheval"}`, clients && `${clients} client${clients > 1 ? "s" : ""}`].filter(Boolean).join(" et ");
  const trouver = (
    <section className="q5-carte rise" style={{ animationDelay: ".1s" }}>
      <h2>Ton écurie n’a pas encore sa fiche</h2>
      <p className="q5-vide">Cherche-la sur bestable.fr et mets-la à ton nom. Si elle n’y est pas, ajoute-la. C’est gratuit, sans commission.</p>
      <Link href="/compte/inscription?retrouver=1" className="btn full">
        Trouver mon écurie
        <Ic n="arrow" className="" />
      </Link>
    </section>
  );

  return (
    <>
      <div className="voy-seuil">
        <div className="pr-hello rise">
          <h1>{bonjour}</h1>
          {etat === "inconnu" ? (
            <p>On ouvre ta fiche…</p>
          ) : etat === "erreur" ? (
            <p>bestable.fr ne répond pas pour le moment. Vérifie ta connexion internet, puis reviens.</p>
          ) : chezToi ? (
            <p>{chezToi} chez toi.</p>
          ) : (
            <p>On commence par tes chevaux.</p>
          )}
        </div>
      </div>
      {etat !== "inconnu" && etat !== "erreur" && (
        <>
          {fiche && <FicheCarte fiche={fiche} />}
          {guide && <CheminCarte question={question} />}
          {vide && <Rentabilite />}
          {vide && argent && !guide && (
            <Moment image="accueil" titre="Bienvenue chez toi." href="/saisie/cheval" lien="Ajouter mon premier cheval">
              Ajoute tes chevaux pour commencer.
            </Moment>
          )}
          {sansFiche && vide && !guide && trouver}
          <MoisTenu />
          <MoisFini />
          <Recaps vide={vide} />
          {sansFiche && !vide && trouver}
          <div className="voy-mot">
            <PhraseDuJour />
          </div>
        </>
      )}
      <div className="end" />
    </>
  );
}

/** Sa fiche bestable.fr, ce pour quoi on est souvent venu : où elle en est, ce qui lui manque. Gratuite, et dite gratuite. */
function FicheCarte({ fiche }: { fiche: Fiche }) {
  const j = jaugeFiche(fiche);
  const suivant = j.manque.find((m) => !(fiche.en_attente && m.k === "photos"));
  return (
    <Link href="/ma-fiche" className="fi-carte rise">
      <span className="fi-im" style={{ backgroundImage: `url(${fiche.photos[0]?.url || withBase("/img/carnet/accueil-premier.webp")})` }} />
      <span className="fi-t">
        <b>{fiche.title}</b>
        <small>{fiche.en_attente ? "Ta fiche, en vérification" : "Ta fiche, en ligne"} · gratuite</small>
        <span className="fi-j" role="img" aria-label={`${j.n} informations sur ${j.total}`}>
          {Array.from({ length: j.total }, (_, i) => (
            <i key={i} className={i < j.n ? "on" : undefined} />
          ))}
        </span>
        <small className="fi-m">{suivant ? `À ajouter : ${suivant.t.toLowerCase()}` : "Elle est complète"}</small>
      </span>
      <Ic n="chev" className="" />
    </Link>
  );
}

/** Le chiffre visé est atteint : la scène du mois tenu, à fermer d'un geste. */
function MoisTenu() {
  const ouverte = estOuverte(useBriques().etat.argent);
  const data = useDataStore();
  const objectiveCa = useSettingsStore((s) => s.objectiveCa);
  const mois = periodKey(currentPeriod());
  const fait = useMemo(() => (ouverte && data.hydrated ? Math.round(monthBreakdown(data, currentPeriod()).revenue) : 0), [data, ouverte]);
  const cible = caViseDuMois(data, mois, objectiveCa);
  if (!ouverte || !(cible > 0) || fait < cible) return null;
  const nom = nomDuMois(mois);
  return (
    <Moment image="tenu" titre={`${nom.charAt(0).toUpperCase()}${nom.slice(1)} est tenu.`} cle={`tenu-${mois}-${cible}`}>
      {eur(fait)} encaissés sur {eur(cible)} visés.
    </Moment>
  );
}

/** Les dix premiers jours : le mois fini avait un objectif, celui-ci n'en a pas encore. On garde, ou on ajuste. */
function MoisFini() {
  const ouverte = estOuverte(useBriques().etat.argent);
  const data = useDataStore();
  const say = useUiStore((s) => s.say);
  const ce = currentPeriod();
  const mois = periodKey(ce);
  const passe = addMonths(ce, -1);
  const avant = periodKey(passe);
  const cible = caViseDuMois(data, avant, 0);
  if (!ouverte || !data.hydrated || new Date().getDate() > 10 || !(cible > 0) || (data.objectifs ?? []).some((o) => o.mois === mois && o.kind !== "tache")) return null;
  const fait = Math.round(monthBreakdown(data, passe).revenue);
  const nom = nomDuMois(avant);
  const Nom = `${nom.charAt(0).toUpperCase()}${nom.slice(1)}`;
  const tenu = fait >= cible;
  const garder = () => {
    const l = data.objectifs ?? [];
    useDataStore.setState({ objectifs: recopier(l, avant, mois, (data.prestations ?? []).filter((p) => p.active).map((p) => p.id)).list });
    say(`Même objectif en ${nomDuMois(mois)} : <strong>${eur(cible)}</strong>.`, () => useDataStore.setState({ objectifs: l }));
  };
  return (
    <Moment image={tenu ? "tenu" : "boucle"} titre={tenu ? `${Nom} est tenu.` : `${Nom} : ${eur(fait)} sur ${eur(cible)}.`} cle={`fini-${avant}`} href="/programme" lien="Ajuster">
      {tenu ? `${eur(fait)} encaissés sur ${eur(cible)} visés. ` : ""}Veux-tu garder le même objectif en {nomDuMois(mois)} ?
      <button type="button" className="voy-moment-l" onClick={garder}>
        Garder le même
      </button>
    </Moment>
  );
}

/** Dans l'ordre de l'accueil du Clos (27 novembre 2026) : l'objectif du mois, ce qui attend d'être validé, la journée, puis la visibilité. */
function Recaps({ vide }: { vide: boolean }) {
  return (
    <>
      {!vide && <Rentabilite />}
      <AValiderCarte />
      <RendezVous />
      {AUDIT_VISIBLE && <Visibilite />}
    </>
  );
}

/** Une carte de l'accueil : son titre, son contenu, et le lien vers son onglet. */
function Carte({ titre, href, lien, ouverte, children, delay, vert, onClick }: { titre: string; href: string; lien: string; ouverte: boolean; children: ReactNode; delay: number; vert?: boolean; onClick?: () => void }) {
  return (
    <section className={`q5-carte rise${vert ? " da-carte-verte" : ""}`} style={{ animationDelay: `${delay}s` }}>
      <h2>{titre}</h2>
      {children}
      <Link href={href} className="q4-lk" onClick={onClick}>
        {lien} <Ic n={ouverte ? "chev" : "lock"} className="" />
      </Link>
    </section>
  );
}

const maintenant = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Les rendez-vous du jour : séances, soins, tâches, triés par heure (le planning). */
function RendezVous() {
  const { etat } = useBriques();
  const ouverte = estOuverte(etat.planning);
  const data = useDataStore();
  const ready = useDataStore((s) => s.hydrated);
  const today = localToday();
  const items = useMemo(() => (ouverte && ready ? dayItems(data, today, today, maintenant()) : []), [data, today, ouverte, ready]);
  // Comme au Clos : les deux prochains de la journée, le reste est dans le Planning.
  const montres = items.filter((i) => !i.done).slice(0, 2);
  return (
    <Carte titre="Aujourd’hui" href="/planning" lien={items.length > montres.length ? `Les ${items.length} rendez-vous` : "Ouvrir le planning"} ouverte={ouverte} delay={0.1}>
      {!ouverte ? (
        <p className="q5-vide">Tes cours, stages, soins et tâches du jour, avec le planning.</p>
      ) : !ready ? (
        <p className="q5-vide">…</p>
      ) : montres.length === 0 ? (
        <p className="q5-vide">Rien de prévu aujourd’hui.</p>
      ) : (
        <ul className="q5-rdv">
          {montres.map((i) => (
            <li key={i.key} className={i.done ? "fait" : undefined}>
              <time>{i.start ? heure(i.start) : "Dans la journée"}</time>
              <span>
                <b>{i.title}</b>
                {i.sub && <small>{i.sub}</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Carte>
  );
}

/**
 * L'objectif du mois (comme au Clos, décision 3 de Samuel du 28 novembre
 * 2026) : le chiffre d'affaires réalisé ce mois-ci face au chiffre visé,
 * puis les objectifs tenus. Mêmes phrases que la tête du Suivi
 * (teteDuMois) ; le lien ouvre les objectifs du Suivi sur ce mois-ci.
 */
export function Rentabilite() {
  const { etat } = useBriques();
  const ouverte = estOuverte(etat.argent);
  const data = useDataStore();
  const ready = useDataStore((s) => s.hydrated);
  const objectiveCa = useSettingsStore((s) => s.objectiveCa);
  const mois = periodKey(currentPeriod());
  const fait = useMemo(() => (ouverte ? monthBreakdown(data, currentPeriod()).revenue : 0), [data, ouverte]);
  const t = teteDuMois({ data, mois, depart: objectiveCa, fait, maintenant: new Date(), eur });
  if (ouverte && ready) {
    // L'encart à l'encre (29 novembre 2026) : ce qui reste à faire, la règle du mois.
    const now = new Date();
    const jours = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
    const f = Math.max(0, Math.round(fait));
    return <ObjectifEncart className="rise oe-accueil" t={t} fait={f} cible={caViseDuMois(data, mois, objectiveCa)} nom={nomDuMois(mois)} mois={mois} quand={enJours(jours)} peutFixer reference={f} tenus={tenus(data, mois)} />;
  }
  return (
    <Carte
      titre={ouverte ? t.titre : "Ton objectif du mois"}
      href="/argent#objectifs"
      lien={ouverte ? t.lien : "Voir tes objectifs"}
      ouverte={ouverte}
      delay={0.14}
      vert={ouverte}
      onClick={() => usePeriodStore.getState().reset()}
    >
      {!ouverte ? (
        <p className="q5-vide">Ce qui est rentré ce mois-ci, par rapport à ton objectif.</p>
      ) : !ready ? (
        <p className="q5-vide">…</p>
      ) : (
        <>
          <div className="q5-net">
            <b>{t.grand}</b>
            <small>{t.petit}</small>
            {t.pct !== null && <em>{t.pct} %</em>}
          </div>
          <div className="q5-jauge" role="img" aria-label={t.pct !== null ? `${t.pct} % de ton objectif` : "Pas d’objectif ce mois-ci"}>
            <span style={{ width: `${t.barre}%` }} />
          </div>
          <p className="q5-vide">{t.bas}</p>
        </>
      )}
    </Carte>
  );
}

/**
 * La visibilité : le volet « Te trouver » de la grille d'audit (27 novembre
 * 2026). On ouvre sur ce qui tient déjà, puis la note et le premier geste.
 */
function Visibilite() {
  const { etat } = useBriques();
  const ouverte = estOuverte(etat.trouver);
  const { lignes } = useGrille();
  const t = lignes.filter((l) => l.volet === "trouver");
  const n = noteDe(t);
  const fier = t.find((l) => l.r.points === 2);
  const geste = premiersGestes(t, 1)[0];
  return (
    <Carte titre="Ta visibilité" href="/te-trouver" lien="Voir ton audit" ouverte={ouverte} delay={0.18}>
      {!ouverte ? (
        <p className="q5-vide">Est-ce que les cavaliers tombent sur ton écurie quand ils cherchent une pension près de chez eux ?</p>
      ) : (
        <>
          {fier && (
            <p className="q4-fier" style={{ margin: 0 }}>
              <Ic n="ck" className="" />
              <span>
                <b>Ce qui tient : </b>
                {fier.r.constat.charAt(0).toLowerCase() + fier.r.constat.slice(1)}
              </span>
            </p>
          )}
          <div className="q5-net">
            <b>{n.points}</b>
            <small>
              point{n.points > 1 ? "s" : ""} sur {n.sur} pour te trouver{n.aMesurer ? ` · ${n.aMesurer} à mesurer` : ""}
            </small>
          </div>
          {geste && (
            <p className="q5-vide">
              <b>D’abord : </b>
              {geste.r.geste!.titre.charAt(0).toLowerCase() + geste.r.geste!.titre.slice(1)}.
            </p>
          )}
        </>
      )}
    </Carte>
  );
}
