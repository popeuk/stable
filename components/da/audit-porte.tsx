"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Ic } from "@/components/carnet/ui";
import { scene } from "@/components/bs/presence";
import { AuditEnLigneCarte, Gestes } from "@/components/da/grille-audit";
import { useParcours } from "@/components/da/audit-parcours";
import { useAuditEnLigne } from "@/lib/account/audit-en-ligne";
import { cle } from "@/lib/audit/parcours";
import type { Ligne } from "@/lib/audit/grille";
import { useDataStore } from "@/stores/data-store";
import "@/app/carnet/audit-parcours.css";

/**
 * La porte du parcours de l'audit, dans Visibilité et Offre (1er décembre 2026).
 * Sans audit fini : la carte qui le lance (ou rien, sans service). Le détail des
 * 30 critères est rangé dessous ; sans service d'audit, il reste à plat comme avant.
 */
export function AuditPorte({ lignes, children }: { lignes: Ligne[]; children: ReactNode }) {
  const { etat, p } = useParcours();
  const lancer = useAuditEnLigne((s) => s.lancer);
  const message = useAuditEnLigne((s) => s.message);
  const reponses = useDataStore((s) => s.reponsesAudit);
  const [maintenant] = useState(() => Date.now());
  if (!p)
    return (
      <>
        <AuditEnLigneCarte />
        <Gestes lignes={lignes} />
        {etat === "off" ? children : <Detail>{children}</Detail>}
      </>
    );
  const vue = !!reponses?.[cle.visite(p.audit.id)] || !p.arrets.length;
  const ancien = p.audit.termine ? maintenant - new Date(p.audit.termine).getTime() > 20 * 3600 * 1000 : false;
  return (
    <>
      <section className="apa-porte" aria-label="Ton audit">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={scene("trouve")} alt="" width={1000} height={671} />
        <div>
          <h2>{vue ? p.dit.titre : "Un cavalier vient de te chercher"}</h2>
          <p>{vue ? p.dit.sous : "Suis sa visite, arrêt par arrêt : ce qu’il voit, où il avance, où il hésite. Deux minutes."}</p>
          {vue && p.trois.length > 0 && (
            <ol>
              {p.trois.map((l) => <li key={l.k} className={reponses?.[cle.levier(p.audit.id, l.k)] ? "fait" : undefined}>{l.titre}</li>)}
            </ol>
          )}
          <Link href={vue ? "/ton-audit?pas=leviers" : "/ton-audit?pas=visite"} className="btn full">{vue ? "Voir mes leviers" : "Suivre sa visite"}</Link>
          {ancien && <button type="button" className="pg-lien" onClick={() => void lancer()}>Relancer l’audit</button>}
          {message && <p className="au-enligne-err">{message}</p>}
        </div>
      </section>
      <Detail>{children}</Detail>
    </>
  );
}

function Detail({ children }: { children: ReactNode }) {
  return (
    <details className="apa-detail">
      <summary>Tout le détail, critère par critère<Ic n="chev" className="" /></summary>
      {children}
    </details>
  );
}
