import type { Period, StableData } from "@/lib/domain/types";
import { horsePnl, horseSharedCosts, isOutside, stablePnl } from "@/lib/domain/calculations";
import { dateInPeriod } from "@/lib/utils/period";
import { montantsDuMois, recurringList, recurringDue, recurringDirectDue, recurringRevenuesDue } from "@/lib/domain/recurring";
import { chevauxDuMois, chevauxPresents, repartition } from "@/lib/domain/presence";
import { presenceDays } from "@/lib/domain/distribution";
import { daysInMonth, periodEnd, periodStart } from "@/lib/utils/period";
import { debutCompte, finCompte, sejourDuMois } from "@/lib/domain/sejours";
import { annulationsDuMois, monthKey } from "@/lib/domain/billing";
import { r2 } from "@/lib/utils/arrondi";

/**
 * Le ticket du mois d'un cheval, et le bilan du mois de l'écurie, dans la
 * forme que l'app montre : des lignes lisibles, un total. Les totaux
 * viennent des calculs existants (calculations.ts) : le ticket ne recalcule
 * rien, il range. Domaine pur, zéro framework.
 */

export interface TicketLine {
  key: string;
  label: string;
  /** Positif = ce qui rentre, négatif = ce qui sort. */
  amount: number;
  /** Identifiant de la ligne source (revenu, dépense) pour la retrouver. */
  sourceId?: string;
  date?: string;
  kind: "in" | "out" | "share";
}

export interface HorseTicket {
  horseId: string;
  lines: TicketLine[];
  revenue: number;
  direct: number;
  share: number;
  net: number;
}

function catName(data: StableData, id?: string): string | undefined {
  if (!id) return undefined;
  return (
    data.revenueCategories.find((c) => c.id === id)?.name ??
    data.expenseCategories.find((c) => c.id === id)?.name
  );
}

export function horseTicket(data: StableData, horseId: string, period: Period): HorseTicket {
  const lines: TicketLine[] = [];
  for (const r of data.revenues) {
    if (r.horseId !== horseId || !dateInPeriod(r.date, period)) continue;
    lines.push({
      key: r.id,
      sourceId: r.id,
      date: r.date,
      label: r.note || catName(data, r.categoryId) || "Recette",
      amount: r.amount,
      kind: "in",
    });
  }
  for (const rec of recurringRevenuesDue(data, horseId, period)) {
    lines.push({ key: rec.id, label: rec.label || catName(data, rec.categoryId) || "Recette", amount: rec.amount, kind: "in" });
  }
  // Un avoir annule une vente : ce qu'il rend sur ce cheval, en moins (le même chiffre que Mon bilan).
  for (const a of annulationsDuMois(data, monthKey(period))) {
    const x = a.parCheval.find((c) => c.horseId === horseId);
    if (x) lines.push({ key: `avoir-${a.number}`, date: a.issuedAt, label: `Avoir n° ${a.number}`, amount: -x.amount, kind: "in" });
  }
  for (const e of data.directExpenses) {
    if (e.horseId !== horseId || !dateInPeriod(e.date, period)) continue;
    lines.push({ key: e.id, sourceId: e.id, date: e.date, label: e.label, amount: -e.amount, kind: "out" });
  }
  for (const rec of recurringDirectDue(data, horseId, period)) {
    lines.push({ key: rec.id, label: rec.label, amount: -rec.amount, kind: "out" });
  }
  const share = horseSharedCosts(data, horseId, period);
  if (share > 0) lines.push({ key: "share", label: "Sa part des frais", amount: -share, kind: "share" });

  // Ce qui rentre d'abord (pension en tête), puis ce qui sort, la part en dernier.
  lines.sort((a, b) => {
    const order = { in: 0, out: 1, share: 2 } as const;
    if (order[a.kind] !== order[b.kind]) return order[a.kind] - order[b.kind];
    if (a.kind === "in") return /pension/i.test(a.label) ? -1 : /pension/i.test(b.label) ? 1 : Number(a.amount < 0) - Number(b.amount < 0);
    return (a.date ?? "").localeCompare(b.date ?? "");
  });

  const p = horsePnl(data, horseId, period);
  return { horseId, lines, revenue: p.revenue, direct: p.directCosts, share: p.sharedCosts, net: p.netResult };
}

