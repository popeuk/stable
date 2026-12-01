"use client";

import { useRouter } from "next/navigation";
import { Ic } from "@/components/carnet/ui";
import { Choix } from "@/components/da/guide-choix";
import { imgVoyage } from "@/components/da/voyage";
import { usePresence } from "@/components/bs/presence";
import { PAS, pasIci, type But, type Sait } from "@/lib/guide";
import { BUTS, TEXTES_PAS, type TextePas } from "@/lib/guide-textes";
import { caViseDuMois } from "@/lib/domain/objectifs";
import { currentPeriod, periodKey } from "@/lib/utils/period";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import "@/app/guide.css";

/**
 * Le chemin de la première semaine, en une carte au-dessus de l'objectif (30
 * novembre 2026) : un pas, son pourquoi, sa durée. L'app reconnaît les pas déjà
 * faits ; fini ou refermé, la carte ne revient pas toute seule.
 */
const NOTER: TextePas = { titre: "Note ta première séance", pourquoi: "Quand elle a eu lieu, tu la valides et elle est comptée dans ton mois.", duree: "Quelques secondes", href: "+", bouton: "Essayer le +", image: "client" };
const H = [64, 50, 44, 56];
const ou = (k: number, n: number) => ({ left: `${4 + (k / (n - 1)) * 92}%`, top: `${H[k]}%` });

export function CheminCarte({ question }: { question: boolean }) {
  const chemin = useSettingsStore((s) => s.chemin);
  const setChemin = useSettingsStore((s) => s.setChemin);
  const say = useUiStore((s) => s.say);
  if (chemin?.ferme) return null;
  const fermer = () => {
    const avant = chemin;
    setChemin({ ferme: true });
    say("C’est masqué. Pour le retrouver, touche la gérante en bas de l’écran.", () => useSettingsStore.setState({ chemin: avant }));
  };
  if (chemin?.but) return <Carte but={chemin.but} passes={chemin.passes} fermer={fermer} />;
  if (!question) return null;
  return (
    <section className="gd-question" aria-label="Par quoi commencer">
      <div className="gd-q-h">
        <h2>Par quoi veux-tu commencer ?</h2>
        <button type="button" className="gd-x" onClick={fermer} aria-label="Fermer">
          <Ic n="x" className="" />
        </button>
      </div>
      <Choix choisir={(but) => setChemin({ but, passes: [] })} />
    </section>
  );
}

function Carte({ but, passes, fermer }: { but: But; passes: string[]; fermer: () => void }) {
  const router = useRouter();
  const setChemin = useSettingsStore((s) => s.setChemin);
  const openNoter = useUiStore((s) => s.openNoter);
  const programme = useSettingsStore((s) => s.programme);
  const objectiveCa = useSettingsStore((s) => s.objectiveCa);
  const data = useDataStore();
  const { fiche, etapes } = usePresence();
  const point = (id: string) => etapes?.flatMap((e) => e.points).find((p) => p.id === id)?.etat;
  const sait: Sait = {
    chevaux: data.horses.filter((h) => !h.isArchived).length,
    clients: (data.people ?? []).length,
    validees: (data.seances ?? []).filter((x) => x.status === "done").length,
    notees: (data.seances ?? []).length + (data.tasks ?? []).length,
    objectif: !!programme?.fini || caViseDuMois(data, periodKey(currentPeriod()), objectiveCa) > 0,
    fiche: !!fiche,
    prix: !!fiche && point("prix") !== "ko" && point("places") !== "ko",
  };
  const pas = PAS[but];
  const n = pas.length;
  const i = pasIci(but, sait, passes);
  const id = pas[i];
  // Rien à valider tant que rien n'est noté : on commence par noter.
  const t = id ? (id === "seance" && !(data.seances ?? []).length ? NOTER : TEXTES_PAS[id]) : null;
  const suite = pas.slice(i + 1).find((x) => !passes.includes(x));
  const aller = () => (t!.href === "+" ? openNoter({}) : router.push(t!.href));
  return (
    <section className="gd-chemin" aria-label={`Tes étapes : ${BUTS.find((b) => b.k === but)!.titre}`}>
      <div className="gd-fil" role="img" aria-label={t ? `Étape ${i + 1} sur ${n}` : "Étapes terminées"}>
        <svg viewBox="0 0 320 44" preserveAspectRatio="none" aria-hidden="true">
          <path d="M8 30C60 8 90 36 140 24S230 10 312 26" />
        </svg>
        {pas.map((x, k) => (
          <i key={x} className={k < i ? "fait" : k === i ? "ici" : ""} style={ou(k, n)} />
        ))}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imgVoyage("marche")} alt="" style={ou(Math.min(i, n - 1), n)} />
      </div>
      <div className="gd-etape" key={id ?? "fin"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imgVoyage(t?.image ?? "tenu")} alt="" width={900} height={500} />
        <button type="button" className="gd-x" onClick={fermer} aria-label="Masquer ces étapes">
          <Ic n="x" className="" />
        </button>
        <div className="gd-e-t">
          <h2>{t ? t.titre : "C’est terminé, bravo !"}</h2>
          <p>{t ? t.pourquoi : "Tu as fait toutes les étapes. Tu peux en choisir d’autres."}</p>
        </div>
        {t ? (
          <>
            <button type="button" className="gd-go" onClick={aller}>
              {t.bouton} <Ic n="arrow" className="" />
            </button>
            <div className="gd-pied">
              <span>{t.duree}</span>
              <button type="button" onClick={() => setChemin({ passes: [...passes, id] })}>
                C’est déjà fait
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="gd-go" onClick={() => setChemin({ but: null, passes: [], ferme: false })}>
            Voir les autres étapes
          </button>
        )}
      </div>
      {suite && (
        <p className="gd-ensuite">
          Ensuite : <b>{TEXTES_PAS[suite].titre.charAt(0).toLowerCase() + TEXTES_PAS[suite].titre.slice(1)}</b>
        </p>
      )}
    </section>
  );
}
