import type { DureePrestation, ISODate, Prestation, StableData, TeamTask } from "@/lib/domain/types";
import type { Fiche } from "@/lib/account/api";
import { addDays, CARE_META, type CareKind } from "@/lib/domain/care";
import { norm } from "@/lib/domain/interpret";
import { coursKey, habitudes, prixDe, SOIN_LIST, type CoursHabit } from "@/lib/domain/ajouter";
import { lireMontant } from "@/lib/utils/montant";

/**
 * Le + de l'app (30 novembre 2026, proposition C choisie par Samuel) : ce que
 * chaque écran propose vient de ce que la personne a créé ou noté.
 *  - Ses mots : ses prestations et elles seules ; ses soins, ses dépenses, ses
 *    recettes, avec le détail de la dernière fois. Les mots courants ne
 *    remplissent que les places vides (`courant`).
 *  - L'ordre : souvent et récemment. Un usage perd la moitié de son poids en
 *    45 jours. Il ne bouge qu'une fois par semaine (les usages sont pesés au
 *    lundi), pour ne pas chercher.
 *  - Une prestation d'exemple (écurie partie de zéro) jamais choisie ni
 *    employée n'est pas proposée.
 * Domaine pur, testé.
 */

const DEMI_VIE = 45;
/** Le lundi de la semaine : l'ordre n'est repesé que là. */
export function lundi(today: ISODate): ISODate {
  const d = new Date(today + "T12:00:00Z").getUTCDay();
  return addDays(today, -((d + 6) % 7));
}
const ecart = (a: ISODate, b: ISODate) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

interface Usage {
  l: string;
  date: ISODate;
}
/** Du plus employé (souvent, récemment) au moins ; à poids égal (rien avant lundi), le plus récent d'abord. */
export function parUsage<T extends Usage>(usages: T[], today: ISODate): { l: string; dernier: T }[] {
  const ref = lundi(today);
  const groupes = new Map<string, T[]>();
  for (const u of usages) {
    const k = norm(u.l);
    if (k) groupes.set(k, [...(groupes.get(k) ?? []), u]);
  }
  return [...groupes.values()]
    .map((xs) => {
      const poids = xs.filter((x) => x.date < ref).reduce((t, x) => t + Math.pow(0.5, ecart(x.date, ref) / DEMI_VIE), 0);
      const dernier = xs.reduce((a, b) => (b.date >= a.date ? b : a));
      return { l: dernier.l, dernier, poids };
    })
    .sort((a, b) => b.poids - a.poids || (a.dernier.date < b.dernier.date ? 1 : a.dernier.date > b.dernier.date ? -1 : 0))
    .map(({ l, dernier }) => ({ l, dernier }));
}

/* ---------- Les prestations ---------- */
/** Les quatre prestations posées dans une écurie partie de zéro (lib/data/demo-data). */
export const PRESTATIONS_EXEMPLE = ["prest-cours", "prest-particulier", "prest-travail", "prest-balade"];

type DonneesPresta = Pick<StableData, "prestations" | "seances"> & Partial<Pick<StableData, "prixClients" | "tariffs">>;

/** La personne la propose-t-elle vraiment ? Une prestation d'exemple sans prix, jamais choisie ni employée : non. */
export function proposee(p: Prestation, data: DonneesPresta): boolean {
  if (!p.active) return false;
  if (!PRESTATIONS_EXEMPLE.includes(p.id) || p.choisie || p.price > 0 || p.forfaitMois || p.forfaitAnnee) return true;
  // Un tarif saisi pour ce cours (cours collectif, particulier, travail) : elle le propose.
  if ((["collectif", "particulier"] as const).some((f) => prixDe(p, p.hasFormat ? f : undefined, data.tariffs))) return true;
  return (data.seances ?? []).some((s) => s.prestationId === p.id) || (data.prixClients ?? []).some((x) => x.prestationId === p.id);
}

export interface PrestaPlus extends CoursHabit {
  duree: DureePrestation;
}
/** Ses prestations, les plus employées d'abord. */
export function prestationsDuPlus(data: StableData, today: ISODate): PrestaPlus[] {
  const ok = new Map((data.prestations ?? []).filter((p) => proposee(p, data)).map((p) => [p.id, p]));
  const cours = habitudes(data, today).cours.filter((c) => ok.has(c.prestationId));
  const usages = (data.seances ?? [])
    .filter((s) => s.status !== "cancelled" && s.date <= today)
    .map((s) => {
      const c = cours.find((x) => x.key === coursKey(s.prestationId, s.format)) ?? cours.find((x) => x.prestationId === s.prestationId);
      return { l: c?.key ?? "", date: s.date };
    });
  const rang = new Map(parUsage(usages, today).map((x, i) => [norm(x.l), i]));
  return cours
    .map((c) => ({ ...c, duree: ok.get(c.prestationId)!.duree ?? ("heures" as const) }))
    .sort((a, b) => (rang.get(norm(a.key)) ?? 999) - (rang.get(norm(b.key)) ?? 999));
}