/**
 * Comment se dit la part des frais communs d'un cheval pour un mois, avec
 * le même diviseur partout (fiche, frais communs, Chevaux) : les chevaux qui
 * comptaient ce mois-là, pas ceux d'aujourd'hui. « ÷ 9 » quand sa part est
 * la part égale ; sinon au prorata de ses jours (arrivé ou parti en cours de
 * mois, réparti selon les jours), ou telle que fixée à la saisie.
 */
export function partEnMots(data: StableData, horseId: string, period: Period): string {
  const presents = chevauxPresents(data, period);
  const n = presents.length;
  const mine = horseSharedCosts(data, horseId, period);
  const total = presents.reduce((t, h) => t + horseSharedCosts(data, h.id, period), 0);
  const h = data.horses.find((x) => x.id === horseId);
  const jours = h ? presenceDays(h, period) : 0;
  const plein = jours >= daysInMonth(period);
  if (n > 0 && presents.some((x) => x.id === horseId) && Math.abs(mine - total / n) < 0.5) {
    if (plein || !h) return `÷ ${n}`;
    // Arrivé ou parti en cours de mois : une part entière, comme un mois plein (sa pension aussi est entière).
    const s = sejourDuMois(h, period);
    const ms = periodStart(period);
    const me = periodEnd(period);
    const j = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
    const f = s ? finCompte(s) : null;
    const quand = s && debutCompte(s) > ms ? `arrivé le ${j(debutCompte(s))}` : f && f < me ? `parti le ${j(f)}` : "";
    return quand ? `÷ ${n} : une part entière, même ${quand}` : `÷ ${n}`;
  }
  if (h && !plein) return `selon ses ${jours} jour${jours > 1 ? "s" : ""} ici`;
  return "sa part, fixée quand tu l’as notée";
}

/**
 * Les résultats par cheval arrondis à l'euro, de sorte que leur somme tombe
 * exactement sur le résultat de l'écurie (méthode du plus fort reste) : un
 * gérant qui additionne les tickets retrouve le chiffre du mois.
 */
export function reconciledNets(data: StableData, period: Period): Record<string, number> {
  const s = stablePnl(data, period);
  // Les tickets se réconcilient avec ce que laissent les chevaux, sans l'argent hors chevaux.
  const target = Math.round(s.horsesNet);
  const fl = s.perHorse.map((p) => ({ id: p.horseId, f: Math.floor(p.netResult), r: p.netResult - Math.floor(p.netResult) }));
  let left = target - fl.reduce((t, x) => t + x.f, 0);
  [...fl].sort((a, b) => b.r - a.r).forEach((x) => {
    if (left > 0) {
      x.f += 1;
      left -= 1;
    }
  });
  return Object.fromEntries(fl.map((x) => [x.id, x.f]));
}

/**
 * Les lignes du ticket telles qu'on les lit : chacune arrondie à l'euro, et la
 * part des frais (déjà un partage à peu près) prend l'écart d'arrondi, pour
 * que les lignes fassent exactement le total affiché (reconciledNets). Sans
 * cela, « +450 € », « −265 € » et « Il te reste 186 € » ne tombaient pas juste.
 */
export function lignesArrondies(lines: TicketLine[], total: number): TicketLine[] {
  const r = lines.map((l) => ({ ...l, amount: Math.round(l.amount) }));
  const ecart = Math.round(total) - r.reduce((t, l) => t + l.amount, 0);
  if (ecart === 0 || !r.length) return r;
  const i = r.findIndex((l) => l.kind === "share");
  const j = i >= 0 ? i : r.reduce((b, l, k) => (Math.abs(l.amount) > Math.abs(r[b].amount) ? k : b), 0);
  r[j] = { ...r[j], amount: r[j].amount + ecart };
  return r;
}

export interface MonthLine {
  label: string;
  amount: number;
  /** Frais de l'écurie : ce qui est noté pour de vrai, et ce qui vient de l'estimation (le total des premiers pas, un poste estimé). */
  reel?: number;
  estime?: number;
}

export interface MonthBreakdown {
  ins: MonthLine[];
  shared: MonthLine[];
  /** Les dépenses qui ne concernent aucun cheval (tracteur, matériel…). */
  outs: MonthLine[];
  /** Tout ce qui rentre, chevaux et hors chevaux. */
  revenue: number;
  /** Les soins et frais des chevaux (sans les dépenses hors chevaux). */
  direct: number;
  /** Ce qui sort sans concerner aucun cheval. */
  outside: number;
  sharedTotal: number;
  net: number;
  horseCount: number;
  /** Les pensions du mois : les chevaux du mois, sans ceux du gérant. */
  pensions: number;
  /** Les chevaux du gérant ce mois (« À moi ») : une place, pas de pension. */
  miens: number;
  /** Ce que les pensions doivent payer : les frais de l'écurie et ce que coûtent les chevaux du gérant. */
  aCouvrir: number;
  /** Ce que laisse une pension en moyenne, une fois ses soins payés. */
  contribution: number;
  /** Le nombre de pensions qui paient tout (Infinity si une pension ne laisse rien). */
  seuil: number;
}

