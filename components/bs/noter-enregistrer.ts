import { useDataStore } from "@/stores/data-store";
import { useUiStore } from "@/stores/ui-store";
import { connuDe, endOf, titre, type Draft, type Habitudes, type Pour } from "@/lib/domain/ajouter";
import { parMois, saisiDe } from "@/lib/domain/montant-saisi";
import { estimationDuPoste } from "@/lib/domain/recurring";
import { norm } from "@/lib/domain/interpret";
import { cavaliersRetenus } from "@/lib/domain/proprio";
import { seriesDates } from "@/lib/domain/seances";
import { addDays } from "@/lib/domain/care";
import type { Frequency, Horse } from "@/lib/domain/types";
import { currentPeriod } from "@/lib/utils/period";

/**
 * Enregistrer un brouillon (Draft) : une séance, un soin, une tâche ou un
 * rendez-vous, de l'argent. Le même geste pour la feuille « Ajouter »
 * (noter-sheet) et pour le + (plus.tsx). Rien d'autre n'écrit un ajout.
 */
export type Enregistre =
  | { ou: "planning" | "bilan"; question?: undefined }
  /** Une dépense d'un poste déjà estimé dans Mes frais : en fait-elle partie ? Rien n'est encore écrit. */
  | { question: { nom: string; montant: number }; ou?: undefined };

