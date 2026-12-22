import { parse, stringify } from "yaml";
import { shallowRef } from "vue";
import type { Card } from "./library";
import { api } from "./api";

export const visualTitles = {
  chart: "Gráfico",
  dashboard: "Panel de datos",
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
export function groups(cards: Pick<Card, "locked" | "fields">[], key: string, measure?: string) {
  const values = new Map<string, number>();
  for (const c of cards) {
    if (c.locked) continue;
    const label = c.fields[key] || "Sin valor";
    const amount = measure ? Number(c.fields[measure]) : 1;
    if (Number.isFinite(amount)) values.set(label, (values.get(label) ?? 0) + amount);
  }
  return [...values].sort((a, b) => b[1] - a[1]);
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
