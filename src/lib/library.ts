import { spaceKey } from "./spaces";
import { reactive, watch } from "vue";
import { frontmatter } from "./frontmatter";
import { plainHeading } from "./outline";
import { parseImage } from "./images";
import type { NoteSummary } from "./api";
export type Entry = {
  version?: number;
  id: string;
  excerpt: string;
  tags: string[];
  linked: boolean;
  done: number;
  pending: number;
  tasks?: [number, string][];
  code: boolean;
  files: string[];
};
export const protectedPrefix = "STRAND-AGE-1\n";
export const isProtected = (body: string) => body.startsWith(protectedPrefix);
export const layouts = ["Lista", "Galería", "Tabla", "Tablero", "Calendario"] as const;
export type Layout = (typeof layouts)[number];
export const categories = [
  "Todas",
  "Entrada",
  "Fijadas",
  "Favoritas",
  "Recientes",
  "Sin organizar",
  "Con tareas",
  "Con código",
  "Con adjuntos",
  "Sin enlaces",
  "Protegidas",
] as const;
export const emptyFilter = () => ({
  category: "Todas",
  query: "",
  folder: "",
  tag: "",
  property: "",
  value: "",
  sort: "Actualización",
  layout: "Lista" as Layout,
});
export type Filter = ReturnType<typeof emptyFilter>;
export type Field = { name: string; type: string; options: string };
export type Template = { name: string; icon: string; body: string; fields: Field[] };
const defaults = {
  restoreTabs: false,
  session: [] as string[],
  sessionActive: "",
  dailyBackup: false,
  lastBackup: "",
  whisperModel: "",
  github: null as import("./api").GithubTarget | null,
  panel: false,
  width: 302,
  tree: 252,
  layout: "Lista" as Layout,
  pins: [] as string[],
  stars: [] as string[],
  filters: [] as { name: string; filter: Filter }[],
  shortcut: "CommandOrControl+Alt+N",
  templates: [
    {
      name: "Proyecto",
      icon: "🚀",
      body: "## Objetivo\n\n## Próximos pasos\n\n- [ ] ",
      fields: [
        { name: "estado", type: "Selección", options: "Pendiente,En progreso,Terminado" },
        { name: "fecha", type: "Fecha", options: "" },
      ],
    },
    {
      name: "Reunión",
      icon: "📅",
      body: "## Acuerdos\n\n## Tareas\n\n- [ ] ",
      fields: [
        { name: "fecha", type: "Fecha", options: "" },
        { name: "proyecto", type: "Relación", options: "" },
      ],
    },
    {
      name: "Libro",
      icon: "📚",
      body: "## Ideas\n\n## Citas",
      fields: [
        { name: "autor", type: "Texto", options: "" },
        { name: "páginas", type: "Número", options: "" },
      ],
    },
  ] as Template[],
};
function readLibrary() {
  let saved: Partial<typeof defaults> = {};
  try {
    saved = JSON.parse(localStorage.getItem(spaceKey("strand.library.1")) || "{}");
  } catch {
    /* Perfil nuevo */
  }
  return { ...structuredClone(defaults), ...saved };
}
export const library = reactive(readLibrary());
export function reloadLibrary() {
  Object.assign(library, readLibrary(), { session: [], sessionActive: "" });
}
watch(
  library,
  () => {
    try {
      localStorage.setItem(spaceKey("strand.library.1"), JSON.stringify(library));
    } catch {
      /* almacenamiento desactivado */
    }
  },
  { deep: true },
);
export function mark(list: string[], id: string) {
  const i = list.indexOf(id);
  if (i < 0) list.push(id);
  else list.splice(i, 1);
}
export function describe(note: NoteSummary, entry?: Entry) {
  const raw = entry?.excerpt ?? "";
  const locked = isProtected(raw);
  const meta = locked ? null : frontmatter(raw);
  const fields = Object.fromEntries((meta?.fields ?? []).filter((f) => f.editable).map((f) => [f.name, f.text]));
  const body = locked ? "" : raw.slice(meta?.raw.length ?? 0);
  const image = body.match(/!\[[^\]\n]*\]\([^\n)]+\)/)?.[0];
  const preview = plainHeading(body.replace(/^\s*(?:#+|>|[-*] \[[ xX]\]|`{3,}\S*)\s*/gm, "").replace(/!\[[^\]]*\]\([^)]+\)/g, "")).slice(0, 160);
  return { ...note, ...entry, locked, fields, preview, cover: fields.cover || (image && parseImage(image)?.src), date: new Date(note.updatedAt) };
}
export type Card = ReturnType<typeof describe>;
export function filterCards(cards: Card[], filter: Filter, pins: string[], stars: string[], now = Date.now()) {
  const q = filter.query.trim().toLocaleLowerCase();
  return cards
    .filter((n) => {
      const f = n.fields;
      if (
        (filter.folder && n.folderId !== filter.folder) ||
        (filter.tag && !n.tags?.includes(filter.tag)) ||
        (filter.property &&
          (!Object.hasOwnProperty.call(f, filter.property) || (filter.value && f[filter.property].toLowerCase() !== filter.value.toLowerCase())))
      )
        return false;
      if (q && ![n.title, n.preview, ...(n.tags ?? []), ...Object.values(f)].some((s) => s.toLocaleLowerCase().includes(q))) return false;
      switch (filter.category) {
        case "Entrada":
          return !n.folderId;
        case "Sin organizar":
          return !n.folderId && !n.tags?.length;
        case "Fijadas":
          return pins.includes(n.id);
        case "Favoritas":
          return stars.includes(n.id);
        case "Recientes":
          return n.date.getTime() <= now && now - n.date.getTime() < 7 * 86400000;
        case "Con tareas":
          return !n.locked && !!(n.pending || n.done);
        case "Con código":
          return n.code;
        case "Con adjuntos":
          return !!n.files?.length;
        case "Sin enlaces":
          return !n.linked && !n.locked;
        case "Protegidas":
          return n.locked;
        default:
          return true;
      }
    })
    .sort(
      (a, b) =>
        Number(pins.includes(b.id)) - Number(pins.includes(a.id)) ||
        (filter.sort === "Título"
          ? a.title.localeCompare(b.title, "es", { numeric: true })
          : filter.sort === "Creación"
            ? b.createdAt.localeCompare(a.createdAt)
            : b.date.getTime() - a.date.getTime()),
    );
}
export function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function calendarKey(card: Card) {
  const day = card.fields.fecha?.trim().match(/^(\d{4}-\d{2}-\d{2})(?:T|$)/)?.[1];
  if (day && dateKey(new Date(day + "T12:00:00")) === day) return day;
  return dateKey(card.date);
}
