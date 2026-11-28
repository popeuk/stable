import type { Category, ISODate, PensionContrat, Revenue, StableData } from "@/lib/domain/types";
import { moisEntre, moisDit } from "@/lib/domain/autopilot";
import { r2 } from "@/lib/utils/arrondi";

/**
 * Les pensions saisies à la main (27 novembre 2026, repris de l'app du
 * Clos) : un cheval, qui la paie, un prix par mois TTC, un taux de TVA, une
 * période. Chaque mois où elle court, une recette est postée toute seule
 * (comme l'autopilote des pensions du cheval), avec le nom du payeur et son
 * taux de TVA. Le premier et le dernier mois se comptent au prorata des
 * jours. Plusieurs pensions peuvent porter sur le même cheval.
 * Domaine pur, testé.
 */

/** L'identifiant déterministe de la recette d'une pension pour un mois : l'idempotence. */
export function pensionContratRevenueId(pensionId: string, monthKey: string): string {
  return `rev-pc-${pensionId}-${monthKey}`;
}

const finDuMois = (monthKey: string) => {
  const y = Number(monthKey.slice(0, 4));
  const m = Number(monthKey.slice(5, 7));
  return `${monthKey}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

/** La pension court-elle ce mois-ci (AAAA-MM) ? */
export function pensionCourt(p: Pick<PensionContrat, "startDate" | "endDate">, monthKey: string): boolean {
  return p.startDate <= finDuMois(monthKey) && (p.endDate == null || p.endDate >= `${monthKey}-01`);
}

/** Les pensions qui courent ce mois-ci. */
export function pensionsDuMois(data: Pick<StableData, "pensions">, monthKey: string): PensionContrat[] {
  return (data.pensions ?? []).filter((p) => p.amount > 0 && pensionCourt(p, monthKey));
}

/**
 * Les recettes de pension (`rev-pc-`) hors de la période de leur pension, ou
 * dont la pension n'existe plus : une fusion de deux appareils peut en laisser
 * (l'un arrête, l'autre change le prix). À retirer, sauf facturées (`pris`) ;
 * aucun montant n'est refait.
 */
export function horsDePeriode(data: Pick<StableData, "pensions" | "revenues">, pris: Map<string, string>): Set<string> {
  const par = new Map((data.pensions ?? []).map((p) => [p.id, p]));
  return new Set(
    data.revenues
      .filter((r) => {
        const p = r.pensionId ? par.get(r.pensionId) : undefined;
        return r.id.startsWith("rev-pc-") && !pris.has(r.id) && !(p && pensionCourt(p, r.date.slice(0, 7)));
      })
      .map((r) => r.id),
  );
}

/**
 * Le montant d'une pension pour un mois : entier, ou au prorata des jours
 * entre son premier et son dernier jour compté dans le mois, avec sa note.
 * `jusqua` arrête le mois en cours à aujourd'hui.
 */
export function montantDuMois(p: Pick<PensionContrat, "amount" | "startDate" | "endDate">, monthKey: string): { amount: number; debut: ISODate; note?: string } | null {
  const premier = `${monthKey}-01`;
  const dernier = finDuMois(monthKey);
  const debut = p.startDate > premier ? p.startDate : premier;
  const fin = p.endDate && p.endDate < dernier ? p.endDate : dernier;
  if (debut > fin) return null;
  const jours = Number(dernier.slice(8, 10));
  const n = Number(fin.slice(8, 10)) - Number(debut.slice(8, 10)) + 1;
  if (n >= jours) return { amount: p.amount, debut };
  const y = Number(monthKey.slice(0, 4));
  const m = Number(monthKey.slice(5, 7));
  const j = (d: string) => (Number(d.slice(8, 10)) === 1 ? "1er" : String(Number(d.slice(8, 10))));
  return { amount: r2((p.amount * n) / jours), debut, note: `Pension du ${j(debut)} au ${j(fin)} ${moisDit(y, m)}` };
}

/** Qui paie : la personne de la pension, sinon (absente ou disparue) le propriétaire du cheval (ownerName, la seule règle). */
export function payeurDe(p: PensionContrat, data: Pick<StableData, "horses" | "people">): string | undefined {
  const n = p.personId && (data.people ?? []).find((x) => x.id === p.personId)?.name;
  return n || data.horses.find((h) => h.id === p.horseId)?.ownerName;
}

/**
 * Les recettes de pension manquantes, de `depuis` (AAAA-MM), ou du début
 * d'une pension s'il est plus ancien, au mois en cours.
 * Une pension déjà postée pour un mois ne l'est pas deux fois ; une ligne
 * supprimée par le gérant (dismissed) ne revient pas. Un mois où l'ancien
 * prix de pension du cheval est déjà posté tout seul (source « recurring »,
 * sans pensionId), aucune pension
 * saisie n'est postée, quel que soit leur nombre : on ne double pas. Une
 * recette notée à la main s'ajoute.
 */
export function ensurePensionsContrats(
  data: Pick<StableData, "horses" | "people" | "horseLinks" | "pensions" | "revenues"> & { revenueCategories: Category[] },
  today: ISODate,
  dismissed: string[] = [],
  depuis?: string,
): Revenue[] {
  // Une pension dont le cheval n'existe plus ne poste rien.
  const contrats = (data.pensions ?? []).filter((p) => p.amount > 0 && data.horses.some((h) => h.id === p.horseId));
  if (!contrats.length) return [];
  const cat = data.revenueCategories.find((c) => c.name.toLowerCase() === "pension");
  if (!cat) return [];
  const skip = new Set(dismissed);
  const postees = new Set(data.revenues.filter((r) => r.pensionId).map((r) => `${r.pensionId}|${r.date.slice(0, 7)}`));
  // L'ancien prix de la fiche du cheval, posté tout seul (rev-pension-, ou rev-<cheval>-<date> de l'exemple et des anciennes écuries).
  const anciennes = new Set(data.revenues.filter((r) => r.categoryId === cat.id && !r.pensionId && r.source === "recurring").map((r) => `${r.horseId}|${r.date.slice(0, 7)}`));

  const out: Revenue[] = [];
  // Une pension commencée avant `depuis` rattrape ses mois depuis son début (24 au plus).
  const cur = today.slice(0, 7);
  const debut = contrats.reduce((m, p) => (p.startDate.slice(0, 7) < m ? p.startDate.slice(0, 7) : m), depuis ?? cur);
  for (const mk of moisEntre(debut, cur)) {
    for (const c of contrats) {
      // Un cheval parti : rien après sa sortie, le mois de sortie au prorata.
      const h = data.horses.find((x) => x.id === c.horseId)!;
      const p = h.exitDate && !(c.endDate && c.endDate <= h.exitDate) ? { ...c, endDate: h.exitDate } : c;
      if (!pensionCourt(p, mk) || (mk === cur && p.startDate > today)) continue;
      if (postees.has(`${p.id}|${mk}`)) continue;
      // L'ancien prix de pension du cheval déjà posté tout seul ce mois-là : aucune pension saisie ne s'y ajoute (une recette notée à la main, si).
      if (anciennes.has(`${p.horseId}|${mk}`)) continue;
      const rid = pensionContratRevenueId(p.id, mk);
      if (skip.has(rid)) continue;
      const m = montantDuMois(p, mk);
      if (!m || m.amount <= 0) continue;
      const payer = payeurDe(p, data);
      out.push({
        id: rid,
        stableId: h.stableId,
        horseId: p.horseId,
        categoryId: cat.id,
        amount: m.amount,
        date: m.debut,
        ...(m.note ? { note: m.note } : p.label ? { note: p.label } : {}),
        source: "recurring",
        ...(payer ? { payer } : {}),
        pensionId: p.id,
        ...(p.vatRate != null ? { vatRate: p.vatRate } : {}),
      });
    }
  }
  return out;
}
