// Les règles de la fonction « tiroirs », sans rien de Deno ni de Supabase :
// elles se testent dans l'app (tests/unit/sync/tiroirs-regles.test.ts).

/** Un envoi au plus 2 Mo : les vraies données d'une écurie font quelques dizaines de Ko. */
export const MAX = 2_000_000;
/** L'ancien format de la copie, chiffré par l'app (lib/account/vault.ts) : encore accepté, plus écrit par l'app depuis le 28 novembre 2026. */
export const PREFIXE = "bs-enc1:";
/** Le même, compressé (gzip) avant d'être chiffré (19 octobre 2026) : 5 à 10 fois plus petit. */
export const PREFIXE_COMPRESSE = "bs-enc2:";
/**
 * La copie en clair, compressée (gzip puis base64), depuis le 28 novembre 2026
 * (lib/account/format-clair.ts) : l'écurie et ses membres la lisent sans clé.
 */
export const PREFIXE_CLAIR = "bs-clair2:";
/**
 * Les formats acceptés, dits à l'app dans la réponse du GET : elle n'écrit
 * un format qu'une fois que le serveur l'annonce (ainsi, aucune version
 * d'avant de l'app ne reçoit un format qu'elle ne sait pas lire tant que la
 * fonction n'est pas redéployée).
 */
export const FORMATS = [PREFIXE, PREFIXE_COMPRESSE, PREFIXE_CLAIR] as const;
/**
 * L'en-tête que l'app envoie depuis le 28 novembre 2026 à chaque appel
 * (`X-BS-Format: bs-clair2`) : elle sait lire la copie en clair.
 */
export const FORMAT_APP = "bs-clair2";
/** Envois (PUT) par minute et par compte|écurie : en équipe, l'app envoie 800 ms après une écriture. */
export const ENVOIS_PAR_MINUTE = 30;
/** Copies perdantes gardées (POST garder) par minute et par compte|écurie, comptées à part. */
export const GARDES_PAR_MINUTE = 6;

/** L'appel vient d'une app qui sait lire « bs-clair2: » (elle l'a dit par l'en-tête X-BS-Format). */
export function appAJour(entete: string | null): boolean {
  return (entete ?? "").split(",").some((f) => f.trim() === FORMAT_APP);
}

/**
 * Faut-il répondre 426 ? Une app d'avant le 28 novembre 2026 (sans l'en-tête)
 * prendrait « bs-clair2: » pour un contenu valide : son écran tomberait vide,
 * et ce vide, scellé puis renvoyé, serait adopté par toute l'équipe. Dès qu'un
 * tiroir de l'écurie est en clair (ou que le contenu reçu l'est, par sécurité),
 * on lui répond donc 426, jamais 400, 401, 409 ni 413 : pour elle, un statut
 * autre que 200 est une panne de réseau, elle ne touche à rien et réessaie
 * plus tard. Avant toute conversion, elle marche comme avant.
 */
export function refus426(entete: string | null, ecurieEnClair: boolean, recu = ""): boolean {
  return !appAJour(entete) && (ecurieEnClair || recu.startsWith(PREFIXE_CLAIR));
}

/** Versions gardées par compte et par tiroir (même nombre que le déclencheur de 0003_tiroirs.sql). */
export const VERSIONS = 30;
/** Un jeton vérifié auprès du site reste bon 2 minutes ici (après une déconnexion, il tombe vite). */
export const CACHE_OK_MS = 2 * 60_000;
/** Un jeton refusé par le site l'est encore 5 minutes, sans rappeler le site. */
export const CACHE_REFUS_MS = 5 * 60_000;

/**
 * L'écurie demandée (X-BS-Espace) est-elle ouverte à ce compte : la sienne,
 * ou une écurie dont le site le compte dans l'équipe (« espaces » de `/moi`) ?
 */
export function ecurieOuverte(espace: number, qui: { id: number; espaces: number[] }): boolean {
  return espace === qui.id || qui.espaces.includes(espace);
}

/**
 * Faut-il redemander `/moi` au site avant de répondre 403 ? Oui, une fois,
 * quand l'écurie demandée n'est pas dans les espaces gardés en mémoire pour
 * ce jeton : un membre qui vient d'accepter une invitation l'ouvre tout de
 * suite, sans attendre que la mémoire (`CACHE_OK_MS`, 2 minutes) s'efface.
 * Jamais quand la réponse vient d'arriver du site (elle est déjà à jour), ni
 * quand ce jeton s'est vu refuser cette écurie il y a moins d'une minute.
 * La relecture compte dans la limite par adresse IP, comme toute vérification.
 */
