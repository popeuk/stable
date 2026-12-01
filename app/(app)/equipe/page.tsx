"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ClientGate } from "@/components/ui/client-gate";
import { Screen, esc, eur } from "@/components/bs/ui";
import { LABELS } from "@/components/bs/task-form";
import { PlanningTete } from "@/components/bs/planning-tete";
import { useDesk } from "@/components/bs/desk-hook";
import { useGlisserDoigt } from "@/components/bs/use-glisser-doigt";
import { Check, Empty, Ic, Seg, ini, sg } from "@/components/carnet/ui";
import { useDataStore } from "@/stores/data-store";
import { usePrenom } from "@/lib/account/prenom";
import { nomsPourQui, pourPar } from "@/lib/utils/signature";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import { localToday } from "@/lib/utils/local-date";
import type { TeamTask } from "@/lib/domain/types";
import { montantEnTexte, montantOuZero } from "@/lib/utils/montant";
import { useFeuille } from "@/components/bs/feuille";
import { heure } from "@/lib/utils/heure";
import { nbAValider } from "@/lib/domain/compte-auto";
import { lireEcheance, poserEcheance, suiteEcheance, type Echeance } from "@/lib/domain/echeance";
import { addDays } from "@/lib/domain/care";
import { jourLabel } from "@/components/bs/seance-form";

/**
 * Le tableau de l'équipe : des colonnes (À faire, En cours, Fait), des
 * cartes qu'on déplace d'un geste. Une carte avec un coût devient une
 * facture commune quand elle passe en « Fait ». Style : app/carnet/journee.css.
 */
export default function Page() {
  return (
    <ClientGate>
      <Equipe />
    </ClientGate>
  );
}

function dueLabel(due: string | undefined, today: string) {
  if (!due) return "";
  const d = due.slice(0, 10);
  const t = due.length > 10 ? `, ${heure(due.slice(11, 16))}` : "";
  if (d === today) return `aujourd’hui${t}`;
  return new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + t;
}

/** La bulle de commentaire (absente du jeu d'icônes). */
function Bulle() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 5h14v10H10l-4 4v-4H5z" />
    </svg>
  );
}

