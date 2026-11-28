"use client";

import { create } from "zustand";
import { API, api, ApiError, type DemandeCavalier, type DemandesReponse, type ReponseDemande } from "@/lib/account/api";
import { getSession, scopedKey } from "@/lib/account/session";

/**
 * Les demandes des cavaliers (décision 13) et la porte « Contact » : deux
 * routes de pc-bestable 1.5.0. Tant que le site ne les a pas (404), l'app
 * cache l'enveloppe et le bouton Contact.
 *
 * Une demande est « vue » quand le gérant a ouvert la liste : le site la
 * passe à « Lue par le gérant ». Si le site ne répond pas à ce moment-là,
 * l'appareil s'en souvient (pour la pastille) et le redit plus tard.
 */

/** Le nombre de demandes pas encore vues (la pastille rouge). */
export function nonVues(demandes: Pick<DemandeCavalier, "id" | "vue">[], vuesIci: number[] = []): number {
  const ici = new Set(vuesIci);
  return demandes.filter((d) => !d.vue && !ici.has(d.id)).length;
}

/** La date d'une demande, comme on la dit : « aujourd'hui », « hier », « le 12 octobre ». */
export function quandDemande(iso: string, maintenant = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const jour = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ecart = Math.round((jour(maintenant) - jour(d)) / 86_400_000);
  if (ecart === 0) return "aujourd’hui";
  if (ecart === 1) return "hier";
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", ...(d.getFullYear() !== maintenant.getFullYear() ? { year: "numeric" } : {}) };
  return `le ${new Intl.DateTimeFormat("fr-FR", opts).format(d)}`;
}

/* ---------- La sonde : le site a-t-il la 1.5.0 ? ---------- */

let sonde: Promise<boolean | null> | null = null;

/**
 * true : les routes existent ; false : le site répond 404 (pas encore la
 * 1.5.0), refuse ou ne répond pas alors qu'on est en ligne ; null : hors
 * ligne, on ne sait pas (on réessaiera).
 *
 * Avec un compte, la sonde ne lance pas sa propre lecture de `/demandes` :
 * elle attend celle des demandes (`useDemandes`), partie au même moment, et
 * lit son issue (28 novembre 2026 : deux lectures de la même route à
 * l'ouverture des Réglages, et l'hébergeur répondait 429).
 */
export function routesSite(): Promise<boolean | null> {
  sonde ??= (async () => {
    const s = getSession();
    if (s?.kind === "compte") {
      await useDemandes.getState().charger();
      if (typeof issue === "number") return issue !== 404;
      sonde = null;
      return typeof navigator !== "undefined" && navigator.onLine === false ? null : false;
    }
    try {
      // Sans compte (démo, écurie essayée) : une lecture sans jeton, pour savoir si la route existe.
      const r = await fetch(`${API}/demandes`, { headers: { Accept: "application/json" }, credentials: "omit" });
      if (r.status === 404) return false;
      return true;
    } catch {
      sonde = null;
      // Le réseau est là mais le site refuse ou ne répond pas : pas de Contact pour l'instant
      // (on réessaiera au prochain écran). Vraiment hors ligne : on ne sait pas.
      return typeof navigator !== "undefined" && navigator.onLine === false ? null : false;
    }
  })();
  return sonde;
}

/* ---------- Les demandes du compte ---------- */

/** La lecture des demandes en cours : un deuxième appel l'attend au lieu d'en lancer une autre. */
let enCours: Promise<void> | null = null;
/** L'issue de la dernière lecture : le statut rendu par le site, ou « reseau » (coupure, trop long). */
let issue: number | "reseau" | null = null;

const cleVues = () => scopedKey("bs-demandes-vues");
function lireVuesIci(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(cleVues()) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : [];
  } catch {
    return [];
  }
}
function ecrireVuesIci(ids: number[]) {
  try {
    localStorage.setItem(cleVues(), JSON.stringify(ids.slice(-200)));
  } catch {}
}

interface Etat {
  /** absent : pas de compte, ou le site n'a pas la route ; pret : chargé. */
  etat: "inconnu" | "absent" | "pret";
  pour: string;
  lu: number;
  fiche: DemandesReponse["fiche"];
  demandes: DemandeCavalier[];
  vuesIci: number[];
  charger: (force?: boolean) => Promise<void>;
  toutVoir: () => Promise<void>;
  /** Après une réponse ou un appel : ce que le site a noté. */
  noter: (id: number, reponses: ReponseDemande[]) => void;
}

/** La demande a-t-elle eu sa réponse ? Ce que le site a noté (1.8.6), ou ce que l'appareil se rappelle (avant). */
export function aRepondu(d: Pick<DemandeCavalier, "id" | "reponses">, repondues: number[] = []): boolean {
  return (d.reponses?.length ?? 0) > 0 || repondues.includes(d.id);
}

export const useDemandes = create<Etat>((set, get) => ({
  etat: "inconnu",
  pour: "",
  lu: 0,
  fiche: null,
  demandes: [],
  vuesIci: [],
  async charger(force = false) {
    const s = getSession();
    if (s?.kind !== "compte") return set({ etat: "absent", pour: "", demandes: [], fiche: null });
    const g = get();
    // Une lecture toutes les 5 minutes au plus (au retour sur l'app, au changement d'écran).
    if (!force && g.pour === s.token && Date.now() - g.lu < 5 * 60_000) return enCours ?? undefined;
    set({ pour: s.token, lu: Date.now() });
    const lecture = (async () => {
      try {
        const r = await api.demandes();
        issue = 200;
        const vuesIci = lireVuesIci();
        set({ etat: "pret", fiche: r.fiche, demandes: r.demandes ?? [], vuesIci });
        // Les demandes vues ici quand le site ne répondait pas : on le lui redit.
        for (const d of r.demandes ?? []) if (!d.vue && vuesIci.includes(d.id)) void api.demandeVue(d.id).catch(() => {});
      } catch (e) {
        issue = e instanceof ApiError && e.status > 0 ? e.status : "reseau";
        if (e instanceof ApiError && e.status === 404) set({ etat: "absent" });
        else if (e instanceof ApiError && e.status === 401) set({ etat: "absent" });
        // Hors ligne ou site lent : on garde ce qu'on avait, on relira plus tard.
        else set({ lu: 0 });
      }
    })();
    enCours = lecture;
    try {
      await lecture;
    } finally {
      if (enCours === lecture) enCours = null;
    }
  },
  noter(id, reponses) {
    set((st) => ({ demandes: st.demandes.map((d) => (d.id === id ? { ...d, reponses, vue: true } : d)) }));
  },
  async toutVoir() {
    const nouvelles = get().demandes.filter((d) => !d.vue);
    if (!nouvelles.length) return;
    const ids = nouvelles.map((d) => d.id);
    const vuesIci = [...new Set([...get().vuesIci, ...ids])];
    ecrireVuesIci(vuesIci);
    set({ vuesIci });
    const faits = await Promise.all(ids.map((id) => api.demandeVue(id).then(() => id, () => null)));
    const ok = new Set(faits.filter((x): x is number => x !== null));
    set((st) => ({ demandes: st.demandes.map((d) => (ok.has(d.id) ? { ...d, vue: true } : d)) }));
  },
}));
