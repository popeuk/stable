"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Face, Ic } from "@/components/carnet/ui";
import { useFeuille } from "@/components/bs/feuille";
import { imgVoyage } from "@/components/da/voyage";
import { Choix } from "@/components/da/guide-choix";
import { noterVu, type But } from "@/lib/guide";
import { QUATRE_PARTIES } from "@/lib/fonctions";
import { VISITE } from "@/lib/guide-textes";
import { placesAuPre, PIED } from "@/lib/voyage";
import { useSettingsStore } from "@/stores/settings-store";
import "@/app/guide.css";

/**
 * La visite (30 novembre 2026) : cinq lieux, une phrase chacun, un geste à
 * faire pour de vrai, puis « par quoi tu veux commencer ? ». Elle s'ouvre une
 * fois, au premier accueil d'une écurie vide ; elle se relance à la main.
 */
const calme = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const CENTRE = [0.13, 0.33, 0.55, 0.7, 0.9];
/** Des chevaux d'exemple : ce ne sont pas les siens, ils ne portent pas de nom. */
const TROUPEAU = placesAuPre([{ id: "1" }, { id: "2" }, { id: "3" }]);

export function Visite({ fin, auChoix = false, membre = false }: { fin: () => void; auChoix?: boolean; membre?: boolean }) {
  const router = useRouter();
  const setChemin = useSettingsStore((s) => s.setChemin);
  const [i, setI] = useState(auChoix ? VISITE.length : 0);
  const [joue, setJoue] = useState(false);
  const pays = useRef<HTMLDivElement>(null);
  const elle = useRef<HTMLDivElement>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const dernier = i === VISITE.length;
  const e = VISITE[Math.min(i, VISITE.length - 1)];
  const lieu = e.lieu;
  const fermer = () => {
    noterVu({ visite: true });
    fin();
  };
  const cadre = useFeuille(fermer, { verrou: true });

  useLayoutEffect(() => {
    const p = pays.current, el = elle.current, c = p?.parentElement;
    if (!p || !el || !c) return;
    const poser = () => {
      const W = p.clientWidth, w = c.clientWidth;
      p.style.transform = `translate3d(${Math.round(Math.max(w - W, Math.min(0, w / 2 - CENTRE[lieu] * W)))}px,0,0)`;
      el.style.transform = `translate3d(${Math.round(PIED[lieu][0] * W)}px,${Math.round((PIED[lieu][1] - 1) * p.clientHeight)}px,0)`;
    };
    poser();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(poser);
    ro?.observe(c);
    const s = el.firstElementChild as HTMLElement;
    if (lieu && s.animate && !calme()) s.animate([0, 1.6, 0, -1.4, 0].map((d) => ({ transform: `rotate(${d}deg)` })), { duration: 380, iterations: 4 });
    return () => ro?.disconnect();
  }, [lieu]);
  // Le premier rendu se pose sans glisser depuis le bord.
  useEffect(() => {
    const t = setTimeout(() => cadre.current?.setAttribute("data-prete", ""), 60);
    return () => clearTimeout(t);
  }, [cadre]);
  // À chaque pas, la lecture vocale repart du titre.
  useEffect(() => {
    if (i) titre.current?.focus({ preventScroll: true });
    cadre.current?.scrollTo?.(0, 0);
  }, [i, cadre]);

  const choisir = (but: But) => {
    setChemin({ but, passes: [], ferme: false });
    fermer();
    router.push("/accueil");
  };
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="carnet gd-visite" ref={cadre} data-lieu={lieu} data-fin={dernier ? "" : undefined} role="dialog" aria-modal="true" aria-label="La visite de l’app">
      <div className="gd-ciel" aria-hidden="true" />
      <div className="gd-haut">
        <div className="gd-pas" role="img" aria-label={`Étape ${Math.min(i + 1, 5)} sur 5`}>
          {VISITE.map((v, k) => (
            <i key={v.lieu} className={k <= i ? "on" : ""} />
          ))}
        </div>
        {i > 0 && (
          <button type="button" className="gd-passer" onClick={() => (setJoue(false), setI(i - 1))}>
            Retour
          </button>
        )}
        <button type="button" className="gd-passer" onClick={fermer}>
          Passer
        </button>
      </div>
      <div className="gd-mots" key={i}>
        <h2 ref={titre} tabIndex={-1}>
          {dernier ? "C’est à toi." : e.titre}
        </h2>
        <p aria-live="polite">{dernier ? (QUATRE_PARTIES ? "Tes étapes t’attendent sur l’accueil, dans l’ordre." : "Par quoi veux-tu commencer ?") : joue && e.apres ? e.apres : e.texte}</p>
      </div>
      <div className="gd-scene" aria-hidden="true">
        <div className="gd-pays" ref={pays}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="gd-fond" src={imgVoyage("pays")} alt="" />
          {TROUPEAU.map((c) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={c.id} className="gd-cheval" src={imgVoyage(c.pose)} alt="" style={{ left: `${c.x * 100}%`, bottom: `${(1 - c.y) * 100}%`, height: `${c.h * 100}%`, transform: `translateX(-50%) scaleX(${c.sens})` }} />
          ))}
          <div className="gd-elle" ref={elle}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imgVoyage("marche")} alt="" />
          </div>
        </div>
      </div>
      <div className="gd-bas">
        {dernier && QUATRE_PARTIES ? (
          <button type="button" className="gd-avancer" data-pret="" onClick={() => (fermer(), router.push("/accueil"))}>
            Voir mes étapes
            <Ic n="arrow" className="" />
          </button>
        ) : dernier ? (
          <div className="gd-choix">
            <Choix choisir={choisir} />
            <button type="button" className="gd-seul" onClick={fermer}>
              Je préfère regarder d’abord
            </button>
          </div>
        ) : (
          <>
            {e.jeu && <Jeu key={e.jeu} k={e.jeu} joue={joue} jouer={() => setJoue(true)} geste={e.geste!} />}
            <button type="button" className="gd-avancer" onClick={() => (setJoue(false), membre && i === VISITE.length - 1 ? fermer() : setI(i + 1))} data-pret={!e.jeu || joue ? "" : undefined}>
              {i === 0 ? "Faire la visite, une minute" : !e.jeu || joue ? (i === VISITE.length - 1 ? (membre ? "Fermer" : "Commencer") : "Avancer") : "Continuer sans essayer"}
              <Ic n="arrow" className="" />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Le geste de chaque lieu, à faire pour de vrai. Toujours marqué « exemple ». */
function Jeu({ k, joue, jouer, geste }: { k: "valider" | "cheval" | "mois" | "lettre"; joue: boolean; jouer: () => void; geste: string }) {
  return (
    <button type="button" className={`gd-jeu ${k}`} data-joue={joue ? "" : undefined} onClick={jouer}>
      <em>exemple</em>
      {k === "valider" && (
        <>
          <span className="t">
            <b>Cours de Sirius</b>
            <small>10 h, dans la carrière</small>
          </span>
          <span className="v">
            {joue ? (
              <>
                <Ic n="ck" className="" /> +35 €
              </>
            ) : (
              geste
            )}
          </span>
        </>
      )}
      {k === "cheval" && (
        <>
          <Face horse={{ id: "g", name: "Sirius", coat: "alezan" }} size={64} />
          <span className="t">
            <b>Sirius</b>
            <small>{joue ? "pension 490 €, soins et foin 415 €" : geste}</small>
          </span>
          <span className="n">{joue ? "+75 €" : "?"}</span>
        </>
      )}
      {k === "mois" && (
        <>
          <span className="t">
            <b>{joue ? "4 200 € sur 5 000 €" : geste}</b>
            <small>{joue ? "il te manque 800 €" : "ton objectif du mois"}</small>
          </span>
          <span className="j" aria-hidden="true">
            <i />
          </span>
        </>
      )}
      {k === "lettre" && (
        <span className="l">
          <span className="t">
            <b>{joue ? "« Bonjour, une place pour ma jument ? »" : geste}</b>
            <small>{joue ? "Une cavalière, depuis ta fiche bestable.fr" : "une demande t’attend"}</small>
          </span>
          <Ic n="mail" className="" />
        </span>
      )}
    </button>
  );
}