function Equipe() {
  const data = useDataStore();
  // Mon équipe : les gens qui travaillent à l'écurie (les pros sont à part).
  const nEquipe = (data.team ?? []).filter((m) => m.role !== "prestataire").length;
  const prenom = usePrenom();
  const openNoter = useUiStore((s) => s.openNoter);
  const say = useUiStore((s) => s.say);
  const [vue, setVue] = useState<"tableau" | "liste">(() => {
    try {
      return (localStorage.getItem("bs:equipe-vue") as "tableau" | "liste") || "tableau";
    } catch {
      return "tableau";
    }
  });
  const [mine, setMine] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [quick, setQuick] = useState<Record<string, string>>({});
  const desk = useDesk();
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  // Ordinateur : glisser une carte d'une colonne à l'autre.
  function drop(listId: string) {
    const id = drag;
    setDrag(null);
    setOver(null);
    if (id) deplacer(id, listId);
  }
  // Souris et doigt : passer une tâche dans une autre colonne, avec « Annuler ».
  function deplacer(id: string, listId: string) {
    const t = (useDataStore.getState().tasks ?? []).find((x) => x.id === id);
    if (!t || t.listId === listId) return;
    const st = useDataStore.getState();
    const snap = { tasks: st.tasks, sharedExpenses: st.sharedExpenses };
    st.moveTask(t.id, listId);
    const l = lists.find((x) => x.id === listId);
    say(
      l?.isDone && t.cost ? `C’est fait. <strong>${eur(t.cost)}</strong> ajoutés aux frais de l’écurie, partagés entre les chevaux.` : `Tâche passée dans « <strong>${esc(l?.title ?? "")}</strong> ».`,
      () => useDataStore.setState(snap),
    );
  }
  // Au doigt (téléphone, iPad en paysage) : appui long sur une carte, puis la glisser.
  // Le hook ne réagit qu'aux doigts : il reste actif même sur grand écran.
  const plateau = useRef<HTMLDivElement>(null);
  const doigt = useGlisserDoigt({ actif: vue === "tableau", plateau, onLacher: deplacer });
  const today = localToday();
  const lists = data.taskLists ?? [];
  const tasks = useMemo(
    () => (data.tasks ?? []).filter((t) => !mine || t.forWho.includes(prenom)).sort((a, b) => a.sort - b.sort),
    [data.tasks, mine, prenom],
  );

  function pick(v: "tableau" | "liste") {
    setVue(v);
    try {
      localStorage.setItem("bs:equipe-vue", v);
    } catch {}
  }
  function addQuick(listId: string) {
    const title = (quick[listId] ?? "").trim();
    if (!title) return;
    useDataStore.getState().addTask({ title, listId, labels: [], forWho: [], createdBy: prenom || undefined });
    setQuick({ ...quick, [listId]: "" });
    say(`Tâche ajoutée : <strong>${esc(title)}</strong>.`);
  }

  const ouvertes = (data.tasks ?? []).filter((t) => !lists.find((l) => l.id === t.listId)?.isDone).length;
  const nAV = nbAValider(data, today, `${String(new Date().getHours()).padStart(2, "0")}:${String(new Date().getMinutes()).padStart(2, "0")}`);
  const isDone = (t: TeamTask) => !!lists.find((l) => l.id === t.listId)?.isDone;
  // Un rendez-vous passé n'est pas « en retard » : il a eu lieu.
  const isLate = (t: TeamTask) => t.kind !== "rdv" && !!t.due && t.due.slice(0, 10) < today && !isDone(t);

  // Le dedans d'une carte, partagé par la carte et sa copie qui suit le doigt.
  const contenu = (t: TeamTask) => {
    const late = isLate(t);
    const done = t.checklist.filter((c) => c.done).length;
    return (
      <>
          {t.labels.length > 0 && (
            <span className="jr-tags">
              {t.labels.map((l) => (
                <span key={l} className="jr-tag">
                  {l}
                </span>
              ))}
            </span>
          )}
          <b>{t.title}</b>
          {pourPar(t) && <small className="jr-par">{pourPar(t)}</small>}
          <span className="jr-meta">
            {t.due && (
              <span className={late ? "jr-late" : ""}>
                <Ic n="clock" className="" />
                {dueLabel(t.due, today)}
                {late ? ", en retard" : ""}
              </span>
            )}
            {t.checklist.length > 0 && (
              <span>
                <Ic n="list" className="" />
                {done}/{t.checklist.length}
              </span>
            )}
            {t.comments.length > 0 && (
              <span>
                <Bulle />
                {t.comments.length}
              </span>
            )}
            {t.cost ? <span className={isDone(t) ? "out" : ""}>{sg(-t.cost)}</span> : null}
            <span className="jr-ws">
              {t.forWho.map((w) => (
                <span key={w} className="jr-who" title={w}>
                  {ini(w)}
                </span>
              ))}
            </span>
          </span>
      </>
    );
  };

  // La copie qui suit le doigt, hors du tableau pour ne pas l'agrandir.
  const prise = doigt.vue ? tasks.find((t) => t.id === doigt.vue!.id) : undefined;

  const card = (t: TeamTask) => {
    return (
      <button
        key={t.id}
        type="button"
        className={`jr-t${isDone(t) ? " jr-done" : ""}${drag === t.id || doigt.vue?.id === t.id ? " drag" : ""}`}
        onClick={() => {
          if (doigt.clicAvale()) return;
          setOpen(t.id);
        }}
        {...doigt.surCarte(t.id)}
        draggable={desk && vue === "tableau"}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", t.id);
          setDrag(t.id);
        }}
        onDragEnd={() => {
          setDrag(null);
          setOver(null);
        }}
      >
        {contenu(t)}
      </button>
    );
  };

  const line = (t: TeamTask) => {
    const late = isLate(t);
    const done = t.checklist.filter((c) => c.done).length;
    const bits = [...t.labels, t.checklist.length ? `${done}/${t.checklist.length}` : ""].filter(Boolean);
    return (
      <button key={t.id} type="button" className="li jr-li" onClick={() => setOpen(t.id)}>
        <span className="ini">{t.forWho[0] ? ini(t.forWho[0]) : "·"}</span>
        <span>
          <b>{t.title}</b>
          {pourPar(t) && <small className="jr-par">{pourPar(t)}</small>}
          <small>
            {bits.join(" · ")}
            {t.due && (
              <>
                {bits.length ? " · " : ""}
                {late ? <b className="jr-late">{dueLabel(t.due, today)}, en retard</b> : dueLabel(t.due, today)}
              </>
            )}
          </small>
        </span>
        {t.cost ? <span className={`pill${isDone(t) ? " out" : ""}`}>{sg(-t.cost)}</span> : <Ic n="chev" className="cn-ic sm chev" />}
      </button>
    );
  };

  return (
    <Screen wide={desk}>
      <PlanningTete vue="taches" aValider={nAV} taches={ouvertes} />
      <div className="jr-equipe">
        <div className="over rise" style={{ animationDelay: ".02s" }}>
          <span>{nEquipe ? `Toi et ${nEquipe} personne${nEquipe > 1 ? "s" : ""} dans l’équipe` : "Toi et ton équipe"}</span>
          <button type="button" className="lnk" style={{ fontSize: 12.5, textDecoration: "none" }} onClick={() => openNoter({ mode: "tache" })}>
            Ajouter une tâche
          </button>
        </div>
        <div className="jr-ttl rise" style={{ animationDelay: ".05s" }}>
          <h2>Tâches de l’équipe</h2>
        </div>
        <div className="jr-ctl rise" style={{ animationDelay: ".08s" }}>
          <Seg
            value={vue}
            onChange={pick}
            label="Tableau ou liste"
            options={[
              ["tableau", "Tableau"],
              ["liste", "Liste"],
            ]}
          />
          <div className="chips">
            <button type="button" className={`chip${mine ? " on" : ""}`} aria-pressed={mine} onClick={() => setMine(!mine)}>
              Pour moi
            </button>
          </div>
        </div>

        <div className="rise" style={{ animationDelay: ".14s" }}>
          {vue === "tableau" ? (
            <div className={`jr-board${doigt.vue ? " glisse" : ""}`} ref={plateau}>
              {lists.map((l) => {
                const ts = tasks.filter((t) => t.listId === l.id);
                return (
                  <section
                    key={l.id}
                    className={`jr-col${over === l.id || doigt.vue?.col === l.id ? " over" : ""}`}
                    aria-label={l.title}
                    data-col={l.id}
                    onDragOver={(e) => {
                      if (!drag) return;
                      e.preventDefault();
                      if (over !== l.id) setOver(l.id);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      drop(l.id);
                    }}
                  >
                    <h3>
                      {l.title} <span>{ts.length}</span>
                    </h3>
                    {ts.map(card)}
                    {!l.isDone && (
                      <div className="jr-quick">
                        <input
                          className="input"
                          placeholder="Ajouter une tâche"
                          value={quick[l.id] ?? ""}
                          onChange={(e) => setQuick({ ...quick, [l.id]: e.target.value })}
                          onKeyDown={(e) => e.key === "Enter" && addQuick(l.id)}
                          aria-label={`Ajouter une tâche dans ${l.title}`}
                        />
                        <button type="button" onClick={() => addQuick(l.id)} aria-label={`Ajouter la tâche dans ${l.title}`}>
                          <Ic n="plus" />
                        </button>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="pad">
              {lists.map((l) => {
                const ts = tasks.filter((t) => t.listId === l.id);
                if (!ts.length) return null;
                return (
                  <div key={l.id}>
                    <p className="k jr-k">
                      {l.title} · {ts.length}
                    </p>
                    {ts.map(line)}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {tasks.length === 0 && (
          <Empty ill="equipe">{mine ? "Aucune tâche pour toi pour l’instant." : "Aucune tâche pour l’instant. Touche « Ajouter une tâche » en haut pour écrire la première."}</Empty>
        )}
        <div className="pad rise" style={{ animationDelay: ".22s" }}>
          <p className="note jr-small">
            {vue !== "tableau" ? "" : desk ? "Glisse une tâche d’une colonne à l’autre (au doigt : appui long). " : "Garde le doigt sur une tâche pour la déplacer d’une colonne à l’autre. "}Quand une tâche qui a un coût passe en « {lists.find((l) => l.isDone)?.title ?? "Fait"} », le montant est ajouté aux frais de l’écurie et partagé entre les chevaux. Les tâches avec une date apparaissent aussi dans le planning.
          </p>
        </div>
        <div className="end" />
      </div>
      {open && <TaskSheet id={open} onClose={() => setOpen(null)} />}
      {doigt.vue &&
        prise &&
        createPortal(
          <div className="carnet carnet-portal">
            <div
              className={`jr-t doigt${isDone(prise) ? " jr-done" : ""}`}
              aria-hidden="true"
              style={{ position: "fixed", left: doigt.vue.left, top: doigt.vue.top, width: doigt.vue.width }}
            >
              {contenu(prise)}
            </div>
          </div>,
          document.body,
        )}
    </Screen>
  );
}

function TaskSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const data = useDataStore();
  const prenom = usePrenom();
  const gerant = useSettingsStore((s) => s.gerant);
  const say = useUiStore((s) => s.say);
  const t = (data.tasks ?? []).find((x) => x.id === id);
  const [item, setItem] = useState("");
  const [comment, setComment] = useState("");
  const [autreJour, setAutreJour] = useState(false);
  const champJour = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!autreJour) return;
    try {
      champJour.current?.showPicker?.();
    } catch {
      /* le navigateur refuse : le champ reste là, on peut le toucher */
    }
  }, [autreJour]);
  const ref = useFeuille(onClose, { verrou: true });
  if (!t) return null;
  const st = useDataStore.getState;
  const lists = data.taskLists ?? [];
  const members = nomsPourQui(prenom, gerant, (data.team ?? []).filter((m) => m.role === "employe").map((m) => m.name), t.forWho);
  const upd = (p: Partial<TeamTask>) => st().updateTask(t.id, p);
  const snap = () => {
    const s = st();
    const v = { tasks: s.tasks, sharedExpenses: s.sharedExpenses };
    return () => useDataStore.setState(v);
  };
  const today = localToday();
  const ech = lireEcheance(t);
  const poser = (e: Echeance) => {
    const undo = snap();
    const p = poserEcheance(t, e);
    upd(p);
    say(e.date ? `Échéance : ${esc(jourLabel(e.date, today))}${e.start ? `, à ${esc(heure(e.start))}` : ""}${suiteEcheance(t, e, p)}` : t.kind === "rdv" ? "Plus de date : le rendez-vous devient une tâche." : "Plus de date pour cette tâche.", undo);
  };
  const demain = addDays(today, 1);
  const surMesure = !!ech.date && ech.date !== today && ech.date !== demain;
  const addItem = () => {
    if (!item.trim()) return;
    upd({ checklist: [...t.checklist, { id: crypto.randomUUID(), text: item.trim(), done: false }] });
    setItem("");
  };
  const addComment = () => {
    if (!comment.trim()) return;
    upd({ comments: [...t.comments, { by: prenom || "Équipe", at: new Date().toISOString(), text: comment.trim() }] });
    setComment("");
  };

  return createPortal(
    <div className="carnet carnet-portal">
      <div className="sheet-wrap open">
        <div className="scrim" onClick={onClose} />
        <div className="sheet" role="dialog" aria-modal="true" aria-label={t.title} ref={ref}>
          <div className="grab" />
          <div className="shd">
            <span className="jr-over">{t.createdBy ? `Créée par ${t.createdBy}` : "Tâche d’équipe"}</span>
            <button type="button" className="x" onClick={onClose} aria-label="Fermer">
              <Ic n="x" className="" />
            </button>
          </div>
          <div className="pad">
            <input className="jr-sh" defaultValue={t.title} onChange={(e) => e.target.value.trim() && upd({ title: e.target.value.trim() })} aria-label="Titre" />
            <p className="k jr-k">Où en est-elle ?</p>
            <Seg
              value={t.listId}
              label="Où en est-elle ?"
              onChange={(lid) => {
                if (t.listId === lid) return;
                const l = lists.find((x) => x.id === lid);
                const undo = snap();
                st().moveTask(t.id, lid);
                say(l?.isDone && t.cost ? `C’est fait. <strong>${eur(t.cost)}</strong> ajoutés aux frais de l’écurie, partagés entre les chevaux.` : `Tâche passée dans « <strong>${esc(l?.title ?? "")}</strong> ».`, undo);
              }}
              options={lists.map((l) => [l.id, l.title] as [string, string])}
            />
            <p className="k jr-k">Pour qui ?</p>
            <div className="chips">
              {members.map((m) => (
                <button key={m} type="button" className={`chip${t.forWho.includes(m) ? " on" : ""}`} aria-pressed={t.forWho.includes(m)} onClick={() => upd({ forWho: t.forWho.includes(m) ? t.forWho.filter((x) => x !== m) : [...t.forWho, m] })}>
                  {m}
                </button>
              ))}
            </div>
            <p className="k jr-k">Quand ?</p>
            <div className="chips">
              <button type="button" className={`chip${!ech.date ? " on" : ""}`} aria-pressed={!ech.date} onClick={() => { setAutreJour(false); if (ech.date) poser({ date: null, start: null, end: null }); }}>
                Sans date
              </button>
              <button type="button" className={`chip${ech.date === today ? " on" : ""}`} aria-pressed={ech.date === today} onClick={() => { setAutreJour(false); poser({ ...ech, date: today }); }}>
                Aujourd’hui
              </button>
              <button type="button" className={`chip${ech.date === demain ? " on" : ""}`} aria-pressed={ech.date === demain} onClick={() => { setAutreJour(false); poser({ ...ech, date: demain }); }}>
                Demain
              </button>
              <button type="button" className={`chip${surMesure ? " on" : ""}`} aria-pressed={surMesure} onClick={() => setAutreJour(true)}>
                Autre jour
              </button>
            </div>
            {(surMesure || autreJour) && (
              <input ref={champJour} type="date" className="input" aria-label="Autre jour" value={ech.date ?? ""} onChange={(e) => {
                  if (!e.target.value) return;
                  setAutreJour(true);
                  poser({ ...ech, date: e.target.value });
                }} style={{ marginTop: 8 }} />
            )}
            {ech.date && (
              <>
                <p className="k jr-k">À quelle heure ?</p>
                <div className="chips">
                  <input type="time" className="input" aria-label="Heure" value={ech.start ?? ""} onChange={(e) => poser({ ...ech, start: e.target.value || null })} style={{ width: "auto" }} />
                  <button type="button" className={`chip${!ech.start ? " on" : ""}`} aria-pressed={!ech.start} onClick={() => ech.start && poser({ ...ech, start: null })}>
                    Sans heure
                  </button>
                </div>
              </>
            )}
            {t.kind === "rdv" && ech.start && (
              <>
                <p className="k jr-k">Jusqu’à</p>
                <input type="time" className="input" aria-label="Jusqu’à" value={ech.end ?? ""} onChange={(e) => poser({ ...ech, end: e.target.value || null })} style={{ width: "auto" }} />
              </>
            )}
            <p className="k jr-k">Étiquettes</p>
            <div className="chips">
              {LABELS.map((l) => (
                <button key={l} type="button" className={`chip${t.labels.includes(l) ? " on" : ""}`} aria-pressed={t.labels.includes(l)} onClick={() => upd({ labels: t.labels.includes(l) ? t.labels.filter((x) => x !== l) : [...t.labels, l] })}>
                  {l}
                </button>
              ))}
            </div>
            <p className="k jr-k">Étapes à cocher</p>
            {t.checklist.map((c) => (
              <div key={c.id} className="jr-step">
                <Check on={c.done} onClick={() => upd({ checklist: t.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) })} label={`Étape : ${c.text}`} />
                <span>{c.text}</span>
                <button type="button" className="x jr-xs" aria-label={`Retirer ${c.text}`} onClick={() => upd({ checklist: t.checklist.filter((x) => x.id !== c.id) })}>
                  <Ic n="x" className="" />
                </button>
              </div>
            ))}
            <div className="jr-quick" style={{ marginTop: 8 }}>
              <input className="input" placeholder="Ajouter une étape" value={item} onChange={(e) => setItem(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addItem()} aria-label="Ajouter une étape à cocher" />
              <button type="button" onClick={addItem} aria-label="Ajouter l’étape">
                <Ic n="plus" />
              </button>
            </div>
            <p className="k jr-k">Ça coûte combien ?</p>
            <label className="field">
              <span className="input">
                <input
                  inputMode="decimal"
                  defaultValue={montantEnTexte(t.cost)}
                  aria-label="Montant"
                  placeholder="0"
                  style={{ flex: 1, minWidth: 0, border: 0, background: "none", outline: "none", fontWeight: 600, padding: 0 }}
                  onChange={(e) => upd({ cost: montantOuZero(e.target.value) > 0 ? montantOuZero(e.target.value) : undefined })}
                  disabled={!!t.costExpenseId}
                />
                <span className="u">€</span>
              </span>
              {t.costExpenseId ? <em>Déjà compté dans les frais de l’écurie du mois.</em> : <em>Le coût passe dans les frais de l’écurie quand la tâche est faite.</em>}
            </label>
            <p className="k jr-k">Notes</p>
            <textarea className="input ta" rows={3} defaultValue={t.notes ?? ""} onChange={(e) => upd({ notes: e.target.value })} aria-label="Notes" />
            <p className="k jr-k">Commentaires</p>
            {t.comments.map((c, i) => (
              <div key={i} className="li">
                <span className="ini">{ini(c.by || "Équipe")}</span>
                <span>
                  <b>{c.by || "Équipe"}</b>
                  <small>{c.text}</small>
                </span>
                <span />
              </div>
            ))}
            <div className="jr-quick" style={{ marginTop: 8 }}>
              <input className="input" placeholder="Écrire un commentaire" value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addComment()} aria-label="Écrire un commentaire" />
              <button type="button" onClick={addComment} aria-label="Envoyer le commentaire">
                <Ic n="arrow" />
              </button>
            </div>
            <button
              type="button"
              className="btn line full"
              style={{ marginTop: 18 }}
              onClick={() => {
                const undo = snap();
                st().deleteTask(t.id);
                say(`Tâche supprimée : ${esc(t.title)}.`, undo);
                onClose();
              }}
            >
              <Ic n="trash" className="" />
              Supprimer la tâche
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
