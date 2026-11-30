"use client";

import { useState } from "react";
import { FeuilleBas } from "@/components/bs/feuille-bas";
import { Ic, Seg, Stepper, eur, eurc } from "@/components/carnet/ui";
import { useEncaisse, usePlanDuMois } from "@/components/da/plan-du-mois";
import { useDataStore } from "@/stores/data-store";
import { ajouterTache, ajouterVente, enMois } from "@/lib/domain/objectifs";

/**
 * La feuille « Nouvel objectif » du Suivi (reprise de NewObjectif, app du
 * Clos, components/ObjectifsLayer.tsx) : des ventes d'une prestation active
 * qui n'a pas encore d'objectif ce mois-là, ou une tâche importante du mois.
 * Écrit dans la liste `objectifs` (lib/domain/objectifs.ts).
 */
export function FeuilleObjectif({ mois, onClose }: { mois: string; onClose: () => void }) {
  const prestations = useDataStore((s) => s.prestations);
  const objectifs = useDataStore((s) => s.objectifs);
  const [kind, setKind] = useState<"vente" | "tache">("vente");
  const [pid, setPid] = useState("");
  const [n, setN] = useState(10);
  const [title, setTitle] = useState("");

  const pris = new Set((objectifs ?? []).filter((o) => o.mois === mois && o.kind === "vente").map((o) => o.prestationId));
  const libres = (prestations ?? []).filter((p) => p.active && !pris.has(p.id));
  const choisie = libres.find((p) => p.id === pid) ?? libres[0];
  const ok = kind === "vente" ? !!choisie : !!title.trim();

  // En direct : ce que ce sous-objectif apporte, et ce qu'il resterait à couvrir. L'argent déjà rentré de la prestation est dans « autres » tant qu'elle n'est pas visée : on ne le compte pas deux fois.
  const plan = usePlanDuMois(mois);
  const vise = choisie && Number.isFinite(choisie.price) ? n * choisie.price : 0;
  const encaisse = useEncaisse(mois, choisie?.id);
  const reste = plan.cible - (plan.total + Math.max(0, vise - encaisse));

  const ajouter = () => {
    if (!ok) return;
    useDataStore.setState((s) => ({ objectifs: kind === "vente" ? ajouterVente(s.objectifs ?? [], mois, choisie!.id, n) : ajouterTache(s.objectifs ?? [], mois, title) }));
    onClose();
  };

  return (
    <FeuilleBas titre="Nouvel objectif" onClose={onClose}>
      <div className="pad sc-form">
        <Seg<"vente" | "tache">
          label="Type d’objectif"
          value={kind}
          onChange={setKind}
          options={[
            ["vente", "Ventes"],
            ["tache", "Tâche importante"],
          ]}
        />
        {kind === "vente" ? (
          libres.length === 0 ? (
            <p className="cl-hint">Chaque prestation a déjà son objectif {enMois(mois)}.</p>
          ) : (
            <>
              <label className="field">
                <span>Prestation</span>
                <select className="input" value={choisie?.id ?? ""} onChange={(e) => setPid(e.target.value)}>
                  {libres.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                      {Number.isFinite(p.price) ? ` · ${eurc(p.price)}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="field">
                <span>Par mois</span>
                <Stepper value={n} onChange={setN} min={1} max={999} />
              </div>
              {vise > 0 && (
                <p className="pm-direct" aria-live="polite">
                  <b>
                    {n} × {eurc(choisie!.price)} = {eur(vise)}
                  </b>
                  {encaisse > 0 && `${eur(encaisse)} sont déjà rentrés ce mois-là. `}
                  {plan.cible > 0 && (reste > 0 ? `Il resterait ${eur(reste)} à couvrir sur tes ${eur(plan.cible)}.` : `Tes ${eur(plan.cible)} seraient couverts.`)}
                </p>
              )}
            </>
          )
        ) : (
          <label className="field">
            <span>La tâche</span>
            <input
              className="input"
              autoComplete="off"
              value={title}
              placeholder="ex. Répondre aux avis Google"
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                // La feuille se ferme et rend le focus au bouton « Nouvel objectif » : sans ceci, la même Entrée la rouvrirait.
                if (e.key !== "Enter") return;
                e.preventDefault();
                ajouter();
              }}
            />
          </label>
        )}
        <div className="cl-acts">
          <button type="button" className="btn line" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="btn" disabled={!ok} onClick={ajouter}>
            <Ic n="plus" className="" /> Ajouter l’objectif
          </button>
        </div>
      </div>
    </FeuilleBas>
  );
}
