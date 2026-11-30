"use client";

/**
 * Le parcours de l'audit (1er décembre 2026, choix de Samuel) : la visite du
 * cavalier (comprendre), trois leviers (décider), la correction (agir). Plein
 * écran, hors de la coque, comme le programme « ton objectif ». Les règles :
 * lib/audit/parcours.ts. Les réponses sont gardées avec les données de l'écurie.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ic } from "@/components/carnet/ui";
import { Redirect } from "@/components/bs/redirect";
import { scene, usePresence } from "@/components/bs/presence";
import { useGrille } from "@/components/da/grille-audit";
import { useAuditEnLigne, type AuditEnLigne } from "@/lib/account/audit-en-ligne";
import { choixDe, cle, corrections, leviers, lignesDuCavalier, progres, SOUS_FAMILLE, verdict, visite, type Barre, type Fait, type Famille, type Levier } from "@/lib/audit/parcours";
import { secteurDe } from "@/lib/prix-secteur";
import { QUATRE_PARTIES } from "@/lib/fonctions";
import { quitterPleinEcran } from "@/lib/arrivee";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import "@/app/carnet/programme.css";
import "@/app/carnet/audit-parcours.css";

/** L'audit fini et ce que le parcours en tire ; null tant qu'il n'y en a pas. */
export function useParcours() {
  const { fiche } = usePresence();
  const { lignes } = useGrille();
  const etat = useAuditEnLigne((s) => s.etat);
  const donnees = useAuditEnLigne((s) => s.donnees);
  const d = donnees?.dernier;
  if (!d || d.statut !== "pret" || !d.resultat) return { etat, p: null };
  const audit = d as AuditEnLigne;
  const vues = lignesDuCavalier(audit, lignes);
  const entree = { audit, lignes: vues, secteur: secteurDe(fiche?.code_postal) };
  const tous = leviers(entree);
  return { etat, p: { audit, entree, tous, trois: tous.slice(0, 3), ensuite: tous.slice(3), arrets: visite(entree), dit: verdict(entree, tous.length), bouge: progres(donnees?.historique, vues) } };
}
type P = NonNullable<ReturnType<typeof useParcours>["p"]>;

export function ParcoursAudit() {
  const pret = useDataStore((s) => s.hydrated);
  const { etat, p } = useParcours();
  if (!QUATRE_PARTIES) return <Redirect to="/accueil" />;
  if (!pret) return null;
  if (!p) return etat === "off" || etat === "charge" ? null : <Redirect to="/te-trouver" />;
  return <Ecrans p={p} />;
}

