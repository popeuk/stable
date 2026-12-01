"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Face, Ic, Money, eurc } from "@/components/carnet/ui";
import { Picto } from "@/components/bs/picto";
import { signed } from "@/components/bs/ui";
import { useUiStore } from "@/stores/ui-store";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { estEstimation } from "@/lib/domain/estimation";
import { monthBreakdown } from "@/lib/domain/ticket";
import { clientDues } from "@/lib/domain/clients";
import { r2 } from "@/lib/utils/arrondi";
import { suggestions } from "@/lib/domain/leviers";
import { OBSTACLES } from "@/stores/settings-store";
import { currentPeriod } from "@/lib/utils/period";
import { useInstall } from "@/lib/pwa";
import { useFeuille } from "@/components/bs/feuille";
import { InstallHowto } from "@/components/bs/install-howto";
import { modKey } from "@/components/bs/desk-hook";
import { useFinDuMois } from "@/components/bs/compte";
import { BILAN, CLIENTS_CHEVAUX, under, usePlusItems } from "@/components/bs/nav";
import { TAB_ANALYSE, TAB_ECURIE, TAB_PLANNING, TAB_SUIVI, TAB_VITRINE } from "@/components/bs/navigation";
import { useBriques } from "@/components/bs/briques";
import { estOuverte } from "@/lib/briques";
import { nonVues, useDemandes } from "@/lib/account/demandes";
import { adresseClient } from "@/lib/adresse-client";
import { AUDIT_VISIBLE, APPRENDRE_VISIBLE, ARGENT_VISIBLE, FACTURATION, QUATRE_PARTIES } from "@/lib/fonctions";

/* ------------------------------------------------------------------ */
/* L'écran large                                                        */
/* ------------------------------------------------------------------ */

/** Les compteurs de la navigation : à facturer, actions, tâches. */
export function useNavCounts() {
  const data = useDataStore();
  const capacity = useSettingsStore((s) => s.capacity);
  const parcours = useSettingsStore((s) => s.parcours);
  const objective = useSettingsStore((s) => s.objective);
  return useMemo(() => {
    const period = currentPeriod();
    const done = data.taskLists?.find((l) => l.isDone)?.id;
    return {
      // Le même « te doit » que la liste des clients : tout ce qui n'est pas payé, tous mois confondus.
      due: r2(clientDues(data, period).reduce((t, c) => t + c.due, 0)),
      acts: suggestions(data, period, capacity).filter((x) => x.status !== "faite" && x.status !== "ecartee").length,
      net: monthBreakdown(data, period).net,
      estime: estEstimation(data, period),
      tasks: (data.tasks ?? []).filter((t) => t.listId !== done).length,
      horses: data.horses.filter((h) => !h.isArchived).length,
      clients: (data.people ?? []).filter((p) => p.active).length,
      parcours: OBSTACLES.filter((o) => parcours[o]).length,
      objective,
    };
  }, [data, capacity, parcours, objective]);
}

/* ------------------------------------------------------------------ */
/* La barre latérale                                                    */
/* ------------------------------------------------------------------ */

/**
 * La barre latérale : la même structure que le téléphone. Accueil, Vitrine,
 * Demandes, Clients (cadenas sans Mon argent), puis Mon bilan (seulement avec
 * Mon argent) et les réglages, qui sont en haut à droite au téléphone.
 */
