"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useFeuille } from "@/components/bs/feuille";
import { Ic } from "@/components/carnet/ui";

/**
 * La feuille du bas de l'app, en un seul endroit : posée sous body (le piège
 * du flou sur iPhone), elle prend le focus à l'ouverture (`premier`, sinon le
 * premier bouton), le garde tant qu'elle est ouverte, se ferme à Échap ou au
 * retour, et rend le focus à ce qui l'a ouverte (useFeuille).
 */
export function FeuilleBas({ titre, onClose, premier, children }: { titre: string; onClose: () => void; premier?: string; children: ReactNode }) {
  const ref = useFeuille(onClose, { verrou: true, premier });
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="carnet carnet-portal">
      <div className="sheet-wrap open">
        <div className="scrim" onClick={onClose} />
        <div className="sheet" role="dialog" aria-modal="true" aria-label={titre} ref={ref}>
          <div className="grab" />
          <div className="shd">
            <b>{titre}</b>
            <button type="button" className="x" onClick={onClose} aria-label="Fermer">
              <Ic n="x" className="" />
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
