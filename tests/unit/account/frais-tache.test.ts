// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { fusionner3 } from "@/lib/account/fusion";
import { useDataStore } from "@/stores/data-store";
import type { TeamTask } from "@/lib/domain/types";

/**
 * Une tâche à coût passée en « Fait » crée un frais commun d'id fixe
 * (`shared-tache-<id>`) : deux téléphones qui le font avant la synchro
 * n'en laissent qu'un après la fusion.
 */
const tache = (p: Partial<TeamTask> = {}): TeamTask => ({ id: "X", title: "Ferrer", listId: "l-afaire", labels: [], forWho: [], checklist: [], comments: [], sort: 1, cost: 80, ...p }) as TeamTask;
const listes = [
  { id: "l-afaire", title: "À faire", sort: 1 },
  { id: "l-fait", title: "Fait", sort: 3, isDone: true },
];
const frais = () => useDataStore.getState().sharedExpenses.filter((e) => e.id.startsWith("shared-tache-"));

beforeEach(() => {
  useDataStore.setState({ taskLists: listes as never, tasks: [tache()], sharedExpenses: [] });
});

describe("le frais d'une tâche faite", () => {
  it("prend l'id de la tâche", () => {
    useDataStore.getState().moveTask("X", "l-fait");
    expect(frais().map((e) => e.id)).toEqual(["shared-tache-X"]);
    expect(frais()[0].totalAmount).toBe(80);
    expect(useDataStore.getState().tasks?.[0].costExpenseId).toBe("shared-tache-X");
  });

  it("revenue en « À faire », la tâche retire son frais ; refaite, il revient une seule fois", () => {
    const st = useDataStore.getState;
    st().moveTask("X", "l-fait");
    st().moveTask("X", "l-afaire");
    expect(frais()).toEqual([]);
    expect(st().tasks?.[0].costExpenseId).toBeUndefined();
    st().moveTask("X", "l-fait");
    expect(frais().map((e) => e.id)).toEqual(["shared-tache-X"]);
  });

  it("refaite alors qu'un frais du même id est déjà là (arrivé par la synchro) : pas de doublon", () => {
    useDataStore.setState({ sharedExpenses: [{ id: "shared-tache-X", totalAmount: 80 } as never] });
    useDataStore.getState().moveTask("X", "l-fait");
    expect(frais()).toHaveLength(1);
  });
});

describe("deux téléphones font la même tâche avant la synchro", () => {
  it("la fusion ne garde qu'un frais", () => {
    const j = (state: Record<string, unknown>) => JSON.stringify({ state, version: 7 });
    const f = { id: "shared-tache-X", label: "Ferrer", totalAmount: 80, allocations: [] };
    const tA = { ...tache(), listId: "l-fait", costExpenseId: "shared-tache-X" };
    const base = { sharedExpenses: [], tasks: [tache()] };
    const A = { sharedExpenses: [f], tasks: [tA] };
    const B = { sharedExpenses: [{ ...f }], tasks: [{ ...tA }] };
    const r = JSON.parse(fusionner3(j(base), j(A), j(B), false)!).state;
    expect(r.sharedExpenses).toEqual([f]);
    expect(r.tasks).toHaveLength(1);
  });
});
