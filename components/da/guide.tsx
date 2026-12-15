"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useBriques } from "@/components/bs/briques";
import { estOuverte } from "@/lib/briques";
import { getSession } from "@/lib/account/session";
import { estMembre, lireVu, pasDeLEcran, visiteDeBienvenue } from "@/lib/guide";
import { QUATRE_PARTIES } from "@/lib/fonctions";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * L'accompagnement dans la coque (30 novembre 2026) : décide quand la visite
 * s'ouvre, note les pas faits en ouvrant un écran, et pose quelqu'un à côté.
 * Tout ce qui se voit se charge à part, quand l'écran est posé.
 */
const Visite = dynamic(() => import("@/components/da/visite").then((m) => m.Visite), { ssr: false });
const ACote = dynamic(() => import("@/components/da/a-cote").then((m) => m.ACote), { ssr: false });

/** L'écurie est-elle encore vide ? (les prestations d'exemple ne comptent pas) */
export function useEcurieVide() {
  return useDataStore((s) => s.hydrated && s.horses.length + (s.people ?? []).length + (s.seances ?? []).length + s.revenues.length === 0);
}

/** Ce que cette personne a déjà vu sur cet appareil ; suit les changements. */
export function useVuDuGuide() {
  const [vu, setVu] = useState(lireVu);
  useEffect(() => {
    const relire = () => setVu(lireVu());
    window.addEventListener("bs-guide", relire);
    return () => window.removeEventListener("bs-guide", relire);
  }, []);
  return vu;
}

/**
 * La copie en ligne a-t-elle été lue ? Sur un nouvel appareil, l'écurie paraît
 * vide le temps de la reprendre : la visite attend, et hors réseau elle se tait.
 */
function useCopieLue() {
  const [lu, setLu] = useState(false);
  useEffect(() => {
    if (lu) return;
    if (getSession()?.kind !== "compte") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLu(true);
      return;
    }
    let t: ReturnType<typeof setTimeout>;
    let fini = false;
    const voir = async () => {
      const { etatNuage } = await import("@/lib/account/etat-copie");
      if (fini) return;
      const e = etatNuage();
      if (!e.allume || e.derniere?.ok) setLu(true);
      else t = setTimeout(voir, 800);
    };
    t = setTimeout(voir, 600);
    return () => {
      fini = true;
      clearTimeout(t);
    };
  }, [lu]);
  return lu;
}

export function Guide() {
  const path = usePathname() ?? "";
  const { pret, etat } = useBriques();
  const argent = pret && estOuverte(etat.argent);
  const vide = useEcurieVide();
  const lu = useCopieLue();
  const chemin = useSettingsStore((s) => s.chemin);
  const setChemin = useSettingsStore((s) => s.setChemin);
  const [demandee, setDemandee] = useState<false | "debut" | "choix">(false);
  const [vue, setVue] = useState(() => !!lireVu().visite);
  const [pose, setPose] = useState(false);

  useEffect(() => {
    const ouvrir = (e: Event) => setDemandee((e as CustomEvent<boolean>).detail ? "choix" : "debut");
    window.addEventListener("bs-visite", ouvrir);
    const t = setTimeout(() => setPose(true), 500);
    return () => {
      window.removeEventListener("bs-visite", ouvrir);
      clearTimeout(t);
    };
  }, []);

  // Ouvrir l'écran suffit : lire son mois, voir son audit, l'enveloppe, les tâches.
  useEffect(() => {
    const id = pasDeLEcran(path);
    // Avec le sommaire (quatre parties), il n'y a plus de chemin à choisir : tous les pas comptent.
    if (id && (chemin?.but || QUATRE_PARTIES) && !chemin?.ferme && !(chemin?.passes ?? []).includes(id)) setChemin({ passes: [...(chemin?.passes ?? []), id] });
  }, [path, chemin, setChemin]);

  const visite = !!demandee || visiteDeBienvenue({ vue, path, vide, argent, lu, membre: estMembre() });
  return (
    <>
      {visite ? (
        <Visite
          auChoix={demandee === "choix"}
          membre={estMembre()}
          fin={() => {
            setVue(true);
            setDemandee(false);
          }}
        />
      ) : (
        pose && argent && <ACote path={path} muet={/^\/accueil\/?$/.test(path) && !estMembre() && !chemin?.ferme && (QUATRE_PARTIES || !!chemin?.but || vide)} />
      )}
    </>
  );
}
