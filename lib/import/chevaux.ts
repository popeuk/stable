/**
 * Importer une liste de chevaux (CSV ou TSV : Cheval, Propriétaire, Formule,
 * Pension, Arrivée) en complétant l'écurie ouverte : un cheval déjà là (même
 * nom, aux accents près) ne reçoit que ce qui lui manque, rien n'est effacé
 * ni remplacé. Domaine pur, testé ; l'écran est dans import-chevaux.tsx.
 */
import type { Horse, StableData } from "@/lib/domain/types";
import { lireMontant } from "@/lib/utils/montant";

export interface LigneCheval {
  nom: string;
  proprio?: string;
  formule?: string;
  pension?: number;
  /** AAAA-MM-JJ. */
  arrivee?: string;
}
export interface PlanImport {
  nouveaux: LigneCheval[];
  completes: { id: string; nom: string; patch: Partial<Pick<Horse, "ownerName" | "pensionType" | "pension">> }[];
  /** Déjà là, rien à ajouter. */
  inchanges: string[];
}

const cle = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const COLONNES: Record<string, keyof LigneCheval> = { cheval: "nom", nom: "nom", proprietaire: "proprio", formule: "formule", pension: "pension", prix: "pension", arrivee: "arrivee" };

/** « 01/11/2026 » ou « 2026-11-01 » ; une date qui n'existe pas est refusée. */
function lireDate(t: string): string | null {
  const fr = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = fr ? `${fr[3]}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}` : t;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

export function lireChevaux(texte: string): { lignes: LigneCheval[]; erreurs: string[] } {
  const rangs = texte.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const tete = rangs[0] ?? "";
  const sep = [";", "\t", ","].find((s) => tete.includes(s)) ?? ";";
  const cellules = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, "$1").replace(/""/g, '"').trim());
  const cols = cellules(tete).map((c) => COLONNES[cle(c)]);
  if (!cols.includes("nom")) return { lignes: [], erreurs: ["La première ligne doit nommer les colonnes, avec au moins « Cheval »."] };
  const lignes: LigneCheval[] = [];
  const erreurs: string[] = [];
  const vus = new Set<string>();
  rangs.slice(1).forEach((r, i) => {
    const v: Partial<Record<keyof LigneCheval, string>> = {};
    cellules(r).forEach((c, j) => {
      if (cols[j] && c) v[cols[j]] = c;
    });
    const n = i + 2;
    if (!v.nom) return void erreurs.push(`Ligne ${n} : pas de nom de cheval.`);
    if (vus.has(cle(v.nom))) return void erreurs.push(`Ligne ${n} : ${v.nom} est déjà dans le fichier.`);
    const pension = v.pension === undefined ? undefined : lireMontant(v.pension);
    if (pension === null || (pension ?? 0) < 0) return void erreurs.push(`Ligne ${n} : la pension de ${v.nom} ne se lit pas.`);
    const arrivee = v.arrivee === undefined ? undefined : lireDate(v.arrivee);
    if (arrivee === null) return void erreurs.push(`Ligne ${n} : la date d’arrivée de ${v.nom} ne se lit pas.`);
    vus.add(cle(v.nom));
    lignes.push({ nom: v.nom, ...(v.proprio ? { proprio: v.proprio } : {}), ...(v.formule ? { formule: v.formule } : {}), ...(pension ? { pension } : {}), ...(arrivee ? { arrivee } : {}) });
  });
  return { lignes, erreurs };
}

export function planImport(lignes: LigneCheval[], data: Pick<StableData, "horses" | "pensions">): PlanImport {
  const plan: PlanImport = { nouveaux: [], completes: [], inchanges: [] };
  for (const l of lignes) {
    // Un cheval parti garde son nom : s'il est dans la liste, on n'en crée pas un second sans le dire.
    const h = data.horses.find((x) => !x.isArchived && cle(x.name) === cle(l.nom)) ?? data.horses.find((x) => cle(x.name) === cle(l.nom));
    if (!h) {
      plan.nouveaux.push(l);
      continue;
    }
    const patch: PlanImport["completes"][number]["patch"] = {};
    if (!h.isArchived) {
      if (l.proprio && !h.ownerName?.trim()) patch.ownerName = l.proprio;
      if (l.formule && !h.pensionType) patch.pensionType = l.formule;
      // Une pension saisie sur ce cheval fait foi : pas de seconde.
      if (l.pension && !h.pension && !(data.pensions ?? []).some((p) => p.horseId === h.id)) patch.pension = l.pension;
    }
    if (Object.keys(patch).length) plan.completes.push({ id: h.id, nom: h.name, patch });
    else plan.inchanges.push(h.name);
  }
  return plan;
}
