"use client";

import { isRoot2, useRetour2 } from "@/components/bs/navigation";
import { useBriques } from "@/components/bs/briques";
import "@/app/carnet/briques.css";
import "@/app/carnet/presence.css";
import { estOuverte } from "@/lib/briques";
import { AUDIT_VISIBLE, APPRENDRE_VISIBLE, ARGENT_VISIBLE, QUATRE_PARTIES } from "@/lib/fonctions";
import "@/app/carnet/quatre.css";
import "@/app/plus.css";
import { nonVues, useDemandes } from "@/lib/account/demandes";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Ic } from "@/components/carnet/ui";
import { useUiStore } from "@/stores/ui-store";
import { useDataStore } from "@/stores/data-store";
import { useFinDuMois } from "@/components/bs/fin-du-mois";
import { BILAN, CLIENTS_CHEVAUX, under } from "@/components/bs/nav";
import { TAB_ANALYSE, TAB_ECURIE, TAB_PLANNING, TAB_SUIVI, TAB_VITRINE } from "@/components/bs/navigation";


/**
 * L'en-tête : à gauche « be stable » sur les onglets, sinon le retour, qui
 * dit où il mène ; à droite « Voir mon bilan » et le chiffre du mois (un
 * « +X € » s'envole quand de l'argent rentre), puis la roue des réglages.
 */
/**
 * Quand l'en-tête ne tient pas sur la largeur (Gros texte, retour long comme
 * « Mon écurie », gros chiffre, enveloppe), « Voir mon bilan » laisse sa
 * place au seul chiffre (le bouton garde son nom pour la lecture vocale),
 * au lieu de pousser la roue hors de l'écran.
 */
function useSerre() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const h = ref.current;
    if (!h || typeof ResizeObserver === "undefined") return;
    const mesurer = () => {
      h.classList.remove("serre");
      if (h.scrollWidth > h.clientWidth + 1) h.classList.add("serre");
    };
    const ro = new ResizeObserver(mesurer);
    ro.observe(h);
    const mo = new MutationObserver(() => {
      for (const c of Array.from(h.children)) ro.observe(c);
      mesurer();
    });
    mo.observe(h, { childList: true, subtree: true, characterData: true });
    for (const c of Array.from(h.children)) ro.observe(c);
    mesurer();
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);
  return ref;
}

export function Header() {
  const path = usePathname() ?? "";
  const retour = useRetour2();
  const hdRef = useSerre();
  // Rien de payant ne s'affiche en haut pour un compte gratuit : Mon bilan vient avec Mon argent (lib/briques.ts).
  const briques = useBriques();
  const argent = ARGENT_VISIBLE && estOuverte(briques.etat.argent);
  // Les cinq onglets : en haut à droite, l'enveloppe des demandes puis la roue. Le planning et l'analyse sont des onglets.
  const demandes = useDemandes((s) => (s.etat === "pret" ? nonVues(s.demandes, s.vuesIci) : 0));
  // À valider et Tâches sont des onglets du Planning (DA de l'app du Clos) : pas de retour, la barre reste verte.
  const racine = isRoot2(path) || (QUATRE_PARTIES && (path.startsWith("/valider") || path.startsWith("/equipe")));
  return (
    // DA de l'app du Clos : sur les pages d'onglet (sauf l'Accueil), la barre du haut est verte et se prolonge dans l'en-tête de la page.
    <header className={`hd hd2${(racine && !/^\/accueil\/?$/.test(path)) || (QUATRE_PARTIES && (path.startsWith("/client") || path.startsWith("/ticket") || path.startsWith("/demandes") || path.startsWith("/reglages") || path.startsWith("/tva"))) ? " da-vert" : ""}`} ref={hdRef}>
      {racine ? (
        <Link href="/accueil" className="wm">
          be stable
        </Link>
      ) : (
        <Link href={retour.href} className="hd2-back" onClick={(e) => (e.preventDefault(), retour.aller())}>
          <Ic n="back" />
          {retour.nom}
        </Link>
      )}
      {process.env.NEXT_PUBLIC_PREPROD ? (
        <span className="hd2-preprod" role="note" title="Préproduction : données de test">
          Préprod
        </span>
      ) : null}
      <span className="hd2-sp" />
      {QUATRE_PARTIES && (
        <>
          <Link href="/ma-fiche" className="hd2-gear q4-ic" aria-current={under(path, TAB_VITRINE) ? "page" : undefined} aria-label="Vitrine : ta fiche bestable.fr et ton site">
            <Ic n="vitrine" />
          </Link>
          <Link href="/demandes" className="hd2-gear q4-ic" aria-current={path.startsWith("/demandes") ? "page" : undefined} aria-label={`Demandes${demandes ? ` : ${demandes} nouvelle${demandes > 1 ? "s" : ""}` : ""}`}>
            <Ic n="mail" />
            {demandes > 0 && (
              <em className="q4-badge" aria-hidden="true">
                {demandes}
              </em>
            )}
          </Link>
        </>
      )}
      {argent && !QUATRE_PARTIES && <BilanDiffere path={path} />}
      <Link href="/reglages" className="hd2-gear" aria-current={path.startsWith("/reglages") ? "page" : undefined} aria-label="Réglages">
        <Ic n="gear" />
      </Link>
    </header>
  );
}

