"use client";

/**
 * Le programme « ton objectif » (30 novembre 2026, choix de Samuel) : trois
 * questions, un panneau toujours au même endroit (il te faut, il rentre, il
 * manque). Chaque chose se note une fois, à sa place dans l'app : les frais
 * dans le Suivi, les chevaux et leurs propriétaires dans Mon écurie, les
 * prestations avec leur prix. Ce qu'on ajoute pour combler le manque se pose
 * sur les mêmes lignes, qui deviennent les sous-objectifs du mois. La pause
 * garde tout. Calcul : lib/domain/programme.ts ; feuilles : programme-feuilles.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Ic, eur } from "@/components/carnet/ui";
import { Redirect } from "@/components/bs/redirect";
import { FeuilleFrais, FeuilleAutreFrais, FeuillePension, FeuillePrestation, FeuilleNouveau, type Rentree } from "@/components/da/programme-feuilles";
import { ProgrammeScene } from "@/components/da/programme-scene";
import { imgVoyage } from "@/components/da/voyage";
import { esc } from "@/components/bs/ui";
import { estFraisCat } from "@/components/bs/parcours";
import { nomAffiche } from "@/lib/domain/noms-categories";
import { estimationDuPoste } from "@/lib/domain/recurring";
import { PENSIONS_IDEES, PRESTATIONS_IDEES, calculer, dejaLa, etapesUtiles, habituelDuPlanning, moisVise, poserPlan, prixPrestation, sansNom, type Calcul, type Ligne } from "@/lib/domain/programme";
import { PROGRAMME_NEUF, questionDe, repondues, type Etape } from "@/lib/domain/programme-etat";
import { proposee } from "@/lib/domain/plus";
import { nomDuMois } from "@/lib/domain/objectifs";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { usePeriodStore } from "@/stores/period-store";
import { useUiStore } from "@/stores/ui-store";
import { quitterPleinEcran } from "@/lib/arrivee";
import { localToday } from "@/lib/utils/local-date";
import { currentPeriod } from "@/lib/utils/period";
import { QUATRE_PARTIES } from "@/lib/fonctions";
import "@/app/carnet/programme.css";

const TOI_DEPART = 1200;
const TOI_PAS = 50;
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pl = (n: number, un: string, des: string) => `${n} ${n > 1 ? des : un}`;

type Feuille = { k: "frais"; id: string } | { k: "autre" } | { k: "rentree"; r: Rentree; neuf?: boolean } | { k: "nouveau" };

export function Programme() {
  const pret = useDataStore((s) => s.hydrated);
  if (!QUATRE_PARTIES) return <Redirect to="/accueil" />;
  return pret ? <Parcours /> : null;
}

function Parcours() {
  const router = useRouter();
  const data = useDataStore();
  const pg = useSettingsStore((s) => s.programme) ?? PROGRAMME_NEUF;
  const commence = useSettingsStore((s) => !!s.programme && !s.programme.fini);
  const setProgramme = useSettingsStore((s) => s.setProgramme);
  const objective = useSettingsStore((s) => s.objective);
  const setObjective = useSettingsStore((s) => s.setObjective);
  const say = useUiStore((s) => s.say);
  const [feuille, setFeuille] = useState<Feuille | null>(null);
  const today = localToday();
  const mois = moisVise(today);
  const period = useMemo(() => currentPeriod(), []);

  const toi = objective;
  const c = calculer(data, pg, toi, today);
  const aNommer = data.horses.filter(sansNom);
  // L'écran des noms reste dans le chemin tant qu'on y est : nommer le dernier cheval ne le fait pas sauter.
  const suite = etapesUtiles(c, aNommer.length > 0 || pg.etape === "noms");
  const e: Etape = commence ? pg.etape : "frais";

  // Commencer : ce que l'app sait déjà est repris (frais, pensions, ce qui se vend d'après le planning).
  const commencer = () => {
    setProgramme({ ...PROGRAMME_NEUF, at: today, habituel: { ...pg.habituel, ...habituelDuPlanning(data, today.slice(0, 7)) } });
  };
  const aller = (etape: Etape) => {
    setProgramme({ etape, at: today, besoin: repondues(etape) >= 1 ? c.besoin : null, rentre: repondues(etape) >= 2 ? c.rentre : null });
  };
  const i = suite.indexOf(e);
  const suivant = () => {
    if (e === "toi" && objective <= 0) return;
    if (e === "frais" && objective <= 0) setObjective(TOI_DEPART);
    aller(suite[Math.min(suite.length - 1, i + 1)]);
  };
  const retour = () => aller(suite[Math.max(0, i - 1)]);
  const pause = () => {
    setProgramme({ at: today, besoin: repondues(e) >= 1 ? c.besoin : null, rentre: repondues(e) >= 2 ? c.rentre : null });
    say("Tes réponses sont gardées. Tu pourras reprendre depuis l’Accueil.");
    quitterPleinEcran();
    router.push("/accueil");
  };
  const terminer = () => {
    const avant = data.objectifs ?? [];
    useDataStore.setState({ objectifs: poserPlan(avant, mois, c) });
    setProgramme({ fini: mois, at: today, besoin: c.besoin, rentre: c.rentre });
    usePeriodStore.getState().reset();
    const p = currentPeriod();
    const [y, m] = mois.split("-").map(Number);
    usePeriodStore.getState().step(y * 12 + m - (p.year * 12 + p.month));
    say(`Objectif de ${esc(nomDuMois(mois))} enregistré : <strong>${esc(eur(c.besoin))}</strong>.`, () => {
      useDataStore.setState({ objectifs: avant });
      setProgramme({ fini: undefined });
    });
    quitterPleinEcran();
    router.push("/argent#objectifs");
  };

  // Un nouvel écran : on repart d'en haut, et la lecture vocale lit son titre.
  const haut = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    haut.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [e, commence]);

  if (!commence) {
    return (
      <Cadre tete={<BoutonTete onClick={() => (quitterPleinEcran(), router.push("/accueil"))}>Retour</BoutonTete>} scene={<ProgrammeScene lieu={0} />} pied={<button type="button" className="btn pg-btn" onClick={commencer}>Commencer</button>}>
        <div ref={haut}>
          <h1 tabIndex={-1}>Ton objectif en trois questions</h1>
          <ul className="pg-q3">
            <li>
              <b>De combien as-tu besoin ?</b>
              <p>Les frais de l’écurie, et ce que tu veux garder pour toi.</p>
            </li>
            <li>
              <b>Combien rentre déjà ?</b>
              <p>Tes pensions, tes cours et le reste.</p>
            </li>
            <li>
              <b>Combien te manque-t-il ?</b>
              <p>Tu choisis ce que tu peux ajouter.</p>
            </li>
          </ul>
          <p className="pg-sous">Compte une dizaine de minutes. Tu peux t’arrêter quand tu veux, tes réponses sont gardées.</p>
        </div>
      </Cadre>
    );
  }

  const manqueSeul = c.besoin - c.rentre;
  const chevaux = data.horses.filter((h) => !h.isArchived).length;
  const clients = (data.people ?? []).filter((x) => x.active).length;

  let corps: ReactNode = null;
  let cta = "Continuer";
  let ok = true;
  let lien: ReactNode = null;
  let action = suivant;
  let scene: ReactNode = null;

  if (e === "frais") {
    const cats = data.expenseCategories.filter((x) => !x.isDirect && (!estFraisCat(x.name) || estimationDuPoste(data, x.id, period) > 0));
    ok = c.frais > 0;
    corps = (
      <>
        <h1 tabIndex={-1}>Quels sont les frais de l’écurie ?</h1>
        <p className="pg-sous">Touche une ligne et indique un montant, même approximatif.</p>
        <div className="pg-tuiles">
          {cats.map((x) => {
            const v = estimationDuPoste(data, x.id, period);
            return <Tuile key={x.id} nom={estFraisCat(x.name) ? "Total des frais" : nomCourt(x.name)} valeur={v > 0 ? eur(v) : null} onClick={() => setFeuille({ k: "frais", id: x.id })} />;
          })}
          <Tuile nom="Un autre frais" valeur={null} onClick={() => setFeuille({ k: "autre" })} />
        </div>
        {c.fraisChevaux > 0 && <p className="pg-note">Avec {eur(c.fraisChevaux)} par mois déjà notés sur tes chevaux.</p>}
      </>
    );
  } else if (e === "toi") {
    const msa = data.expenseCategories.some((x) => /^msa/i.test(x.name) && estimationDuPoste(data, x.id, period) > 0);
    ok = objective > 0;
    corps = (
      <>
        <h1 tabIndex={-1}>Combien veux-tu garder pour toi ?</h1>
        <p className="pg-sous">Chaque mois, une fois les frais de l’écurie payés.</p>
        <p className="pg-grand" aria-hidden="true">
          {eur(toi)}
        </p>
        <input className="pg-curseur" type="range" min={0} max={Math.max(4000, Math.ceil(toi / 1000) * 1000)} step={TOI_PAS} value={toi} aria-label="Ce que tu gardes par mois" aria-valuetext={eur(toi)} onChange={(ev) => setObjective(Number(ev.target.value))} />
        <p className="pg-note centre">{msa ? "Ta MSA est déjà dans les frais. Pense aussi à ton impôt." : "Ta MSA n’est pas dans les frais : prévois de quoi la payer, ainsi que ton impôt."}</p>
      </>
    );
  } else if (e === "objectif") {
    scene = <ProgrammeScene lieu={1} />;
    cta = "Voir ce qui rentre";
    lien = <Arreter onClick={pause} />;
    corps = (
      <>
        <h1 tabIndex={-1}>Voici ton objectif.</h1>
        <div className="pg-add" role="img" aria-label={`Frais ${eur(c.frais)} plus pour toi ${eur(toi)} égale objectif ${eur(c.besoin)}`}>
          <div>
            <small>Frais</small>
            <b>{eur(c.frais)}</b>
          </div>
          <span>+</span>
          <div>
            <small>Pour toi</small>
            <b>{eur(toi)}</b>
          </div>
          <span>=</span>
          <div className="r">
            <small>Objectif</small>
            <b>{eur(c.besoin)}</b>
          </div>
        </div>
        <p className="pg-sous">Chaque mois, l’écurie doit rapporter {eur(c.besoin)}. On regarde maintenant ce qui rentre déjà.</p>
      </>
    );
  } else if (e === "rentre") {
    ok = c.rentre > 0;
    const noms = c.lignes.map((l) => l.nom);
    const prests = (data.prestations ?? []).filter((p) => p.active && proposee(p, data) && !c.lignes.some((l) => l.id === p.id));
    const idees = PRESTATIONS_IDEES.filter((n) => !dejaLa([...noms, ...prests.map((p) => p.label)], n));
    corps = (
      <>
        <h1 tabIndex={-1}>Qu’est-ce qui te rapporte de l’argent ?</h1>
        <p className="pg-sous">Touche une ligne, puis indique le prix et le nombre.</p>
        <div className="pg-tuiles">
          {c.lignes.filter((l) => l.pension && l.n > 0).map((l) => <Tuile key={l.id} nom={l.nom} valeur={eur(l.montant)} onClick={() => setFeuille({ k: "rentree", r: { t: "pension", nom: l.nom, ligne: l } })} />)}
          {PENSIONS_IDEES.filter((n) => !noms.includes(n)).map((n) => <Tuile key={n} nom={n} valeur={null} onClick={() => setFeuille({ k: "rentree", r: { t: "pension", nom: n } })} />)}
          {c.lignes.filter((l) => !l.pension && l.n > 0).map((l) => <Tuile key={l.id} nom={l.nom} valeur={eur(l.montant)} onClick={() => setFeuille({ k: "rentree", r: { t: "prestation", nom: l.nom, id: l.id, prix: l.prix, n: l.n } })} />)}
          {prests.map((p) => <Tuile key={p.id} nom={p.label} valeur={null} onClick={() => setFeuille({ k: "rentree", r: { t: "prestation", nom: p.label, id: p.id, prix: prixPrestation(p, data) } })} />)}
          {idees.map((n) => <Tuile key={n} nom={n} valeur={null} onClick={() => setFeuille({ k: "rentree", r: { t: "prestation", nom: n } })} />)}
          <Tuile nom="Autre chose" valeur={null} onClick={() => setFeuille({ k: "rentree", r: { t: "prestation", nom: "" } })} />
        </div>
        {c.regulier > 0 && <p className="pg-note">Avec {eur(c.regulier)} par mois de forfaits et de recettes régulières, déjà comptés.</p>}
      </>
    );
  } else if (e === "noms") {
    cta = "Continuer";
    corps = <Noms />;
  } else if (e === "manque") {
    scene = <ProgrammeScene lieu={2} />;
    cta = manqueSeul > 0 ? "Voir ce que je peux ajouter" : "Continuer";
    lien = <Arreter onClick={pause} />;
    corps = (
      <>
        <h1 tabIndex={-1}>{manqueSeul > 0 ? `Il te manque ${eur(manqueSeul)}.` : "Ton objectif est déjà atteint."}</h1>
        <p className="pg-sous">{manqueSeul > 0 ? `${eur(c.rentre)} rentrent sur ${eur(c.besoin)}. Regarde maintenant comment trouver le reste.` : `${eur(c.rentre)} rentrent dans un mois normal, pour ${eur(c.besoin)} à couvrir.`}</p>
        {chevaux > 0 && (
          <p className="pg-acquis">
            <Ic n="ck" className="" />
            <span>
              {pl(chevaux, "cheval est", "chevaux sont")} dans Mon écurie{clients ? `, avec ${pl(clients, "client", "clients")}` : ""}.
            </span>
          </p>
        )}
      </>
    );
  } else if (e === "ajouter") {
    cta = c.manque > 0 ? "Continuer quand même" : "Garder cet objectif";
    const pris = c.lignes.filter((l) => l.plus > 0);
    const changer = (l: Ligne, d: number) => {
      const plan = { ...pg.plan, [l.id]: Math.max(0, l.plus + d) };
      if (!plan[l.id]) delete plan[l.id];
      setProgramme({ plan });
    };
    corps = (
      <>
        <h1 tabIndex={-1}>Que peux-tu ajouter ?</h1>
        <p className="pg-sous">{pris.length ? `${pris.some((l) => l.pension) ? "Une pension de plus, c’est une place et du foin en plus. " : ""}${pris.some((l) => !l.pension) ? "Le reste te demande du temps. " : ""}Choisis ce qui te paraît possible.` : "Appuie sur + sur les lignes que tu peux augmenter. La partie jaune montre ce que tu ajoutes."}</p>
        <ul className="pg-lignes">
          {c.lignes.map((l) => (
            <li key={l.id}>
              <div>
                <b>{l.nom}</b>
                <p>
                  {l.n ? `${l.n} aujourd’hui, à ` : "nouveau, à "}
                  {eur(l.prix)}
                </p>
              </div>
              <span className="pg-pas">
                <button type="button" aria-label={`Un de moins : ${l.nom}`} disabled={!l.plus} onClick={() => changer(l, -1)}>
                  −
                </button>
                <em aria-live="polite">{l.plus ? `+${l.plus}` : 0}</em>
                <button type="button" aria-label={`Un de plus : ${l.nom}`} disabled={!l.prix} onClick={() => changer(l, 1)}>
                  +
                </button>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" className="pg-ajout" onClick={() => setFeuille({ k: "nouveau" })}>
          <Ic n="plus" className="" /> Quelque chose de nouveau
        </button>
      </>
    );
  } else {
    cta = "Voir mon mois";
    action = terminer;
    corps = (
      <>
        <section className="pg-moment">
          <div>
            <h1 tabIndex={-1}>
              {majuscule(nomDuMois(mois))} : {eur(c.besoin)}.
            </h1>
            <p>Ton objectif est prêt.</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imgVoyage("accueil")} alt="" width={900} height={500} />
        </section>
        {c.lignes.some((l) => l.n + l.plus > 0) && (
          <>
            <h2>Pour y arriver, tu vises</h2>
            <ul className="pg-lignes">
              {c.lignes.filter((l) => l.n + l.plus > 0).map((l) => (
                <li key={l.id}>
                  <b>{l.nom}</b>
                  <b>
                    {l.n + l.plus}
                    {l.plus > 0 && <small>{l.n ? `, dont ${l.plus} de plus` : ", nouveau"}</small>}
                  </b>
                </li>
              ))}
            </ul>
          </>
        )}
        {c.manque > 0 && <p className="pg-sous">Il reste {eur(c.manque)} à trouver. Tu pourras compléter plus tard.</p>}
      </>
    );
  }

  return (
    <Cadre
      tete={
        <>
          <BoutonTete onClick={pause} pause>
            Pause
          </BoutonTete>
          {i > 0 && <BoutonTete onClick={retour}>Revenir</BoutonTete>}
        </>
      }
      scene={scene}
      panneau={e === "plan" ? null : <Panneau c={c} e={e} />}
      pied={
        <>
          <button type="button" className="btn pg-btn" disabled={!ok} onClick={action}>
            {cta}
          </button>
          {lien}
        </>
      }
    >
      <div ref={haut} key={e} className="pg-ecran">
        {corps}
      </div>
      {feuille?.k === "frais" && <FeuilleFrais catId={feuille.id} period={period} onClose={() => setFeuille(null)} />}
      {feuille?.k === "autre" && <FeuilleAutreFrais period={period} onClose={() => setFeuille(null)} />}
      {feuille?.k === "rentree" && feuille.r.t === "pension" && <FeuillePension r={feuille.r} neuf={feuille.neuf} onClose={() => setFeuille(null)} />}
      {feuille?.k === "rentree" && feuille.r.t === "prestation" && <FeuillePrestation r={feuille.r} neuf={feuille.neuf} onClose={() => setFeuille(null)} />}
      {feuille?.k === "nouveau" && <FeuilleNouveau lignes={c.lignes} onChoix={(r) => setFeuille({ k: "rentree", r, neuf: true })} onClose={() => setFeuille(null)} />}
    </Cadre>
  );
}

/** Les noms longs des postes, raccourcis pour une tuile (le nom entier est dans la feuille). */
const COURTS: Record<string, string> = { "Remboursement d’emprunt": "Emprunt", "MSA (cotisations sociales)": "MSA", "Vétérinaire et maréchal non refacturés": "Véto et maréchal" };
const nomCourt = (nom: string) => COURTS[nom] ?? nomAffiche(nom);