export function relireAvant403(espace: number, qui: { id: number; espaces: number[] }, deMemoire: boolean, refusRecent = false): boolean {
  return deMemoire && !refusRecent && !ecurieOuverte(espace, qui);
}

/**
 * Un 403 « hors de l'équipe » se garde 1 minute par jeton et par écurie
 * (`Memoire.poserSiAbsent`, clé « jeton|écurie ») : la minute court depuis
 * le premier refus, un refus suivant ne la prolonge pas. Pendant ce temps, `relireAvant403`
 * reçoit `refusRecent` et ne redemande pas `/moi` à chaque appel refusé.
 */
export const RELU_REFUS_MS = 60_000;

/**
 * Le jeton de mon-ecurie.fr : « <numéro du compte>.<64 caractères hexadécimaux> »
 * (pc-bestable, inc/jetons.php). Tout autre format est refusé sans appeler le site.
 */
export function jetonBienForme(t: string): boolean {
  return /^\d{1,12}\.[a-f0-9]{64}$/.test(t);
}

/** Un contenu accepté : un des `FORMATS`, suivi d'au moins un caractère (le préfixe seul est refusé). */
export function contenuAccepte(c: string): boolean {
  return FORMATS.some((p) => c.startsWith(p) && c.length > p.length);
}

/**
 * Le canal Realtime d'une écurie : « ecurie- » suivi des 24 premiers
 * caractères hexadécimaux de HMAC-SHA256(secret, numéro de l'écurie).
 * Le gérant et ses membres tombent sur le même nom, que personne ne devine
 * sans le secret, et le numéro de l'écurie n'y apparaît pas.
 * `crypto.subtle` existe dans Deno comme dans Node : aucun import.
 */
export async function canal(ecurie: number, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sceau = new Uint8Array(await crypto.subtle.sign("HMAC", cle, enc.encode(String(ecurie))));
  const hex = Array.from(sceau, (o) => o.toString(16).padStart(2, "0")).join("");
  return "ecurie-" + hex.slice(0, 24);
}

/** Un compteur à fenêtre glissante, en mémoire de l'instance : au-delà de `max` dans `ms`, refus. */
export class Fenetre {
  private coups = new Map<string, number[]>();
  constructor(
    private max: number,
    private ms: number,
    private taille = 10_000,
  ) {}
  /** Compte un coup pour `cle` et dit s'il dépasse la limite (un coup refusé ne compte pas). */
  depasse(cle: string, maintenant = Date.now()): boolean {
    const recents = (this.coups.get(cle) ?? []).filter((t) => maintenant - t < this.ms);
    if (recents.length >= this.max) {
      this.coups.set(cle, recents);
      return true;
    }
    recents.push(maintenant);
    this.coups.set(cle, recents);
    if (this.coups.size > this.taille) this.coups.clear();
    return false;
  }
}

/** Une petite mémoire à échéance (jetons bons, jetons refusés). */
export class Memoire<T> {
  private m = new Map<string, { v: T; jusqua: number }>();
  constructor(
    private ms: number,
    private taille = 5000,
  ) {}
  lire(cle: string, maintenant = Date.now()): T | undefined {
    const e = this.m.get(cle);
    if (!e) return undefined;
    if (e.jusqua <= maintenant) {
      this.m.delete(cle);
      return undefined;
    }
    return e.v;
  }
  poser(cle: string, v: T, maintenant = Date.now()) {
    if (this.m.size >= this.taille) this.m.clear();
    this.m.set(cle, { v, jusqua: maintenant + this.ms });
  }
  /** Pose seulement si rien n'est gardé pour `cle` : l'échéance court depuis la première pose, sans se prolonger. */
  poserSiAbsent(cle: string, v: T, maintenant = Date.now()) {
    if (this.lire(cle, maintenant) === undefined) this.poser(cle, v, maintenant);
  }
}

/** Les identifiants des versions à retirer : tout ce qui dépasse les `VERSIONS` plus récentes. */
export function versionsEnTrop(ids: { id: number }[], garder = VERSIONS): number[] {
  return ids.slice(garder).map((x) => x.id);
}