export function Sidebar() {
  const path = (usePathname() ?? "").replace(/(.)\/$/, "$1");
  const vue = useSearchParams().get("vue");
  const c = useNavCounts();
  const fin = useFinDuMois();
  const count = fin?.count ?? 0;
  const plus = usePlusItems();
  const stableName = useSettingsStore((s) => s.stableName);
  const gerant = useSettingsStore((s) => s.gerant);
  const openNoter = useUiStore((s) => s.openNoter);
  const openPalette = useUiStore((s) => s.openPalette);
  const install = useInstall();
  const [how, setHow] = useState(false);
  const briques = useBriques();
  const argent = ARGENT_VISIBLE && estOuverte(briques.etat.argent);
  const demandes = useDemandes((s) => (s.etat === "pret" ? nonVues(s.demandes, s.vuesIci) : 0));
  type Item = { href: string; ic: string; label: string; key: string; on: boolean; badge?: string; cls?: string };
  // Les cinq onglets de l'app du Clos, puis la Vitrine et les demandes (en haut à droite au téléphone).
  const quatre: Item[] = [
    { href: "/accueil", ic: "home", label: "Accueil", key: "A", on: path === "/accueil" },
    { href: "/planning", ic: estOuverte(briques.etat.planning) ? "cal" : "lock", label: "Planning", key: "P", on: under(path, TAB_PLANNING) },
    { href: "/chevaux?vue=clients", ic: "horse", label: "Mon écurie", key: "E", on: under(path, TAB_ECURIE), badge: argent && count ? String(count) : undefined, cls: "attn" },
    { href: "/argent", ic: argent ? "euro" : "lock", label: "Suivi", key: "S", on: under(path, TAB_SUIVI) },
    ...(AUDIT_VISIBLE ? [{ href: "/te-trouver", ic: estOuverte(briques.etat.trouver) ? "chart" : "lock", label: "Analyse", key: "M", on: under(path, TAB_ANALYSE) }] : []),
    { href: "/ma-fiche", ic: "vitrine", label: "Vitrine", key: "V", on: under(path, TAB_VITRINE) },
    { href: "/demandes", ic: "mail", label: "Demandes", key: "D", on: under(path, ["/demandes"]), badge: demandes ? String(demandes) : undefined, cls: "attn" },
  ];
  const avant: Item[] = [
    { href: "/accueil", ic: "home", label: "Accueil", key: "A", on: path === "/accueil" },
    { href: "/ma-fiche", ic: "vitrine", label: "Vitrine", key: "V", on: under(path, ["/ma-fiche", "/mon-site"]) },
    { href: "/demandes", ic: "inbox", label: "Demandes", key: "D", on: under(path, ["/demandes"]), badge: demandes ? String(demandes) : undefined, cls: "attn" },
    // La partie argent masquée (lib/fonctions.ts) : l'audit et Apprendre prennent la place de Clients.
    ...(ARGENT_VISIBLE
      ? [{ href: "/chevaux", ic: argent ? "people" : "lock", label: "Clients", key: "C", on: under(path, CLIENTS_CHEVAUX), badge: argent && count ? String(count) : undefined, cls: "attn" }]
      : [
          { href: "/audit", ic: "search", label: "Audit", key: "U", on: under(path, ["/audit"]) },
          ...(APPRENDRE_VISIBLE ? [{ href: "/apprendre", ic: "bulb", label: "Apprendre", key: "P", on: under(path, ["/apprendre"]) }] : []),
        ]),
  ];
  const main = QUATRE_PARTIES ? quatre : avant;
  return (
    <aside className="cn-side" aria-label="Navigation">
      <Link href="/accueil" className="wm">
        be stable
      </Link>
      <span className="stb">{stableName}</span>
      {/* « Ajouter » note ce qui fait Mon argent : sans cette brique, il n'apparaît pas. */}
      {argent && (
        <button type="button" className="add" onClick={() => openNoter({})}>
          <Ic n="plus" className="cn-ic sm" />
          Ajouter
          <kbd>N</kbd>
        </button>
      )}
      <button type="button" className="find" onClick={openPalette}>
        <Ic n="search" className="cn-ic sm" />
        Chercher, aller à…
        <kbd>{modKey()} K</kbd>
      </button>
      <div style={{ display: "grid", gap: 2, marginTop: 8 }}>
        {main.map((it) => (
          <Link key={it.href} href={it.href} className="it" aria-current={it.on ? "page" : undefined} title={`${it.label} (G puis ${it.key})`}>
            <Ic n={it.ic} />
            <span style={{ flex: 1, minWidth: 0 }}>{it.label}</span>
            {it.badge && <em className={it.cls}>{it.badge}</em>}
          </Link>
        ))}
      </div>
      <div className="ac-sgrp">
        {argent && !QUATRE_PARTIES && (
          <Link href="/argent" className="it" aria-current={under(path, BILAN) && !vue ? "page" : undefined} title="Mon bilan (G puis M)">
            <Ic n="chart" />
            <span style={{ flex: 1, minWidth: 0 }}>Mon bilan</span>
            <em className={c.estime ? undefined : c.net > 0 ? "in" : c.net < 0 ? "out" : undefined}>{signed(c.net)}</em>
          </Link>
        )}
        {/* « Tes premiers pas » mène au parcours de l'argent : seulement quand Mon argent est ouvert. */}
        {plus.filter((it) => argent || it.id !== "parcours").map((it) => {
          const base = it.href?.split(/[?#]/)[0];
          const on = !!base && under(path, [base]);
          return (
            <Link key={it.id} href={it.href ?? "/reglages"} className="it" aria-current={on ? "page" : undefined}>
              <Ic n={it.ic} />
              <span style={{ flex: 1, minWidth: 0 }}>{it.label}</span>
              {it.badge && <em className={it.tone ?? ""}>{it.badge}</em>}
            </Link>
          );
        })}
      </div>
      <div className="ft">
        {!install.installed && (
          <button
            type="button"
            className="it"
            style={{ background: "none", border: 0, cursor: "pointer", textAlign: "left" }}
            onClick={async () => {
              if (install.way === "bouton") await install.prompt();
              else setHow(true);
            }}
          >
            <Ic n="install" />
            Installer l’app
          </button>
        )}
        <button type="button" className="it" style={{ background: "none", border: 0, cursor: "pointer", textAlign: "left" }} onClick={() => useUiStore.getState().openHelp()}>
          <Ic n="key" />
          Raccourcis clavier
          <em>?</em>
        </button>
        <p className="stb" style={{ margin: "8px 10px 0" }}>{gerant}</p>
      </div>
      {how && <InstallHowto onClose={() => setHow(false)} />}
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Installer l'app                                                      */
/* ------------------------------------------------------------------ */

/** Le bloc « Installer » des réglages, sur tous les écrans. */
export function InstallCard() {
  const install = useInstall();
  const [how, setHow] = useState(false);
  if (install.installed)
    return (
      <div className="bs-card">
        <span className="bs-pic soft">
          <Picto name="check" />
        </span>
        <div style={{ flex: 1 }}>
          <div className="k">Installée</div>
          <b>Be Stable s’ouvre comme une app sur cet ordinateur.</b>
        </div>
      </div>
    );
  return (
    <>
      <button type="button" className="bs-card" style={{ width: "100%", textAlign: "left" }} onClick={async () => (install.way === "bouton" ? install.prompt() : setHow(true))}>
        <span className="bs-pic soft">
          <Picto name="install" />
        </span>
        <div style={{ flex: 1 }}>
          <div className="k">Ordinateur ou téléphone</div>
          <b>Installer l’app</b>
        </div>
        <Picto name="arrowR" />
      </button>
      {how && <InstallHowto onClose={() => setHow(false)} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* La palette : chercher, aller, faire                                  */
/* ------------------------------------------------------------------ */

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, " ");

type Cmd = { id: string; group: string; label: string; sub?: string; ic?: string; money?: number; face?: string; hint?: string; run: () => void };

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen);
  if (!open) return null;
  return <PaletteInner />;
}

function PaletteInner() {
  const close = useUiStore((s) => s.closePalette);
  const openNoter = useUiStore((s) => s.openNoter);
  const router = useRouter();
  const data = useDataStore();
  const c = useNavCounts();
  const plus = usePlusItems();
  const argentOuvert = estOuverte(useBriques().etat.argent);
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const ref = useFeuille(close);

  const go = (href: string) => () => {
    close();
    router.push(href);
  };
  const add = (mode: "seance" | "soin" | "tache" | "depense") => () => {
    close();
    openNoter({ mode });
  };

  const all: Cmd[] = useMemo(
    () => [
      {
        id: "a-ajouter",
        group: "Faire",
        label: "Ajouter",
        sub: "séance, soin, tâche, argent",
        ic: "plus",
        hint: "N",
        run: () => {
          close();
          openNoter({});
        },
      },
      { id: "a-seance", group: "Faire", label: "Prévoir une séance", sub: "cours, travail, balade", ic: "cal", run: add("seance") },
      { id: "a-soin", group: "Faire", label: "Noter un soin", sub: "maréchal, véto, vermifuge…", ic: "shoe", run: add("soin") },
      { id: "a-tache", group: "Faire", label: "Ajouter une tâche d’équipe", ic: "board", run: add("tache") },
      { id: "a-depense", group: "Faire", label: "Noter une dépense", sub: "ou une recette", ic: "euro", run: add("depense") },
      ...(FACTURATION ? [{ id: "a-facturer", group: "Faire", label: "Faire payer tes clients", sub: c.due ? `${eurc(c.due)} en attente` : undefined, ic: "doc", run: go("/chevaux?vue=clients") }] : []),
      { id: "g-accueil", group: "Aller à", label: "Accueil", ic: "home", hint: "G A", run: go("/accueil") },
      ...(QUATRE_PARTIES && AUDIT_VISIBLE
        ? [
            { id: "g-analyse", group: "Aller à", label: "Analyse", sub: "ta rentabilité, ton offre, ta visibilité", ic: "chart", run: go("/argent") },
            { id: "g-trouver", group: "Aller à", label: "Ta visibilité", sub: "dans Analyse", ic: "search", hint: "G U", run: go("/te-trouver") },
            { id: "g-choisir", group: "Aller à", label: "Ton offre", sub: "dans Analyse : face à ton département", ic: "vitrine", hint: "G H", run: go("/te-choisir") },
          ]
        : []),
      { id: "g-vitrine", group: "Aller à", label: "Vitrine", sub: "ta fiche sur bestable.fr", ic: "vitrine", hint: "G V", run: go("/ma-fiche") },
      { id: "g-demandes", group: "Aller à", label: "Demandes", sub: "les cavaliers qui t’écrivent", ic: "inbox", hint: "G D", run: go("/demandes") },
      { id: "g-planning", group: "Aller à", label: "Planning", ic: "cal", hint: "G P", run: go("/planning") },
      { id: "g-chevaux", group: "Aller à", label: "Clients", sub: "tes clients et leurs chevaux", ic: "people", hint: "G C", run: go("/chevaux") },
      { id: "g-ecurie", group: "Aller à", label: "Mon écurie", sub: QUATRE_PARTIES ? "clients, chevaux, prestations, factures, frais" : "prix, frais, équipe, pros, papiers", ic: "horse", hint: "G E", run: go("/ecurie") },
      { id: "g-mois", group: "Aller à", label: "Mon bilan", sub: signed(c.net), money: c.estime ? undefined : c.net, ic: "chart", hint: "G M", run: go("/argent") },
      { id: "g-prix", group: "Aller à", label: "Mes prix", sub: QUATRE_PARTIES ? "dans Vitrine" : "dans Mon écurie", ic: "euro", hint: "G S", run: go(QUATRE_PARTIES ? "/parcours/tarifs?retour=ma-fiche" : "/parcours/tarifs?retour=ecurie") },
      { id: "g-frais", group: "Aller à", label: "Mes frais", sub: "dans Mon écurie", ic: "hay", run: go("/parcours/factures?retour=ecurie") },
      { id: "g-pros", group: "Aller à", label: "Les pros", sub: "dans Mon écurie", ic: "user", run: go("/contacts") },
      ...plus.map((it) => ({ id: `r-${it.id}`, group: "Aller à", label: it.label, sub: it.sub, ic: it.ic, hint: HINTS[it.id], run: go(it.href ?? "/reglages") })),
      { id: "g-recherche", group: "Aller à", label: "Chercher", sub: "un cheval, un client", ic: "search", run: go("/recherche") },
      { id: "g-valider", group: "Aller à", label: "À valider", sub: "dans Planning", ic: "ck", run: go("/valider") },
      { id: "g-equipe", group: "Aller à", label: "Tâches de l’équipe", sub: "dans Planning", ic: "board", hint: "G T", run: go("/equipe") },
      { id: "g-clients", group: "Aller à", label: "Mes clients", sub: FACTURATION ? "qui te doit quoi" : "ce que chacun te rapporte", ic: "people", hint: "G K", run: go("/chevaux?vue=clients") },
      { id: "g-leviers", group: "Aller à", label: "Idées pour gagner plus", sub: "dans Mon bilan", ic: "bulb", hint: "G L", run: go("/argent?vue=leviers") },
      { id: "g-mouv", group: "Aller à", label: "Ce qui rentre et ce qui sort", sub: "dans Mon bilan", ic: "list", run: go("/argent?vue=mouvements") },
      { id: "g-bilans", group: "Aller à", label: "Sur plusieurs mois", sub: "ton argent sur 3, 6 ou 12 mois", ic: "chart", hint: "G B", run: go("/pilotage") },
      { id: "g-seuil", group: "Aller à", label: "Combien de chevaux pour ne pas perdre d’argent", ic: "flag", run: go("/seuil") },
      ...data.horses
        .filter((h) => !h.isArchived)
        .map((h) => ({ id: `h-${h.id}`, group: "Chevaux", label: h.name, sub: [h.pensionType, h.ownerName].filter(Boolean).join(" · "), face: h.id, run: go(`/ticket?id=${h.id}`) })),
      ...(data.people ?? [])
        .filter((p) => p.active)
        .map((p) => ({ id: `p-${p.id}`, group: "Clients", label: p.name, sub: p.role === "proprietaire" ? "propriétaire" : "cavalier", ic: "user", run: go(adresseClient(p.name)) })),
      // Les gestes du + (« Faire ») n'existent qu'avec Mon argent.
    ]
      .filter((x) => argentOuvert || !x.id.startsWith("a-"))
      // La partie argent masquée (lib/fonctions.ts) : l'accueil, la Vitrine, les demandes et les réglages.
      .filter((x) => ARGENT_VISIBLE || ["g-accueil", "g-vitrine", "g-demandes", "r-reglages", "r-garder"].includes(x.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, c, plus, argentOuvert],
  );

  const shown = useMemo(() => {
    const n = norm(q.trim());
    if (!n) return all.filter((x) => x.group === "Faire" || x.group === "Aller à");
    const words = n.split(/\s+/);
    return all.filter((x) => words.every((w) => norm(`${x.label} ${x.sub ?? ""} ${x.group}`).includes(w))).slice(0, 40);
  }, [q, all]);
  const sel = Math.min(i, Math.max(0, shown.length - 1));

  useEffect(() => {
    list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  let last = "";
  return createPortal(
    <div className="carnet carnet-portal">
      <div className="nt-pal-scrim" onClick={close} />
      <div className="nt-pal" role="dialog" aria-modal="true" aria-label="Chercher" ref={ref}>
        <label className="nt-pin">
          <Ic n="search" />
          <input
            autoFocus
            value={q}
            placeholder="Un cheval, un client, une action…"
            onChange={(e) => {
              setQ(e.target.value);
              setI(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setI(Math.min(sel + 1, shown.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setI(Math.max(sel - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                shown[sel]?.run();
              }
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="bs-palette-list"
            aria-activedescendant={shown[sel] ? `cmd-${shown[sel].id}` : undefined}
          />
          <kbd>Échap</kbd>
          <button type="button" className="x" onClick={close} aria-label="Fermer">
            <Ic n="x" className="" />
          </button>
        </label>
        <div className="nt-pls" id="bs-palette-list" role="listbox" ref={list}>
          {shown.length === 0 && <p className="none">Rien ne correspond à « {q} ».</p>}
          {shown.map((x, k) => {
            const head = x.group !== last ? x.group : null;
            last = x.group;
            const horse = x.face ? data.horses.find((h) => h.id === x.face) : undefined;
            return (
              <div key={x.id}>
                {head && <p className="g">{head}</p>}
                <button
                  type="button"
                  id={`cmd-${x.id}`}
                  data-i={k}
                  role="option"
                  aria-selected={k === sel}
                  className="it"
                  onMouseMove={() => k !== sel && setI(k)}
                  onClick={x.run}
                >
                  {horse ? <Face horse={horse} /> : <Ic n={x.ic ?? "arrow"} />}
                  <span className="l">
                    {x.label}
                    {x.money !== undefined ? (
                      <small>
                        <Money v={x.money} />
                      </small>
                    ) : (
                      x.sub && <small>{x.sub}</small>
                    )}
                  </span>
                  {x.hint && <kbd>{x.hint}</kbd>}
                </button>
              </div>
            );
          })}
        </div>
        <p className="nt-pft">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> choisir
          </span>
          <span>
            <kbd>Entrée</kbd> ouvrir
          </span>
          <span>
            <kbd>?</kbd> tous les raccourcis
          </span>
        </p>
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Les raccourcis clavier                                               */
/* ------------------------------------------------------------------ */

const GOTO: Record<string, string> = {
  a: "/accueil",
  p: "/planning",
  v: "/ma-fiche",
  d: "/demandes",
  c: "/chevaux",
  e: "/ecurie",
  t: "/equipe",
  m: "/argent",
  l: "/argent?vue=leviers",
  f: "/chevaux?vue=clients",
  k: "/chevaux?vue=clients",
  r: "/reglages",
  b: "/pilotage",
  s: QUATRE_PARTIES ? "/parcours/tarifs?retour=ma-fiche" : "/parcours/tarifs?retour=ecurie",
  o: "/ma-fiche",
  ...(QUATRE_PARTIES && AUDIT_VISIBLE ? { u: "/te-trouver", h: "/te-choisir" } : {}),
};

/** Les raccourcis des lignes du rond, dans la palette. */
const HINTS: Record<string, string> = { reglages: "G R" };

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

export function Shortcuts() {
  const router = useRouter();
  const pending = useRef(0);
  const argent = estOuverte(useBriques().etat.argent);
  const argentRef = useRef(argent);
  useEffect(() => {
    argentRef.current = argent;
  }, [argent]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUiStore.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (ui.paletteOpen) ui.closePalette();
        else ui.openPalette();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (ui.paletteOpen || ui.noterOpen || ui.seanceId || ui.helpOpen) return;
      const k = e.key.toLowerCase();
      if (pending.current && Date.now() - pending.current < 1200) {
        pending.current = 0;
        if (GOTO[k]) {
          e.preventDefault();
          router.push(GOTO[k]);
        }
        return;
      }
      if (k === "g") pending.current = Date.now();
      else if (k === "n") {
        // Le raccourci du + : seulement avec Mon argent.
        if (!argentRef.current) return;
        e.preventDefault();
        const id = location.pathname.includes("/ticket") ? new URLSearchParams(location.search).get("id") : null;
        ui.openNoter(id ? { horseIds: [id] } : {});
      } else if (k === "/") {
        e.preventDefault();
        ui.openPalette();
      } else if (e.key === "?") {
        e.preventDefault();
        ui.openHelp();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return null;
}

export function ShortcutHelp() {
  const open = useUiStore((s) => s.helpOpen);
  const close = useUiStore((s) => s.closeHelp);
  if (!open) return null;
  return <HelpInner close={close} />;
}

function HelpInner({ close }: { close: () => void }) {
  const ref = useFeuille(close);
  const rows: [string, string[]][] = [
    ["Chercher ou aller quelque part", [modKey(), "K"]],
    ["Ajouter (séance, soin, tâche, argent)", ["N"]],
    ["Accueil", ["G", "A"]],
    ["Vitrine", ["G", "V"]],
    ["Demandes", ["G", "D"]],
    ["Planning", ["G", "P"]],
    ["Clients", ["G", "C"]],
    ["Mon écurie", ["G", "E"]],
    ["Mon bilan", ["G", "M"]],
    ["Tâches de l’équipe", ["G", "T"]],
    ["Mes clients", ["G", "K"]],
    ["Idées pour gagner plus", ["G", "L"]],
    ...(FACTURATION ? [["Faire payer tes clients", ["G", "F"]] as [string, string[]]] : []),
    ["Sur plusieurs mois", ["G", "B"]],
    ["Ma fiche bestable.fr", ["G", "O"]],
    ["Mes prix", ["G", "S"]],
    ["Réglages", ["G", "R"]],
    ["Planning : semaine précédente, suivante", ["←", "→"]],
    ["Planning : revenir à aujourd’hui", ["T"]],
    ["Fermer une fenêtre", ["Échap"]],
  ];
  return createPortal(
    <div className="carnet carnet-portal">
      <div className="sheet-wrap open">
        <div className="scrim" onClick={close} />
        <div className="sheet nt-sheet" role="dialog" aria-modal="true" aria-labelledby="bs-help-t" ref={ref}>
          <div className="grab" />
          <div className="shd">
            <b id="bs-help-t">Raccourcis clavier</b>
            <button type="button" className="x" onClick={close} aria-label="Fermer">
              <Ic n="x" className="" />
            </button>
          </div>
          <p className="nt-lead">Pour aller vite sur ordinateur. « G puis A » : tape G, puis A.</p>
          <dl className="nt-keyl">
            {rows.map(([l, ks]) => (
              <div key={l}>
                <dt>{l}</dt>
                <dd>
                  {ks.map((k, i) => (
                    <kbd key={i}>{k}</kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>,
    document.body,
  );
}