function Tuile({ nom, valeur, onClick }: { nom: string; valeur: string | null; onClick: () => void }) {
  return (
    <button type="button" className={`pg-tuile${valeur ? " on" : ""}`} onClick={onClick}>
      <span>{nom}</span>
      {valeur && <b>{valeur}</b>}
    </button>
  );
}

function BoutonTete({ onClick, pause, children }: { onClick: () => void; pause?: boolean; children: ReactNode }) {
  return (
    <button type="button" className="pg-tb" onClick={onClick}>
      {pause && (
        <svg viewBox="0 0 14 14" aria-hidden="true">
          <path d="M2 1h4v12H2zM8 1h4v12H8z" />
        </svg>
      )}
      {children}
    </button>
  );
}
const Arreter = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="pg-lien" onClick={onClick}>
    Faire une pause
  </button>
);

function Cadre({ tete, scene, panneau, pied, children }: { tete: ReactNode; scene?: ReactNode; panneau?: ReactNode; pied: ReactNode; children: ReactNode }) {
  return (
    <main className="pg">
      <div className={scene ? undefined : "pg-haut"}>
        <header className="pg-tete">
          {tete}
          {process.env.NEXT_PUBLIC_PREPROD ? (
            <span className="hd2-preprod" role="note" title="Préproduction : données de test">
              Préprod
            </span>
          ) : null}
        </header>
        {!scene && panneau}
      </div>
      {scene}
      {scene && panneau}
      <div className="pg-corps">{children}</div>
      <footer className="pg-pied">{pied}</footer>
    </main>
  );
}

