"use client";

import { AUDIT_VISIBLE } from "@/lib/fonctions";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Ic, Face, eurc } from "@/components/carnet/ui";
import { LABELS } from "@/components/bs/task-form";
import { Keypad, hh, jourLabel } from "@/components/bs/seance-form";
import { ChoixFois } from "@/components/bs/montant-connu";
import { useDesk } from "@/components/bs/desk-hook";
import { useFeuille } from "@/components/bs/feuille";
import { defaire, enregistrer, poser, type Pose } from "@/components/bs/noter-enregistrer";
import { cap } from "@/components/bs/ui";
import { adresseClient } from "@/lib/adresse-client";
import { usePrenom } from "@/lib/account/prenom";
import { useMaFiche } from "@/lib/account/ma-fiche";
import { addDays } from "@/lib/domain/care";
import { applyCours, draftFor, habitudes, type Draft } from "@/lib/domain/ajouter";
import { questionDedans } from "@/lib/domain/estimation";
import { norm } from "@/lib/domain/interpret";
import { nomsDePros } from "@/lib/domain/pros";
import { MOIS_DEDANS } from "@/lib/domain/recurring";
import { joursSeance } from "@/lib/domain/seances";
import { IDEES, argentDuPlus, chevauxAPrevoir, gensPour, offresDeLaFiche, prestationsDuPlus, proposee, soinsDuPlus, titresDuPlus, type Offre } from "@/lib/domain/plus";
import type { DureePrestation } from "@/lib/domain/types";
import { localToday } from "@/lib/utils/local-date";
import { lireMontant, saisieMontant } from "@/lib/utils/montant";
import { r2 } from "@/lib/utils/arrondi";
import { nomsPourQui } from "@/lib/utils/signature";
import { vibrer } from "@/lib/utils/vibrer";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

/**
 * Le + (30 novembre 2026, proposition C choisie par Samuel) : un seul +, sous
 * le pouce, qui ouvre toujours les six mêmes choix, puis une question par
 * écran. La dernière réponse enregistre. Ensuite la carte « C'est noté » :
 * l'heure se change, on dit qui est concerné et, en dernier, si ça revient ;
 * rien n'y est obligatoire. Ce qui est proposé vient de ce que la personne a
 * créé ou noté (lib/domain/plus.ts). « Plus de détails » est sur la carte : une
 * ligne par réglage, et un réglage par écran. Une heure déjà passée n'est jamais proposée.
 * Styles : app/plus.css (pl-).
 */
type Choix = "seance" | "rdv" | "soin" | "argent" | "client" | "cheval";
const CHOIX: { id: Choix; l: string; s: string; i: string }[] = [
  { id: "seance", l: "Prestation", s: "cours, stage, journée", i: "cal" },
  { id: "rdv", l: "Rendez-vous", s: "ou tâche, sans argent", i: "clock" },
  { id: "soin", l: "Soin", s: "maréchal, véto", i: "syringe" },
  { id: "argent", l: "Argent", s: "une recette ou une dépense", i: "euro" },
  { id: "client", l: "Client", s: "un nouveau", i: "people" },
  { id: "cheval", l: "Cheval", s: "un nouveau", i: "horse" },
];
const NOM: Record<Choix, string> = { seance: "Prestation", rdv: "Rendez-vous", soin: "Soin", argent: "Argent", client: "Nouveau client", cheval: "Nouveau cheval" };

type Ecran = "attente" | "choix" | "offre" | "presta" | "nouvelle" | "quand" | "jours" | "fin" | "heures" | "soin" | "chevaux" | "nom" | "poste" | "combien" | "titre" | "personne" | "dedans" | "fait" | "details" | "d-jour" | "d-fin" | "d-duree" | "d-prix" | "d-places" | "d-lieu" | "d-chevaux" | "d-equipe" | "d-etiquettes" | "d-heurefin" | "d-rappel" | "d-liste" | "d-notes" | "d-montant" | "d-quoi";

