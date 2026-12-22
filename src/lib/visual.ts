import { parse, stringify } from "yaml";
import { shallowRef } from "vue";
import type { Card } from "./library";
import { api } from "./api";

export const visualTitles = {
  consulta: "Consulta",
  referencia: "Referencia",
  kanban: "Tablero Kanban",
  comparador: "Comparador",
  progreso: "Progreso",
  decision: "Registro de decisión",
  chart: "Gráfico",
  dashboard: "Panel de datos",
  kpi: "Indicadores (KPI)",
  data: "Tabla de datos",
  ledger: "Asiento contable",
  matrix: "Matriz de evaluación",
  text: "Análisis de texto y tokens",
  plot: "Función matemática",
  "3d": "Modelo 3D",
  map: "Mapa",
  timeline: "Línea de tiempo",
  board: "Pizarra",
  media: "Multimedia",
};
export type Visual = keyof typeof visualTitles;
export const visualCards = shallowRef<Card[]>([]);
export function visualType(info: string): Visual | null {
  const kind = info.trim().match(/^strand-([a-z0-9]+)$/)?.[1];
  return kind && Object.prototype.hasOwnProperty.call(visualTitles, kind) ? (kind as Visual) : null;
}
export type Config = Record<string, unknown>;
export function decode(text: string): Config {
  if (text.length > 500000) throw Error("El bloque supera 500 000 caracteres.");
  const parsed = parse(text, { schema: "core", maxAliasCount: 0 });
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error("Usa un mapa YAML con las opciones del bloque.");
  return parsed;
}
export const yaml = (config: Config) => stringify(config, { lineWidth: 0 }).trimEnd();
export function csvImport(config: Config, title: string, raw: string) {
  const csv = raw.trim();
  if (!csv) throw Error("El archivo está vacío.");
  const next = { ...config, title, csv };
  // La sangría YAML añade caracteres por fila, incluso en archivos pequeños.
  decode(yaml(next));
  return next;
}
export function visualSource(kind: Visual, config: Config | string) {
  const raw = typeof config === "string" ? config : yaml(config);
  const fence = "`".repeat(Math.max(3, ...Array.from(raw.matchAll(/`{3,}/g), (m) => m[0].length + 1)));
  return fence + "strand-" + kind + "\n" + raw.trimEnd() + "\n" + fence;
}
export const modelExtensions = ["glb", "gltf", "obj", "stl", "fbx", "ply"];
export function fileName(link: unknown) {
  const match = typeof link === "string" && link.match(/^\[[^\]\n]*\]\(attachments\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,150})\)$/);
  if (!match || match[1].includes("..")) throw Error("Usa un adjunto local de Strand.");
  return match[1];
}
export function attachmentBlock(name: string, clip?: { start: number; end: number }) {
  const model = modelExtensions.includes(name.split(".").pop()?.toLowerCase() ?? "");
  return visualSource(model ? "3d" : "media", { file: "[Archivo](attachments/" + name + ")", ...clip, ...(model ? { autorotate: false } : {}) });
}
export const presets: Record<Visual, Config> = {
  consulta: { version: 1, source: "notes", view: "table", filter: {}, columns: ["title", "estado", "fecha"] },
  referencia: { note: "", block: "" },
  kanban: {
    tasks: [
      { name: "Revisar borrador", stage: 0 },
      { name: "Preparar ejemplos", stage: 1 },
    ],
  },
  progreso: { goals: [{ name: "Días de lectura", current: 2, target: 7 }] },
  comparador: {
    criteria: [
      { name: "Facilidad", weight: 2 },
      { name: "Flexibilidad", weight: 1 },
    ],
    options: [
      { name: "Plan A", scores: [5, 2] },
      { name: "Plan B", scores: [3, 5] },
    ],
  },
  decision: { status: "Pendiente", question: "", choice: "", reasons: "", consequences: "" },
  chart: {
    title: "Avance semanal",
    type: "bar",
    data: [
      ["Lun", 12],
      ["Mar", 18],
      ["Mié", 14],
      ["Jue", 23],
      ["Vie", 29],
    ],
  },
  dashboard: { title: "Notas por estado", property: "estado", type: "bar" },
  kpi: {
    title: "Resumen de métricas",
    items: [
      { label: "Ingresos", value: "$12,400", delta: "+8.4%", target: "$15,000" },
      { label: "F1 macro", value: "0.91", delta: "+0.03", note: "Validación" },
      { label: "Palabras", value: 1850, target: 2500 },
    ],
  },
  data: {
    title: "Dataset de muestra",
    csv: "Region,Categoria,Ventas,Margen\nNorte,Software,4200,0.38\nSur,Servicios,3100,0.29\nNorte,Servicios,2600,0.31\nSur,Software,5400,0.42",
  },
  ledger: {
    title: "Asiento diario",
    currency: "$",
    entries: [
      { cuenta: "1105 · Caja", concepto: "Cobro factura #104", debe: 1500, haber: 0 },
      { cuenta: "4135 · Ventas", concepto: "Ingreso por servicios", debe: 0, haber: 1260.5 },
      { cuenta: "2408 · IVA por pagar", concepto: "Impuesto 19%", debe: 0, haber: 239.5 },
    ],
  },
  matrix: {
    title: "Matriz de confusión",
    labels: ["Positivo", "Negativo"],
    matrix: [
      [46, 4],
      [6, 44],
    ],
  },
  text: {
    title: "Análisis de texto y RAG",
    mode: "llm",
    chunk: 40,
    overlap: 10,
    goal: 500,
    text: "Los modelos de lenguaje procesan texto en subpalabras llamadas tokens. Al diseñar un sistema RAG conviene medir el tamaño de cada fragmento y su solapamiento para no perder contexto entre párrafos.",
  },
  plot: { type: "surface", function: "sin(sqrt(x^2 + y^2))", x: [-10, 10], y: [-10, 10], a: 1 },
  "3d": { shape: "torus", autorotate: true },
  map: {
    title: "Itinerario",
    points: [
      ["Lima", -77.04, -12.05],
      ["Cusco", -71.97, -13.52],
      ["Quito", -78.47, -0.18],
    ],
    route: true,
  },
  timeline: {
    title: "Calendario del proyecto",
    events: [
      ["2026-04-01", "Investigación"],
      ["2026-05-09", "Prototipo"],
      ["2026-06-12", "Presentación"],
    ],
  },
  board: { items: [] },
  media: { title: "Audio, vídeo o PDF" },
};
export async function exportData(url: string) {
  const data = Uint8Array.from(atob(url.split(",")[1]), (s) => s.charCodeAt(0));
  return api.exportVisual("png", data);
}
export function bound(n: unknown, min: number, max: number, fallback: number) {
  return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
export function table(data: unknown, columns: number) {
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.length > 3000 ||
    !data.every((row) => Array.isArray(row) && row.length >= columns && row.every((v) => typeof v === "string" || Number.isFinite(v)))
  )
    throw Error("Revisa las filas de datos y sus columnas.");
  return data as (string | number)[][];
}
export type DashboardAggregate = "count" | "sum" | "avg" | "min" | "max";

function matchesFilter(fields: Record<string, string>, filter?: Record<string, unknown>): boolean {
  if (!filter || typeof filter !== "object") return true;
  for (const [k, expected] of Object.entries(filter)) {
    const actual = (fields[k] ?? "").trim().toLowerCase();
    if (Array.isArray(expected)) {
      if (!expected.some((v) => String(v).trim().toLowerCase() === actual)) return false;
    } else if (actual !== String(expected).trim().toLowerCase()) {
      return false;
    }
  }
  return true;
}

export function numericField(fields: Record<string, string>, key: string) {
  const raw = Object.prototype.hasOwnProperty.call(fields, key) ? fields[key]?.trim() : "";
  return raw && Number.isFinite(Number(raw)) ? Number(raw) : null;
}

export function dashboardGroups(
  cards: Pick<Card, "locked" | "fields">[],
  key: string,
  measure?: string,
  options?: { aggregate?: DashboardAggregate; filter?: Record<string, unknown> },
) {
  const aggregate: DashboardAggregate = options?.aggregate ?? (measure ? "sum" : "count");
  let missing = 0;
  const buckets = new Map<string, number[]>();
  for (const c of cards) {
    if (c.locked || !matchesFilter(c.fields, options?.filter)) continue;
    const label = c.fields[key] || "Sin valor";
    const amount = measure && aggregate !== "count" ? numericField(c.fields, measure) : 1;
    if (amount === null) {
      missing++;
      continue;
    }
    const list = buckets.get(label) ?? [];
    list.push(amount);
    buckets.set(label, list);
  }
  const result: [string, number][] = [];
  for (const [label, nums] of buckets) {
    if (!nums.length) continue;
    let value: number;
    if (aggregate === "count") value = nums.length;
    else if (aggregate === "sum") value = nums.reduce((a, b) => a + b, 0);
    else if (aggregate === "avg") value = nums.reduce((a, b) => a + b, 0) / nums.length;
    else if (aggregate === "min") value = Math.min(...nums);
    else value = Math.max(...nums);
    result.push([label, value]);
  }
  return { rows: result.sort((a, b) => b[1] - a[1]), missing };
}
export function groups(...args: Parameters<typeof dashboardGroups>) {
  return dashboardGroups(...args).rows;
}

export function dashboardTable(
  cards: Pick<Card, "locked" | "title" | "fields">[],
  columns: string[],
  filter?: Record<string, unknown>,
  sortBy?: string,
): { columns: string[]; rows: string[][] } {
  const cols = columns.length ? columns : ["titulo"];
  const matching = cards.filter((c) => !c.locked && matchesFilter(c.fields, filter));
  const rows = matching.map((c) => cols.map((col) => (col === "titulo" || col === "title" ? c.title : (c.fields[col] ?? ""))));
  if (sortBy) {
    const idx = cols.indexOf(sortBy);
    if (idx >= 0) {
      rows.sort((a, b) => {
        const na = Number(a[idx]);
        const nb = Number(b[idx]);
        if (Number.isFinite(na) && Number.isFinite(nb)) return nb - na;
        return a[idx].localeCompare(b[idx]);
      });
    }
  }
  return { columns: cols, rows };
}

// El atlas une los dos lados del antimeridiano. Dividir allí los polígonos
// evita que una proyección plana conecte Fiyi o Siberia a través del mapa.
export function splitPacific(polygon: number[][][]) {
  const ring = polygon[0];
  if (!ring || polygon.length !== 1 || !ring.some(([x], i) => i > 0 && Math.abs(x - ring[i - 1][0]) > 180)) return [polygon];
  const parts: number[][][][] = [];
  for (const side of [1, -1]) {
    const result: number[][] = [];
    for (const point of ring) {
      const [x, y] = point;
      if (Math.abs(x) === 180) result.push([side * 180, y]);
      else if (x * side > 0) result.push(point);
    }
    if (result.length >= 3) parts.push([[...result, result[0]]]);
  }
  return parts;
}

export function timelineEvents(raw: unknown, reverse = false) {
  return table(raw, 2)
    .map((row, index) => {
      const date = String(row[0]).trim();
      const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date);
      const iso = local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : date;
      const time = Date.parse(iso + "T00:00:00Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== iso)
        throw Error(`Fila ${index + 1}: usa una fecha válida en DD/MM/AAAA o AAAA-MM-DD.`);
      return { row, time };
    })
    .sort((a, b) => (a.time - b.time) * (reverse ? -1 : 1))
    .map((event) => event.row);
}
