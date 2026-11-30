"use client";

import { Fragment } from "react";
import { eur } from "@/components/carnet/ui";
import type { Question } from "@/components/bs/confirmer";
import { useDataStore } from "@/stores/data-store";
import { lireChevaux, planImport } from "@/lib/import/chevaux";
import { localToday } from "@/lib/utils/local-date";

/** Lit la liste, montre ce qui sera ajouté, puis complète l'écurie. Rend le message de fin, ou null si rien n'a été fait. */
export async function importerChevaux(texte: string, demander: (q: Question) => Promise<boolean>): Promise<string | null> {
  const { lignes, erreurs } = lireChevaux(texte);
  const plan = planImport(lignes, useDataStore.getState());
  const n = plan.nouveaux.length;
  const c = plan.completes.length;
  const dire = [
    ...plan.nouveaux.map((l) => `À ajouter : ${[l.nom, l.proprio, l.formule, l.pension ? `${eur(l.pension)} par mois` : ""].filter(Boolean).join(", ")}`),
    ...plan.completes.map((x) => `À compléter : ${[x.nom, x.patch.ownerName, x.patch.pensionType, x.patch.pension ? `${eur(x.patch.pension)} par mois` : ""].filter(Boolean).join(", ")}`),
    ...(plan.inchanges.length ? [`Déjà là, rien ne change : ${plan.inchanges.join(", ")}`] : []),
    ...erreurs.map((e) => `Laissé de côté. ${e}`),
  ];
  const liste = dire.map((t, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {t}
    </Fragment>
  ));
  if (!n && !c) {
    await demander({ titre: "Rien à ajouter", texte: liste, oui: "D’accord", non: null });
    return null;
  }
  const pensions = [...plan.nouveaux, ...plan.completes.map((x) => x.patch)].filter((x) => x.pension).length;
  const texteQ = (
    <>
      {liste}
      <br />
      <br />
      Rien n’est effacé.{pensions ? ` ${pensions} pension${pensions > 1 ? "s comptent" : " compte"} dès ce mois-ci.` : ""}
    </>
  );
  if (!(await demander({ titre: n ? `Ajouter ${n} chev${n > 1 ? "aux" : "al"} ?` : `Compléter ${c} chev${c > 1 ? "aux" : "al"} ?`, texte: texteQ, oui: "Oui, importer" }))) return null;
  // L'écurie a pu changer pendant la question (un autre appareil) : on refait le plan avant d'écrire.
  const st = useDataStore.getState();
  const final = planImport(lignes, st);
  for (const l of final.nouveaux) st.addHorse({ name: l.nom, ownerName: l.proprio, pensionType: l.formule, pension: l.pension, entryDate: l.arrivee ?? localToday() });
  for (const x of final.completes) st.updateHorse(x.id, x.patch);
  return [final.nouveaux.length ? `${final.nouveaux.length} chev${final.nouveaux.length > 1 ? "aux ajoutés" : "al ajouté"}` : "", final.completes.length ? `${final.completes.length} complété${final.completes.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ") + ".";
}
