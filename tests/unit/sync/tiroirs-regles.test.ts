import { describe, expect, it } from "vitest";
import { ENVOIS_PAR_MINUTE, Fenetre, GARDES_PAR_MINUTE, MAX, Memoire, RELU_REFUS_MS, appAJour, canal, contenuAccepte, ecurieOuverte, jetonBienForme, refus426, relireAvant403, versionsEnTrop } from "@/supabase/functions/tiroirs/regles";

const hex = "a".repeat(64);

describe("la fonction tiroirs : ses garde-fous", () => {
  it("n'accepte que le jeton de mon-ecurie.fr (numéro, point, 64 hexadécimaux)", () => {
    expect(jetonBienForme(`42.${hex}`)).toBe(true);
    expect(jetonBienForme("abc")).toBe(false);
    expect(jetonBienForme(hex)).toBe(false);
    expect(jetonBienForme(`42.${"A".repeat(64)}`)).toBe(false);
    expect(jetonBienForme(`42.${hex}0`)).toBe(false);
    expect(jetonBienForme(`x.${hex}`)).toBe(false);
  });

  it("refuse un contenu qui n'est ni chiffré ni en clair compressé par l'app", () => {
    expect(contenuAccepte("bs-enc1:iv.ct")).toBe(true);
    expect(contenuAccepte('{"state":{}}')).toBe(false);
    expect(contenuAccepte("bs-enc1:")).toBe(false);
    expect(MAX).toBe(2_000_000);
  });

  it("accepte le clair compressé, refuse le texte nu", () => {
    expect(contenuAccepte("bs-clair2:H4sI")).toBe(true);
    expect(contenuAccepte("bs-enc2:xyz")).toBe(true);
    expect(contenuAccepte("{\"state\":{}}")).toBe(false);
    expect(contenuAccepte("bs-clair2:")).toBe(false);
  });

  it("le canal d'une écurie est stable, propre à l'écurie, et ne montre pas son numéro", async () => {
    const a = await canal(32, "s");
    expect(a).toBe(await canal(32, "s"));
    expect(a).not.toBe(await canal(33, "s"));
    expect(a).toMatch(/^ecurie-[0-9a-f]{24}$/);
    expect(a.includes("32")).toBe(false);
  });

  it("au plus 6 envois par minute et par compte, puis ça repart", () => {
    const f = new Fenetre(6, 60_000);
    for (let i = 0; i < 6; i++) expect(f.depasse("7", 1000 + i)).toBe(false);
    expect(f.depasse("7", 2000)).toBe(true);
    expect(f.depasse("8", 2000)).toBe(false);
    expect(f.depasse("7", 61_001)).toBe(false);
  });

  it("garde un refus quelques minutes, puis l'oublie", () => {
    const m = new Memoire<true>(5 * 60_000);
    m.poser("t", true, 0);
    expect(m.lire("t", 4 * 60_000)).toBe(true);
    expect(m.lire("t", 5 * 60_000)).toBeUndefined();
  });

  it("ne garde que les 30 versions les plus récentes", () => {
    const ids = Array.from({ length: 33 }, (_, i) => ({ id: 100 - i }));
    expect(versionsEnTrop(ids)).toEqual([70, 69, 68]);
    expect(versionsEnTrop(ids.slice(0, 30))).toEqual([]);
  });

  it("une app sans l'en-tête X-BS-Format reçoit 426 dès qu'un tiroir de l'écurie est en clair, jamais avant", () => {
    // La nouvelle app : jamais de 426, même sur une écurie en clair.
    expect(appAJour("bs-clair2")).toBe(true);
    expect(appAJour(" autre, bs-clair2 ")).toBe(true);
    expect(refus426("bs-clair2", true, "bs-clair2:H4sI")).toBe(false);
    // L'ancienne app : comme avant tant que rien n'est en clair.
    expect(appAJour(null)).toBe(false);
    expect(appAJour("bs-clair")).toBe(false);
    expect(refus426(null, false)).toBe(false);
    expect(refus426(null, false, "bs-enc1:iv.ct")).toBe(false);
    // Dès qu'un tiroir est en clair, ou que ce qu'elle envoie l'est : 426.
    expect(refus426(null, true)).toBe(true);
    expect(refus426(null, true, "bs-enc1:iv.ct")).toBe(true);
    expect(refus426(null, false, "bs-clair2:H4sI")).toBe(true);
    expect(refus426("bs-enc2", true)).toBe(true);
  });

  it("30 envois (PUT) par minute et par compte|écurie, et 6 copies gardées (POST) comptées à part", () => {
    expect(ENVOIS_PAR_MINUTE).toBe(30);
    expect(GARDES_PAR_MINUTE).toBe(6);
    const envois = new Fenetre(ENVOIS_PAR_MINUTE, 60_000);
    const gardes = new Fenetre(GARDES_PAR_MINUTE, 60_000);
    // Une écriture toutes les 2 s en équipe (envoi à 800 ms) : 30 en une minute passent.
    for (let i = 0; i < 30; i++) expect(envois.depasse("7|32", i * 2000)).toBe(false);
    expect(envois.depasse("7|32", 59_000)).toBe(true);
    // Les copies gardées ne prennent rien aux envois, et ont leur limite.
    for (let i = 0; i < 6; i++) expect(gardes.depasse("7|32", 1000 + i)).toBe(false);
    expect(gardes.depasse("7|32", 2000)).toBe(true);
  });

  it("un membre qui vient d'accepter une invitation : on redemande /moi une fois avant le 403", () => {
    const enMemoire = { id: 7, espaces: [32] };
    // Sa propre écurie, ou une écurie déjà connue : rien à relire.
    expect(ecurieOuverte(7, enMemoire)).toBe(true);
    expect(ecurieOuverte(32, enMemoire)).toBe(true);
    expect(relireAvant403(7, enMemoire, true)).toBe(false);
    expect(relireAvant403(32, enMemoire, true)).toBe(false);
    // L'écurie qu'il vient de rejoindre n'est pas encore dans la mémoire : on relit.
    expect(ecurieOuverte(40, enMemoire)).toBe(false);
    expect(relireAvant403(40, enMemoire, true)).toBe(true);
    // La réponse vient d'arriver du site : elle est à jour, c'est bien un 403.
    expect(relireAvant403(40, enMemoire, false)).toBe(false);
    expect(relireAvant403(40, { id: 7, espaces: [32, 40] }, false)).toBe(false);
  });

  it("une relecture qui n'a pas ouvert l'écurie ne se refait pas avant une minute, pour ce jeton et cette écurie", () => {
    const enMemoire = { id: 7, espaces: [32] };
    const refusees = new Memoire<true>(RELU_REFUS_MS);
    expect(RELU_REFUS_MS).toBe(60_000);
    const relire = (jeton: string, espace: number, t: number) => relireAvant403(espace, enMemoire, true, !!refusees.lire(`${jeton}|${espace}`, t));
    expect(relire("t1", 40, 0)).toBe(true);
    // Relu, toujours hors de l'équipe : 403, noté.
    refusees.poser("t1|40", true, 0);
    expect(relire("t1", 40, 30_000)).toBe(false);
    // Une autre écurie, ou un autre jeton : on relit.
    expect(relire("t1", 41, 30_000)).toBe(true);
    expect(relire("t2", 40, 30_000)).toBe(true);
    // Une minute après : on relit de nouveau.
    expect(relire("t1", 40, 60_000)).toBe(true);
  });

  it("un second refus ne prolonge pas la minute : elle court depuis le premier", () => {
    const enMemoire = { id: 7, espaces: [32] };
    const refusees = new Memoire<true>(RELU_REFUS_MS);
    const relire = (t: number) => relireAvant403(40, enMemoire, true, !!refusees.lire("t1|40", t));
    refusees.poserSiAbsent("t1|40", true, 0);
    // Refusé de nouveau 30 s plus tard (sans relecture) : la clé n'est pas reposée.
    expect(relire(30_000)).toBe(false);
    refusees.poserSiAbsent("t1|40", true, 30_000);
    expect(relire(59_000)).toBe(false);
    // À 61 s du premier refus, la relecture a lieu.
    expect(relire(61_000)).toBe(true);
  });
});
