"use client";

import type { StateStorage } from "zustand/middleware";
import { getSession, LOCALE_SCOPE, scopedKey } from "@/lib/account/session";
import { brancherCoffre, compressionPermise, mettreDeCote, noterEcriture, relu } from "@/lib/account/nuage";
import { estPlacePleine, noterPlacePleine, noterRangement, ranger } from "@/lib/account/place";
import { ongletEnPause } from "@/lib/onglet";

/**
 * Le coffre de l'appareil : le stockage des données de gestion, rangé par
 * compte et chiffré (AES-GCM 256) avec la clé du compte connecté. Sans
 * session, rien ne se lit. La démo reste en clair : elle ne contient rien
 * de personnel. L'écurie essayée sans compte aussi : il n'y a pas encore de
 * clé, et elle passe chiffrée dans le compte dès qu'on la garde.
 *
 * Les écritures d'un même tiroir passent l'une après l'autre, pour que la
 * plus récente gagne toujours.
 *
 * Deux formats : « bs-enc2: » (19 octobre 2026), le texte compressé (gzip)
 * puis chiffré : une écurie prend 5 à 10 fois moins de place, sur l'appareil
 * comme dans la copie en ligne (limite de 2 Mo par envoi). Écrit seulement
 * quand la copie en ligne l'a annoncé (`compressionPermise`, réponse du
 * serveur) : avant, une version d'avant de l'app ouverte ailleurs le
 * recevrait sans savoir le lire. « bs-enc1: », le texte chiffré sans
 * compression : toujours lu, et écrit sinon, et toujours en dessous
 * d'environ 1,5 Mo (`SEUIL_COMPRESSION`).
 */
const PREFIX = "bs-enc1:";
const PREFIX2 = "bs-enc2:";
/** Un contenu chiffré par le coffre, dans l'un ou l'autre format. */
export const estScelle = (raw: string) => raw.startsWith(PREFIX) || raw.startsWith(PREFIX2);
/**
 * Compresser seulement au-delà d'environ 1,5 Mo de contenu (en chiffré sans
 * compression, il dépasserait les 2 Mo d'un envoi) : en dessous, « bs-enc1: »,
 * que toutes les versions de l'app savent lire.
 */
export const SEUIL_COMPRESSION = 1_500_000;
let seuil = SEUIL_COMPRESSION;
/** Pour les tests : un autre seuil (sans argument, le vrai). */
export function _seuilCompression(n = SEUIL_COMPRESSION) {
  seuil = n;
}
const avecCompression = (taille: number) => taille > seuil && typeof CompressionStream === "function" && typeof DecompressionStream === "function" && compressionPermise();

async function passer(bytes: Uint8Array, flux: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const sortie = new Blob([bytes as BlobPart]).stream().pipeThrough(flux);
  return new Uint8Array(await new Response(sortie).arrayBuffer());
}
const fresh = new Set<string>();
const queue = new Map<string, Promise<void>>();
let keyCache: { b64: string; key: CryptoKey } | null = null;

const b64 = {
  to: (buf: ArrayBuffer | Uint8Array) => {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  },
  from: (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
};

async function accountKey(): Promise<CryptoKey | null> {
  const s = getSession();
  // En équipe, la clé de l'écurie ouverte (remise par le site au membre accepté) ; sinon celle du compte.
  const k = s?.kind === "compte" ? s.espace?.dataKey || s.dataKey : "";
  if (s?.kind !== "compte" || !k) return null;
  if (keyCache?.b64 === k) return keyCache.key;
  const key = await crypto.subtle.importKey("raw", b64.from(k), "AES-GCM", false, ["encrypt", "decrypt"]);
  keyCache = { b64: k, key };
  return key;
}

/** Chiffre (et compresse d'abord quand c'est gros et que le navigateur sait le faire). `forcerAncien` : toujours l'ancien format. */
async function seal(plain: string, key: CryptoKey, forcerAncien = false): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const brut = new TextEncoder().encode(plain);
  const compresser = !forcerAncien && avecCompression(brut.length);
  const donnees = compresser ? await passer(brut, new CompressionStream("gzip")) : brut;
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, donnees as BufferSource);
  return `${compresser ? PREFIX2 : PREFIX}${b64.to(iv)}.${b64.to(ct)}`;
}

async function open(sealed: string, key: CryptoKey): Promise<string> {
  const v2 = sealed.startsWith(PREFIX2);
  const [iv, ct] = sealed.slice(PREFIX.length).split(".");
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64.from(iv) }, key, b64.from(ct)));
  return new TextDecoder().decode(v2 ? await passer(pt, new DecompressionStream("gzip")) : pt);
}

/** Ce tiroir était-il vide à l'ouverture ? (un nouveau compte démarre à zéro) */
export function wasFresh(name: string) {
  return fresh.has(name);
}