/**
 * « Mon bilan » se charge à part (hd-bilan.tsx) : seul Mon argent ouvert le
 * montre, l'Accueil gratuit ne télécharge pas le calcul du mois. En attendant
 * (ou sans réseau), le même bouton qu'avant le chargement des données : « … »,
 * et toucher mène quand même à Mon bilan.
 */
function BilanDiffere({ path }: { path: string }) {
  const [Bilan, setBilan] = useState<((p: { path: string }) => ReactElement) | null>(null);
  useEffect(() => {
    let vivant = true;
    import("@/components/bs/hd-bilan")
      .then((m) => vivant && setBilan(() => m.HdBilan))
      .catch(() => {});
    return () => {
      vivant = false;
    };
  }, []);
  if (Bilan) return <Bilan path={path} />;
  return (
    <Link href="/argent" className="hd2-bilan" aria-current={under(path, BILAN) ? "page" : undefined} aria-label="Mon bilan">
      <span>Mon bilan</span>
      <b className="num">…</b>
    </Link>
  );
}

/**
 * La barre d'onglets (27 octobre 2026) : Accueil, Vitrine, +, Demandes, Clients.
 * Les places ne bougent jamais, quelle que soit l'offre, pour ne pas perdre le
 * gérant. Demandes est gratuit et compte les demandes pas encore vues ; Clients
 * porte un cadenas tant que Mon argent n'est pas ouvert (lib/briques.ts).
 */
