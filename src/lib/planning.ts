import type { Config } from "./visual";

export const stages = ["Por hacer", "En curso", "Hecho"];
export const statuses = ["Pendiente", "Aprobada", "Descartada"];
export const fields = { question: "Pregunta", choice: "Decisión", reasons: "Argumentos", consequences: "Consecuencias" };

type Named = { name: string };
type Task = Named & { stage: number };
type Goal = Named & { current: number; target: number };
type Criterion = Named & { weight: number };
type Option = Named & { scores: number[] };

function named(value: unknown): value is Named & Config {
  return !!value && typeof value === "object" && "name" in value && typeof value.name === "string";
}
function valid(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}
export function planningData(kind: string, c: Config) {
  const { tasks, goals, criteria, options } = c;
  if (
    kind === "kanban" &&
    Array.isArray(tasks) &&
    tasks.every((t): t is Task => named(t) && valid(t.stage) && Number.isInteger(t.stage) && t.stage < stages.length)
  )
    return { kind, tasks } as const;
  if (kind === "progreso" && Array.isArray(goals) && goals.every((g): g is Goal => named(g) && valid(g.current) && valid(g.target) && g.target > 0))
    return { kind, goals } as const;
  if (kind === "decision" && typeof c.status === "string" && statuses.includes(c.status) && Object.keys(fields).every((k) => typeof c[k] === "string"))
    return { kind } as const;
  if (
    kind === "comparador" &&
    Array.isArray(criteria) &&
    criteria.length &&
    criteria.every((r): r is Criterion => named(r) && valid(r.weight)) &&
    Array.isArray(options) &&
    options.every((o): o is Option => named(o) && Array.isArray(o.scores) && o.scores.length === criteria.length && o.scores.every((n) => valid(n) && n <= 5))
  ) {
    const weight = criteria.reduce((sum, r) => sum + r.weight, 0);
    const totals = options.map((o) => (weight ? o.scores.reduce((sum, n, i) => sum + n * criteria[i].weight, 0) / weight : null));
    return { kind, criteria, options, totals, weight } as const;
  }
  return null;
}