export function enregistrer(d: Draft, { h, horses, prenom, dedans, dansMois = 1 }: { h: Habitudes; horses: Horse[]; prenom: string; dedans?: boolean; dansMois?: number }): Enregistre {
  const st = useDataStore.getState();
  const name = titre(d, h);
  const notes = [d.qui.length && d.type === "seance" ? `Avec ${d.qui.join(", ")}` : "", d.notes.trim()].filter(Boolean).join(" · ") || undefined;

  if (d.type === "seance") {
    const custom = d.custom.trim();
    const hab = custom ? undefined : h.cours.find((c) => c.key === d.coursKey);
    let prestationId = hab?.prestationId;
    const format = hab?.format;
    if (!prestationId) {
      const known = (st.prestations ?? []).find((p) => custom && norm(p.label) === norm(custom));
      prestationId = known?.id ?? st.addPrestation({ label: custom || "Séance", price: d.price ?? 0, ...(d.duree && d.duree !== "heures" ? { duree: d.duree } : {}), choisie: true });
      if (known && !known.active) st.updatePrestation(known.id, { active: true });
    }
    const start = d.journee ? "09:00" : (d.start ?? "18:00");
    // Un nom resté dans le champ « Cavaliers » est inscrit lui aussi (le client connu, ou un nouveau cavalier).
    const cav = cavaliersRetenus(
      d.cav,
      d.cavTape,
      (st.people ?? []).map((p) => p.name),
    );
    const participants = cav.map((n, i) => {
      const owner = horses.find((x) => x.ownerName === n);
      return { personId: st.ensurePerson(n, owner ? "proprietaire" : "cavalier"), horseId: owner?.id ?? (d.horseIds.length ? d.horseIds[i % d.horseIds.length] : undefined) };
    });
    const hName = horses.find((x) => x.id === d.horseIds[0])?.name;
    st.addSeances(
      {
        prestationId,
        title: format === "particulier" && hName ? `Cours de ${hName}` : name,
        format,
        places: format === "particulier" ? 1 : (d.places ?? undefined),
        participants,
        horseIds: d.horseIds,
        start,
        end: d.journee ? "18:00" : endOf(start, d.dur),
        ...(d.journee ? { journee: true } : {}),
        ...(d.dateFin && d.dateFin > d.date ? { dateFin: d.dateFin } : {}),
        lieu: d.lieu.trim() || undefined,
        notes,
        unitPrice: d.price ?? 0,
        createdBy: prenom || undefined,
      },
      seriesDates(d.date, d.dateFin && d.dateFin > d.date ? "once" : d.rep, d.until),
    );
    return { ou: "planning" };
  }

  if (d.type === "soin") {
    // Sans heure dite, le soin reste sans heure (pas de « 9 h » inventé).
    const start = d.start ?? undefined;
    if (!d.horseIds.length) {
      // Un soin sans cheval (le maréchal passe jeudi) : un rendez-vous au planning.
      st.addTask({
        kind: "rdv",
        title: name,
        listId: d.listId ?? st.taskLists?.[0]?.id ?? "",
        labels: ["Chevaux"],
        forWho: [],
        due: start ? `${d.date}T${start}` : d.date,
        lieu: d.provider.trim() || undefined,
        cost: d.price ?? undefined,
        notes: d.notes.trim() || undefined,
        createdBy: prenom || undefined,
      });
      return { ou: "planning" };
    }
    const before = new Set((st.careEvents ?? []).map((e) => e.id));
    st.logCareMany(d.horseIds, {
      kind: d.care ?? "soin",
      date: d.date,
      start,
      label: d.custom.trim() || undefined,
      provider: d.provider.trim() || undefined,
      cost: d.price ?? undefined,
      note: d.notes.trim() || undefined,
      ...(d.revientJours ? { nextDue: addDays(d.date, d.revientJours) } : {}),
      // Refacturer : tout de suite si le soin est fait, sinon quand il comptera.
      refacturer: d.refac || undefined,
    });
    const created = (useDataStore.getState().careEvents ?? []).filter((e) => !before.has(e.id));
    const first = created.find((e) => e.expenseId);
    if (first?.expenseId) useUiStore.getState().markLine(first.horseId, first.expenseId);
    return { ou: "planning" };
  }

  if (d.type === "rdv") {
    const lists = st.taskLists ?? [];
    const dates = seriesDates(d.date, d.rep === "biweekly" ? "weekly" : d.rep, d.until);
    const extra = [d.rappel && d.rappel !== "Pas de rappel" ? `Rappel : ${d.rappel.toLowerCase()}` : "", d.notes.trim()].filter(Boolean).join("\n") || undefined;
    for (const date of dates) {
      st.addTask({
        kind: d.start ? "rdv" : "tache",
        title: name,
        listId: d.listId ?? lists[0]?.id ?? "",
        labels: d.labels,
        forWho: d.qui,
        due: d.start ? `${date}T${d.start}` : date,
        end: d.start && d.end && d.end > d.start ? d.end : undefined,
        lieu: d.lieu.trim() || undefined,
        cost: d.price ?? undefined,
        notes: extra,
        createdBy: prenom || undefined,
      });
    }
    return { ou: "planning" };
  }

  const v = d.amount;
  const inn = d.sens === "in";
  const chosen = d.pour === "cheval" ? d.horseIds : [];
  const pour: Pour = d.pour === "cheval" && !chosen.length ? (inn ? "hors" : "ecurie") : inn && d.pour === "ecurie" ? "hors" : d.pour;
  const label = d.label.trim();
  const cats = inn ? st.revenueCategories : pour === "ecurie" ? st.expenseCategories.filter((c) => !c.isDirect) : st.expenseCategories.filter((c) => c.isDirect);
  const cat = cats.find((c) => norm(c.name) === norm(label));
  const note = [d.comment ? `Payé par ${d.comment.toLowerCase()}` : "", d.notes.trim()].filter(Boolean).join(" · ") || undefined;
  const freq: Frequency | null = d.moneyRep === "once" || pour === "hors" ? null : d.moneyRep;
  if (freq) {
    if (inn) chosen.forEach((horseId) => st.addRecurringRevenue({ horseId, categoryId: cat?.id, label: label || undefined, amount: v, frequency: freq, startDate: d.date, endDate: null, source: "manual" }));
    else if (pour === "ecurie") {
      // Connue par an ou en plusieurs fois : comptée chaque mois pour son équivalent par mois (montant-saisi.ts).
      const { connu, fois } = connuDe(d);
      const saisi = saisiDe(connu, v, fois);
      st.addRecurringExpense({ label: label || cat?.name || "Frais de l’écurie", amount: parMois(connu, v, fois), categoryId: cat?.id, isShared: true, distributionMode: "equal", frequency: "monthly", startDate: d.date, endDate: null, source: "manual", ...(saisi ? { saisi } : {}) });
    }
    else chosen.forEach((horseId) => st.addRecurringExpense({ label: label || cat?.name || "Dépense", amount: v, categoryId: cat?.id, isShared: false, horseId, frequency: freq, startDate: d.date, endDate: null, source: "manual" }));
  } else if (pour === "hors") {
    if (inn) st.addRevenue({ horseId: "", amount: v, date: d.date, note: label || note, source: "manual" });
    else st.addDirectExpense({ horseId: "", label: label || "Rien à voir avec les chevaux", amount: v, date: d.date, note, source: "manual" });
  } else if (pour === "ecurie") {
    const period = currentPeriod(new Date(d.date + "T12:00:00"));
    const estime = estimationDuPoste(st, cat?.id, period);
    if (cat && estime > 0 && dedans === undefined) return { question: { nom: cat.name, montant: estime } };
    st.addSharedExpense({
      categoryId: cat?.id,
      label: label || cat?.name || "Frais de l’écurie",
      totalAmount: v,
      periodMonth: period.month,
      periodYear: period.year,
      distributionMode: "equal",
      source: "manual",
      // Pas de répartition figée : partagée entre les chevaux présents ce mois-là,
      // y compris ceux qui arrivent après ; sans cheval, elle compte quand même (presence.ts).
      allocations: [],
      note,
      date: d.date,
      ...(dedans ? { dansEstimation: true, ...(dansMois > 1 ? { dansMois } : {}) } : {}),
    });
  } else {
    const before = new Set([...st.revenues.map((r) => r.id), ...st.directExpenses.map((x) => x.id)]);
    for (const horseId of chosen) {
      if (inn) st.addRevenue({ horseId, categoryId: cat?.id, amount: v, date: d.date, note: [label, note].filter(Boolean).join(" · ") || undefined, source: "manual" });
      else st.addDirectExpense({ horseId, categoryId: cat?.id, label: label || cat?.name || "Dépense", amount: v, date: d.date, note, source: "manual" });
    }
    const after = useDataStore.getState();
    const added = [...after.revenues, ...after.directExpenses].find((x) => !before.has(x.id) && x.horseId === chosen[0]);
    if (added) useUiStore.getState().markLine(chosen[0], added.id);
  }
  return { ou: "bilan" };
}

