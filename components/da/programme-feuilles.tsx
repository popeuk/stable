"use client";

/**
 * Les feuilles du programme « ton objectif » : un frais, une pension, une
 * prestation. Elles écrivent aux mêmes endroits que le reste de l'app
 * (setMonthlyCharge, addHorse, addPrestation), jamais dans une copie.
 */
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FeuilleBas } from "@/components/bs/feuille-bas";
import { Ic, Stepper, eur, eurc } from "@/components/carnet/ui";
import { ChoixConnu, ChoixFois, SoitParMois, uniteConnu } from "@/components/bs/montant-connu";
import { estFraisCat, FRAIS_LABEL, posteTape } from "@/components/bs/parcours";
import { nomAffiche } from "@/lib/domain/noms-categories";
import { parMois, saisiDe, type Connu } from "@/lib/domain/montant-saisi";
import { PENSIONS_IDEES, PRESTATIONS_IDEES, chevauxDeFormule, dejaLa, idFormule, sansNom, type Ligne } from "@/lib/domain/programme";
import { PROGRAMME_NEUF } from "@/lib/domain/programme-etat";
import { proposee } from "@/lib/domain/plus";
import { norm } from "@/lib/domain/interpret";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { localToday } from "@/lib/utils/local-date";
import { lireMontant, montantEnTexte, montantOuZero, saisieMontant } from "@/lib/utils/montant";
import type { Period } from "@/lib/domain/types";
import "@/app/carnet/plan-du-mois.css";

export type Rentree = { t: "pension"; nom: string; ligne?: Ligne } | { t: "prestation"; nom: string; id?: string; prix?: number; n?: number };
type De<T extends Rentree["t"]> = Extract<Rentree, { t: T }>;

/** Entrée dans un champ : on garde, sans rouvrir la feuille (la même touche irait au bouton qui reprend le focus). */
const entree = (f: () => void) => (e: React.KeyboardEvent) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  f();
};
const programme = () => useSettingsStore.getState().programme ?? PROGRAMME_NEUF;

function Actions({ ok, label, onOk, onRetirer }: { ok: boolean; label: string; onOk: () => void; onRetirer?: () => void }) {
  return (
    <>
      <button type="button" className="btn pg-btn" disabled={!ok} onClick={onOk}>
        {label}
      </button>
      {onRetirer && (
        <button type="button" className="pg-lien" onClick={onRetirer}>
          Retirer
        </button>
      )}
    </>
  );
}

function Euros({ label, value, onChange, unite = "€", onEntree, id }: { label: ReactNode; value: string; onChange: (v: string) => void; unite?: string; onEntree?: () => void; id?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="input">
        <input id={id} inputMode="decimal" autoComplete="off" placeholder="0" value={value} onChange={(e) => onChange(saisieMontant(e.target.value))} onKeyDown={onEntree && entree(onEntree)} />
        <span className="u">{unite}</span>
      </span>
    </label>
  );
}

/* ---- Un frais ---- */

function ChampFrais({ init, libelle, onGarder, onRetirer }: { init: { mode: Connu; montant: number; fois: number }; libelle?: ReactNode; onGarder: (parMois: number, saisi: ReturnType<typeof saisiDe>) => void; onRetirer?: () => void }) {
  const [connu, setConnu] = useState<Connu>(init.mode);
  const [fois, setFois] = useState(init.fois);
  const [txt, setTxt] = useState(() => montantEnTexte(init.montant));
  const v = montantOuZero(txt);
  const ok = v > 0;
  const garder = () => ok && onGarder(parMois(connu, v, fois), saisiDe(connu, v, fois));
  return (
    <>
      {libelle}
      <Euros id="pg-montant" label="Combien" unite={uniteConnu(connu)} value={txt} onChange={setTxt} onEntree={garder} />
      <ChoixConnu value={connu} onChange={setConnu} />
      {connu === "fois" && <ChoixFois fois={fois} onChange={setFois} />}
      <SoitParMois mode={connu} montant={v} fois={fois} />
      <Actions ok={ok} label="Garder" onOk={garder} onRetirer={onRetirer} />
    </>
  );
}

export function FeuilleFrais({ catId, period, onClose }: { catId: string; period: Period; onClose: () => void }) {
  const cat = useDataStore((s) => s.expenseCategories.find((c) => c.id === catId));
  const [init] = useState(() => posteTape(useDataStore.getState(), catId, period));
  if (!cat) return null;
  const total = estFraisCat(cat.name);
  const poser = (m: number, saisi?: ReturnType<typeof saisiDe>) => {
    useDataStore.getState().setMonthlyCharge(cat.id, total ? FRAIS_LABEL : cat.name, m, period, saisi);
    onClose();
  };
  return (
    <FeuilleBas titre={total ? "Frais, en un total" : nomAffiche(cat.name)} onClose={onClose} premier="#pg-montant">
      <div className="pad sc-form pg-form">
        {total && <p className="cl-hint">Ce total s’ajoute aux lignes que tu remplis. Garde l’un ou l’autre.</p>}
        <ChampFrais init={init} onGarder={poser} onRetirer={init.montant > 0 ? () => poser(0) : undefined} />
      </div>
    </FeuilleBas>
  );
}