/** Écrit un tiroir (chiffré pour un compte), les écritures d'un même tiroir l'une après l'autre. */
function ecrire(name: string, value: string): Promise<void> | undefined {
  const s = getSession();
  if (!s) return;
  const k = scopedKey(name, s);
  const run = async () => {
    const key = s.kind === "compte" ? await accountKey() : null;
    if (s.kind === "compte" && !key) return;
    // Plus de place sur l'appareil : rien n'est écrit, et le bandeau le dit tout de suite
    // (lib/account/place). Rien ne part en ligne non plus : l'envoi lit ce qui est rangé.
    if (!ranger(k, key ? await seal(value, key) : value)) return;
    // Un compte : la copie en ligne suivra (lib/account/nuage).
    if (key) void noterEcriture(name, value);
  };
  const next = (queue.get(k) ?? Promise.resolve()).then(run, run);
  queue.set(k, next);
  return next;
}

async function lire(name: string): Promise<string | null> {
  const s = getSession();
  if (!s) return null;
  const raw = localStorage.getItem(scopedKey(name, s));
  if (raw === null) {
    fresh.add(name);
    return null;
  }
  // Lu plein : il n'est plus « vide à l'ouverture » (une relecture ne doit pas le vider).
  fresh.delete(name);
  if (!estScelle(raw)) return raw;
  const key = await accountKey();
  if (!key) return null;
  try {
    return await open(raw, key);
  } catch {
    // Clé différente (autre compte, données abîmées) : on ne lit rien.
    return null;
  }
}

export const vault: StateStorage = {
  async getItem(name) {
    // L'écran relit ce tiroir : une écriture mise de côté y est refusionnée, et les suivantes partent des bonnes données.
    return relu(name, await lire(name));
  },
  setItem(name, value) {
    // Un autre onglet a pris la main (lib/onglet) : celui-ci n'écrit plus, il écraserait ce qui y est noté.
    if (ongletEnPause()) return;
    // La copie en ligne remplace ce tiroir et l'écran ne l'a pas encore relu : cette écriture vient
    // d'anciennes données, elle effacerait ce qui arrive. Elle est mise de côté, puis refusionnée.
    if (mettreDeCote(name, value)) return;
    return ecrire(name, value);
  },
  removeItem(name) {
    localStorage.removeItem(scopedKey(name));
  },
};

/**
 * Relit un tiroir tel qu'il est enregistré maintenant (un autre onglet a pu
 * l'écrire), déchiffré, sans rien changer à l'état du coffre.
 */
export async function relireTiroir(name: string): Promise<string | null> {
  const s = getSession();
  if (!s) return null;
  const raw = localStorage.getItem(scopedKey(name, s));
  if (raw === null || !estScelle(raw)) return raw;
  const key = await accountKey();
  if (!key) return null;
  try {
    return await open(raw, key);
  } catch {
    return null;
  }
}

/** Déchiffre un contenu scellé avec la clé du compte (null si elle ne l'ouvre pas). */
async function ouvrirScelle(raw: string): Promise<string | null> {
  if (!estScelle(raw)) return raw;
  const key = await accountKey();
  if (!key) return null;
  try {
    return await open(raw, key);
  } catch {
    return null;
  }
}

brancherCoffre({
  // Après les écritures en cours de ce tiroir : la copie en ligne décide sur ce qui est vraiment rangé.
  lire: async (name) => (await ecrituresFaites(name).catch(() => {}), relireTiroir(name)),
  ouvrir: ouvrirScelle,
  ecrire: async (name, clair) => {
    await ecrire(name, clair);
  },
  // Pour un serveur qui ne connaît pas encore « bs-enc2: » : le même contenu, chiffré sans compression.
  ancienFormat: async (raw) => {
    const key = await accountKey();
    const clair = key ? await ouvrirScelle(raw) : null;
    return key && clair !== null ? seal(clair, key, true) : null;
  },
});

/** Écrit un tiroir hors de l'écran (récupération de l'écurie d'avant), chiffré pour un compte, puis noté à envoyer. */
export async function ecrireTiroir(name: string, clair: string): Promise<void> {
  await ecrire(name, clair);
}

/** Attend que les écritures en cours d'un tiroir soient faites. */
export function ecrituresFaites(name: string): Promise<void> {
  const s = getSession();
  return s ? (queue.get(scopedKey(name, s)) ?? Promise.resolve()) : Promise.resolve();
}

/**
 * Rattache au compte les données d'avant les comptes (un seul appareil, un
 * seul gérant) : elles sont chiffrées dans son tiroir puis effacées en clair.
 */
export async function adoptLegacy(): Promise<boolean> {
  const s = getSession();
  if (s?.kind !== "compte") return false;
  const key = await accountKey();
  if (!key) return false;
  let done = false;
  for (const name of ["be-stable-data", "be-stable-settings"]) {
    const raw = localStorage.getItem(name);
    if (raw === null) continue;
    rangerOuLever(scopedKey(name, s), await seal(raw, key));
    localStorage.removeItem(name);
    done = true;
  }
  return done;
}

/** Écrit, et si la place manque, le note (bandeau) avant de relancer l'erreur. */
function rangerOuLever(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
    noterRangement();
  } catch (e) {
    if (estPlacePleine(e)) noterPlacePleine();
    throw e;
  }
}

/* ---------- Garder ses chiffres : l'écurie essayée passe dans le compte ---------- */