/* ---------- Le premier jour : ce qu'elle propose ---------- */
export interface Offre {
  label: string;
  price?: number;
  duree: DureePrestation;
}
export const IDEES: Offre[] = [
  { label: "Cours collectif", duree: "heures" },
  { label: "Cours particulier", duree: "heures" },
  { label: "Balade", duree: "heures" },
  { label: "Stage", duree: "jours" },
  { label: "Travail du cheval", duree: "heures" },
  { label: "Location", duree: "heures" },
  { label: "Journée à thème", duree: "journee" },
  { label: "Formation", duree: "journee" },
];
/** Les cours et les stages de sa fiche bestable.fr. Un prix qui n'est pas à la séance n'est pas repris. */
export function offresDeLaFiche(fiche: Pick<Fiche, "cours" | "stages"> | null | undefined): Offre[] {
  const prix = (t: string) => lireMontant(t.replace(/[^\d.,]/g, "")) || undefined;
  const out: Offre[] = [];
  const ajoute = (o: Offre) => {
    if (o.label && !out.some((x) => norm(x.label) === norm(o.label))) out.push(o);
  };
  for (const c of fiche?.cours ?? []) ajoute({ label: c.nom.trim(), price: !c.unite || c.unite === "seance" ? prix(c.prix) : undefined, duree: "heures" });
  for (const s of fiche?.stages ?? []) ajoute({ label: s.nom.trim(), price: prix(s.prix), duree: "jours" });
  return out.slice(0, 8);
}

/* ---------- Les soins ---------- */
export interface SoinPlus {
  key: string;
  label: string;
  kind: CareKind;
  /** Un soin à son nom (« Parage »), hors de la liste de l'app. */
  custom: string;
  price?: number;
  provider?: string;
  courant?: boolean;
}
const SOINS_HORS = ["entrainement", "cours_collectif", "cours_individuel", "concours", "document", "prestation"];
const estSoinSansCheval = (t: Pick<TeamTask, "kind" | "labels">) => t.kind === "rdv" && t.labels.length === 1 && t.labels[0] === "Chevaux";
const soinLabel = (k: CareKind, label?: string) => (k === "soin" ? (label ?? "").trim() : (SOIN_LIST.find(([x]) => x === k)?.[1] ?? CARE_META[k].label));

/** Ses soins à elle, avec qui vient et le dernier prix ; les soins courants remplissent les places vides. */
export function soinsDuPlus(data: Pick<StableData, "careEvents"> & Partial<Pick<StableData, "tasks">>, today: ISODate, max = 7): SoinPlus[] {
  type E = { kind: CareKind; cost?: number; provider?: string };
  const events: { l: string; date: ISODate; e: E }[] = (data.careEvents ?? []).filter((e) => !SOINS_HORS.includes(e.kind)).map((e) => ({ l: soinLabel(e.kind, e.label), date: e.date, e }));
  // Un soin noté sans cheval est un rendez-vous au planning (étiquette « Chevaux »).
  for (const t of data.tasks ?? []) {
    if (!estSoinSansCheval(t) || !t.due) continue;
    const l = t.title.trim();
    events.push({ l, date: t.due.slice(0, 10), e: { kind: SOIN_LIST.find(([, x]) => norm(x) === norm(l))?.[0] ?? "soin", cost: t.cost, provider: t.lieu } });
  }
  const siens: SoinPlus[] = parUsage(events, today)
    .slice(0, max)
    .map(({ l }) => {
      const mine = events.filter((x) => norm(x.l) === norm(l)).sort((a, b) => (a.date < b.date ? 1 : -1));
      const kind = mine[0].e.kind;
      return { key: norm(l), label: l, kind, custom: kind === "soin" ? l : "", price: mine.find((x) => x.e.cost)?.e.cost, provider: mine.find((x) => x.e.provider)?.e.provider };
    });
  const courants = SOIN_LIST.filter(([k, l]) => !siens.some((s) => s.kind === k || s.key === norm(l))).map(([kind, label]) => ({ key: norm(label), label, kind, custom: "", courant: true }));
  return [...siens, ...courants].slice(0, max);
}