/* ---------- Ce qu'un ajout a écrit, pour le défaire ou le refaire ---------- */
const LISTES = ["seances", "careEvents", "revenues", "directExpenses", "sharedExpenses", "recurringExpenses", "recurringRevenues", "tasks", "prestations", "people", "horses", "pensions"] as const;
export type Pose = Partial<Record<(typeof LISTES)[number], string[]>>;
type Ligne = { id: string };

const ids = () => {
  const s = useDataStore.getState() as unknown as Record<string, Ligne[] | undefined>;
  return Object.fromEntries(LISTES.map((k) => [k, new Set((s[k] ?? []).map((x) => x.id))])) as Record<string, Set<string>>;
};

/** Fait le geste et retient les lignes qu'il a ajoutées, elles seules (un autre appareil peut écrire entre-temps). */
export function poser<T>(geste: () => T): { r: T; pose: Pose } {
  const avant = ids();
  const r = geste();
  const s = useDataStore.getState() as unknown as Record<string, Ligne[] | undefined>;
  const pose: Pose = {};
  for (const k of LISTES) {
    const neufs = (s[k] ?? []).filter((x) => !avant[k].has(x.id)).map((x) => x.id);
    if (neufs.length) pose[k] = neufs;
  }
  return { r, pose };
}

/** Retire les lignes d'un ajout, et rien d'autre. */
export function defaire(pose: Pose) {
  useDataStore.setState((s) => {
    const cur = s as unknown as Record<string, Ligne[] | undefined>;
    return Object.fromEntries(Object.entries(pose).map(([k, xs]) => [k, (cur[k] ?? []).filter((x) => !xs!.includes(x.id))])) as Partial<typeof s>;
  });
}
