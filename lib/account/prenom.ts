"use client";

import { getSession, type Session } from "@/lib/account/session";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * Le prénom de la personne qui tient l'appareil. Les réglages sont partagés
 * par la copie en ligne : dans l'écurie d'une gérante, `gerant` est son prénom
 * à elle, pas celui du membre. Le prénom du compte passe donc d'abord.
 */
export function prenomActuel(session: Session | null, gerant: string): string {
  const compte = session?.kind === "compte" ? (session.prenom ?? "").trim() : "";
  return compte || (gerant ?? "").trim();
}

/** La session ne change qu'au rechargement : on la relit à chaque rendu, sans abonnement. */
export function usePrenom(): string {
  const gerant = useSettingsStore((s) => s.gerant);
  return prenomActuel(getSession(), gerant);
}