/** Le panneau : les trois questions, celle où l'on est allumée, deux barres à la même échelle. */
function Panneau({ c, e }: { c: Calcul; e: Etape }) {
  const q = questionDe(e);
  const n = repondues(e);
  const x = Math.max(c.besoin, c.rentre + c.plan, 1);
  // Devant la première question, ce qu'elle garde n'est pas encore choisi : on ne montre que les frais.
  const besoin = e === "frais" ? c.frais : c.besoin;
  const lu = (k: number, v: ReactNode, montre: boolean, cls = "") => ({ k, v: montre ? v : "?", vide: !montre, cls });
  const lignes = [
    { ...lu(0, eur(besoin), besoin > 0), l: e === "frais" ? "Il te faut, pour l’écurie" : "Il te faut" },
    { ...lu(1, eur(c.rentre + (n === 2 ? c.plan : 0)), n >= 1 && (c.rentre > 0 || n === 2)), l: n === 2 && c.plan > 0 ? "Il rentrerait" : "Il rentre" },
    { ...lu(2, eur(Math.abs(c.manque)), n === 2, `man${c.manque <= 0 ? " zero" : ""}`), l: n === 2 && c.manque < 0 ? "En plus" : "Il manque" },
  ];
  const pc = (v: number) => `${(v / (e === "frais" ? Math.max(c.frais, 1) : x)) * 100}%`;
  return (
    <ul className="pg-pan" aria-live="polite">
      {lignes.map((l) => (
        <li key={l.k} className={`${l.k === q ? "ici" : ""}${n > l.k ? " ok" : ""} ${l.cls}`}>
          <div className="l">
            <span>{l.l}</span>
            <b className={l.vide ? "vide" : undefined}>{l.v}</b>
          </div>
          {l.k === 0 && (
            <div className="pg-bar" aria-hidden="true">
              <i className="fr" style={{ width: pc(c.frais) }} />
              {e !== "frais" && <i className="to" style={{ width: pc(c.toi) }} />}
            </div>
          )}
          {l.k === 0 && e === "toi" && (
            <div className="leg" aria-hidden="true">
              <em>
                <u className="fr" /> frais
              </em>
              <em>
                <u className="to" /> pour toi
              </em>
            </div>
          )}
          {l.k === 1 && (
            <div className="pg-bar" aria-hidden="true">
              {n >= 1 && <i className="re" style={{ width: pc(c.rentre) }} />}
              {n === 2 && c.plan > 0 && <i className="pl" style={{ width: pc(c.plan) }} />}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Les chevaux posés par un nombre : leur nom, et à qui ils sont. Chaque champ s'enregistre en le quittant. */
function Noms() {
  const horses = useDataStore((s) => s.horses);
  const people = useDataStore((s) => s.people);
  // La liste est figée à l'ouverture : un cheval nommé reste à sa ligne.
  const [ids] = useState(() => horses.filter(sansNom).map((h) => h.id));
  const liste = ids.map((id) => horses.find((h) => h.id === id)).filter((h) => !!h);
  const nommer = (id: string, v: string) => {
    if (v.trim()) useDataStore.getState().updateHorse(id, { name: v.trim() });
  };
  const aQui = (id: string, v: string) => {
    const avant = useDataStore.getState().horses.find((h) => h.id === id)?.ownerName ?? "";
    if (v.trim() !== avant) useDataStore.getState().setOwner(id, v.trim() || null);
  };
  return (
    <>
      <h1 tabIndex={-1}>{liste.length > 1 ? `Comment s’appellent tes ${liste.length} chevaux ?` : "Comment s’appelle ce cheval ?"}</h1>
      <p className="pg-sous">Indique leur nom et leur propriétaire. Tu pourras compléter plus tard.</p>
      <datalist id="pg-clients">
        {(people ?? []).filter((p) => p.active).map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
      <div className="pg-noms">
        {liste.map((h) => (
          <div key={h.id}>
            <input className="input" placeholder={h.name} aria-label={`Nom de ${h.name}`} defaultValue={sansNom(h) ? "" : h.name} autoComplete="off" onBlur={(e) => nommer(h.id, e.target.value)} />
            <input className="input" placeholder="À qui ?" aria-label={`Propriétaire de ${h.name}`} defaultValue={h.ownerName ?? ""} list="pg-clients" autoComplete="off" onBlur={(e) => aQui(h.id, e.target.value)} />
          </div>
        ))}
      </div>
    </>
  );
}