/** Un cheval du gérant : la formule « À moi » (components/bs/parcours, A_MOI). */
export const estAuGerant = (h: { pensionType?: string }) => h.pensionType === "À moi";

/**
 * Le seuil face aux places : combien de places peuvent recevoir une pension
 * (les places moins les chevaux du gérant), et ce qui manque encore par mois
 * quand le seuil dépasse ces places, même toutes pleines. Sans nombre de
 * places connu, le seuil n'est pas borné.
 */
export function seuilEtPlaces(m: Pick<MonthBreakdown, "seuil" | "miens" | "aCouvrir" | "contribution"> & { pensions?: number }, capacity: number): { places: number; placesPensions: number | null; atteignable: boolean; manque: number } {
  // Des places notées en dessous des chevaux déjà là (13 pensions pour « 11 places ») : on compte les chevaux.
  const places = capacity > 0 ? Math.max(capacity, (m.pensions ?? 0) + m.miens) : 0;
  if (!isFinite(m.seuil)) return { places, placesPensions: places > 0 ? Math.max(0, places - m.miens) : null, atteignable: false, manque: 0 };
  if (!(places > 0)) return { places, placesPensions: null, atteignable: true, manque: 0 };
  const placesPensions = Math.max(0, places - m.miens);
  const besoin = Math.ceil(m.seuil - 1e-9);
  if (besoin <= placesPensions) return { places, placesPensions, atteignable: true, manque: 0 };
  return { places, placesPensions, atteignable: false, manque: Math.max(0, Math.round(m.aCouvrir - placesPensions * m.contribution)) };
}

