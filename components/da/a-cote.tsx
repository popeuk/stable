"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Ic, eur } from "@/components/carnet/ui";
import { ContactOuvrir, MAILTO_CONTACT, TEXTE_REPLI } from "@/components/bs/contact";
import { FeuilleBas } from "@/components/bs/feuille-bas";
import { withBase } from "@/components/bs/ui";
import { useVuDuGuide } from "@/components/da/guide";
import { imgVoyage } from "@/components/da/voyage";
import { estMembre, lireVu, noterVu, ouvrirVisite } from "@/lib/guide";
import { QUATRE_PARTIES } from "@/lib/fonctions";
import { useSettingsStore } from "@/stores/settings-store";
import { lieuDuGuide, type Lieu } from "@/lib/guide-textes";
import { monthBreakdown } from "@/lib/domain/ticket";
import { currentPeriod } from "@/lib/utils/period";
import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import "@/app/guide.css";

/**
 * À côté de toi (30 novembre 2026) : la gérante en papier, en bas à gauche des
 * écrans. Une phrase à la première visite d'un onglet, puis on la touche :
 * à quoi sert l'écran, trois choses à y faire, et ses vrais chiffres en clair.
 * Elle s'efface quand on fait défiler, se tait sous une feuille, et se masque.
 */
const occupe = () => !!document.querySelector('.sheet-wrap.open, [role="dialog"][aria-modal="true"], .toast');
const adresse = (path: string) => path.replace(/(.)\/$/, "$1") + window.location.search;

/** `muet` : l'Accueil montre déjà le chemin, elle attend qu'on la touche. */
export function ACote({ path, muet }: { path: string; muet: boolean }) {
  const vu = useVuDuGuide();
  const noter = useUiStore((x) => x.noterOpen);
  const l = lieuDuGuide(adresse(path));
  if (!l || vu.cache || noter) return null;
  return <Elle key={l.id} l={l} dit={muet || !l.bulle || (vu.dits ?? []).includes(l.id)} path={path} />;
}

function Elle({ l, dit, path }: { l: Lieu; dit: boolean; path: string }) {
  const [parle, setParle] = useState(false);
  const [ouvert, setOuvert] = useState<Lieu | null>(null);
  const [bouge, setBouge] = useState(false);
  // Un temps pour que l'écran se pose ; jamais par-dessus une feuille ou un message.
  useEffect(() => {
    if (dit) return;
    let t: ReturnType<typeof setTimeout>;
    const essayer = () => (occupe() ? (t = setTimeout(essayer, 800)) : setParle(true));
    t = setTimeout(essayer, 1100);
    return () => clearTimeout(t);
  }, [dit]);
  // Elle laisse lire : elle s'efface pendant qu'on fait défiler.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    let y = window.scrollY;
    const s = () => {
      if (Math.abs(window.scrollY - y) < 12) return;
      y = window.scrollY;
      setBouge(true);
      clearTimeout(t);
      t = setTimeout(() => setBouge(false), 650);
    };
    window.addEventListener("scroll", s, { passive: true });
    return () => {
      window.removeEventListener("scroll", s);
      clearTimeout(t);
    };
  }, []);
  const taire = () => {
    setParle(false);
    if (l.bulle) noterVu({ dits: [...new Set([...(lireVu().dits ?? []), l.id])] });
  };
  const ouvrir = () => {
    taire();
    // La vue a pu changer sans changer d'écran (Clients, Chevaux) : on relit l'adresse au moment de répondre.
    setOuvert(lieuDuGuide(adresse(path)) ?? l);
  };
  if (typeof document === "undefined") return null;
  return (
    <>
      {createPortal(
        <div className="carnet carnet-portal gd-cote" data-bouge={bouge && !parle ? "" : undefined} data-dit={parle ? "" : undefined}>
          <button type="button" className="gd-tete" aria-label={`Expliquer cet écran : ${l.titre}`} onClick={ouvrir}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={withBase("/img/carnet/carnet-buste.webp")} alt="" width={60} height={60} />
          </button>
          {parle && (
            <div className="gd-bulle" role="status">
              <button type="button" className="gd-dit" onClick={ouvrir}>
                {l.bulle}
              </button>
              <button type="button" className="gd-x" aria-label="Fermer" onClick={taire}>
                <Ic n="x" className="" />
              </button>
            </div>
          )}
        </div>,
        document.body,
      )}
      {ouvert && (
        <FeuilleBas titre={ouvert.titre} onClose={() => setOuvert(null)}>
          <Explique l={ouvert} fermer={() => setOuvert(null)} />
        </FeuilleBas>
      )}
    </>
  );
}

