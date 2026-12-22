import { expect, test } from "bun:test";
import { planningData } from "./planning";
import { presets } from "./visual";

test("las plantillas de planificación son editables", () => {
  for (const kind of ["kanban", "progreso", "decision", "comparador"] as const) expect(planningData(kind, presets[kind])?.kind).toBe(kind);
});
test("pondera cada alternativa y evita dividir por cero", () => {
  const comparison = planningData("comparador", presets.comparador);
  if (comparison?.kind !== "comparador") throw Error("Plantilla inválida");
  expect(comparison.totals).toEqual([4, 11 / 3]);
  const empty = planningData("comparador", { criteria: [{ name: "Costo", weight: 0 }], options: [{ name: "A", scores: [3] }] });
  if (empty?.kind !== "comparador") throw Error("Comparación inválida");
  expect(empty.totals).toEqual([null]);
});
test("rechaza estados, metas y puntuaciones inválidas", () => {
  expect(planningData("kanban", { tasks: [{ name: "A", stage: 3 }] })).toBeNull();
  expect(planningData("progreso", { goals: [{ name: "A", current: 1, target: 0 }] })).toBeNull();
  expect(planningData("decision", { ...presets.decision, status: "Otra" })).toBeNull();
  for (const scores of [[5], [6, 0], [-1, 1]]) expect(planningData("comparador", { ...presets.comparador, options: [{ name: "A", scores }] })).toBeNull();
});