export function monthBreakdown(data: StableData, period: Period): MonthBreakdown {
  const s = stablePnl(data, period);
  // Les chevaux de ce mois-là (un cheval parti garde son passé).
  const active = new Set(chevauxDuMois(data, period).map((h) => h.id));

  const insMap = new Map<string, number>();
  const addIn = (label: string, a: number) => insMap.set(label, (insMap.get(label) ?? 0) + a);
  for (const r of data.revenues) {
    if (!active.has(r.horseId) || !dateInPeriod(r.date, period)) continue;
    addIn(catName(data, r.categoryId) ?? "Autres rentrées d’argent", r.amount);
  }
  // Les récurrentes des chevaux du mois (pension en modèle), seulement s'ils sont encore là.
  for (const hid of active)
    for (const rec of recurringRevenuesDue(data, hid, period)) addIn(catName(data, rec.categoryId) ?? rec.label ?? "Autres rentrées d’argent", rec.amount);
  // L'argent qui rentre sans concerner aucun cheval (PAC, subvention…), sous son nom.
  // Celui d'une séance se range sous sa prestation, pas sous le titre de la séance
  // (« Cours du soir », « Cours · Léa ») : une ligne par prestation dans le bilan.
  const seances = new Map((data.seances ?? []).map((x) => [x.id, x]));
  const prestations = new Map((data.prestations ?? []).map((p) => [p.id, p.label]));
  for (const r of data.revenues) {
    if (!isOutside(r) || !dateInPeriod(r.date, period)) continue;
    const presta = r.seanceId ? prestations.get(seances.get(r.seanceId)?.prestationId ?? "") : undefined;
    addIn(presta || r.note || catName(data, r.categoryId) || "Rien à voir avec les chevaux", r.amount);
  }
  // Les avoirs du mois : la vente annulée, retirée une seule fois (billing.ts).
  const annule = annulationsDuMois(data, monthKey(period)).flatMap((a) => a.parCheval).filter((x) => !x.horseId || active.has(x.horseId)).reduce((t, x) => t + x.amount, 0);
  if (annule > 0) insMap.set("Avoirs", -r2(annule));
  const outMap = new Map<string, number>();
  for (const e of data.directExpenses) {
    if (!isOutside(e) || !dateInPeriod(e.date, period)) continue;
    const label = e.label || catName(data, e.categoryId) || "Rien à voir avec les chevaux";
    outMap.set(label, (outMap.get(label) ?? 0) + e.amount);
  }

  // Les factures communes, à hauteur de ce qui est réparti sur les chevaux présents.
  const shMap = new Map<string, number>();
  const addSh = (label: string, a: number) => shMap.set(label, (shMap.get(label) ?? 0) + a);
  const reelSh = new Map<string, number>();
  const estSh = new Map<string, number>();
  const plus = (m: Map<string, number>, label: string, a: number) => m.set(label, (m.get(label) ?? 0) + a);
  for (const se of data.sharedExpenses) {
    if (se.periodYear !== period.year || se.periodMonth !== period.month) continue;
    const parts = repartition(data, se);
    // Sans aucun cheval ce mois-là, la facture compte quand même, en entier.
    const a = parts.length ? parts.filter((x) => active.has(x.horseId)).reduce((t, x) => t + x.allocatedAmount, 0) : se.totalAmount;
    if (a > 0) {
      addSh(se.label, a);
      plus(reelSh, se.label, a);
    }
  }
  // Les charges récurrentes partagées (assurance, crédit…), sous leur nom, avec ou sans cheval.
  const du = montantsDuMois(data, period);
  for (const r of recurringList(data)) {
    const a = du.get(r.id) ?? r.amount;
    if (r.isShared && recurringDue(r, period) && a > 0) {
      addSh(r.label, a);
      plus(estSh, r.label, a);
    }
  }
  const listed = [...shMap.values()].reduce((t, a) => t + a, 0);
  const rest = r2((s.sharedCosts - listed));
  if (rest > 0.5) addSh("Autres frais de l’écurie", rest);

  // Le seuil se compte en pensions, pas en chevaux : les chevaux du gérant
  // (« À moi ») prennent une place et leur part, sans payer de pension. Ce
  // que laisse une pension en moyenne, une fois ses soins payés, doit couvrir
  // les frais de l'écurie et ce que coûtent les chevaux du gérant.
  const miens = new Set(data.horses.filter(estAuGerant).map((h) => h.id));
  const pensionsDuMois = s.perHorse.filter((p) => !miens.has(p.horseId));
  const lesMiens = s.perHorse.filter((p) => miens.has(p.horseId));
  const pensions = pensionsDuMois.length;
  const contribution = pensions ? pensionsDuMois.reduce((t, p) => t + p.revenue - p.directCosts, 0) / pensions : 0;
  const aCouvrir = r2((s.sharedCosts + lesMiens.reduce((t, p) => t + p.directCosts - p.revenue, 0)));
  const seuil = contribution > 0 ? aCouvrir / contribution : Infinity;

  const sortDesc = (m: Map<string, number>) =>
    [...m.entries()].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount);

  return {
    ins: sortDesc(insMap),
    shared: sortDesc(shMap).map((l) => ({ ...l, ...(reelSh.has(l.label) ? { reel: r2(reelSh.get(l.label)!) } : {}), ...(estSh.has(l.label) ? { estime: r2(estSh.get(l.label)!) } : {}) })),
    outs: sortDesc(outMap),
    revenue: s.revenue,
    direct: s.horsesDirectCosts,
    outside: s.outsideCosts,
    sharedTotal: s.sharedCosts,
    net: s.netResult,
    horseCount: s.horseCount,
    pensions,
    miens: lesMiens.length,
    aCouvrir,
    contribution,
    seuil,
  };
}

/**
 * Les frais de l'écurie de Mon bilan, une ligne par poste tel qu'on le lit :
 * le total estimé des premiers pas (« Frais communs en un total ») et une
 * vraie dépense rangée dans « Frais communs » font une seule ligne « Frais de
 * l'écurie », avec le noté et l'estimé dedans. `nom` donne le nom affiché.
 */
export function regrouperFrais(lines: MonthLine[], nom: (label: string) => string): MonthLine[] {
  const out = new Map<string, MonthLine>();
  for (const l of lines) {
    const k = nom(l.label);
    const x = out.get(k) ?? { label: k, amount: 0 };
    x.amount = r2(x.amount + l.amount);
    if (l.reel) x.reel = r2((x.reel ?? 0) + l.reel);
    if (l.estime) x.estime = r2((x.estime ?? 0) + l.estime);
    out.set(k, x);
  }
  return [...out.values()].sort((a, b) => b.amount - a.amount);
}
