/**
 * Les pensions comme sous-objectif (demande de Samuel, 30 novembre 2026) : un
 * nombre de pensions visé par formule (« Pension travail : 9 sur 11 »).
 * Rangé comme une vente dont la prestation est « pension:<formule> » : les
 * appareils restés sur une ancienne version lisent la ligne sans la perdre.
 * Les pensions du mois : celles déjà postées et, pour le mois en cours ou à
 * venir, celles que l'app postera (autopilot, pensions-contrats).
 */
import type { Objectif, Revenue, StableData } from "@/lib/domain/types";
import { ensurePensions } from "@/lib/domain/autopilot";
import { ensurePensionsContrats } from "@/lib/domain/pensions-contrats";
import { r2 } from "@/lib/utils/arrondi";

const PREFIXE = "pension:";
export type DonneesPensions = Partial<Pick<StableData, "horses" | "revenues" | "revenueCategories" | "pensions" | "people" | "horseLinks">> & { autopilotDismissed?: string[] };

export const estPension = (o: Pick<Objectif, "prestationId">) => !!o.prestationId?.startsWith(PREFIXE);
/** « Pension travail », « Pension boxe », « Demi-pension » : le nom écrit une seule façon. */
export const nomFormule = (texte?: string) => {
  const t = (texte ?? "").trim().toLocaleLowerCase("fr") || "pension";
  return t.includes("pension") ? t.charAt(0).toLocaleUpperCase("fr") + t.slice(1) : `Pension ${t}`;
};
export const idFormule = (nom: string) => `${PREFIXE}${nom}`;
export const libelleFormule = (prestationId: string) => prestationId.slice(PREFIXE.length);

export interface Formule {
  /** L'identifiant rangé dans l'objectif. */
  id: string;
  nom: string;
  /** Combien courent ce mois-là. */
  n: number;
  /** Ce qu'elles rapportent ce mois-là, au vrai prix de chacune. */
  montant: number;
  /** Le prix par mois le plus courant. */
  prix: number;
}

/** Les formules de pension du mois, les plus nombreuses d'abord. */
export function formulesDuMois(data: DonneesPensions, mois: string, ceMois: string): Formule[] {
  const horses = data.horses ?? [];
  const revenues = data.revenues ?? [];
  const revenueCategories = data.revenueCategories ?? [];
  const pensions = data.pensions ?? [];
  const cat = revenueCategories.find((c) => c.name.toLowerCase() === "pension")?.id;
  const lignes: Revenue[] = revenues.filter((r) => r.date.slice(0, 7) === mois && (r.pensionId || (cat !== undefined && r.categoryId === cat)));
  if (mois >= ceMois) {
    const [an, m] = mois.split("-").map(Number);
    const fin = `${mois}-${String(new Date(an, m, 0).getDate()).padStart(2, "0")}`;
    const d = { horses, revenues, revenueCategories, pensions, people: data.people ?? [], horseLinks: data.horseLinks ?? [] };
    lignes.push(...[...ensurePensions(d, fin, data.autopilotDismissed), ...ensurePensionsContrats(d, fin, data.autopilotDismissed, mois)].filter((r) => r.date.slice(0, 7) === mois));
  }
  const par = new Map<string, { qui: Map<string, number>; montant: number }>();
  for (const r of lignes) {
    const contrat = r.pensionId ? pensions.find((p) => p.id === r.pensionId) : undefined;
    const cheval = horses.find((h) => h.id === r.horseId);
    const nom = nomFormule(contrat?.label || cheval?.pensionType);
    const f = par.get(nom) ?? { qui: new Map<string, number>(), montant: 0 };
    f.qui.set(r.pensionId ?? r.horseId, contrat?.amount ?? cheval?.pension ?? r.amount);
    f.montant += r.amount;
    par.set(nom, f);
  }
  return [...par]
    .map(([nom, f]): Formule => {
      const prix = new Map<number, number>();
      for (const p of f.qui.values()) prix.set(p, (prix.get(p) ?? 0) + 1);
      return { id: idFormule(nom), nom, n: f.qui.size, montant: r2(f.montant), prix: [...prix].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0] };
    })
    .sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, "fr"));
}

/** Où en est un objectif de pensions : combien courent, sur combien. */
export function pensionsDe(data: DonneesPensions, o: Objectif, ceMois: string): Formule {
  const id = o.prestationId ?? "";
  return formulesDuMois(data, o.mois, ceMois).find((f) => f.id === id) ?? { id, nom: libelleFormule(id), n: 0, montant: 0, prix: 0 };
}
