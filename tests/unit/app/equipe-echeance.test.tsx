// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/equipe",
}));
vi.mock("@/components/ui/client-gate", () => ({ ClientGate: ({ children }: { children: unknown }) => children }));
vi.mock("@/lib/account/session", async (orig) => {
  const vrai = await orig<typeof import("@/lib/account/session")>();
  return { ...vrai, getSession: () => ({ kind: "compte", userId: 7, email: "v@exemple.test", prenom: "Vérane", token: "t", dataKey: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", at: "", espace: { id: 1, nom: "Écurie", gerant: "Samuel", dataKey: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" } }),
  };
});

import Page from "@/app/(app)/equipe/page";
import { useDataStore } from "@/stores/data-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import { localToday } from "@/lib/utils/local-date";
import { addDays } from "@/lib/domain/care";
import { dayItems } from "@/lib/domain/seances";
import type { TeamTask } from "@/lib/domain/types";

const LISTE = "l-afaire";
const tache = (p: Partial<TeamTask> = {}): TeamTask => ({ id: "t1", title: "Ferrer", listId: LISTE, labels: [], forWho: [], checklist: [], comments: [], sort: 1, ...p }) as TeamTask;
const net = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ").replace(/\s+/g, " ").trim();

let racine: Root;
let boite: HTMLDivElement;
const taches = () => useDataStore.getState().tasks ?? [];
const puce = (nom: string) => [...document.querySelectorAll<HTMLButtonElement>(".sheet button.chip")].find((b) => net(b.textContent) === nom)!;
const champ = (label: string) => document.querySelector<HTMLInputElement>(`.sheet input[aria-label="${label}"]`)!;
const saisir = (c: HTMLInputElement, v: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(c, v);
    c.dispatchEvent(new Event("input", { bubbles: true }));
    c.dispatchEvent(new Event("change", { bubbles: true }));
  });

async function ouvrir(t: TeamTask) {
  useSettingsStore.setState({ gerant: "Samuel" });
  useDataStore.setState({ taskLists: [{ id: LISTE, title: "À faire" }], tasks: [t], team: [] });
  await act(async () => racine.render(createElement(Page)));
  await act(async () => boite.querySelector<HTMLButtonElement>("button.jr-t")!.click());
}

describe("Équipe : changer l'échéance dans la fiche (I-046)", () => {
  beforeEach(() => {
    boite = document.createElement("div");
    document.body.appendChild(boite);
    racine = createRoot(boite);
  });
  afterEach(() => {
    act(() => racine.unmount());
    boite.remove();
    document.body.innerHTML = "";
  });

  it("Demain pose le lendemain, l'heure s'ajoute, Annuler revient, Sans date l'enlève", async () => {
    await ouvrir(tache());
    const demain = addDays(localToday(), 1);
    await act(async () => puce("Demain").click());
    expect(taches()[0].due).toBe(demain);
    expect(net(useUiStore.getState().toast?.html)).toContain("Échéance : demain");

    await saisir(champ("Heure"), "14:00");
    expect(taches()[0].due).toBe(`${demain}T14:00`);
    expect(net(useUiStore.getState().toast?.html)).toContain("Échéance : demain, à 14 h");

    await act(async () => useUiStore.getState().toast!.undo!());
    expect(taches()[0].due).toBe(demain);

    await act(async () => puce("Sans date").click());
    expect(taches()[0].due).toBeUndefined();
    expect(net(useUiStore.getState().toast?.html)).toContain("Plus de date pour cette tâche.");
  });

  it("la tâche datée apparaît au planning du jour", async () => {
    await ouvrir(tache());
    await act(async () => puce("Aujourd’hui").click());
    await saisir(champ("Heure"), "09:30");
    const items = dayItems(useDataStore.getState(), localToday(), localToday(), "08:00");
    expect(items.find((i) => i.key === "t1")?.start).toBe("09:30");
  });

  it("Autre jour ouvre un champ date prérempli", async () => {
    await ouvrir(tache({ due: "2026-12-24" }));
    expect(champ("Autre jour").value).toBe("2026-12-24");
    await saisir(champ("Autre jour"), "2026-12-30");
    expect(taches()[0].due).toBe("2026-12-30");
  });

  it("un rendez-vous sans heure devient une tâche sans fin", async () => {
    await ouvrir(tache({ kind: "rdv", due: "2026-12-24T10:00", end: "11:00" }));
    expect(champ("Jusqu’à").value).toBe("11:00");
    await saisir(champ("Heure"), "");
    expect(taches()[0]).toMatchObject({ due: "2026-12-24", kind: "tache" });
    expect(taches()[0].end).toBeUndefined();
    expect(net(useUiStore.getState().toast?.html)).toContain("Échéance : ");
    expect(net(useUiStore.getState().toast?.html)).toContain(", devient une tâche");
    expect(net(useUiStore.getState().toast?.html)).not.toContain("fin retirée");
  });

  const allumees = () => [...document.querySelectorAll<HTMLButtonElement>(".sheet button.chip[aria-pressed='true']")].map((b) => net(b.textContent)).filter((n) => ["Sans date", "Aujourd’hui", "Demain", "Autre jour"].includes(n));

  it("une seule puce de jour est allumée à la fois", async () => {
    await ouvrir(tache());
    expect(allumees()).toEqual(["Sans date"]);
    await act(async () => puce("Aujourd’hui").click());
    expect(allumees()).toEqual(["Aujourd’hui"]);
    await act(async () => puce("Demain").click());
    expect(allumees()).toEqual(["Demain"]);
  });

  it("taper la date de demain dans le champ allume Demain, une autre date allume Autre jour", async () => {
    await ouvrir(tache({ due: "2026-12-24" }));
    expect(allumees()).toEqual(["Autre jour"]);
    await saisir(champ("Autre jour"), addDays(localToday(), 1));
    expect(allumees()).toEqual(["Demain"]);
    await saisir(champ("Autre jour"), "2026-12-30");
    expect(allumees()).toEqual(["Autre jour"]);
  });

  it("Autre jour sur une tâche sans date : champ vide, Sans date reste allumée, puis le jour choisi est posé", async () => {
    await ouvrir(tache());
    await act(async () => puce("Autre jour").click());
    expect(champ("Autre jour").value).toBe("");
    expect(taches()[0].due).toBeUndefined();
    expect(allumees()).toEqual(["Sans date"]);
    await saisir(champ("Autre jour"), "2026-12-10");
    expect(taches()[0].due).toBe("2026-12-10");
    expect(allumees()).toEqual(["Autre jour"]);
  });

  it("décaler le début d'un rendez-vous après sa fin retire la fin, et le dit", async () => {
    await ouvrir(tache({ kind: "rdv", due: "2026-12-24T10:00", end: "11:00" }));
    await saisir(champ("Heure"), "12:00");
    expect(taches()[0].end).toBeUndefined();
    expect(net(useUiStore.getState().toast?.html)).toContain(", fin retirée");
  });

  it("Demain le 31 décembre donne le 1er janvier", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 31, 10, 0, 0));
    try {
      await ouvrir(tache());
      await act(async () => puce("Demain").click());
      expect(taches()[0].due).toBe("2027-01-01");
    } finally {
      vi.useRealTimers();
    }
  });

  it("une tâche datée sans heure apparaît au planning de ce jour", async () => {
    await ouvrir(tache());
    await act(async () => puce("Aujourd’hui").click());
    const items = dayItems(useDataStore.getState(), localToday(), localToday(), "08:00");
    const it = items.find((i) => i.key === "t1");
    expect(it).toBeTruthy();
    expect(it?.start).toBeUndefined();
  });
});