function Ecrans({ p }: { p: P }) {
  const router = useRouter();
  const params = useSearchParams();
  const pas = params.get("pas") ?? "leviers";
  const levier = p.tous.find((l) => l.k === params.get("l"));
  const reponses = useDataStore((s) => s.reponsesAudit);
  const set = useDataStore((s) => s.setReponseAudit);
  const aller = (q: string) => router.push(`/ton-audit?${q}`);
  const sortir = () => {
    quitterPleinEcran();
    router.push("/te-trouver");
  };
  const haut = useRef<HTMLDivElement>(null);
  const ici = `${pas}${levier?.k ?? ""}`;
  useEffect(() => {
    window.scrollTo(0, 0);
    haut.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [ici]);
  const fait = (k: Famille) => !!reponses?.[cle.levier(p.audit.id, k)];

  if (pas === "visite" && p.arrets.length)
    return (
      <Visite
        p={p}
        fermer={sortir}
        finir={() => {
          set(cle.visite(p.audit.id), "vue");
          aller("pas=leviers");
        }}
      />
    );
  if (pas === "corriger" && p.audit.resultat?.desaccords?.length) return <Corriger p={p} retour={() => aller("pas=leviers")} />;
  if (pas === "levier" && levier) return <UnLevier p={p} l={levier} fait={fait(levier.k)} retour={() => aller("pas=leviers")} corriger={() => aller("pas=corriger")} />;

  const suivant = p.trois.find((l) => !fait(l.k));
  const nFaits = p.trois.filter((l) => fait(l.k)).length;
  return (
    <Cadre retour={sortir} mot="Fermer" refHaut={haut} pied={suivant ? <button type="button" className="btn pg-btn" onClick={() => aller(`pas=levier&l=${suivant.k}`)}>{nFaits ? "Passer au suivant" : "Commencer par le premier"}</button> : <button type="button" className="btn pg-btn" onClick={sortir}>Revenir à l’app</button>} vert={<><h1 tabIndex={-1}>{p.dit.titre}</h1><p>{p.dit.sous}</p></>}>
      {(p.bouge.mieux.length > 0 || p.bouge.moins.length > 0) && (
        <section className="apa-bouge" aria-label="Depuis l’audit d’avant">
          <b>Depuis l’audit d’avant</b>
          {p.bouge.mieux.map((t) => <p key={t} className="ok"><Signe ok />{t}</p>)}
          {p.bouge.moins.map((t) => <p key={t}><Signe />{t}</p>)}
        </section>
      )}
      <ol className="apa-leviers">
        {p.trois.map((l) => (
          <li key={l.k}>
            <Link href={`/ton-audit?pas=levier&l=${l.k}`} className={fait(l.k) ? "fait" : undefined}>
              <span>
                <small>{SOUS_FAMILLE[l.k]}</small>
                <b>{l.titre}</b>
                <em>{fait(l.k) ? "Noté comme fait. Le prochain audit vérifie." : l.sous}</em>
              </span>
              {fait(l.k) ? <Signe ok /> : <Ic n="chev" className="" />}
            </Link>
          </li>
        ))}
      </ol>
      {p.ensuite.length > 0 && (
        <details className="apa-plus">
          <summary>Ensuite, si tu as le temps<Ic n="chev" className="" /></summary>
          <ul>
            {p.ensuite.map((l) => (
              <li key={l.k}>
                <Link href={`/ton-audit?pas=levier&l=${l.k}`}>{l.titre}<Ic n="chev" className="" /></Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {p.arrets.length > 0 && <button type="button" className="pg-lien" onClick={() => aller("pas=visite")}>Revoir la visite du cavalier</button>}
      <p className="apa-note">Relevé du {jour(p.audit.termine)}. Les leviers suivent l’ordre où un cavalier les rencontre. On ne sait pas encore ce que chacun rapporte : on ne promet rien.</p>
    </Cadre>
  );
}

const jour = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "");

function Visite({ p, fermer, finir }: { p: P; fermer: () => void; finir: () => void }) {
  const [i, setI] = useState(0);
  const n = p.arrets.length;
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    titre.current?.focus({ preventScroll: true });
  }, [i]);
  if (i >= n) {
    const avance = p.arrets.filter((a) => a.avance).length;
    return (
      <Cadre retour={() => setI(n - 1)} mot="Retour" vert={<><h1 tabIndex={-1} ref={titre}>Voilà sa visite</h1><p>{avance === n ? "Il avance à chaque arrêt." : `Il avance ${avance} fois, il hésite ${n - avance} fois.`}</p></>} pied={<button type="button" className="btn pg-btn" onClick={finir}>Voir mes leviers</button>}>
        <ul className="apa-bilan">
          {p.arrets.map((a) => (
            <li key={a.k}><Signe ok={a.avance} /><span><b>{a.titre}.</b> {a.verdict}</span></li>
          ))}
        </ul>
      </Cadre>
    );
  }
  const a = p.arrets[i];
  return (
    <Cadre
      retour={i ? () => setI(i - 1) : fermer}
      mot={i ? "Retour" : "Fermer"}
      scene={
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="apa-scene" src={scene(a.image)} alt="" width={1000} height={671} />
          <div className="apa-pas" role="img" aria-label={`Arrêt ${i + 1} sur ${n}`}>
            {p.arrets.map((x, k) => <i key={x.k} className={k <= i ? "on" : undefined} />)}
          </div>
        </>
      }
      pied={<button type="button" className="btn pg-btn" onClick={() => setI(i + 1)}>{i === n - 1 ? "Voir le bilan" : "Continuer sa visite"}</button>}
    >
      <div key={a.k} className="pg-ecran">
        <h1 tabIndex={-1} ref={titre}>{a.titre}</h1>
        {a.barres && <Prix barres={a.barres} note={a.note} />}
        <Faits faits={a.faits} />
        <p className="apa-verdict"><Signe ok={a.avance} /><span>{a.verdict}</span></p>
      </div>
    </Cadre>
  );
}

function UnLevier({ p, l, fait, retour, corriger }: { p: P; l: Levier; fait: boolean; retour: () => void; corriger: () => void }) {
  const set = useDataStore((s) => s.setReponseAudit);
  const guide = l.k === "version" && !!p.audit.resultat?.desaccords?.length;
  const marquer = () => {
    set(cle.levier(p.audit.id, l.k), fait ? "" : new Date().toISOString().slice(0, 10));
    retour();
  };
  return (
    <Cadre retour={retour} mot="Mes leviers" vert={<><h1 tabIndex={-1}>{l.titre}</h1><p>{SOUS_FAMILLE[l.k]}</p></>} pied={guide && !fait ? <button type="button" className="btn pg-btn" onClick={corriger}>Remettre d’accord</button> : <button type="button" className={`btn pg-btn${fait ? " line" : ""}`} onClick={marquer}>{fait ? "Ce n’est pas encore fait" : "C’est fait"}</button>}>
      <h2 className="apa-h">La preuve</h2>
      {l.barres && <Prix barres={l.barres} note={l.note} />}
      <Faits faits={l.faits} />
      <h2 className="apa-h">Ce que ça veut dire</h2>
      <p className="apa-sens">{l.sens}</p>
      {l.gestes.length > 0 && <h2 className="apa-h">Quoi faire</h2>}
      {l.gestes.map((g) => (
        <article key={g.id} className="apa-geste">
          <b>{g.titre}</b>
          <small>{[g.qui, g.effort].filter(Boolean).join(" · ")}</small>
          {g.texte && <Texte texte={g.texte} />}
          {g.pages.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer">{u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 48)}</a>)}
        </article>
      ))}
      <p className="apa-note">Le prochain audit relit ces pages et te dit ce qui a changé.</p>
    </Cadre>
  );
}

function Corriger({ p, retour }: { p: P; retour: () => void }) {
  const d = p.audit.resultat!.desaccords!;
  const id = p.audit.id;
  const gardees = useDataStore((s) => s.reponsesAudit);
  const set = useDataStore((s) => s.setReponseAudit);
  const [fin, setFin] = useState(false);
  const [autre, setAutre] = useState<number | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    titre.current?.focus({ preventScroll: true });
  }, [fin]);
  const rep: Record<number, string | undefined> = {};
  d.forEach((_, i) => (rep[i] = gardees?.[cle.desaccord(id, i)]));
  const reste = d.filter((_, i) => !rep[i]).length;
  if (fin) {
    const c = corrections(d, rep);
    return (
      <Cadre retour={() => setFin(false)} mot="Mes réponses" vert={<><h1 tabIndex={-1} ref={titre}>{c.length ? "Tes corrections sont prêtes" : "Tout est d’accord"}</h1><p>{c.length > 1 ? `${c.length} corrections, page par page.` : c.length ? "Une correction." : "Rien à changer avec ces réponses."}</p></>} pied={<button type="button" className="btn pg-btn" onClick={() => (set(cle.levier(id, "version"), new Date().toISOString().slice(0, 10)), retour())}>C’est corrigé</button>}>
        {c.map((x, i) => (
          <article key={i} className="apa-geste">
            <b>{x.ou}</b>
            <Texte texte={x.texte} />
            {/be ?stable/i.test(x.ou) ? <Link href="/ma-fiche?partie=places" onClick={quitterPleinEcran}>Ouvrir ma fiche</Link> : x.url ? <a href={x.url} target="_blank" rel="noreferrer">Ouvrir la page</a> : null}
          </article>
        ))}
        <p className="apa-note">Le prochain audit relit ces pages.</p>
      </Cadre>
    );
  }
  return (
    <Cadre retour={retour} mot="Mes leviers" vert={<><h1 tabIndex={-1} ref={titre}>Quelle est la bonne réponse ?</h1><p>Touche-la, on prépare la correction de chaque page.</p></>} pied={<button type="button" className="btn pg-btn" disabled={reste > 0} onClick={() => setFin(true)}>{reste ? `Encore ${reste} à toucher` : "Voir mes corrections"}</button>}>
      {d.map((x, i) => {
        const choix = choixDe(x);
        const libre = rep[i] && !choix.some((c) => c.cle === rep[i]);
        return (
          <fieldset key={i} className="apa-q">
            <legend>{x.question}</legend>
            <div>
              {choix.map((c) => (
                <button key={c.cle} type="button" aria-pressed={rep[i] === c.cle} onClick={() => (set(cle.desaccord(id, i), c.cle), setAutre(null))}>
                  <b>{c.valeur}</b>
                  <small>{c.sous}</small>
                </button>
              ))}
            </div>
            {x.valeurs.length > 1 &&
              (autre === i || libre ? (
                <label className="field">
                  <span>La bonne réponse</span>
                  <input className="input" defaultValue={libre ? rep[i] : ""} onChange={(e) => set(cle.desaccord(id, i), e.target.value)} />
                </label>
              ) : (
                <button type="button" className="apa-autre" onClick={() => (set(cle.desaccord(id, i), ""), setAutre(i))}>Une autre réponse</button>
              ))}
          </fieldset>
        );
      })}
    </Cadre>
  );
}

function Texte({ texte }: { texte: string }) {
  const say = useUiStore((s) => s.say);
  const ref = useRef<HTMLParagraphElement>(null);
  const copier = () => {
    const secours = () => {
      const r = document.createRange();
      r.selectNodeContents(ref.current!);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(r);
      say("Le texte est sélectionné : copie-le.");
    };
    if (!navigator.clipboard) return secours();
    navigator.clipboard.writeText(texte).then(() => say("Texte copié."), secours);
  };
  return (
    <div className="apa-texte">
      <p ref={ref}>{texte}</p>
      <button type="button" onClick={copier}>Copier</button>
    </div>
  );
}

function Prix({ barres, note }: { barres: Barre[]; note?: string }) {
  const max = Math.max(...barres.map((b) => b.prix));
  return (
    <>
      <ul className="apa-prix">
        {barres.map((b) => (
          <li key={b.nom} className={b.moi ? "moi" : undefined}>
            <span>{b.nom}</span>
            <b>{b.prix.toLocaleString("fr-FR")} €</b>
            <i style={{ width: `${(b.prix / max) * 100}%` }} aria-hidden="true" />
          </li>
        ))}
      </ul>
      {note && <p className="apa-note">{note}</p>}
    </>
  );
}

function Faits({ faits }: { faits: Fait[] }) {
  if (!faits.length) return null;
  return (
    <ul className="apa-faits">
      {faits.map((f, i) => (
        <li key={i} className={f.mauvais ? "ko" : undefined}><span>{f.ou}</span><b>{f.valeur}</b></li>
      ))}
    </ul>
  );
}

function Signe({ ok }: { ok?: boolean }) {
  return (
    <svg className={`apa-s${ok ? " ok" : ""}`} viewBox="0 0 24 24" role="img" aria-label={ok ? "Tient" : "À revoir"}>
      <circle cx="12" cy="12" r="9.5" />
      <path d={ok ? "M7.8 12.4l2.9 2.8 5.6-6" : "M12 7v6M12 16.6v.2"} />
    </svg>
  );
}

function Cadre({ retour, mot, vert, scene: image, pied, children, refHaut }: { retour: () => void; mot: string; vert?: ReactNode; scene?: ReactNode; pied: ReactNode; children: ReactNode; refHaut?: React.RefObject<HTMLDivElement | null> }) {
  return (
    <main className="pg apa" ref={refHaut}>
      <header className="pg-tete">
        <button type="button" className="pg-tb" onClick={retour}>{mot}</button>
        {process.env.NEXT_PUBLIC_PREPROD ? <span className="hd2-preprod" role="note" title="Préproduction : données de test">Préprod</span> : null}
      </header>
      {image}
      {vert && <div className="apa-vert">{vert}</div>}
      <div className="pg-corps">{children}</div>
      <footer className="pg-pied">{pied}</footer>
    </main>
  );
}