const NAMES = ["be-stable-data", "be-stable-settings"] as const;
const localKey = (name: string) => `${name}@${LOCALE_SCOPE}`;

/** Tout effacer pendant un essai : l'écurie de cet appareil disparaît, l'accueil repart de l'histoire. */
export function effacerLocale() {
  try {
    for (const k of Object.keys(localStorage)) if (k.endsWith(`@${LOCALE_SCOPE}`)) localStorage.removeItem(k);
    localStorage.removeItem("be-stable-garder");
  } catch {}
}

interface Persisted {
  state?: Record<string, unknown>;
  version?: number;
}
const parse = (raw: string | null): Persisted | null => {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Persisted;
    return p && typeof p === "object" ? p : null;
  } catch {
    return null;
  }
};

/**
 * Les réglages qui passent dans le compte. Compte vide : ceux de l'essai,
 * avec le nom de la fiche et le prénom du compte s'ils manquaient. Compte
 * qui a déjà ses réglages : on les garde, on ajoute seulement les étapes
 * du parcours déjà passées pendant l'essai.
 */
export function mergeLocaleSettings(localRaw: string | null, accountRaw: string | null, id: { stableName?: string; gerant?: string } = {}): string | null {
  const loc = parse(localRaw);
  const acc = parse(accountRaw);
  if (acc?.state) {
    const lp = (loc?.state?.parcours ?? {}) as Record<string, boolean>;
    const ap = (acc.state.parcours ?? {}) as Record<string, boolean>;
    const parcours = { ...ap };
    for (const [k, v] of Object.entries(lp)) if (v) parcours[k] = true;
    return JSON.stringify({ ...acc, state: { ...acc.state, parcours } });
  }
  if (!loc?.state) return accountRaw ?? localRaw;
  const st = { ...loc.state };
  const nom = typeof st.stableName === "string" ? st.stableName.trim() : "";
  if ((!nom || nom === "Mon écurie") && id.stableName) st.stableName = id.stableName;
  if (!(typeof st.gerant === "string" && st.gerant.trim()) && id.gerant) st.gerant = id.gerant;
  return JSON.stringify({ ...loc, state: st });
}

/** Ce que l'écurie essayée contient, pour l'écran « On garde tout pour demain. » */
export interface ResumeEssai {
  chevaux: number;
  pension: number;
  frais: number;
  seances: number;
}
export function resumeEssai(dataRaw: string | null): ResumeEssai | null {
  const st = parse(dataRaw)?.state;
  if (!st) return null;
  const horses = ((st.horses ?? []) as { isArchived?: boolean; pension?: number }[]).filter((h) => !h.isArchived);
  const pensions = horses.map((h) => h.pension ?? 0).filter((p) => p > 0);
  // La pension la plus courante (l'essai la met la même pour tous).
  const freq = new Map<number, number>();
  for (const p of pensions) freq.set(p, (freq.get(p) ?? 0) + 1);
  const pension = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
  const frais = ((st.recurringExpenses ?? []) as { isShared?: boolean; amount?: number; endDate?: string | null }[])
    .filter((r) => r.isShared && !r.endDate)
    .reduce((t, r) => t + (r.amount ?? 0), 0);
  const seances = ((st.seances ?? []) as unknown[]).length + ((st.careEvents ?? []) as unknown[]).length;
  return { chevaux: horses.length, pension, frais, seances };
}

/** Le résumé de l'écurie essayée qui attend sur cet appareil. */
export function resumeLocale(): ResumeEssai | null {
  try {
    return resumeEssai(localStorage.getItem(localKey("be-stable-data")));
  } catch {
    return null;
  }
}

/**
 * Juste après le code : l'écurie essayée sans compte passe dans le tiroir
 * chiffré du compte (« locale »), ou on garde ce que le compte avait déjà
 * (« compte »). Dans les deux cas, le tiroir de l'essai est ensuite vidé.
 * Rend false si rien n'a été fait (pas de compte, pas de clé).
 */
export async function adoptLocale(keep: "locale" | "compte" = "locale"): Promise<boolean> {
  const s = getSession();
  if (s?.kind !== "compte") return false;
  const key = await accountKey();
  if (!key) return false;
  if (keep === "locale") {
    const data = localStorage.getItem(localKey("be-stable-data"));
    if (data !== null) rangerOuLever(scopedKey("be-stable-data", s), await seal(data, key));
    const accSealed = localStorage.getItem(scopedKey("be-stable-settings", s));
    let accRaw: string | null = null;
    if (accSealed !== null) {
      try {
        accRaw = estScelle(accSealed) ? await open(accSealed, key) : accSealed;
      } catch {
        accRaw = null;
      }
    }
    const merged = mergeLocaleSettings(localStorage.getItem(localKey("be-stable-settings")), accRaw, { stableName: s.listing?.title, gerant: s.prenom });
    if (merged !== null) rangerOuLever(scopedKey("be-stable-settings", s), await seal(merged, key));
  }
  for (const name of NAMES) localStorage.removeItem(localKey(name));
  return true;
}