export function FeuilleAutreFrais({ period, onClose }: { period: Period; onClose: () => void }) {
  const [nom, setNom] = useState("");
  const garder = (m: number, saisi: ReturnType<typeof saisiDe>) => {
    const n = nom.trim() || "Autre frais";
    const trouver = () => useDataStore.getState().expenseCategories.find((c) => !c.isDirect && norm(c.name) === norm(n));
    if (!trouver()) useDataStore.getState().addExpenseCategory(n, false);
    const cat = trouver();
    if (cat) useDataStore.getState().setMonthlyCharge(cat.id, cat.name, m, period, saisi);
    onClose();
  };
  return (
    <FeuilleBas titre="Un autre frais" onClose={onClose} premier="#pg-nom">
      <div className="pad sc-form pg-form">
        <ChampFrais
          init={{ mode: "mois", montant: 0, fois: 2 }}
          libelle={
            <label className="field">
              <span>Son nom</span>
              <input id="pg-nom" className="input" value={nom} autoComplete="off" placeholder="ex. Comptable" onChange={(e) => setNom(e.target.value)} />
            </label>
          }
          onGarder={garder}
        />
      </div>
    </FeuilleBas>
  );
}

/* ---- Une pension : des chevaux, à un prix ---- */

export function FeuillePension({ r, neuf, onClose }: { r: De<"pension">; neuf?: boolean; onClose: () => void }) {
  const horses = useDataStore((s) => s.horses);
  const pensions = useDataStore((s) => s.pensions);
  const siens = chevauxDeFormule({ horses, pensions }, r.nom);
  const n0 = siens.length;
  // Des pensions saisies à part (deux payeurs, une demi-pension) : elles se changent sur la fiche du cheval.
  const aPart = (r.ligne?.n ?? 0) > n0;
  // On ne descend pas sous les chevaux qui ont un nom ou un propriétaire : eux partent depuis leur fiche.
  const libres = siens.filter((h) => sansNom(h) && !h.ownerName);
  const prix0 = r.ligne?.prix ?? 0;
  const [prix, setPrix] = useState(() => montantEnTexte(prix0));
  const [n, setN] = useState(neuf ? 1 : n0 || 1);
  const p = lireMontant(prix) ?? 0;
  const ok = p > 0;

  const garder = () => {
    if (!ok) return;
    const st = useDataStore.getState();
    if (neuf) {
      const pg = programme();
      const id = idFormule(r.nom);
      useSettingsStore.getState().setProgramme({ plan: { ...pg.plan, [id]: n }, planPrix: { ...pg.planPrix, [id]: p } });
      return onClose();
    }
    const today = localToday();
    const mois = today.slice(0, 7);
    if (p !== prix0) for (const h of siens) if (h.pension === prix0) st.setPension(h.id, p, mois);
    if (n > n0) {
      const deja = st.horses.reduce((m, h) => Math.max(m, Number(/^Cheval (\d+)$/.exec(h.name.trim())?.[1] ?? 0)), 0);
      for (let i = 1; i <= n - n0; i++) st.addHorse({ name: `Cheval ${deja + i}`, pension: p, pensionType: r.nom, entryDate: `${mois}-01` });
    }
    for (const h of libres.slice(Math.max(0, libres.length - (n0 - n)))) if (n < n0) st.deleteHorse(h.id);
    useDataStore.getState().runAutopilot(today);
    onClose();
  };

  if (aPart)
    return (
      <FeuilleBas titre={r.nom} onClose={onClose}>
        <div className="pad sc-form pg-form">
          <p className="cl-hint">
            {r.ligne!.n} en cours, {eur(r.ligne!.montant)} par mois. Ces pensions se changent sur la fiche de chaque cheval.
          </p>
          <Link href="/chevaux?vue=chevaux" className="btn pg-btn">
            Voir les chevaux
          </Link>
        </div>
      </FeuilleBas>
    );
  const min = neuf ? 1 : n0 - libres.length;
  const varies = !neuf && siens.some((h) => h.pension !== prix0);
  return (
    <FeuilleBas titre={r.nom} onClose={onClose} premier="#pg-prix">
      <div className="pad sc-form pg-form">
        <Euros id="pg-prix" label={varies ? "Prix le plus courant, par mois" : "Prix par mois"} value={prix} onChange={setPrix} onEntree={garder} />
        {varies && <p className="cl-hint">Les chevaux à un autre prix ne changent pas.</p>}
        <div className="field">
          <span>{neuf ? "Combien tu en vises en plus" : "Combien de chevaux"}</span>
          <Stepper value={n} onChange={setN} min={min} max={60} />
        </div>
        {!neuf && n0 > 0 && n === min && min > 0 && <p className="cl-hint">Un cheval déjà nommé se retire depuis sa fiche.</p>}
        <p className="pm-direct" aria-live="polite">
          <b>{ok ? `${n} × ${eurc(p)} = ${eur(n * p)}` : "Mets le prix d’une pension"}</b>
          {ok && "par mois"}
        </p>
        <Actions ok={ok} label={neuf ? "Ajouter" : "Garder"} onOk={garder} />
      </div>
    </FeuilleBas>
  );
}

