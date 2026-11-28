"use client";

import { useState } from "react";
import { getSession, type Session } from "@/lib/account/session";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * Le prénom de la personne qui tient l'appareil. Les réglages sont partagés
 * par la copie en ligne : dans l'écurie d'une autre personne (`session.espace`),
 * `gerant` est son prénom à elle, pas celui du membre. Le prénom du compte passe
 * donc d'abord, mais seulement là. Chez soi, le prénom des réglages gagne : c'est
 * celui que la gérante a choisi pour signer.
 */
export function prenomActuel(session: Session | null, gerant: string): string {
  const g = (gerant ?? "").trim();
  if (session?.kind !== "compte") return g;
  const compte = (session.prenom ?? "").trim();
  return session.espace ? compte || g : g || compte;
}

/** La session ne change qu'au rechargement : on la lit une fois par montage. */
export function usePrenom(): string {
  const gerant = useSettingsStore((s) => s.gerant);
  const [session] = useState(() => getSession());
  return prenomActuel(session, gerant);
}