export function TabBar() {
  const path = usePathname() ?? "";
  const openNoter = useUiStore((s) => s.openNoter);
  const ready = useDataStore((s) => s.hydrated);
  const fin = useFinDuMois();
  const { etat } = useBriques();
  const argent = estOuverte(etat.argent);
  const count = ready && fin && argent ? fin.count : 0;
  const charger = useDemandes((s) => s.charger);
  const demandes = useDemandes((s) => (s.etat === "pret" ? nonVues(s.demandes, s.vuesIci) : 0));
  useEffect(() => {
    void charger();
  }, [charger, path]);
  const on = (list: string[]) => (under(path, list) ? "page" : undefined);
  // Les cinq onglets de l'app du Clos (27 novembre 2026) : Accueil, Planning, Mon écurie, Suivi, Analyse. La Vitrine est en haut à droite.
  if (QUATRE_PARTIES) {
    const planning = estOuverte(etat.planning);
    const cadenas = (
      <i className="bq-lk" aria-hidden="true">
        <Ic n="lock" className="" />
      </i>
    );
    return (
      <nav className="tb ac-tb bq-tb sans-plus pr-tb q4-tb" aria-label="Navigation principale">
        <div>
          <Link href="/accueil" scroll={false} aria-current={on(["/accueil"])}>
            <Ic n="home" />
            Accueil
          </Link>
          <Link href="/planning" scroll={false} aria-current={on(TAB_PLANNING)} aria-label={`Planning${planning ? "" : " : avec l’abonnement"}`}>
            <span className="ac-ic">
              <Ic n="cal" />
              {!planning && cadenas}
            </span>
            <span aria-hidden="true">Planning</span>
          </Link>
          {!AUDIT_VISIBLE && argent && (
            <button type="button" className="pl-milieu" aria-label="Ajouter" onClick={() => openNoter(chevalDeLaFiche(path))}>
              <i aria-hidden="true">
                <Ic n="plus" className="" />
              </i>
            </button>
          )}
          <Link href="/chevaux?vue=clients" scroll={false} aria-current={on(TAB_ECURIE)} aria-label={`Mon écurie${count ? ` : ${count} client${count > 1 ? "s" : ""} à faire payer` : ""}`}>
            <span className="ac-ic">
              <Ic n="horse" />
              {count > 0 && (
                <em className="ac-badge" aria-hidden="true">
                  {count}
                </em>
              )}
            </span>
            <span aria-hidden="true">Mon écurie</span>
          </Link>
          <Link href="/argent" scroll={false} aria-current={on(TAB_SUIVI)} aria-label={`Suivi${argent ? "" : " : avec l’abonnement"}`}>
            <span className="ac-ic">
              <Ic n="euro" />
              {!argent && cadenas}
            </span>
            <span aria-hidden="true">Suivi</span>
          </Link>
          {AUDIT_VISIBLE && (
            <Link href="/te-trouver" scroll={false} aria-current={on(TAB_ANALYSE)} aria-label={`Analyse${estOuverte(etat.trouver) ? "" : " : avec l’abonnement"}`}>
              <span className="ac-ic">
                <Ic n="chart" />
                {!estOuverte(etat.trouver) && cadenas}
              </span>
              <span aria-hidden="true">Analyse</span>
            </Link>
          )}
        </div>
      </nav>
    );
  }
  // La partie argent masquée (lib/fonctions.ts) : la barre de la présence en ligne, à quatre onglets (cinq avec Apprendre).
  if (!ARGENT_VISIBLE)
    return (
      <nav className={`tb ac-tb bq-tb sans-plus pr-tb${APPRENDRE_VISIBLE ? "" : " pr-tb4"}`} aria-label="Navigation principale">
        <div>
          <Link href="/accueil" aria-current={on(["/accueil"])}>
            <Ic n="home" />
            Accueil
          </Link>
          <Link href="/ma-fiche" aria-current={on(["/ma-fiche", "/mon-site"])}>
            <Ic n="vitrine" />
            Vitrine
          </Link>
          <Link href="/demandes" aria-current={on(["/demandes"])} aria-label={`Demandes${demandes ? ` : ${demandes} nouvelle${demandes > 1 ? "s" : ""}` : ""}`}>
            <span className="ac-ic">
              <Ic n="inbox" />
              {demandes > 0 && (
                <em className="ac-badge" aria-hidden="true">
                  {demandes}
                </em>
              )}
            </span>
            <span aria-hidden="true">Demandes</span>
          </Link>
          <Link href="/audit" aria-current={on(["/audit"])}>
            <Ic n="search" />
            Audit
          </Link>
          {APPRENDRE_VISIBLE && (
            <Link href="/apprendre" aria-current={on(["/apprendre"])}>
              <Ic n="bulb" />
              Apprendre
            </Link>
          )}
        </div>
      </nav>
    );
  return (
    // Le + note ce qui fait Mon argent (séances, soins, argent) : sans cette brique, pas de + (barre à quatre).
    <nav className={`tb ac-tb bq-tb${argent ? "" : " sans-plus"}`} aria-label="Navigation principale">
      <div>
        <Link href="/accueil" aria-current={on(["/accueil"])}>
          <Ic n="home" />
          Accueil
        </Link>
        <Link href="/ma-fiche" aria-current={on(["/ma-fiche", "/mon-site"])}>
          <Ic n="vitrine" />
          Vitrine
        </Link>
        {argent && (
          <button
          type="button"
          className="plus"
          aria-label="Noter une séance, un soin, une tâche ou de l’argent"
          onClick={() => {
            const id = path.startsWith("/ticket") ? new URLSearchParams(window.location.search).get("id") : null;
            openNoter(id ? { horseIds: [id] } : {});
          }}
        >
          <Ic n="plus" />
          </button>
        )}
        <Link href="/demandes" aria-current={on(["/demandes"])} aria-label={`Demandes${demandes ? ` : ${demandes} nouvelle${demandes > 1 ? "s" : ""}` : ""}`}>
          <span className="ac-ic">
            <Ic n="inbox" />
            {demandes > 0 && (
              <em className="ac-badge" aria-hidden="true">
                {demandes}
              </em>
            )}
          </span>
          <span aria-hidden="true">Demandes</span>
        </Link>
        <Link href="/chevaux" aria-current={on(CLIENTS_CHEVAUX)} aria-label={`Clients${argent ? "" : " : avec Mon argent"}${count ? ` : ${count} client${count > 1 ? "s" : ""} à faire payer` : ""}`}>
          <span className="ac-ic">
            <Ic n="people" />
            {count > 0 && (
              <em className="ac-badge" aria-hidden="true">
                {count}
              </em>
            )}
            {!argent && (
              <i className="bq-lk" aria-hidden="true">
                <Ic n="lock" className="" />
              </i>
            )}
          </span>
          <span aria-hidden="true">Clients</span>
        </Link>
      </div>
    </nav>
  );
}