/* ---- Une prestation : un prix, combien dans un mois normal ---- */

export function FeuillePrestation({ r, neuf, onClose }: { r: De<"prestation">; neuf?: boolean; onClose: () => void }) {
  const [nom, setNom] = useState(r.nom);
  const [prix, setPrix] = useState(() => montantEnTexte(r.prix ?? 0));
  const [qte, setQte] = useState(() => montantEnTexte(r.n ?? 0));
  const p = lireMontant(prix) ?? 0;
  const q = Math.round(lireMontant(qte) ?? 0);
  const ok = !!nom.trim() && p > 0 && q > 0;
  const forfaits = useDataStore((s) => (s.abonnements ?? []).some((a) => a.prestationId === r.id));

  const garder = () => {
    if (!ok) return;
    const st = useDataStore.getState();
    const deja = r.id ? (st.prestations ?? []).find((x) => x.id === r.id) : (st.prestations ?? []).find((x) => norm(x.label) === norm(nom));
    let id = deja?.id;
    if (deja) st.updatePrestation(deja.id, { active: true, choisie: true, ...(p !== deja.price ? { price: p } : {}) });
    else id = st.addPrestation({ label: nom.trim(), price: p, choisie: true, ...(norm(nom) === norm("Cours collectif") ? { hasFormat: true } : {}), ...(norm(nom) === norm("Stage") ? { duree: "jours" as const } : {}) });
    const pg = programme();
    useSettingsStore.getState().setProgramme(neuf ? { plan: { ...pg.plan, [id!]: q } } : { habituel: { ...pg.habituel, [id!]: q } });
    onClose();
  };
  const retirer = () => {
    const habituel = { ...programme().habituel };
    delete habituel[r.id!];
    useSettingsStore.getState().setProgramme({ habituel });
    onClose();
  };
  return (
    <FeuilleBas titre={r.nom || "Autre chose"} onClose={onClose} premier={r.nom ? "#pg-prix" : "#pg-nom"}>
      <div className="pad sc-form pg-form">
        {!r.nom && (
          <label className="field">
            <span>Son nom</span>
            <input id="pg-nom" className="input" value={nom} autoComplete="off" placeholder="ex. Location de la carrière" onChange={(e) => setNom(e.target.value)} />
          </label>
        )}
        <Euros id="pg-prix" label={norm(r.nom) === norm("Stage") ? "Prix du stage, par cavalier" : "Prix, par cavalier ou par séance"} value={prix} onChange={setPrix} />
        <label className="field">
          <span>{neuf ? "Combien tu en vises par mois" : "Combien dans un mois normal"}</span>
          <span className="input">
            <input inputMode="numeric" autoComplete="off" placeholder="0" value={qte} onChange={(e) => setQte(e.target.value.replace(/\D/g, "").slice(0, 4))} onKeyDown={entree(garder)} />
          </span>
        </label>
        {forfaits && <p className="cl-hint">Sans compter les cavaliers au forfait : ils sont déjà comptés à part.</p>}
        <p className="pm-direct" aria-live="polite">
          <b>{p > 0 && q > 0 ? `${q} × ${eurc(p)} = ${eur(q * p)}` : "Mets un prix et un nombre"}</b>
          {p > 0 && q > 0 && "par mois"}
        </p>
        <Actions ok={ok} label={neuf ? "Ajouter" : "Garder"} onOk={garder} onRetirer={!neuf && r.id && r.n ? retirer : undefined} />
      </div>
    </FeuilleBas>
  );
}

/** « Quelque chose de nouveau » : ce qui n'est pas encore dans ses lignes. */
export function FeuilleNouveau({ lignes, onChoix, onClose }: { lignes: Ligne[]; onChoix: (r: Rentree) => void; onClose: () => void }) {
  const data = useDataStore();
  const noms = lignes.map((l) => l.nom);
  const prests = (data.prestations ?? []).filter((p) => p.active && proposee(p, data) && !lignes.some((l) => l.id === p.id));
  const choix: [string, Rentree][] = [
    ...PENSIONS_IDEES.filter((n) => !noms.includes(n)).map((n): [string, Rentree] => [n, { t: "pension", nom: n }]),
    ...prests.map((p): [string, Rentree] => [p.label, { t: "prestation", nom: p.label, id: p.id, prix: p.price }]),
    ...PRESTATIONS_IDEES.filter((n) => !dejaLa([...noms, ...prests.map((p) => p.label)], n)).map((n): [string, Rentree] => [n, { t: "prestation", nom: n }]),
    ["Autre chose", { t: "prestation", nom: "" }],
  ];
  return (
    <FeuilleBas titre="Quelque chose de nouveau" onClose={onClose}>
      <div className="pad sc-form pg-form">
        <div className="pg-tuiles">
          {choix.map(([n, r]) => (
            <button key={n} type="button" className="pg-tuile" onClick={() => onChoix(r)}>
              <span>{n}</span>
              <Ic n="plus" className="" />
            </button>
          ))}
        </div>
      </div>
    </FeuilleBas>
  );
}
