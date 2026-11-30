import type { Metadata } from "next";
import { ToastHost } from "@/components/bs/shell";
import { OnboardingGate } from "@/components/ed/onboarding-gate";
import { Autopilot } from "@/components/ed/autopilot";
import { SessionSync } from "@/components/bs/session-sync";
import { NuageSync } from "@/components/bs/nuage-sync";
import { Secours } from "@/components/bs/secours-garde";
import { PorteBrique } from "@/components/bs/porte-brique";
import { ClientGate } from "@/components/ui/client-gate";
import { LimiteCoque } from "@/components/bs/ecran-erreur-differe";

export const metadata: Metadata = { title: "Ton audit" };

/**
 * Le parcours de l’audit (1er décembre 2026) : plein écran, sans barre
 * d’onglets. La copie en ligne reste branchée : les réponses sont gardées.
 */
export default function ProgrammeLayout({ children }: { children: React.ReactNode }) {
  return (
    <LimiteCoque>
      <div className="carnet">
        <OnboardingGate />
        <Autopilot />
        <SessionSync />
        <NuageSync />
        <Secours>
          <ClientGate>
            <PorteBrique>{children}</PorteBrique>
          </ClientGate>
        </Secours>
        <ToastHost haut />
      </div>
    </LimiteCoque>
  );
}
