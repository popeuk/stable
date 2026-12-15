"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ic } from "@/components/carnet/ui";
import { imgVoyage } from "@/components/da/voyage";
import { usePresence } from "@/components/bs/presence";
import { ouJenSuis, type Partie, type Sait } from "@/lib/guide";
import { PARTIES, TEXTES_PAS, type TextePas } from "@/lib/guide-textes";
import { caViseDuMois } from "@/lib/domain/objectifs";
import { currentPeriod, periodKey } from "@/lib/utils/period";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import "@/app/guide.css";

/**
 * Ton écurie, de A à Z (15 décembre 2026) : le sommaire de l'écurie en haut de
 * l'accueil, comme celui de la formation. Une seule liste, rangée sous les
 * trois mots de l'entrée, ce qui est fait coché tout seul, et un seul bouton
 * pour la suite. Le planning reste juste en dessous.
 */
const NOTER: TextePas = { titre: "Note ta première séance", pourquoi: "Quand elle a eu lieu, tu la valides et elle est comptée dans ton mois.", duree: "Quelques secondes", href: "+", bouton: "Essayer le +", image: "client" };

export function SommaireCarte({ argent }: { argent: boolean }) {
  const router = useRouter();
  const chemin = useSettingsStore((s) => s.chemin);
  const setChemin = useSettingsStore((s) => s.setChemin);
  const programme = useSettingsStore((s) => s.programme);
  const objectiveCa = useSettingsStore((s) => s.objectiveCa);
  const openNoter = useUiStore((s) => s.openNoter);
  const say = useUiStore((s) => s.say);
  const data = useDataStore();
  const { fiche, etapes } = usePresence();
  const passes = chemin?.passes ?? [];
  const point = (id: string) => etapes?.flatMap((e) => e.points).find((p) => p.id === id)?.etat;
  const sait: Sait = {
    chevaux: data.horses.filter((h) => !h.isArchived).length,
    clients: (data.people ?? []).length,
    validees: (data.seances ?? []).filter((x) => x.status === "done").length,
    notees: (data.seances ?? []).length + (data.tasks ?? []).length,
    objectif: !!programme?.fini || caViseDuMois(data, periodKey(currentPeriod()), objectiveCa) > 0,
    fiche: !!fiche,
    prix: !!fiche && point("prix") === "ok" && point("places") !== "ko",
    photos: point("photos") === "ok",
    propose: point("propose") === "ok",
    presentation: point("presentation") === "ok",
    email: point("email") === "ok",
  };
  const o = ouJenSuis(sait, passes, argent);
  const [ouverte, setOuverte] = useState<Partie | "aucune" | null>(null);
  const montree = ouverte ?? o.ici?.partie ?? null;
  if (chemin?.ferme) return null;

  const texte = (id: string) => (id === "seance" && !(data.seances ?? []).length ? NOTER : TEXTES_PAS[id]);
  const aller = (t: TextePas) => (t.href === "+" ? openNoter({}) : router.push(t.href));
  const fermer = () => {
    const avant = chemin;
    setChemin({ ferme: true });
    say("C’est masqué. Pour le retrouver, touche la gérante en bas de l’écran.", () => useSettingsStore.setState({ chemin: avant }));
  };
  const pc = o.total ? Math.round((o.faits / o.total) * 100) : 0;
  const t = o.ici ? texte(o.ici.id) : null;

  return (
    <section className="sm" aria-label="Ton écurie, de A à Z">
      <div className="sm-h">
        <div>
          <h2>Ton écurie, de A à Z</h2>
          <p>
            {o.faits} étape{o.faits > 1 ? "s" : ""} faite{o.faits > 1 ? "s" : ""} sur {o.total}
          </p>
        </div>
        <b className="sm-pc">{pc} %</b>
        <button type="button" className="gd-x" onClick={fermer} aria-label="Masquer ces étapes">
          <Ic n="x" className="" />
        </button>
      </div>
      <div className="sm-barre" role="img" aria-label={`${pc} % fait`}>
        <i style={{ width: `${pc}%` }} />
      </div>

      {t && o.ici ? (
        <div className="sm-ici" key={o.ici.id}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imgVoyage(t.image)} alt="" width={900} height={500} />
          <div className="sm-ici-t">
            <small>Maintenant</small>
            <h3>{t.titre}</h3>
            <p>{t.pourquoi}</p>
          </div>
          <button type="button" className="gd-go" onClick={() => aller(t)}>
            {t.bouton} <Ic n="arrow" className="" />
          </button>
          <div className="gd-pied">
            <span>{t.duree}</span>
            <button type="button" onClick={() => setChemin({ passes: [...passes, o.ici!.id] })}>
              C’est déjà fait
            </button>
          </div>
        </div>
      ) : (
        <div className="sm-ici sm-fini">
          <div className="sm-ici-t">
            <h3>Tout est fait.</h3>
            <p>Chaque mois, regarde ce que ton écurie t’a rapporté dans Suivi.</p>
          </div>
          <button type="button" className="gd-go" onClick={() => router.push("/argent")}>
            Voir mon mois <Ic n="arrow" className="" />
          </button>
        </div>
      )}

      <ol className="sm-parties">
        {o.parties.map((p, n) => {
          const finie = p.faits === p.pas.length;
          const vue = montree === p.k;
          return (
            <li key={p.k} data-vue={vue ? "" : undefined}>
              <button type="button" className="sm-p" aria-expanded={vue} onClick={() => setOuverte(vue ? "aucune" : p.k)}>
                <span className={`sm-no${finie ? " fini" : o.ici?.partie === p.k ? " ici" : ""}`}>{finie ? <Ic n="ck" className="" /> : n + 1}</span>
                <span className="sm-p-t">
                  <b>{PARTIES[p.k].titre}</b>
                  <small>
                    {p.faits} sur {p.pas.length}
                  </small>
                </span>
                <Ic n="chev" className="" />
              </button>
              {vue && (
                <div className="sm-pas">
                  <ul>
                    {p.pas.map((x) => {
                      const tx = texte(x.id);
                      const ici = o.ici?.id === x.id;
                      return (
                        <li key={x.id} className={x.fait ? "fait" : ici ? "ici" : undefined}>
                          <button type="button" onClick={() => aller(tx)} aria-label={`${tx.titre}${x.fait ? ", fait" : ici ? ", maintenant" : ""}`}>
                            <span className="sm-c" aria-hidden="true">
                              {x.fait && <Ic n="ck" className="" />}
                            </span>
                            <span className="sm-pas-t">{tx.titre}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="sm-fin">
                    <b>À la fin : </b>
                    {PARTIES[p.k].fin.charAt(0).toLowerCase() + PARTIES[p.k].fin.slice(1)}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
