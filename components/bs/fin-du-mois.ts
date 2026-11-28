"use client";

import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useDataStore } from "@/stores/data-store";
import { clientsAFairePayer } from "@/lib/domain/compte-auto";
import type { StableData } from "@/lib/domain/types";
import { localToday } from "@/lib/utils/local-date";
import { FACTURATION } from "@/lib/fonctions";

/**
 * Sortis de compte.tsx (28 novembre 2026) : la barre d'onglets, chargée sur
 * chaque écran, n'a besoin que de ces deux crochets. Le reste de compte.tsx
 * (la journée, la tournée) se charge avec les écrans qui le montrent.
 */

const hhmm = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Le jour et l'heure, remis à jour chaque minute. */
export function useMaintenant() {
  const [now, setNow] = useState(() => ({ today: localToday(), time: hhmm() }));
  useEffect(() => {
    const t = setInterval(() => setNow({ today: localToday(), time: hhmm() }), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * La fin du mois (les 3 derniers jours et les 5 premiers du mois suivant) :
 * les clients qui doivent encore pour le mois qui se termine. Hors de cette
 * période, ou facturation masquée (lib/fonctions) : null.
 */
export function useFinDuMois() {
  const hydrated = useDataStore((s) => s.hydrated);
  const data = useDataStore(useShallow((s) => ({ horses: s.horses, revenues: s.revenues, revenueCategories: s.revenueCategories, people: s.people, payments: s.payments, invoices: s.invoices })));
  const { today } = useMaintenant();
  return useMemo(() => {
    // Facturation masquée : plus de « te doivent » en fin de mois, ni de pastille sur Clients.
    if (!hydrated || !FACTURATION) return null;
    const r = clientsAFairePayer(data as unknown as StableData, today);
    if (!r) return null;
    const enCours = today.slice(0, 7) === `${r.period.year}-${String(r.period.month).padStart(2, "0")}`;
    return { ...r, count: r.clients.length, mois: MOIS[r.period.month - 1], enCours, today };
  }, [hydrated, data, today]);
}