const maintenant = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const deMin = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const DEMIES = Array.from({ length: 33 }, (_, i) => deMin(360 + i * 30));
const DUREES: [DureePrestation, string][] = [
  ["heures", "Quelques heures"],
  ["journee", "Une journée"],
  ["jours", "Plusieurs jours"],
];
/** « Mercredi » dans les six jours qui viennent, sinon la date en clair. */
const nomJour = (t: string, today: string) => {
  const n = Math.round((Date.parse(t) - Date.parse(today)) / 864e5);
  return cap(n > 1 && n < 7 ? new Date(t + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long" }) : jourLabel(t, today));
};
const enDuree = (d: DureePrestation) => (d === "jours" ? "plusieurs jours" : d === "journee" ? "la journée" : "");

export function Plus() {
  const prefill = useUiStore((s) => s.prefill);
  const close = useUiStore((s) => s.closeNoter);
  const openNoter = useUiStore((s) => s.openNoter);
  const router = useRouter();
  const desk = useDesk();
  const data = useDataStore();
  const prenom = usePrenom();
  const gerant = useSettingsStore((s) => s.gerant);
  const offreDemandee = useSettingsStore((s) => s.offreDemandee);
  const today = localToday();
  const horses = useMemo(() => data.horses.filter((x) => !x.isArchived), [data.horses]);
  // Ce qu'on propose est relevé à l'ouverture : rien ne bouge sous le doigt.
  const [vu] = useState(() => ({ h: habitudes(data, today), data }));
  const h = useMemo(() => habitudes(data, today), [data, today]);
  const prestas = useMemo(() => prestationsDuPlus(data, today), [data, today]);

  const [d, setD] = useState<Draft>(() => debut());
  const [pile, setPile] = useState<Ecran[]>(() => [premier()]);
  const ecran = pile[pile.length - 1];
  const [choix, setChoix] = useState<Choix>(() => choixDe());
  const [toutes, setToutes] = useState(false);
  const [duree, setDuree] = useState<DureePrestation>(() => (prefill.prestationId ? prestations0().find((x) => x.prestationId === prefill.prestationId)?.duree : undefined) ?? "heures");
  const [nom, setNom] = useState("");
  const [prix, setPrix] = useState("");
  const [tente, setTente] = useState(false);
  const [coches, setCoches] = useState<string[] | null>(null);
  const [precedent, setPrecedent] = useState<number | undefined>();
  const [attente, setAttente] = useState(false);
  const [dedansQ, setDedansQ] = useState<{ nom: string; montant: number } | null>(null);
  const [dedans, setDedans] = useState<{ oui: boolean; mois: number } | null>(null);
  const [fait, setFait] = useState<{ titre: string; sous: string; lien?: { href: string; l: string } } | null>(null);
  const [grille, setGrille] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [texte, setTexte] = useState("");
  const [tape, setTape] = useState(0);
  const pose = useRef<Pose>({});
  // Le prix gardé pour la prestation depuis les détails, pour pouvoir revenir dessus.
  const prixAvant = useRef<{ id: string; price: number } | null>(null);
  // Un réglage quitté par la flèche ne change rien.
  const avantDetail = useRef<Draft | null>(null);
  const [garder, setGarder] = useState(true);

  /* ---------- Ouvrir ---------- */
  function choixDe(): Choix {
    const p = prefill;
    if (p.draft) return p.draft.type;
    if (p.mode === "soin") return "soin";
    if (p.mode === "tache") return "rdv";
    if (p.mode === "depense" || p.kind === "recette" || p.kind === "depense" || p.kind === "commune") return "argent";
    if (p.mode === "seance" || p.prestationId) return "seance";
    if (p.kind === "cours_collectif" || p.kind === "cours_individuel") return "seance";
    return p.kind ? "soin" : "seance";
  }
  function vide(): boolean {
    return !Object.keys(prefill).some((k) => k !== "horseIds" && prefill[k as keyof typeof prefill] !== undefined);
  }
  function debut(): Draft {
    if (prefill.draft) return prefill.draft;
    const c = choixDe();
    const type = c === "client" || c === "cheval" ? "seance" : c;
    const nd = draftFor(type, vu.h, today, { date: prefill.date, start: prefill.start, horseIds: prefill.horseIds, prestationId: prefill.prestationId, amount: prefill.amount });
    if (type === "soin") nd.start = prefill.start ?? null;
    if (prefill.prestationId && (prestations0().find((x) => x.prestationId === prefill.prestationId)?.duree ?? "heures") !== "heures") nd.journee = true;
    if (type === "argent") {
      nd.sens = prefill.kind === "recette" ? "in" : "out";
      nd.pour = prefill.horseIds?.length ? "cheval" : nd.sens === "in" ? "hors" : "ecurie";
      nd.amount = prefill.amount ?? 0;
    }
    return nd;
  }
  function premier(): Ecran {
    if (prefill.draft) return "attente";
    if (vide()) return "choix";
    const c = choixDe();
    if (c === "argent") return "poste";
    if (c === "rdv") return "titre";
    if (c === "soin") return "soin";
    if (prefill.prestationId && prestations0().some((x) => x.prestationId === prefill.prestationId)) return "quand";
    return demander() ? "offre" : "presta";
  }
  function prestations0() {
    return prestationsDuPlus(vu.data, today);
  }
  /** « Qu'est-ce que tu proposes ? » : une seule fois, et seulement si rien n'est à elle. */
  function demander() {
    return !offreDemandee && prestations0().length === 0;
  }

  const fiche = useMaFiche((s) => s.fiche);
  const etatFiche = useMaFiche((s) => s.etat);
  const chargerFiche = useMaFiche((s) => s.charger);
  useEffect(() => {
    if (etatFiche === "inconnu" && !offreDemandee && !prestas.length) void chargerFiche();
  }, [etatFiche, chargerFiche, offreDemandee, prestas.length]);
  const offresFiche = useMemo(() => offresDeLaFiche(fiche), [fiche]);
  const offres: Offre[] = offresFiche.length ? offresFiche : IDEES;
  const choisies = coches ?? (offresFiche.length ? offresFiche.map((o) => o.label) : []);

  // Le message d'avant (« C'est annulé ») ne recouvre pas les choix.
  useEffect(() => useUiStore.getState().dismiss(), []);

  const aller = (e: Ecran) => {
    setTente(false);
    setPile((p) => [...p, e]);
  };
  const retour = () => {
    setTente(false);
    setAttente(false);
    if (ecran.startsWith("d-") && avantDetail.current) setD(avantDetail.current);
    if (pile.length > 1) setPile((p) => p.slice(0, -1));
    else openNoter(prefill.horseIds ? { horseIds: prefill.horseIds } : {});
  };
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  // Focus, Tab, Échap et page figée derrière : la feuille partagée.
  const ref = useFeuille(close, { verrou: true });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = 0;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
  }, [ecran, ref]);

  function choisir(c: Choix) {
    setChoix(c);
    setNom("");
    if (c === "client" || c === "cheval") return aller("personne");
    const nd = draftFor(c, h, today, { horseIds: prefill.horseIds });
    if (c === "soin") nd.start = null;
    if (c === "argent") nd.pour = prefill.horseIds?.length ? "cheval" : "ecurie";
    setD(nd);
    aller(c === "seance" ? (demander() ? "offre" : "presta") : c === "soin" ? "soin" : c === "rdv" ? "titre" : "poste");
  }

  /* ---------- Enregistrer ---------- */
  const nomPresta = d.custom.trim() || h.cours.find((c) => c.key === d.coursKey)?.label || "";
  const nomSoin = d.custom.trim() || soinsDuPlus(vu.data, today, 99).find((s) => s.kind === d.care && !s.custom)?.label || "Soin";
  const nomsChevaux = d.horseIds.map((id) => horses.find((x) => x.id === id)?.name).filter(Boolean).join(", ");

  function ecrire(x: Draft, ded = dedans): boolean {
    const { r, pose: p } = poser(() => enregistrer(x, { h, horses, prenom, dedans: ded?.oui, dansMois: ded?.mois ?? 1 }));
    if (r.question) {
      setDedansQ(r.question);
      return false;
    }
    pose.current = p;
    return true;
  }
  function noter(x: Draft, ded = dedans) {
    setD(x);
    if (!ecrire(x, ded)) return aller("dedans");
    vibrer();
    setSaisie("");
    setGrille(false);
    setFait({ titre: "", sous: "" });
    aller("fait");
  }
  // La carte « C'est noté » change l'ajout : il est refait à l'identique, avec le changement. Un peu après le dernier toucher.
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aRefaire = useRef<Draft | null>(null);
  const ecrireRef = useRef(ecrire);
  useEffect(() => {
    ecrireRef.current = ecrire;
  });
  const vider = () => {
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = null;
    const x = aRefaire.current;
    aRefaire.current = null;
    if (!x) return;
    defaire(pose.current);
    pose.current = {};
    if (ecrireRef.current(x)) return;
    // Devenue une dépense d'un poste déjà estimé : elle est gardée « en plus », et la question se pose.
    const plus = { oui: false, mois: 1 };
    setDedans(plus);
    ecrireRef.current(x, plus);
    setPile((p) => [...p, "dedans"]);
  };
  const viderRef = useRef(vider);
  useEffect(() => {
    viderRef.current = vider;
  });
  useEffect(() => {
    const cache = () => document.visibilityState === "hidden" && viderRef.current();
    document.addEventListener("visibilitychange", cache);
    return () => {
      document.removeEventListener("visibilitychange", cache);
      viderRef.current();
    };
  }, []);
  function changer(p: Partial<Draft>) {
    const x = { ...d, ...p };
    setD(x);
    aRefaire.current = x;
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => viderRef.current(), 450);
  }
  // Dicté (noter-sheet) : la phrase confirmée est notée, et la carte s'ouvre ici comme pour le reste.
  const dicte = useRef(false);
  useEffect(() => {
    if (!prefill.draft || dicte.current) return;
    dicte.current = true;
    noter(prefill.draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une fois, à l'ouverture
  }, []);
  function annuler() {
    if (prixAvant.current) useDataStore.getState().updatePrestation(prixAvant.current.id, { price: prixAvant.current.price });
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = null;
    aRefaire.current = null;
    defaire(pose.current);
    pose.current = {};
    close();
    useUiStore.getState().say("C’est annulé, rien n’est noté.");
  }

  /* ---------- Le jour et l'heure ---------- */
  const jourPasse = (date: string, start: string | null) => !!start && date === today && start <= maintenant();
  function choisirJour(date: string) {
    const x = { ...d, date };
    setD(x);
    if (choix === "seance" && duree === "jours") return aller("fin");
    if (jourPasse(date, x.start) && !x.journee) {
      setAttente(true);
      return aller("heures");
    }
    noter(x);
  }
  function pasHeure(q: number, start: string | null, date: string): string {
    const bas = date === today ? Math.min(22 * 60, Math.ceil((min(maintenant()) + 1) / 15) * 15) : 6 * 60;
    const n = start ? min(start) + q : Math.max(bas, 9 * 60);
    return deMin(Math.max(bas, Math.min(22 * 60, n)));
  }

  /* ---------- Les morceaux ---------- */
  const tuile = (key: string, l: ReactNode, s: ReactNode, onClick: () => void, o: { gris?: boolean; on?: boolean; presse?: boolean } = {}) => (
    <button key={key} type="button" className={`pl-t${o.gris ? " gris" : ""}${o.on ? " on" : ""}`} aria-pressed={o.presse === undefined ? undefined : o.presse} onClick={onClick}>
      <b>{l}</b>
      {s ? <small>{s}</small> : null}
    </button>
  );
  const reglage = (start: string | null, date: string, onSet: (t: string) => void, onListe: () => void, sans: string) => (
    <div className="pl-hr">
      <button type="button" onClick={() => onSet(pasHeure(-15, start, date))} disabled={!start} aria-label="Un quart d’heure plus tôt">
        −
      </button>
      <button type="button" className="v" onClick={onListe} aria-label={`Choisir l’heure, ${start ? hh(start) : sans}`}>
        <b>{start ? hh(start) : sans}</b>
        <small>toucher pour choisir</small>
      </button>
      <button type="button" onClick={() => onSet(pasHeure(15, start, date))} aria-label="Un quart d’heure plus tard">
        +
      </button>
    </div>
  );
  const grilleHeures = (start: string | null, date: string | null, onPick: (t: string | null) => void, sans: string | null) => (
    <div className="pl-g q">
      {sans && (
        <button type="button" className={`pl-t toute${start ? "" : " on"}`} onClick={() => onPick(null)}>
          <b>{sans}</b>
        </button>
      )}
      {DEMIES.filter((t) => date !== today || t > maintenant()).map((t) => (
        <button key={t} type="button" className={`pl-t${t === start ? " on" : ""}`} onClick={() => onPick(t)}>
          <b>{hh(t)}</b>
        </button>
      ))}
    </div>
  );
  const jours = () => {
    const demande = prefill.date && prefill.date !== today && prefill.date !== addDays(today, 1) ? prefill.date : null;
    const tuiles = [today, addDays(today, 1), demande ?? addDays(today, 2)];
    return (
      <div className="pl-g d">
        {tuiles.map((t) => tuile(t, nomJour(t, today), jourPasse(t, d.start) && !d.journee ? "choisir une autre heure" : "", () => choisirJour(t), { on: prefill.date === t }))}
        {tuile("autre", "Autre jour", "", () => aller("jours"))}
      </div>
    );
  };
  const champ = (id: string, v: string, on: (t: string) => void, ph: string, label: string, valider: () => void, extra?: ReactNode, auto = true) => (
    <span className="input pl-champ">
      <input id={id} value={v} placeholder={ph} aria-label={label} autoComplete="off" enterKeyHint="done" autoFocus={auto && !desk} onChange={(e) => on(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), valider())} />
      {extra}
    </span>
  );
  const ok = (l: string, onClick: () => void, off = false) => (
    <button type="button" className="btn full pl-ok" onClick={onClick} disabled={off}>
      {l}
    </button>
  );

  const team = nomsPourQui(prenom, gerant, (data.team ?? []).filter((m) => m.role === "employe").map((m) => m.name));

  /* ---------- Les écrans ---------- */
  let titre = NOM[choix];
  let corps: ReactNode = null;

  if (ecran === "offre") {
    const depuisFiche = offresFiche.length > 0;
    const valider = () => {
      const st = useDataStore.getState();
      for (const o of offres.filter((x) => choisies.includes(x.label))) {
        const deja = (st.prestations ?? []).find((p) => norm(p.label) === norm(o.label));
        const plus = { choisie: true, ...(o.duree !== "heures" ? { duree: o.duree } : {}), ...(o.price ? { price: o.price } : {}) };
        if (deja) st.updatePrestation(deja.id, { active: true, ...plus });
        else st.addPrestation({ label: o.label, price: 0, ...(norm(o.label) === norm("Cours collectif") ? { hasFormat: true } : {}), ...plus });
      }
      // Les cours d'exemple qu'elle ne propose pas sortent de sa liste (rien n'est supprimé).
      const cur = useDataStore.getState();
      for (const p of cur.prestations ?? []) if (p.active && !proposee(p, cur)) st.updatePrestation(p.id, { active: false });
      useSettingsStore.getState().setOffreDemandee();
      setPile((p) => [...p.slice(0, -1), "presta"]);
    };
    corps = (
      <>
        <h3 className="pl-q">{depuisFiche ? "C’est toujours ce que tu proposes ?" : "Qu’est-ce que tu proposes ?"}</h3>
        <p className="pl-exp">{depuisFiche ? "C’est ce qu’indique ta fiche bestable.fr. Décoche ce que tu ne proposes plus." : "Coche ce que tu proposes. Tu pourras le modifier plus tard."}</p>
        <div className="pl-g d">
          {offres.map((o) => {
            const on = choisies.includes(o.label);
            return tuile(o.label, o.label, o.price ? eurc(o.price) : "", () => setCoches(on ? choisies.filter((x) => x !== o.label) : [...choisies, o.label]), { on, presse: on });
          })}
        </div>
        {ok(choisies.length ? "C’est bon" : "Rien de tout ça", valider)}
      </>
    );
  } else if (ecran === "presta") {
    const montrees = toutes || prestas.length <= 8 ? prestas : prestas.slice(0, 6);
    corps = (
      <>
        <h3 className="pl-q">{prestas.length ? "Quelle prestation ?" : "Tu n’as pas encore de prestation."}</h3>
        <div className="pl-g d">
          {montrees.map((c) =>
            tuile(c.key, c.label, [c.price ? eurc(c.price) : "prix à dire", enDuree(c.duree)].filter(Boolean).join(" · "), () => {
              const x = { ...d, dateFin: undefined, duree: undefined, lieu: "" };
              applyCours(x, c);
              if (prefill.start) x.start = prefill.start;
              x.journee = c.duree !== "heures" || undefined;
              setDuree(c.duree);
              setD(x);
              aller("quand");
            }),
          )}
        </div>
        <div className={`pl-g${montrees.length < prestas.length ? " d" : ""}`}>
          {montrees.length < prestas.length && tuile("toutes", `Voir toutes (${prestas.length})`, "", () => setToutes(true), { gris: true })}
          {tuile("nouvelle", "Nouvelle prestation", "", () => (setNom(""), setPrix(""), setDuree("heures"), aller("nouvelle")), { gris: true })}
        </div>
      </>
    );
  } else if (ecran === "nouvelle") {
    titre = "Nouvelle prestation";
    const valider = () => {
      if (!nom.trim()) return setTente(true);
      const x = { ...d, coursKey: null, custom: cap(nom.trim()), price: lireMontant(prix) || null, places: null, lieu: "", dur: 60, duree, journee: duree !== "heures" || undefined, dateFin: undefined };
      // Un nom qu'elle a déjà : c'est cette prestation-là.
      const deja = prestas.find((c) => norm(c.label) === norm(nom));
      if (deja) {
        applyCours(x, deja);
        x.journee = deja.duree !== "heures" || undefined;
        setDuree(deja.duree);
      } else if (duree === "heures" && !x.start) x.start = "18:00";
      setD(x);
      aller("quand");
    };
    corps = (
      <>
        {champ("pl-nom", nom, setNom, "Ex. : Stage d’écriture", "Son nom", valider)}
        <span className="input pl-champ">
          <input inputMode="decimal" value={prix} placeholder="Prix par personne, si tu le connais" aria-label="Prix par personne" autoComplete="off" onChange={(e) => setPrix(saisieMontant(e.target.value))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), valider())} />
          <span className="u">€</span>
        </span>
        <h3 className="pl-q">Combien de temps ?</h3>
        <div className="pl-g t">{DUREES.map(([k, l]) => tuile(k, l, "", () => setDuree(k), { on: duree === k, presse: duree === k }))}</div>
        {tente && !nom.trim() && (
          <p className="nt-miss" role="alert">
            Donne-lui un nom.
          </p>
        )}
        {ok("Choisir la date", valider)}
      </>
    );
  } else if (ecran === "quand") {
    titre = choix === "soin" ? [nomSoin, nomsChevaux ? `pour ${nomsChevaux}` : ""].filter(Boolean).join(" ") : nomPresta || NOM.seance;
    corps = (
      <>
        {!d.journee && (
          <>
            <h3 className="pl-q">À quelle heure ?</h3>
            {reglage(d.start, prefill.date ?? "", (start) => set({ start }), () => (setAttente(false), aller("heures")), "Sans heure")}
          </>
        )}
        <h3 className="pl-q">{choix === "seance" && duree === "jours" ? "Le premier jour ?" : "Quel jour ?"}</h3>
        {jours()}
      </>
    );
  } else if (ecran === "jours" || ecran === "fin") {
    const fin = ecran === "fin";
    titre = choix === "soin" ? nomSoin : choix === "rdv" ? d.quoi : nomPresta;
    const d0 = fin ? addDays(d.date, 1) : today;
    const prendre = (t: string) => (fin ? noter({ ...d, dateFin: t }) : choisirJour(t));
    corps = (
      <>
        <h3 className="pl-q">{fin ? `${cap(jourLabel(d.date, today))}, jusqu’à quel jour ?` : choix === "seance" && duree === "jours" ? "Le premier jour ?" : "Quel jour ?"}</h3>
        <div className="pl-g t">{Array.from({ length: 12 }, (_, i) => addDays(d0, i)).map((t) => tuile(t, nomJour(t, today), "", () => prendre(t)))}</div>
        <label className="input pl-champ pl-date">
          <span>Une autre date</span>
          <input type="date" min={fin ? d0 : undefined} onChange={(e) => e.target.value && /^20\d\d-/.test(e.target.value) && (!fin || e.target.value >= d0) && prendre(e.target.value)} aria-label="Une autre date" />
        </label>
      </>
    );
  } else if (ecran === "heures") {
    titre = choix === "soin" ? nomSoin : choix === "rdv" ? d.quoi || NOM.rdv : nomPresta;
    const date = attente ? d.date : (prefill.date ?? null);
    corps = (
      <>
        <h3 className="pl-q">À quelle heure ?</h3>
        {grilleHeures(
          d.start,
          date,
          (start) => {
            if (attente) {
              setAttente(false);
              return noter({ ...d, start });
            }
            set({ start });
            setPile((p) => p.slice(0, -1));
          },
          choix === "seance" ? null : "Sans heure",
        )}
      </>
    );
  } else if (ecran === "soin") {
    corps = (
      <>
        <h3 className="pl-q">Quel soin ?</h3>
        <div className="pl-g d">
          {soinsDuPlus(vu.data, today).map((s) =>
            tuile(
              s.key,
              s.label,
              [s.provider, s.price ? eurc(s.price) : ""].filter(Boolean).join(" · "),
              () => {
                set({ care: s.kind, custom: s.custom, price: s.price ?? null, provider: s.provider ?? "", start: prefill.start ?? null });
                aller(horses.length && !prefill.horseIds?.length ? "chevaux" : "quand");
              },
              { gris: s.courant },
            ),
          )}
          {tuile("autre", "Autre soin", "", () => (setNom(""), aller("nom")), { gris: true })}
        </div>
      </>
    );
  } else if (ecran === "nom") {
    titre = choix === "soin" ? "Autre soin" : d.sens === "in" ? "Autre recette" : "Autre dépense";
    const valider = () => {
      if (!nom.trim()) return setTente(true);
      const l = cap(nom.trim());
      if (choix === "soin") {
        const deja = soinsDuPlus(vu.data, today, 99).find((s) => s.key === norm(l));
        set(deja ? { care: deja.kind, custom: deja.custom, price: deja.price ?? null, provider: deja.provider ?? "", start: null } : { care: "soin", custom: l, price: null, provider: "", start: null });
        return aller(horses.length && !prefill.horseIds?.length ? "chevaux" : "quand");
      }
      set({ label: l });
      setPrecedent(undefined);
      aller("combien");
    };
    corps = (
      <>
        {champ("pl-nom", nom, setNom, choix === "soin" ? "Ex. : Parage" : d.sens === "in" ? "Ex. : Vente d’une selle" : "Ex. : Réparation du tracteur", "C’est quoi ?", valider)}
        {tente && !nom.trim() && (
          <p className="nt-miss" role="alert">
            Donne-lui d’abord un nom.
          </p>
        )}
        {ok("Continuer", valider)}
      </>
    );
  } else if (ecran === "chevaux") {
    titre = nomSoin;
    const bientot = chevauxAPrevoir(vu.data, { kind: d.care ?? "soin", custom: d.custom }, today);
    corps = (
      <>
        <h3 className="pl-q">Pour quels chevaux ?</h3>
        <div className="pl-g t">
          {horses.map((x) => {
            const on = d.horseIds.includes(x.id);
            return (
              <button key={x.id} type="button" className={`pl-t pl-ch${on ? " on" : ""}`} aria-pressed={on} onClick={() => set({ horseIds: on ? d.horseIds.filter((y) => y !== x.id) : [...d.horseIds, x.id] })}>
                <Face horse={x} size={36} />
                <b>{x.name}</b>
                {bientot.has(x.id) && <small>à prévoir</small>}
              </button>
            );
          })}
        </div>
        <div className="pl-pied">{ok(d.horseIds.length ? "Continuer" : "Sans cheval précis", () => aller("quand"))}</div>
      </>
    );
  } else if (ecran === "poste") {
    corps = (
      <>
        <div className="pl-seg" role="group" aria-label="Ça sort ou ça rentre">
          {(
            [
              ["out", "− Ça sort"],
              ["in", "+ Ça rentre"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={d.sens === k} onClick={() => set({ sens: k, pour: prefill.horseIds?.length ? "cheval" : k === "in" ? "hors" : "ecurie", label: "", amount: prefill.amount ?? 0 })}>
              {l}
            </button>
          ))}
        </div>
        <div className="pl-g d">
          {argentDuPlus(vu.data, d.sens, today).map((a) =>
            tuile(
              a.key,
              a.label,
              a.montant ? eurc(a.montant) : "",
              () => {
                set({ label: a.label, amount: prefill.amount ?? 0, pour: prefill.horseIds?.length ? "cheval" : a.hors || d.sens === "in" ? "hors" : "ecurie" });
                setPrecedent(a.montant);
                aller("combien");
              },
              { gris: a.courant },
            ),
          )}
          {tuile("autre", "Autre", "", () => (setNom(""), aller("nom")), { gris: true })}
        </div>
      </>
    );
  } else if (ecran === "combien") {
    titre = d.label;
    corps = (
      <>
        {precedent && !d.amount ? (
          <button type="button" className="btn full pl-prec" onClick={() => noter({ ...d, amount: precedent })}>
            <span>
              {eurc(precedent)}
              <small>comme la dernière fois</small>
            </span>
          </button>
        ) : null}
        <Keypad value={d.amount} sens={d.sens} onChange={(amount) => set({ amount })} />
        {ok("C’est bon", () => noter(d), !(d.amount > 0))}
      </>
    );
  } else if (ecran === "titre") {
    const titres = titresDuPlus(vu.data, today);
    const jour = (t: string) => {
      if (!d.quoi.trim()) return setTente(true);
      choisirJour(t);
    };
    const demande = prefill.date && prefill.date !== today && prefill.date !== addDays(today, 1) ? prefill.date : null;
    corps = (
      <>
        {champ("pl-nom", d.quoi, (quoi) => set({ quoi }), "C’est quoi ?", "C’est quoi ?", () => (document.activeElement as HTMLElement | null)?.blur())}
        {titres.length > 0 && (
          <div className="pl-puces">
            {titres.map((t) => (
              <button key={t} type="button" onClick={() => set({ quoi: t })} aria-pressed={d.quoi === t}>
                {t}
              </button>
            ))}
          </div>
        )}
        <h3 className="pl-q">À quelle heure ?</h3>
        {reglage(d.start, prefill.date ?? "", (start) => set({ start }), () => (setAttente(false), aller("heures")), "Sans heure")}
        <h3 className="pl-q">Quel jour ?</h3>
        <div className="pl-g d">
          {[today, addDays(today, 1), demande ?? addDays(today, 2)].map((t) => tuile(t, nomJour(t, today), jourPasse(t, d.start) ? "choisir une autre heure" : "", () => jour(t), { on: prefill.date === t }))}
          {tuile("autre", "Autre jour", "", () => (d.quoi.trim() ? aller("jours") : setTente(true)))}
        </div>
        {tente && !d.quoi.trim() && (
          <p className="nt-miss" role="alert">
            Donne-lui d’abord un nom.
          </p>
        )}
      </>
    );
  } else if (ecran === "personne") {
    const client = choix === "client";
    const valider = () => {
      const n = nom.trim();
      if (!n) return setTente(true);
      const st = useDataStore.getState();
      if (client) {
        const deja = (st.people ?? []).some((p) => p.active && norm(p.name) === norm(n));
        const { pose: p } = poser(() => st.ensurePerson(n, "cavalier"));
        pose.current = p;
        setFait({ titre: n, sous: deja ? "Déjà dans tes clients." : "Dans tes clients. C’est noté.", lien: { href: adresseClient(n), l: "Ouvrir sa fiche" } });
      } else {
        const { r, pose: p } = poser(() => st.addHorse({ name: cap(n), entryDate: today, exitDate: null }));
        pose.current = p;
        setFait({ titre: cap(n), sous: "Dans ton écurie. C’est noté.", lien: { href: `/saisie/cheval?edit=${r}`, l: "Compléter sa fiche" } });
      }
      vibrer();
      aller("fait");
    };
    corps = (
      <>
        {champ("pl-nom", nom, setNom, client ? "Son nom" : "Le nom du cheval", client ? "Le nom du client" : "Le nom du cheval", valider)}
        {tente && !nom.trim() && (
          <p className="nt-miss" role="alert">
            Donne d’abord un nom.
          </p>
        )}
        {ok("C’est bon", valider)}
      </>
    );
  } else if (ecran === "dedans" && dedansQ) {
    titre = d.label;
    const dire = (oui: boolean) => {
      const x = { oui, mois: 1 };
      setDedans(x);
      setPile((p) => p.slice(0, -1));
      if (!fait) return noter(d, x);
      defaire(pose.current);
      pose.current = {};
      ecrire(d, x);
    };
    corps = (
      <>
        <h3 className="pl-q">{questionDedans(dedansQ.nom, eurc(dedansQ.montant))}</h3>
        <p className="pl-exp">
          Si oui, le total du mois reste à {eurc(dedansQ.montant)}. Si non, la dépense s’ajoute à ces {eurc(dedansQ.montant)}.
        </p>
        {ok("Oui, c’est dedans", () => dire(true))}
        <button type="button" className="btn line full" onClick={() => dire(false)}>
          Non, c’est en plus
        </button>
      </>
    );
  } else if (ecran === "fait" && fait) {
    corps = carte();
  } else if (ecran === "details") {
    titre = "Les détails";
    corps = (
      <>
        <div className="pl-lignes">
          {lignes().map((l) => (
            <button key={l.e} type="button" onClick={() => ouvrir(l.e)}>
              <span>{l.l}</span>
              <b className={l.v ? "" : "rien"}>{l.v || l.vide}</b>
              <Ic n="chev" className="" />
            </button>
          ))}
        </div>
        <div className="pl-pied">{ok("C’est bon", retour)}</div>
      </>
    );
  } else if (ecran.startsWith("d-")) {
    const l = lignes().find((x) => x.e === ecran);
    titre = l?.l ?? "Les détails";
    corps = reglagesDe(ecran);
  }

  /* ---------- Les détails : une ligne par réglage, un réglage par écran ---------- */
  function dureeDite(n: number) {
    const hres = Math.floor(n / 60);
    const m = n % 60;
    return hres ? `${hres} h${m ? ` ${String(m).padStart(2, "0")}` : ""}` : `${m} min`;
  }
  function lignes(): { e: Ecran; l: string; v: string; vide: string }[] {
    const L = (e: Ecran, l: string, v: string, vide = "à dire") => ({ e, l, v, vide });
    const jour = L("d-jour", d.dateFin ? "Premier jour" : "Jour", nomJour(d.date, today));
    const notes = L("d-notes", "Notes", d.notes.trim(), "aucune");
    const chevaux = horses.length ? [L("d-chevaux", "Chevaux", nomsChevaux, "aucun")] : [];
    if (choix === "seance")
      return [
        jour,
        ...(d.dateFin ? [L("d-fin", "Dernier jour", nomJour(d.dateFin, today))] : d.journee ? [] : [L("d-duree", "Durée", dureeDite(d.dur))]),
        L("d-prix", "Prix par personne", d.price ? eurc(d.price) : ""),
        L("d-places", "Places", d.places ? String(d.places) : "", "sans limite"),
        L("d-lieu", "Lieu", d.lieu),
        ...chevaux,
        ...(team.length ? [L("d-equipe", "Qui s’en occupe", d.qui.join(", "), "personne de précis")] : []),
        notes,
      ];
    if (choix === "soin") return [jour, ...chevaux, L("d-prix", "Prix par cheval", d.price ? eurc(d.price) : "", "sans prix"), notes];
    if (choix === "rdv") {
      const rdv = d.start != null;
      const listes = data.taskLists ?? [];
      return [
        jour,
        ...(rdv ? [L("d-heurefin", "Jusqu’à quelle heure", d.end ? hh(d.end) : "", "pas de fin")] : []),
        L("d-lieu", "Où, ou avec qui", d.lieu),
        L("d-prix", "Ce que ça coûte", d.price ? eurc(d.price) : "", "rien"),
        ...(rdv ? [L("d-rappel", "Rappel", d.rappel && d.rappel !== "Pas de rappel" ? d.rappel : "", "pas de rappel")] : []),
        ...(!rdv && listes.length > 1 ? [L("d-liste", "Où en est-elle", listes.find((x) => x.id === (d.listId ?? listes[0].id))?.title ?? "")] : []),
        L("d-etiquettes", "Étiquettes", d.labels.join(", "), "aucune"),
        notes,
      ];
    }
    return [L("d-montant", "Montant", eurc(d.amount)), L("d-quoi", "C’est quoi", d.label), notes];
  }
  /** Les détails déjà remplis, en une ligne. */
  function resume() {
    return (choix === "seance" ? [d.journee ? "" : dureeDite(d.dur), d.price ? eurc(d.price) : "", d.places ? `${d.places} place${d.places > 1 ? "s" : ""}` : "", d.lieu] : choix === "soin" ? [d.price ? eurc(d.price) : "", d.notes.trim()] : choix === "rdv" ? [d.lieu, d.price ? eurc(d.price) : "", d.labels.join(", ")] : [d.notes.trim()])
      .filter(Boolean)
      .join(" · ");
  }
  function ouvrir(e: Ecran) {
    setTexte(e === "d-lieu" ? (choix === "seance" ? "" : d.lieu) : e === "d-notes" ? d.notes : e === "d-quoi" ? d.label : e === "d-heurefin" ? d.end : "");
    setTape(0);
    avantDetail.current = d;
    aller(e);
  }
  function poserDetail(p: Partial<Draft>) {
    avantDetail.current = null;
    changer(p);
    retour();
  }
  function garderBtn(l: string, onClick: () => void) {
    return (
    <button type="button" className="btn full pl-prec" onClick={onClick}>
      <span>
        Garder {l}
        <small>ou tape un autre montant</small>
      </span>
    </button>
    );
  }
  function reglagesDe(e: Ecran): ReactNode {
    const finir = (p: Partial<Draft>) => ok("C’est bon", () => poserDetail(p));
    if (e === "d-jour" || e === "d-fin") {
      const fin = e === "d-fin";
      const d0 = fin ? addDays(d.date, 1) : today;
      const prendre = (t: string) => {
        if (fin) return poserDetail({ dateFin: t });
        // Déplacé, un stage garde sa durée ; la fin d'une série suit.
        const n = d.dateFin ? joursSeance({ date: d.date, dateFin: d.dateFin }) - 1 : 0;
        poserDetail({ date: t, ...(n ? { dateFin: addDays(t, n) } : {}), ...(d.rep === "once" ? { until: addDays(t, 84) } : d.until <= t ? { until: addDays(t, 84) } : {}) });
      };
      const actuel = fin ? d.dateFin : d.date;
      return (
        <>
          <div className="pl-g t">{Array.from({ length: 12 }, (_, i) => addDays(d0, i)).map((t) => tuile(t, nomJour(t, today), "", () => prendre(t), { on: t === actuel, presse: t === actuel }))}</div>
          <label className="input pl-champ pl-date">
            <span>Une autre date</span>
            <input type="date" min={fin ? d0 : undefined} value={actuel ?? ""} onChange={(ev) => /^20\d\d-/.test(ev.target.value) && (!fin || ev.target.value >= d0) && prendre(ev.target.value)} aria-label="Une autre date" />
          </label>
        </>
      );
    }
    if (e === "d-duree")
      return (
        <div className="pl-g t">
          {[30, 45, 60, 75, 90, 120, 150, 180, 240].map((n) => tuile(String(n), dureeDite(n), "", () => poserDetail({ dur: n }), { on: d.dur === n, presse: d.dur === n }))}
          <button type="button" className="pl-t toute gris" onClick={() => poserDetail({ journee: true })}>
            <b>Toute la journée</b>
          </button>
        </div>
      );
    if (e === "d-prix") {
      const p = (data.prestations ?? []).find((x) => x.id === h.cours.find((c) => c.key === d.coursKey)?.prestationId);
      const sansPrix = choix === "seance" && !!p && !p.price;
      return (
        <>
          {d.price && !tape ? garderBtn(eurc(d.price), retour) : null}
          <Keypad value={tape} onChange={setTape} />
          {sansPrix && (
            <label className="pl-coche">
              <input type="checkbox" checked={garder} onChange={(ev) => setGarder(ev.target.checked)} />
              Garder ce prix pour les prochaines fois
            </label>
          )}
          {choix === "seance" && !sansPrix && !d.custom.trim() && <p className="pl-exp">Ce prix ne vaut que pour cette fois. Pour le changer partout, va dans Mon écurie.</p>}
          {ok("C’est bon", () => {
            if (sansPrix && garder && tape) {
              prixAvant.current = prixAvant.current ?? { id: p.id, price: p.price };
              useDataStore.getState().updatePrestation(p.id, { price: tape });
            }
            poserDetail({ price: tape });
          }, !(tape > 0))}
          {d.price && !tape ? (
            <button type="button" className="btn line full" onClick={() => poserDetail({ price: null })}>
              Sans prix
            </button>
          ) : null}
        </>
      );
    }
    if (e === "d-places")
      return (
        <>
          <div className="pl-hr">
            <button type="button" onClick={() => set({ places: Math.max(1, (d.places ?? 2) - 1) })} disabled={!d.places || d.places < 2} aria-label="Une place de moins">
              −
            </button>
            <span className="v">
              <b>{d.places ? `${d.places} place${d.places > 1 ? "s" : ""}` : "Sans limite"}</b>
            </span>
            <button type="button" onClick={() => set({ places: Math.min(40, (d.places ?? 0) + 1) })} aria-label="Une place de plus">
              +
            </button>
          </div>
          <div className="pl-g t">
            {[4, 6, 8, 10, 12].map((n) => tuile(String(n), `${n} places`, "", () => poserDetail({ places: n }), { on: d.places === n, presse: d.places === n }))}
            {tuile("sans", "Sans limite", "", () => poserDetail({ places: null }), { gris: true })}
          </div>
          {finir({ places: d.places })}
        </>
      );
    if (e === "d-lieu") {
      const vus = choix === "seance" ? [...new Set([...(data.seances ?? []).map((x) => x.lieu).filter((x): x is string => !!x).reverse(), "Carrière", "Manège", "Extérieur"])].slice(0, 6) : [];
      return (
        <>
          {vus.length > 0 && <div className="pl-g d">{vus.map((x) => tuile(x, x, "", () => poserDetail({ lieu: d.lieu === x ? "" : x }), { on: d.lieu === x, presse: d.lieu === x }))}</div>}
          {champ("pl-lieu", texte, setTexte, choix === "seance" ? "Un autre lieu" : "Ex. : Dr Martin, à la sellerie", titre, () => poserDetail({ lieu: choix === "seance" ? texte.trim() || d.lieu : texte.trim() }), undefined, choix !== "seance")}
          {finir({ lieu: choix === "seance" ? texte.trim() || d.lieu : texte.trim() })}
        </>
      );
    }
    if (e === "d-chevaux")
      return (
        <>
          <div className="pl-g t">
            {horses.map((x) => {
              const on = d.horseIds.includes(x.id);
              return (
                <button key={x.id} type="button" className={`pl-t pl-ch${on ? " on" : ""}`} aria-pressed={on} onClick={() => set({ horseIds: on ? d.horseIds.filter((y) => y !== x.id) : [...d.horseIds, x.id] })}>
                  <Face horse={x} size={36} />
                  <b>{x.name}</b>
                </button>
              );
            })}
          </div>
          <div className="pl-pied">{finir({ horseIds: d.horseIds })}</div>
        </>
      );
    if (e === "d-equipe" || e === "d-etiquettes") {
      const eq = e === "d-equipe";
      const xs = eq ? d.qui : d.labels;
      const tous = [...new Set([...(eq ? team : LABELS), ...xs])];
      return (
        <>
          <div className="pl-g d">
            {tous.map((x) => {
              const on = xs.includes(x);
              const n = on ? xs.filter((y) => y !== x) : [...xs, x];
              return tuile(x, x, "", () => set(eq ? { qui: n } : { labels: n }), { on, presse: on });
            })}
          </div>
          {finir(eq ? { qui: d.qui } : { labels: d.labels })}
        </>
      );
    }
    if (e === "d-heurefin")
      return (
        <div className="pl-g q">
          <button type="button" className={`pl-t toute${d.end ? "" : " on"}`} onClick={() => poserDetail({ end: "" })}>
            <b>Pas de fin</b>
          </button>
          {DEMIES.filter((t) => !d.start || t > d.start).map((t) => (
            <button key={t} type="button" className={`pl-t${t === d.end ? " on" : ""}`} onClick={() => poserDetail({ end: t })}>
              <b>{hh(t)}</b>
            </button>
          ))}
        </div>
      );
    if (e === "d-rappel") return <div className="pl-g">{["La veille", "1 h avant", "Pas de rappel"].map((x) => tuile(x, x, "", () => poserDetail({ rappel: x }), { on: d.rappel === x, presse: d.rappel === x }))}</div>;
    if (e === "d-liste") return <div className="pl-g d">{(data.taskLists ?? []).map((x, i) => tuile(x.id, x.title, "", () => poserDetail({ listId: x.id }), { on: d.listId ? d.listId === x.id : i === 0 }))}</div>;
    if (e === "d-montant")
      return (
        <>
          {!tape && garderBtn(eurc(d.amount), retour)}
          <Keypad value={tape} sens={d.sens} onChange={setTape} />
          {ok("C’est bon", () => poserDetail({ amount: tape }), !(tape > 0))}
        </>
      );
    if (e === "d-quoi")
      return (
        <>
          {champ("pl-quoi", texte, setTexte, "C’est quoi ?", "C’est quoi ?", () => texte.trim() && poserDetail({ label: texte.trim() }))}
          {ok("C’est bon", () => poserDetail({ label: texte.trim() }), !texte.trim())}
        </>
      );
    return (
      <>
        <textarea className="input ta pl-notes" rows={4} placeholder="Ex. : Prévoir les longes" aria-label="Notes" value={texte} onChange={(ev) => setTexte(ev.target.value)} />
        {finir({ notes: texte })}
      </>
    );
  }

  /* ---------- « C'est noté » ---------- */
  function carte(): ReactNode {
    const personne = choix === "client" || choix === "cheval";
    const quand = d.dateFin ? `${jourLabel(d.date, today)}, jusqu’au ${new Date(d.dateFin + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}, ${joursSeance({ date: d.date, dateFin: d.dateFin })} jours` : [jourLabel(d.date, today), d.journee ? "toute la journée" : d.start ? hh(d.start) : ""].filter(Boolean).join(", ");
    const t = personne ? fait!.titre : choix === "seance" ? nomPresta : choix === "soin" ? [nomSoin, nomsChevaux ? `pour ${nomsChevaux}` : ""].filter(Boolean).join(" ") : choix === "rdv" ? d.quoi : d.label || (d.sens === "in" ? "Rentrée d’argent" : "Dépense");
    const sous = personne ? fait!.sous : choix === "argent" ? `${d.sens === "in" ? "+" : "−"} ${eurc(d.amount)}${d.date !== today ? `, ${jourLabel(d.date, today)}` : ""}. C’est noté.` : `${cap(quand)}. C’est noté.`;
    const terminer = () => {
      vider();
      close();
    };
    if (grille)
      return (
        <>
          <h3 className="pl-q">À quelle heure ?</h3>
          {grilleHeures(
            d.journee ? null : d.start,
            d.date,
            (start) => {
              setGrille(false);
              changer({ start: start ?? (choix === "seance" ? d.start : null), journee: choix === "seance" && !start ? true : undefined });
            },
            choix === "seance" ? "Toute la journée" : "Sans heure",
          )}
        </>
      );
    const cours = h.cours.find((c) => c.key === d.coursKey) ?? h.cours.find((c) => norm(c.label) === norm(d.custom));
    const gens = choix === "seance" ? gensPour(data, cours?.prestationId, d.date, d.start ?? "") : choix === "soin" ? nomsDePros(data.pros, soinsDuPlus(vu.data, today, 99).map((s) => s.provider).filter((x): x is string => !!x)) : choix === "rdv" ? team : [];
    const mis = choix === "seance" ? d.cav : choix === "soin" ? (d.provider ? [d.provider] : []) : choix === "rdv" ? d.qui : [];
    const mettre = (xs: string[]) => changer(choix === "seance" ? { cav: xs } : choix === "soin" ? { provider: xs[xs.length - 1] ?? "" } : { qui: xs });
    const ajouter = (n: string) => {
      const v = n.trim();
      setSaisie("");
      if (v && !mis.some((x) => norm(x) === norm(v))) mettre([...mis, v]);
    };
    const q = norm(saisie.trim());
    const restants = gens.filter((g) => !mis.includes(g));
    const propos = q ? restants.filter((g) => norm(g).includes(q)).slice(0, 3) : restants.slice(0, 4);
    const connu = gens.some((g) => norm(g) === q);
    const question = choix === "seance" ? "Qui vient ?" : choix === "soin" ? "Qui s’en occupe ?" : choix === "rdv" ? "C’est pour qui ?" : "";
    const proprio = choix === "soin" && d.price ? [...new Set(d.horseIds.map((id) => horses.find((x) => x.id === id)?.ownerName?.trim()).filter((x): x is string => !!x))] : [];
    const total = choix === "seance" && d.price && d.cav.length ? r2(d.price * d.cav.length) : 0;
    const dejaChaqueMois = choix === "argent" && (data.recurringExpenses ?? []).some((r) => norm(r.label) === norm(d.label) || (!!r.categoryId && norm(data.expenseCategories.find((c) => c.id === r.categoryId)?.name ?? "") === norm(d.label)));
    const revient: { l: string; on: boolean; p: Partial<Draft> }[] =
      choix === "seance" && !d.dateFin
        ? (
            [
              ["once", "Une fois"],
              ["weekly", "Chaque semaine"],
              ["biweekly", "Toutes les 2 semaines"],
              ["monthly", "Chaque mois"],
            ] as const
          ).map(([rep, l]) => ({ l, on: d.rep === rep, p: { rep, until: addDays(d.date, 84) } }))
        : choix === "rdv"
          ? (
              [
                ["once", "Une fois"],
                ["weekly", "Chaque semaine"],
                ["monthly", "Chaque mois"],
              ] as const
            ).map(([rep, l]) => ({ l, on: d.rep === rep, p: { rep, until: addDays(d.date, 84) } }))
          : choix === "soin" && d.horseIds.length
            ? (
                [
                  [0, "Une fois"],
                  [42, "Dans 6 semaines"],
                  [56, "Dans 8 semaines"],
                  [365, "Dans un an"],
                ] as const
              ).map(([n, l]) => ({ l, on: (d.revientJours ?? 0) === n, p: { revientJours: n || undefined } }))
            : choix === "argent" && d.sens === "out" && d.pour === "ecurie" && !dedans?.oui && (!dejaChaqueMois || d.moneyRep !== "once")
              ? [
                  { l: "Une fois", on: d.moneyRep === "once", p: { moneyRep: "once" as const, connu: undefined } },
                  { l: "Chaque mois", on: d.moneyRep !== "once" && d.connu === "mois", p: { moneyRep: "monthly" as const, connu: "mois" as const } },
                  { l: "Plusieurs fois par an", on: d.connu === "fois", p: { moneyRep: "monthly" as const, connu: "fois" as const, fois: d.fois ?? 4 } },
                  { l: "Chaque année", on: d.connu === "an", p: { moneyRep: "monthly" as const, connu: "an" as const } },
                ]
              : [];
    const serie = (choix === "seance" || choix === "rdv") && d.rep !== "once";
    return (
      <>
        <div className="pl-fait">
          <i>
            <Ic n="ck" className="" />
          </i>
          <p>
            <b>{t}</b>
            {sous}
          </p>
          <button type="button" className="pl-annuler" onClick={annuler}>
            Annuler
          </button>
        </div>
        {!personne && choix !== "argent" && (
          <>
            <h3 className="pl-q">À quelle heure ?</h3>
            {reglage(d.journee ? null : d.start, d.date, (start) => changer({ start, journee: undefined }), () => setGrille(true), d.journee ? "Toute la journée" : "Sans heure")}
          </>
        )}
        {question && (
          <>
            <h3 className="pl-q">{question}</h3>
            {mis.length > 0 && (
              <div className="pl-puces mis">
                {mis.map((x) => (
                  <button key={x} type="button" onClick={() => mettre(mis.filter((y) => y !== x))} aria-label={`Retirer ${x}`}>
                    {x}
                    <Ic n="x" className="" />
                  </button>
                ))}
              </div>
            )}
            <span className="input pl-champ">
              <input value={saisie} placeholder="Tape un nom" aria-label={question} autoComplete="off" enterKeyHint="done" onChange={(e) => setSaisie(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), ajouter(propos.length === 1 && norm(propos[0]).startsWith(q) && q ? propos[0] : saisie))} />
            </span>
            {(propos.length > 0 || (q && !connu)) && (
              <div className="pl-puces">
                {propos.map((g) => (
                  <button key={g} type="button" onClick={() => ajouter(g)}>
                    {g}
                  </button>
                ))}
                {q && !connu && (
                  <button type="button" className="nv" onClick={() => ajouter(cap(saisie.trim()))}>
                    Ajouter « {cap(saisie.trim())} »
                  </button>
                )}
              </div>
            )}
            {total > 0 && (
              <p className="pl-tot">
                <b>
                  {d.cav.length} × {eurc(d.price!)} = {eurc(total)}
                </b>{" "}
                dans ton bilan, une fois validé
              </p>
            )}
          </>
        )}
        {proprio.length > 0 && (
          <label className="pl-coche">
            <input type="checkbox" checked={d.refac} onChange={(e) => changer({ refac: e.target.checked })} />À faire payer à {proprio.length === 1 ? proprio[0] : "leurs propriétaires"} ({eurc(d.price!)}
            {d.horseIds.length > 1 ? " par cheval" : ""})
          </label>
        )}
        {choix === "argent" && (
          <>
            {horses.length > 0 && d.moneyRep === "once" && !dedans?.oui && (
              <>
                <h3 className="pl-q">C’est pour qui ?</h3>
                <div className="pl-puces">
                  <button type="button" aria-pressed={d.pour !== "cheval"} onClick={() => changer({ pour: d.sens === "in" ? "hors" : "ecurie", horseIds: [] })}>
                    {d.sens === "in" ? "Pas un cheval" : "L’écurie"}
                  </button>
                  {horses.map((x) => {
                    const on = d.pour === "cheval" && d.horseIds.includes(x.id);
                    return (
                      <button
                        key={x.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          const ids = on ? d.horseIds.filter((y) => y !== x.id) : [x.id];
                          changer(ids.length ? { pour: "cheval", horseIds: ids } : { pour: d.sens === "in" ? "hors" : "ecurie", horseIds: [] });
                        }}
                      >
                        {x.name}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <label className="input pl-champ pl-date">
              <span>Quel jour ?</span>
              <input type="date" value={d.date} onChange={(e) => /^20\d\d-/.test(e.target.value) && changer({ date: e.target.value })} aria-label="Quel jour ?" />
            </label>
          </>
        )}
        {dedans?.oui && (
          <>
            <h3 className="pl-q">Pour combien de mois ?</h3>
            <div className="pl-puces">
              {MOIS_DEDANS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={dedans.mois === m}
                  onClick={() => {
                    const x = { oui: true, mois: m };
                    setDedans(x);
                    defaire(pose.current);
                    pose.current = {};
                    ecrire(d, x);
                  }}
                >
                  {m === 1 ? "Ce mois-ci" : `${m} mois`}
                </button>
              ))}
            </div>
          </>
        )}
        {revient.length > 0 && (
          <>
            <h3 className="pl-q">Est-ce que ça se répète ?</h3>
            <div className="pl-g d">{revient.map((r) => tuile(r.l, r.l, "", () => changer(r.p), { on: r.on, presse: r.on }))}</div>
            {d.connu === "fois" && <ChoixFois fois={d.fois ?? 4} onChange={(fois) => changer({ fois })} />}
            {serie && (
              <label className="input pl-champ pl-date">
                <span>Jusqu’au</span>
                <input type="date" value={d.until} min={d.date} onChange={(e) => e.target.value > d.date && changer({ until: e.target.value })} aria-label="Jusqu’au" />
              </label>
            )}
            {choix === "soin" && d.revientJours ? <p className="pl-exp">La prochaine échéance est notée {jourLabel(addDays(d.date, d.revientJours), today)}.</p> : null}
            {choix === "argent" && d.moneyRep !== "once" ? <p className="pl-exp">Elle est ajoutée à tes frais réguliers, chaque mois.</p> : null}
          </>
        )}
        {!personne && (
          <button type="button" className="pl-plus" onClick={() => aller("details")}>
            <span>
              <b>Plus de détails</b>
              <small>{resume() || "toutes les options"}</small>
            </span>
            <Ic n="chev" className="" />
          </button>
        )}
        {fait!.lien && (
          <button
            type="button"
            className="btn line full"
            onClick={() => {
              const href = fait!.lien!.href;
              close();
              router.push(href);
            }}
          >
            {fait!.lien.l}
          </button>
        )}
        <div className="pl-pied">{ok("Terminé", terminer)}</div>
      </>
    );
  }

  if (ecran === "attente") return null;

  /* ---------- Les six choix, sous le pouce ---------- */
  if (ecran === "choix")
    return (
      <div className="sheet-wrap open">
        <div className="scrim" onClick={close} />
        <div ref={ref} className={`pl-ev${AUDIT_VISIBLE ? "" : " milieu"}`} role="dialog" aria-modal="true" aria-label="Ajouter" tabIndex={-1}>
          {[...CHOIX].reverse().map((c, i) => (
            <button key={c.id} type="button" className="pl-ch6" style={{ animationDelay: `${(CHOIX.length - 1 - i) * 0.025}s` }} onClick={() => choisir(c.id)}>
              <Ic n={c.i} className="" />
              <span>
                <b>{c.l}</b>
                <small>{c.s}</small>
              </span>
            </button>
          ))}
          <div className="pl-bas">
            <button type="button" className="pl-dicter" onClick={() => openNoter({ dicter: true, horseIds: prefill.horseIds })}>
              <Ic n="mic" className="" />
              Dicter
            </button>
            <button type="button" className="pl-fab ouvert" onClick={close} aria-label="Fermer">
              <Ic n="plus" className="" />
            </button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="sheet-wrap open">
      <div className="scrim" onClick={close} />
      <div ref={ref} className="sheet pl-f" role="dialog" aria-modal="true" aria-label={ecran === "fait" ? "C’est noté" : "Ajouter"} tabIndex={-1}>
        <div className="grab" />
        {ecran !== "fait" ? (
          <div className="pl-h">
            <button type="button" className="pl-ic" onClick={retour} aria-label="Revenir">
              <Ic n="back" className="" />
            </button>
            <b>{titre}</b>
            <button type="button" className="pl-ic" onClick={close} aria-label="Fermer">
              <Ic n="x" className="" />
            </button>
          </div>
        ) : grille ? (
          <div className="pl-h">
            <button type="button" className="pl-ic" onClick={() => setGrille(false)} aria-label="Revenir">
              <Ic n="back" className="" />
            </button>
            <b>L’heure</b>
            <span />
          </div>
        ) : null}
        <div className="pl-corps">{corps}</div>
      </div>
    </div>
  );
}