function useChiffres(quoi: Lieu["chiffres"]): [string, string, string][] {
  const data = useDataStore();
  return useMemo(() => {
    if (quoi === "mois") {
      const m = monthBreakdown(data, currentPeriod());
      const ca = Math.round(m.revenue);
      const net = Math.round(m.net);
      return [
        [eur(ca), "Ce qui rentre ce mois-ci", "Les pensions, les séances validées et les autres rentrées notées, TVA comprise. Une séance pas encore validée n’y est pas."],
        [eur(Math.max(0, ca - net)), "Ce qui sort ce mois-ci", "Le foin, le loyer, les soins, les salaires : tout ce qui est noté dans Revenus et frais."],
        [`${net < 0 ? "−" : "+"}${eur(Math.abs(net))}`, "Ce qu’il te reste", "Ce qui rentre moins ce qui sort. C’est avec ça que tu te paies."],
      ];
    }
    if (quoi === "ecurie")
      return [
        [String((data.people ?? []).length), "Tes clients", "Les personnes qui ont une pension, un cours ou un forfait chez toi."],
        [String(data.horses.filter((h) => !h.isArchived).length), "Tes chevaux", "Ceux qui vivent chez toi en ce moment. Un cheval parti garde son historique."],
      ];
    if (quoi === "cheval") return [["", "Comment se calcule ce qu’il te laisse", "Ce qu’on te paie pour lui, moins ses soins, moins sa part des frais de l’écurie (foin, paille, loyer)."]];
    if (quoi === "client") return [["", "Comment se calcule ce qu’un client rapporte", "Ses pensions et ses séances validées du mois. Les frais n’y sont pas : ils sont comptés par cheval."]];
    return [];
  }, [data, quoi]);
}

function Explique({ l, fermer }: { l: Lieu; fermer: () => void }) {
  const chiffres = useChiffres(l.chiffres);
  const say = useUiStore((s) => s.say);
  const router = useRouter();
  return (
    <div className="gd-explique">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="gd-e-img" src={imgVoyage(l.image)} alt="" width={900} height={500} />
      <p className="gd-sert">{l.sert}</p>
      <ul>
        {l.gestes.map((g) => (
          <li key={g}>
            <Ic n="ck" className="" />
            {g}
          </li>
        ))}
      </ul>
      {chiffres.length > 0 && (
        <>
          <h3>{chiffres[0][0] ? "Comprendre tes chiffres" : "En clair"}</h3>
          {chiffres.map(([v, t, x], k) => (
            <details key={t} open={k === 0}>
              <summary>
                {v && <b>{v}</b>}
                <span>{t}</span>
                <Ic n="chev" className="" />
              </summary>
              <p>{x}</p>
            </details>
          ))}
        </>
      )}
      <div className="gd-autres">
        <button
          type="button"
          onClick={() => {
            fermer();
            ouvrirVisite();
          }}
        >
          Revoir la visite
        </button>
        {!estMembre() && (
          <button
            type="button"
            onClick={() => {
              fermer();
              if (QUATRE_PARTIES) {
                // Le sommaire de l'accueil (sommaire-carte.tsx) : on le rouvre, il n'y a plus de choix à faire.
                useSettingsStore.getState().setChemin({ ferme: false });
                router.push("/accueil");
              } else ouvrirVisite(true);
            }}
          >
            {QUATRE_PARTIES ? "Revoir mes étapes" : "Choisir par quoi commencer"}
          </button>
        )}
        <ContactOuvrir
          render={(ouvrir) => (
            <button type="button" onClick={ouvrir}>
              Une question ? Écris-nous
            </button>
          )}
          repli={<a href={MAILTO_CONTACT}>{TEXTE_REPLI}</a>}
        />
        <button
          type="button"
          onClick={() => {
            noterVu({ cache: true });
            fermer();
            say("Masqué. Pour le retrouver : Réglages, Revoir.", () => noterVu({ cache: false }));
          }}
        >
          Masquer
        </button>
      </div>
    </div>
  );
}