/** Sur la fiche d'un cheval, il est déjà choisi dans le +. */
function chevalDeLaFiche(path: string) {
  const id = path.startsWith("/ticket") ? new URLSearchParams(window.location.search).get("id") : null;
  return id ? { horseIds: [id] } : {};
}

/** Où le + flottant se montre (l'audit visible ; sinon le + est au milieu de la barre) : les cinq onglets, leurs pages et les fiches. Pas sur un formulaire, ni dans la Vitrine ou les Réglages. */
const AVEC_PLUS = ["/accueil", ...TAB_PLANNING, "/chevaux", "/clients", "/client", "/ticket", "/prestations", "/argent", "/tva", "/depenses", "/mois", ...TAB_ANALYSE];

/**
 * Le + de l'app (30 novembre 2026, components/bs/plus.tsx) : toujours au même
 * endroit, au-dessus de la barre, et toujours les six mêmes choix. Sur la
 * fiche d'un cheval, il est déjà choisi. Sur ordinateur, « Ajouter » est dans
 * la barre latérale.
 */
export function BoutonPlus() {
  const path = usePathname() ?? "";
  const openNoter = useUiStore((s) => s.openNoter);
  const ouverte = useUiStore((s) => s.noterOpen);
  const { etat } = useBriques();
  if (!QUATRE_PARTIES || !AUDIT_VISIBLE || ouverte || !estOuverte(etat.argent) || !under(path, AVEC_PLUS)) return null;
  return (
    <button
      type="button"
      className="pl-fab"
      aria-label="Ajouter"
      onClick={() => openNoter(chevalDeLaFiche(path))}
    >
      <Ic n="plus" className="" />
    </button>
  );
}

/** Ce que le message ne doit jamais couvrir : la barre du bas, les pieds d'action, le bandeau « Garde-les ». */
const PIEDS = ".tb, .pl-milieu, .pl-fab, .foot, .es-keep, .nt-stick, .ch-stick, .sheet .btn.full";

/**
 * Le message du bas (« Étape franchie », « Annuler »). Il se pose au-dessus
 * du plus haut pied d'action visible en bas de l'écran : il ne recouvre
 * jamais un bouton.
 */
/**
 * Le message d'une action faite : court, sur une ligne, avec sa croix.
 * `haut` (premiers pas, bienvenue : pas de barre en bas) : posé en haut, il ne
 * bouge plus. Ailleurs, posé une fois au-dessus du pied d'action, sans suivre
 * l'écran qui change sous lui (il sautait d'un écran à l'autre).
 */
export function ToastHost({ haut = false }: { haut?: boolean }) {
  const toast = useUiStore((s) => s.toast);
  const dismiss = useUiStore((s) => s.dismiss);
  const [bas, setBas] = useState<number | null>(null);
  useEffect(() => {
    if (!toast || haut) return;
    const placer = () => {
      const h = window.innerHeight;
      let top = h;
      document.querySelectorAll<HTMLElement>(PIEDS).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom <= h * 0.45 || r.top >= h) return;
        top = Math.min(top, r.top);
      });
      setBas(top < h ? h - top + 10 : null);
    };
    const raf = requestAnimationFrame(placer);
    window.addEventListener("resize", placer);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", placer);
    };
  }, [toast, haut]);
  if (!toast) return null;
  return (
    <div className={`toast${haut ? " haut" : ""}`} role="status" aria-live="polite" key={toast.id} style={!haut && bas != null ? { bottom: bas } : undefined}>
      <p dangerouslySetInnerHTML={{ __html: toast.html }} />
      {toast.undo && (
        <button
          type="button"
          className="toast-undo"
          onClick={() => {
            toast.undo?.();
            dismiss();
          }}
        >
          Annuler
        </button>
      )}
      <button type="button" className="toast-x" onClick={dismiss} aria-label="Fermer le message">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  );
}