/** Les chevaux dont ce soin approche (dans les 7 jours) ou est passé : le rythme de chacun, deux fois notées au moins. */
export function chevauxAPrevoir(data: Pick<StableData, "careEvents">, soin: { kind: CareKind; custom: string }, today: ISODate): Set<string> {
  const parCheval = new Map<string, ISODate[]>();
  const prevus = new Set<string>();
  for (const e of data.careEvents ?? []) {
    if (e.kind !== soin.kind || (soin.custom && norm(e.label ?? "") !== norm(soin.custom))) continue;
    if (e.date > today) prevus.add(e.horseId);
    else parCheval.set(e.horseId, [...(parCheval.get(e.horseId) ?? []), e.date]);
  }
  const out = new Set<string>();
  for (const [h, ds] of parCheval) {
    if (prevus.has(h) || ds.length < 2) continue;
    const s = [...new Set(ds)].sort();
    const ecarts = s.slice(1).map((d, i) => ecart(s[i], d)).sort((a, b) => a - b);
    if (!ecarts.length) continue;
    const rythme = ecarts[Math.floor(ecarts.length / 2)];
    const dans = ecart(today, addDays(s[s.length - 1], rythme));
    if (dans <= 7 && dans >= -rythme) out.add(h);
  }
  return out;
}

/* ---------- L'argent ---------- */
export interface ArgentPlus {
  key: string;
  label: string;
  /** Le dernier montant noté sous ce nom. */
  montant?: number;
  /** « Rien à voir avec les chevaux », comme la dernière fois. */
  hors?: boolean;
  courant?: boolean;
}
const COURANTS = { out: ["Foin", "Granulés", "Paille et litière", "Entretien", "Carburant et tracteur"], in: ["Vente", "Subvention", "Location", "Remboursement"] };

/** Ce qui sort ou ce qui rentre, à ses mots, avec le dernier montant. Jamais les pensions, les séances ni les soins : l'app les compte seule. */
export function argentDuPlus(data: StableData, sens: "in" | "out", today: ISODate, max = 7): ArgentPlus[] {
  type U = Usage & { montant: number; hors: boolean };
  const usages: U[] = [];
  if (sens === "out") {
    const deSoin = new Set((data.careEvents ?? []).map((e) => e.expenseId).filter(Boolean));
    for (const x of data.sharedExpenses) if (x.source === "manual") usages.push({ l: x.label, date: x.date ?? `${x.periodYear}-${String(x.periodMonth).padStart(2, "0")}-01`, montant: x.totalAmount, hors: false });
    for (const x of data.directExpenses) if (x.source === "manual" && !deSoin.has(x.id)) usages.push({ l: x.label, date: x.date, montant: x.amount, hors: !x.horseId });
  } else {
    const nomCat = (id?: string) => data.revenueCategories.find((c) => c.id === id)?.name;
    for (const r of data.revenues) {
      if (r.source !== "manual" || r.seanceId || r.rebillOf || r.abonnementId || r.pensionId) continue;
      const l = nomCat(r.categoryId) ?? r.note?.split(" · ")[0]?.trim() ?? "";
      if (!l || l === "Pension" || l === "Cours" || l === "Refacturation") continue;
      usages.push({ l, date: r.date, montant: r.amount, hors: !r.horseId });
    }
  }
  const siens: ArgentPlus[] = parUsage(usages.filter((u) => u.date <= today), today)
    .slice(0, max)
    .map(({ l, dernier }) => ({ key: norm(l), label: l, montant: dernier.montant, hors: dernier.hors || undefined }));
  const courants = COURANTS[sens].filter((l) => !siens.some((s) => s.key === norm(l) || s.key.startsWith(norm(l)))).map((label) => ({ key: norm(label), label, courant: true, hors: sens === "in" || undefined }));
  return [...siens, ...courants].slice(0, max);
}

/** Les titres de tâches et de rendez-vous qu'elle emploie. */
export function titresDuPlus(data: Pick<StableData, "tasks">, today: ISODate, max = 3): string[] {
  return parUsage((data.tasks ?? []).filter((t) => !estSoinSansCheval(t)).map((t) => ({ l: t.title.trim(), date: (t.due ?? "0000-00-00").slice(0, 10) > today ? today : (t.due ?? "2000-01-01").slice(0, 10) })), today)
    .slice(0, max)
    .map((x) => x.l);
}

/** Les habitués d'une prestation (par nom), même jour et même heure d'abord, puis les autres clients. */
export function gensPour(data: Pick<StableData, "seances" | "people">, prestationId: string | undefined, date: ISODate, start: string): string[] {
  const dow = (iso: string) => new Date(iso + "T12:00:00Z").getUTCDay();
  const score = new Map<string, number>();
  for (const s of data.seances ?? []) {
    if (s.status === "cancelled" || !prestationId || s.prestationId !== prestationId) continue;
    const bon = dow(s.date) === dow(date) && s.start === start;
    for (const p of s.participants) if (p.present !== false) score.set(p.personId, (score.get(p.personId) ?? 0) + (bon ? 10 : 1));
  }
  return (data.people ?? [])
    .filter((p) => p.active)
    .map((p, i) => ({ n: p.name, s: score.get(p.id) ?? 0, i }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.n);
}
