<script setup lang="ts">
// Editor único, sin modos de lectura/escritura (como Obsidian y Notion). Base
// portada de cogni-vault; las opciones aparecen donde se usan:
// - barra flotante al seleccionar texto;
// - botón «+» en el margen de cada línea y menú «/» con todos los bloques;
// - menú contextual (clic derecho) con formato, párrafo e insertar;
// - los enlaces renderizados se siguen con un clic (Ctrl+clic siempre);
// - pegar o arrastrar imágenes las guarda como adjunto.
import { h, render, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { EditorState, Transaction, type TransactionSpec, type StateEffect } from "@codemirror/state";
import { EditorView, keymap, drawSelection, placeholder, highlightActiveLine } from "@codemirror/view";
import { isolateHistory, history, historyKeymap, defaultKeymap, indentWithTab, undo, redo } from "@codemirror/commands";
import { markdown, markdownKeymap } from "@codemirror/lang-markdown";
import { type LucideIcon, Columns2, Images, Superscript, GripVertical, ArrowUp, ArrowDown, CopyPlus } from "lucide-vue-next";
import {
  Box,
  ChartColumn,
  ChartSpline,
  MapPin,
  CalendarRange,
  PenTool,
  PanelsTopLeft,
  AudioLines,
  Gauge,
  Database,
  Scale,
  Grid2x2,
  FileSearch,
  Columns3,
  ListFilter,
  Target,
  ClipboardCheck,
} from "lucide-vue-next";
import { visualSource, presets, visualTitles, type Visual } from "../../lib/visual";
import { layoutSource } from "../../lib/layouts";
import { footnoteChange } from "./footnotes";
import { documentBlocks, selectedBlocks, blockChange } from "./blockActions";
import { api } from "../../lib/api";
import { calloutIcons, type CalloutKind } from "./calloutIcons";
import { callouts, readCallout } from "../../lib/callouts";
import {
  codeFolding,
  foldEffect,
  foldedRanges,
  unfoldEffect,
  foldGutter,
  foldKeymap,
  syntaxHighlighting,
  HighlightStyle,
  syntaxTree,
} from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import { tags } from "@lezer/highlight";
import { autocompletion, completionKeymap, type Completion, type CompletionContext } from "@codemirror/autocomplete";
import { GFM } from "@lezer/markdown";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  ListChecks,
  Quote,
  Bold,
  FileText,
  Clipboard,
  Code,
  Copy,
  ExternalLink,
  ImagePlus,
  Italic,
  Link,
  Link2,
  Minus,
  Plus,
  Redo2,
  Repeat,
  Scissors,
  Sigma,
  SquareCode,
  SquareDashed,
  Strikethrough,
  Table2,
  Type,
  Undo2,
  Workflow,
} from "lucide-vue-next";
import { isImageFile, pickImageFiles, serializeImage, uploadImages } from "../../lib/images";
import { sourceNote, previewStart, liveDecorations, liveModeEffect, focusEffect } from "./liveDecorations";
import { insideFormula, previewBlocks, selectionTouches } from "./liveDocument";
import {
  copySelection,
  currentBlock,
  insertBlock,
  insertLink,
  insertTemplate,
  insertWikiLink,
  openInsertMenuAt,
  pasteText,
  setBlock,
  toggleWrap,
  type BlockKind,
} from "./editorCommands";
import { useContextMenu, type MenuEntry } from "../../composables/useContextMenu";
import { folderPath } from "../../lib/noteTree";
import { plainHeading } from "../../lib/outline";
import type { FileItem, FolderItem } from "../../types";
import "katex/dist/katex.min.css";
import "./document.css";
import "./live-editor.css";

// `defaultHighlightStyle` trae colores fijos (p. ej. `tags.url` en azul #219)
// que no conocen los temas de la app y pisaban el `color: var(--link)` de
// `.cm-live-link` en los enlaces visibles (el texto en sí, no el subrayado:
// el subrayado hereda el color del ancestro, pero el propio span de `tags.url`
// se pinta con su color directo, que gana sobre el heredado). Resto de reglas
// igual que el estilo por defecto; solo cambia el color de enlace/URL.
const markdownHighlightStyle = HighlightStyle.define([
  { tag: tags.heading, textDecoration: "underline", fontWeight: "bold" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.url, tags.link], color: "var(--link)" },
]);

const props = defineProps<{
  fileId: string;
  content: string;
  sourceMode?: boolean;
  typewriter?: boolean;
  files: FileItem[];
  folders: FolderItem[];
  openFileIds: string[];
}>();
const emit = defineEmits<{
  (e: "change", id: string, content: string): void;
  (e: "wikiLinkClick", target: string): void;
  (e: "notify", type: "success" | "error" | "info", text: string): void;
}>();

const menu = useContextMenu();
const wrapper = ref<HTMLElement>();
const host = ref<HTMLElement>();
const uploading = ref(false);
const bubble = reactive({ visible: false, x: 0, y: 0 });
const plus = reactive({ canInsert: true, visible: false, top: 0, line: 1 });
const sessions = new Map<string, { state: EditorState; scroll: number }>();
let view: EditorView | undefined;
let currentId = "";
let restoring = false;
let frame = 0;
const external = Transaction.addToHistory.of(false);

// ---------- Menú «/» ----------

interface SlashCommand {
  icon: LucideIcon;
  label: string;
  detail: string;
  keywords: string;
  run: (view: EditorView) => void;
}
const block = (kind: BlockKind) => (v: EditorView) => setBlock(v, kind);
function columns(editor: EditorView) {
  insertBlock(editor, layoutSource("columns", ["Primera columna", "Segunda columna"]) + "\n\n");
}
function footnote(editor: EditorView) {
  editor.dispatch(footnoteChange(editor.state));
  editor.focus();
}
const visualCommands: SlashCommand[] = (
  [
    ["consulta", Database, "Inserta una vista de la biblioteca", "consulta query vista tareas"],
    ["referencia", ClipboardCheck, "Vincula una decisión o comparación", "referencia sincronizar bloque"],
    ["kanban", Columns3, "Organiza tareas por estado", "kanban tareas tablero"],
    ["comparador", ListFilter, "Compara alternativas con criterios ponderados", "comparador opciones pesos"],
    ["progreso", Target, "Registra avances en metas y hábitos", "progreso objetivos metas habitos"],
    ["decision", ClipboardCheck, "Documenta motivos y consecuencias", "decision argumentos acuerdo"],
    ["chart", ChartColumn, "Barras, líneas, histograma, boxplot, calor, cascada", "grafico echarts datos estadistica bi"],
    ["dashboard", PanelsTopLeft, "Agrupar o comparar propiedades de notas", "dashboard panel propiedades experimentos"],
    ["kpi", Gauge, "Tarjetas de métricas, metas y variaciones", "kpi indicadores metricas bi finanzas"],
    ["data", Database, "Filtra CSV y crea tablas dinámicas", "datos csv tabla dinamica pivot perfil"],
    ["ledger", Scale, "Asiento Debe/Haber con cuadre automático", "asiento contable balance debe haber contabilidad finanzas"],
    ["matrix", Grid2x2, "Matriz de confusión y métricas F1/MCC", "matriz confusion ml ia evaluacion"],
    ["text", FileSearch, "Conteo de escritura, tokens y chunks RAG", "texto palabras tokens llm rag chunks escritor"],
    ["3d", Box, "GLB, glTF, OBJ, STL, FBX o PLY", "3d modelo render"],
    ["plot", ChartSpline, "Curvas, distribuciones, activaciones y 3D", "matematica funcion superficie 2d 3d normal sigmoide gelu ia"],
    ["map", MapPin, "Coordenadas, rutas y mapa coroplético", "mapa mundo coordenadas paises"],
    ["timeline", CalendarRange, "Eventos por fecha", "tiempo cronologia eventos"],
    ["board", PenTool, "Dibujo, formas y texto", "pizarra canvas dibujo"],
    ["media", AudioLines, "Audio, vídeo o PDF", "audio video pdf multimedia"],
  ] as [Visual, LucideIcon, string, string][]
).map(([kind, icon, detail, keywords]) => ({
  icon,
  detail,
  keywords,
  label: visualTitles[kind],
  run: (v) => insertBlock(v, visualSource(kind, presets[kind]) + "\n\n"),
}));
const slashCommands: SlashCommand[] = [
  { icon: Type, label: "Texto", detail: "Párrafo normal", keywords: "texto parrafo p", run: block("paragraph") },
  { icon: Heading1, label: "Título 1", detail: "Encabezado grande", keywords: "titulo h1 encabezado", run: block("h1") },
  { icon: Heading2, label: "Título 2", detail: "Encabezado mediano", keywords: "titulo h2 encabezado", run: block("h2") },
  { icon: Heading3, label: "Título 3", detail: "Encabezado pequeño", keywords: "titulo h3 encabezado", run: block("h3") },
  { icon: List, label: "Lista", detail: "Lista con viñetas", keywords: "lista vinetas ul bullet", run: block("bullet") },
  { icon: ListOrdered, label: "Lista numerada", detail: "1, 2, 3…", keywords: "lista numerada ol ordenada", run: block("ordered") },
  { icon: ListChecks, label: "Tarea", detail: "Casilla para marcar", keywords: "tarea casilla todo checkbox", run: block("task") },
  { icon: Quote, label: "Cita", detail: "Bloque de cita", keywords: "cita quote", run: block("quote") },
  ...Object.entries(callouts).map(([kind, [label]]) => ({
    icon: calloutIcons[kind as CalloutKind],
    label,
    detail: "Aviso destacado",
    keywords: "callout aviso " + kind + " " + normalize(label),
    run: (editor: EditorView) => insertBlock(editor, "> [!" + kind.toUpperCase() + "]\n> "),
  })),
  { icon: Columns2, label: "Columnas", detail: "Dos columnas de Markdown", keywords: "columnas layout", run: columns },
  { icon: Images, label: "Galería", detail: "Selecciona varias imágenes", keywords: "galeria imagenes fotos", run: () => void pickImages(true) },
  ...visualCommands,
  { icon: Superscript, label: "Nota al pie", detail: "Referencia y definición", keywords: "pie footnote referencia", run: footnote },
  { icon: ImagePlus, label: "Imagen", detail: "Desde un archivo", keywords: "imagen foto img", run: () => void pickImages() },
  { icon: Table2, label: "Tabla", detail: "Tabla editable", keywords: "tabla table", run: (v) => insertTemplate(v, "table") },
  { icon: SquareCode, label: "Bloque de código", detail: "Código con resaltado", keywords: "codigo code", run: (v) => insertTemplate(v, "code") },
  { icon: Sigma, label: "Fórmula", detail: "Matemáticas con LaTeX", keywords: "formula matematica latex katex", run: (v) => insertTemplate(v, "math") },
  {
    icon: Workflow,
    label: "Diagrama Mermaid",
    detail: "Diagrama de flujo",
    keywords: "diagrama mermaid grafico flujo",
    run: (v) => insertTemplate(v, "mermaid"),
  },
  { icon: Minus, label: "Separador", detail: "Línea horizontal", keywords: "separador linea hr divisor", run: (v) => insertTemplate(v, "rule") },
  { icon: Link2, label: "Enlace a nota", detail: "[[Otra nota]]", keywords: "enlace nota wikilink", run: insertWikiLink },
];
function normalize(s: string) {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

const iconCache = new Map<LucideIcon, Node>();
function completionIcon(item: Completion) {
  const icon = slashCommands.find((c) => c.label === item.label && item.type === "keyword")?.icon ?? FileText;
  if (!iconCache.has(icon)) {
    const root = document.createElement("span");
    render(h(icon, { size: 16, class: "ctx-icon", "aria-hidden": "true" }), root);
    iconCache.set(icon, root.firstChild!.cloneNode(true));
    render(null, root);
  }
  return iconCache.get(icon)!.cloneNode(true);
}
function completions(context: CompletionContext) {
  if (insideFormula(context.state.doc, context.pos)) return null;
  const wiki = context.matchBefore(/\[\[[^\]\n]*/);
  if (wiki)
    return {
      from: wiki.from + 2,
      options: props.files
        .filter((f) => f.id !== props.fileId)
        .map((f): Completion => ({
          label: f.name,
          type: "text",
          apply: (editor, _c, from, to) => {
            const suffix = editor.state.sliceDoc(to, to + 2) === "]]" ? "" : "]]";
            editor.dispatch({ changes: { from, to, insert: f.name + suffix }, selection: { anchor: from + f.name.length + suffix.length } });
          },
        })),
    };
  // «/» solo al principio de una línea (o tras espacios), como en Notion.
  const slash = context.matchBefore(/\/[\p{L}\d ]*$/u);
  if (!slash || insideCode(context.state, context.pos) || context.state.sliceDoc(context.state.doc.lineAt(slash.from).from, slash.from).trim()) return null;
  const terms = normalize(slash.text.slice(1).trim()).split(/\s+/);
  return {
    from: slash.from,
    filter: false,
    options: slashCommands
      .filter((c) => {
        const words = " " + normalize(c.label + " " + c.keywords + " " + c.detail);
        return terms.every((term) => words.includes(" " + term));
      })
      .map((c): Completion => ({
        label: c.label,
        detail: c.detail,
        type: "keyword",
        apply: (editor, _c, from, to) => {
          editor.dispatch({ changes: { from, to }, selection: { anchor: from } });
          c.run(editor);
        },
      })),
  };
}

// ---------- Imágenes ----------

/** Guarda las imágenes y las inserta, cada una en su propia línea, en `at` o en el cursor. */
async function insertImages(files: File[], at?: number, gallery = false) {
  if (!view || !files.some(isImageFile)) return;
  uploading.value = true;
  const id = currentId;
  try {
    const refs = await uploadImages(files, (text) => emit("notify", "error", text));
    // Si el usuario cambió de nota mientras se subía, no insertar en la otra.
    if (!view || currentId !== id || !refs.length) return;
    if (gallery) {
      insertBlock(view, layoutSource("gallery", refs.map(serializeImage)) + "\n\n");
      return;
    }
    const { state } = view;
    const nl = state.lineBreak;
    const pos = Math.min(at ?? state.selection.main.head, state.doc.length);
    const line = state.doc.lineAt(pos);
    const before = state.sliceDoc(line.from, pos).trim() ? nl : "";
    const after = state.sliceDoc(pos, line.to).trim() ? nl : "";
    const insert = before + refs.map(serializeImage).join(nl) + after;
    view.dispatch({
      changes: { from: pos, insert },
      selection: { anchor: pos + insert.slice(0, insert.length - after.length).replace(/\r\n/g, "\n").length },
      scrollIntoView: true,
    });
  } finally {
    uploading.value = false;
    view?.focus();
  }
}

async function pickImages(gallery = false) {
  const id = currentId;
  const files = await pickImageFiles(true);
  if (currentId === id) await insertImages(files, undefined, gallery);
}

const hasImage = (list: FileList | undefined | null) => !!list && Array.from(list).some(isImageFile);

// ---------- Enlaces ----------

/** Rango del enlace bajo `el` y su destino, o null si no es un enlace. */
function linkAt(editor: EditorView, el: HTMLElement): { from: number; to: number; note?: string; url?: string } | null {
  const noteEl = el.closest<HTMLElement>("[data-note-link]");
  const urlEl = el.closest<HTMLElement>("[data-external-link]");
  if (!noteEl && !urlEl) return null;
  const pos = editor.posAtDOM(noteEl ?? urlEl!);
  if (noteEl) {
    const line = editor.state.doc.lineAt(pos);
    for (const m of line.text.matchAll(/\[\[[^\]\n]+\]\]/g)) {
      const from = line.from + m.index!;
      const to = from + m[0].length;
      if (pos >= from && pos <= to) return { from, to, note: noteEl.dataset.noteLink };
    }
    return { from: pos, to: pos, note: noteEl.dataset.noteLink };
  }
  let node = syntaxTree(editor.state).resolveInner(pos, 1);
  while (node.parent && node.name !== "Link") node = node.parent;
  return { from: node.from, to: node.to, url: urlEl!.dataset.externalLink };
}

function onLayoutLink(event: MouseEvent) {
  const link = (event.target as HTMLElement).closest<HTMLAnchorElement>(".layout-card a");
  if (!link) return;
  event.preventDefault();
  if (link.hash && link.getAttribute("href")?.startsWith("#") && !link.dataset.noteLink) {
    const target = Array.from(link.closest(".layout-card")?.querySelectorAll("[id]") ?? []).find((el) => el.id === link.hash.slice(1));
    target?.scrollIntoView({ block: "nearest" });
  } else followLink({ note: link.dataset.noteLink, url: link.href });
}
function followLink(link: { note?: string; url?: string }) {
  const file = /^attachments\/([a-zA-Z0-9._-]+)$/.exec(link.url ?? "");
  if (file) {
    window.dispatchEvent(new CustomEvent("strand-media", { detail: file[1] }));
    return;
  }
  if (link.note) return emit("wikiLinkClick", link.note);
  try {
    const url = new URL(link.url!);
    if (["http:", "https:", "mailto:"].includes(url.protocol)) void openUrl(url.href);
  } catch {
    emit("notify", "info", "El enlace está incompleto");
  }
}

// ---------- Barra flotante y botón «+» ----------

function updateBubble() {
  if (!view) return;
  const sel = view.state.selection.main;
  if (sel.empty || !view.hasFocus || props.sourceMode) {
    bubble.visible = false;
    return;
  }
  view.requestMeasure({
    read: (v) => ({ start: v.coordsAtPos(sel.from), end: v.coordsAtPos(sel.to) }),
    write: ({ start, end }) => {
      if (!start || !end) return void (bubble.visible = false);
      const above = start.top - 46;
      bubble.x = Math.max(8, Math.min(start.left, window.innerWidth - 340));
      bubble.y = above > 56 ? above : end.bottom + 8;
      bubble.visible = true;
    },
  });
}

const preview = ref<{ x: number; y: number; title: string; excerpt: string; path: string; tags: string[] }>();
let previewTarget: HTMLElement | null = null;
let previewTimer: ReturnType<typeof setTimeout>;
function hidePreview() {
  clearTimeout(previewTimer);
  previewTarget = null;
  preview.value = undefined;
}
function previewLink(element: HTMLElement | null) {
  if (element === previewTarget) return;
  hidePreview();
  const target = element?.dataset.noteLink;
  if (!element || !target) return;
  previewTarget = element;
  previewTimer = setTimeout(async () => {
    try {
      const note = await api.resolveLink(target);
      if (element !== previewTarget) return;
      let excerpt = "Esta nota aún no existe. Haz clic en el enlace para crearla.";
      let tags: string[] = [];
      let path = "";
      if (note) {
        path = folderPath(props.folders, note.folderId).join(" / ") || "Raíz";
        const open = props.files.find((file) => file.id === note.id && props.openFileIds.includes(file.id));
        const [body, labels] = await Promise.all([open ? open.content : api.getNote(note.id).then((full) => full.body), api.noteTags(note.id).catch(() => [])]);
        tags = labels.map((tag) => tag.name);
        const firstLines = body.slice(0, 600).replace(/^ {0,3}(?:#{1,6}|>)\s+/gm, "");
        excerpt = plainHeading(firstLines).slice(0, 350) || "Nota vacía";
      }
      if (element !== previewTarget || !element.isConnected) return;
      const box = element.getBoundingClientRect();
      const x = Math.max(8, Math.min(box.left, window.innerWidth - 340));
      const y = box.bottom + 208 < window.innerHeight ? box.bottom + 8 : Math.max(8, box.top - 208);
      preview.value = { x, y, title: note?.title ?? target, excerpt, path, tags };
    } catch {
      if (previewTarget === element) hidePreview();
    }
  }, 380);
}

function blocksAt(editor: EditorView, pos: number) {
  const { state } = editor;
  const { blocks, index, group } = selectedBlocks(state, pos);
  function apply(destination: number | "duplicate", moving = false) {
    if (state.doc !== editor.state.doc || !editor.dom.isConnected) return;
    const spec = blockChange(state, blocks, index, destination);
    if (spec) {
      // Mantener la vista previa al soltar. Enfocar el contenido revela el Markdown.
      if (moving) editor.contentDOM.blur();
      editor.dispatch({ ...spec, annotations: isolateHistory.of("full") });
      if (!moving) editor.focus();
    }
  }
  return { blocks, index, apply, state, group };
}

function blockActions(editor: EditorView, pos: number): MenuEntry[] {
  const { blocks, index, apply, group, state } = blocksAt(editor, pos);
  if (index < 0) return [];
  return [
    ...(group.length
      ? [
          {
            label: "Distribuir en columnas",
            action: () => {
              if (editor.state.doc !== state.doc) return;
              const parts = group.map((block, i) => state.doc.sliceString(block.from, group[i + 1]?.from ?? block.to).replace(/\n+$/, ""));
              if (parts.some((part) => /^\s*:::next\s*$/m.test(part))) return emit("notify", "error", "La selección ya contiene separadores de columna.");
              editor.dispatch({
                changes: { ...blocks[index], insert: layoutSource("columns", parts).split("\n").join(state.lineBreak) },
                annotations: isolateHistory.of("full"),
              });
            },
          },
        ]
      : []),
    { label: group.length ? "Duplicar " + group.length + " bloques" : "Duplicar bloque", icon: CopyPlus, action: () => apply("duplicate") },
    { label: group.length ? "Subir selección" : "Subir bloque", icon: ArrowUp, disabled: index === 0, action: () => apply(index - 1) },
    { label: group.length ? "Bajar selección" : "Bajar bloque", icon: ArrowDown, disabled: index === blocks.length - 1, action: () => apply(index + 1) },
  ];
}

let drag: ReturnType<typeof blocksAt> | undefined;
const dropTop = ref<number>();
const ghost = reactive({ active: false, x: 0, y: 0, text: "" });
let destination = -1,
  startX = 0,
  startY = 0,
  pointer = -1,
  scrollFrame = 0;
function gripPosition(target: HTMLElement) {
  const preview = target.closest<HTMLElement>(".cm-live-preview");
  return (preview && previewStart(preview)) ?? view!.state.doc.line(Math.min(plus.line, view!.state.doc.lines)).from;
}
function startDrag(e: PointerEvent) {
  const grip = (e.target as Element).closest<HTMLElement>(".block-grip,.cm-live-preview .card-grip");
  if (!grip || !view || e.button !== 0 || drag || props.sourceMode) return;
  e.preventDefault();
  const pos = gripPosition(grip);
  if (e.shiftKey) {
    const blocks = documentBlocks(view.state);
    const end = blocks.find((b) => pos >= b.from && pos <= b.to);
    if (!end) return;
    const startPos = view.state.selection.main.anchor;
    const start = blocks.find((b) => startPos >= b.from && startPos <= b.to) ?? blocks.find((b) => b.from >= startPos) ?? end;
    const backwards = start.from > end.from;
    view.dispatch({ selection: { anchor: backwards ? start.to : start.from, head: backwards ? end.from : end.to } });
    view.focus();
    return;
  }
  const current = blocksAt(view, pos);
  if (current.index < 0) return;
  drag = current;
  startX = e.clientX;
  startY = e.clientY;
  pointer = e.pointerId;
  destination = current.index;
  const line = view.state.doc.lineAt(current.blocks[current.index].from).text.trim();
  const fence = /^(?:`{3,}|~{3,})\s*(\S*)/.exec(line);
  ghost.text = current.group.length
    ? current.group.length + " bloques"
    : fence
      ? fence[1] === "mermaid"
        ? "Diagrama Mermaid"
        : "Código · " + (fence[1] || "Texto plano")
      : line.slice(0, 54);
  wrapper.value!.setPointerCapture(pointer);
  window.addEventListener("keydown", cancelKey, true);
  window.addEventListener("blur", cancelDrag);
}
function cancelKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    endDrag();
  }
}
function cancelDrag() {
  endDrag();
}
function moveDrag(e: PointerEvent) {
  if (!drag || e.pointerId !== pointer) return;
  if (!ghost.active && Math.hypot(e.clientX - startX, e.clientY - startY) < 5) return;
  ghost.active = true;
  ghost.x = e.clientX;
  ghost.y = e.clientY;
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateDrop);
}
function updateDrop() {
  scrollFrame = 0;
  if (!drag || !view || !wrapper.value || drag.state.doc !== view.state.doc) return endDrag();
  const canvas = scrollElement();
  if (canvas) {
    const rect = canvas.getBoundingClientRect();
    const delta = Math.max(-16, Math.min(16, Math.min(0, ghost.y - rect.top - 52) / 3 + Math.max(0, ghost.y - rect.bottom + 52) / 3));
    if (delta && ghost.x >= rect.left && ghost.x <= rect.right) {
      const before = canvas.scrollTop;
      canvas.scrollTop += delta;
      if (before !== canvas.scrollTop) scrollFrame = requestAnimationFrame(updateDrop);
    }
  }
  const bounds = wrapper.value.getBoundingClientRect();
  if (ghost.x < bounds.left - 45 || ghost.x > bounds.right + 12) {
    dropTop.value = undefined;
    return;
  }
  const y = ghost.y - view.documentTop;
  const { blocks, index } = drag;
  let slot = 0,
    end = blocks.length;
  while (slot < end) {
    const mid = Math.floor((slot + end) / 2),
      block = blocks[mid];
    const center = (view.lineBlockAt(block.from).top + view.lineBlockAt(block.to).bottom) / 2;
    if (y < center) end = mid;
    else slot = mid + 1;
  }
  destination = slot > index ? slot - 1 : slot;
  const before = slot ? view.lineBlockAt(blocks[slot - 1].to).bottom : undefined;
  const after = slot < blocks.length ? view.lineBlockAt(blocks[slot].from).top : undefined;
  const top = before === undefined ? after! : after === undefined ? before : (before + after) / 2;
  dropTop.value = destination === index ? undefined : view.documentTop + top - bounds.top;
}
function endDrag(e?: PointerEvent) {
  if (!drag || (e && pointer !== e.pointerId)) return;
  const current = drag;
  const moving = ghost.active;
  if (e && moving && current.state.doc === view?.state.doc) {
    ghost.x = e.clientX;
    ghost.y = e.clientY;
    cancelAnimationFrame(scrollFrame);
    updateDrop();
  }
  drag = undefined;
  cancelAnimationFrame(scrollFrame);
  scrollFrame = 0;
  window.removeEventListener("keydown", cancelKey, true);
  window.removeEventListener("blur", cancelDrag);
  if (wrapper.value?.hasPointerCapture(pointer)) wrapper.value.releasePointerCapture(pointer);
  pointer = -1;
  ghost.active = false;
  const valid = dropTop.value !== undefined;
  dropTop.value = undefined;
  if (!e || !view || !wrapper.value || current.state.doc !== view.state.doc) return;
  if (!moving) {
    menu.openAt(e.clientX, e.clientY, blockActions(view, current.blocks[current.index].from));
    return;
  }
  plus.visible = false;
  const bounds = (scrollElement() ?? wrapper.value).getBoundingClientRect();
  if (valid && e.clientY >= bounds.top && e.clientY <= bounds.bottom) current.apply(destination, true);
}
function keyboardGrip(e: MouseEvent) {
  if (!view || e.detail !== 0) return;
  const grip = (e.target as Element).closest<HTMLElement>(".block-grip,.cm-live-preview .card-grip");
  if (!grip) return;
  const rect = grip.getBoundingClientRect();
  menu.openAt(rect.left, rect.bottom + 4, blockActions(view, gripPosition(grip)));
}
function onMouseMove(e: MouseEvent) {
  const target = e.target as HTMLElement;
  if (drag || target.closest(".line-plus")) return;
  previewLink(target.closest("[data-note-link]"));
  if (!view || !wrapper.value || props.sourceMode) return;
  const top = wrapper.value.getBoundingClientRect().top;
  // Un widget puede reemplazar muchas líneas y carecer de coordenadas de cursor.
  const block = view.lineBlockAtHeight(e.clientY - view.documentTop);
  const preview = target.closest<HTMLElement>(".cm-live-preview");
  const pos = (preview && previewStart(preview)) ?? block.from;
  const line = view.state.doc.lineAt(pos);
  const bounds = view.lineBlockAt(pos);
  plus.line = line.number;
  plus.canInsert = !!preview || !insideFormula(view.state.doc, pos);
  plus.top = view.documentTop + bounds.top - top + Math.min(20, bounds.height / 2) - 12;
  plus.visible = bounds.height > 0;
}
function onPlus() {
  if (!view) return;
  const pos = view.state.doc.line(Math.min(plus.line, view.state.doc.lines)).from;
  const block = documentBlocks(view.state).find((b) => b.from <= pos && b.to >= pos);
  openInsertMenuAt(view, view.state.doc.lineAt(block?.to ?? pos).number);
}
// ---------- Menú contextual ----------

function blockItems(editor: EditorView): MenuEntry[] {
  const current = currentBlock(editor);
  const icons = { paragraph: Type, h1: Heading1, h2: Heading2, h3: Heading3, bullet: List, ordered: ListOrdered, task: ListChecks, quote: Quote };
  const item = (label: string, kind: BlockKind) => ({ label, icon: icons[kind], checked: current === kind, action: () => setBlock(editor, kind) });
  return [
    item("Texto", "paragraph"),
    item("Título 1", "h1"),
    item("Título 2", "h2"),
    item("Título 3", "h3"),
    "separator",
    item("Lista", "bullet"),
    item("Lista numerada", "ordered"),
    item("Tarea", "task"),
    item("Cita", "quote"),
  ];
}

function editorMenu(event: MouseEvent, editor: EditorView) {
  const target = event.target as HTMLElement;
  // El contenedor de imagen y las tablas tienen su propio menú.
  if (target.closest(".cm-image-host, .editable-table")) return false;
  const clicked = editor.posAtCoords({ x: event.clientX, y: event.clientY });
  const sel = editor.state.selection.main;
  // Como en cualquier editor: clic derecho fuera de la selección mueve el cursor.
  if (clicked !== null && (sel.empty || clicked < sel.from || clicked > sel.to)) editor.dispatch({ selection: { anchor: clicked } });
  const hasSel = !editor.state.selection.main.empty;
  const link = linkAt(editor, target);

  const items: MenuEntry[] = [];
  if (link?.note) items.push({ icon: FileText, label: `Abrir «${link.note}»`, action: () => followLink(link) }, "separator");
  if (link?.url)
    items.push(
      { label: "Abrir enlace en el navegador", icon: ExternalLink, action: () => followLink(link) },
      { label: "Copiar dirección del enlace", icon: Link, action: () => navigator.clipboard.writeText(link.url!) },
      "separator",
    );
  items.push(
    { label: "Cortar", icon: Scissors, shortcut: "Ctrl+X", disabled: !hasSel, action: () => copySelection(editor, true) },
    { label: "Copiar", icon: Copy, shortcut: "Ctrl+C", disabled: !hasSel, action: () => copySelection(editor) },
    {
      label: "Pegar",
      icon: Clipboard,
      shortcut: "Ctrl+V",
      action: async () => {
        if (!(await pasteText(editor))) emit("notify", "info", "El sistema no deja pegar desde el menú; usa Ctrl+V");
      },
    },
    {
      label: "Seleccionar todo",
      icon: SquareDashed,
      shortcut: "Ctrl+A",
      action: () => (editor.dispatch({ selection: { anchor: 0, head: editor.state.doc.length } }), editor.focus()),
    },
    "separator",
    {
      label: "Formato",
      icon: Type,
      children: [
        { label: "Negrita", icon: Bold, shortcut: "Ctrl+B", action: () => toggleWrap(editor, "**") },
        { label: "Cursiva", icon: Italic, shortcut: "Ctrl+I", action: () => toggleWrap(editor, "*") },
        { label: "Tachado", icon: Strikethrough, action: () => toggleWrap(editor, "~~") },
        { label: "Código", icon: Code, shortcut: "Ctrl+E", action: () => toggleWrap(editor, "`") },
        "separator",
        { label: "Enlace", icon: Link, shortcut: "Ctrl+K", action: () => insertLink(editor) },
        { label: "Enlace a nota", icon: Link2, shortcut: "[[", action: () => insertWikiLink(editor) },
      ],
    },
    ...blockActions(editor, editor.state.selection.main.head),
    { label: "Convertir en", icon: Repeat, children: blockItems(editor) },
    {
      label: "Insertar",
      disabled: insideFormula(editor.state.doc, editor.state.selection.main.head),
      icon: Plus,
      children: slashCommands.map((c) => ({
        icon: c.icon,
        label: c.label,
        disabled: uploading.value && (c.icon === Images || c.icon === ImagePlus),
        action: () => c.run(editor),
      })),
    },
    "separator",
    { label: "Deshacer", icon: Undo2, shortcut: "Ctrl+Z", action: () => (undo(editor), editor.focus()) },
    { label: "Rehacer", icon: Redo2, shortcut: "Ctrl+Mayús+Z", action: () => (redo(editor), editor.focus()) },
  );
  menu.open(event, items);
  return true;
}

function openBlockMenu(event: MouseEvent) {
  if (!view) return;
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const actions = blockActions(view, view.state.selection.main.head);
  menu.openAt(rect.left, rect.bottom + 4, [...actions, "separator", ...blockItems(view)]);
}

// ---------- Salir de un bloque ----------
// Tablas, código, fórmulas, diagramas y separadores se pintan como widget: si
// no hay una línea debajo, el cursor no tiene dónde ir. Se deja una línea en
// blanco (en GFM, sin ella el texto sería otra fila de la tabla) y una línea
// vacía para seguir escribiendo.

/** Cambios para dejar una línea editable tras el bloque que acaba en la línea `lastNumber`. */
function lineAfterBlock(state: EditorState, lastNumber: number): TransactionSpec {
  const { doc, lineBreak: nl } = state;
  const last = doc.line(lastNumber);
  let blanks = 0;
  while (lastNumber + blanks < doc.lines && !doc.line(lastNumber + blanks + 1).text.trim()) blanks++;
  const hasMore = lastNumber + blanks < doc.lines;
  // Bloque · blanco · cursor · (blanco · lo que siga): sin el último blanco, lo
  // escrito se uniría al párrafo de abajo.
  const needed = hasMore ? 3 : 2;
  if (blanks >= needed) return { selection: { anchor: doc.line(lastNumber + 2).from }, scrollIntoView: true };
  return { changes: { from: last.to, insert: nl.repeat(needed - blanks) }, selection: { anchor: last.to + 2 }, scrollIntoView: true };
}

/** Última línea no vacía en o antes de `pos`. */
function lastFilledLine(state: EditorState, pos: number) {
  let line = state.doc.lineAt(pos);
  while (line.number > 1 && !line.text.trim()) line = state.doc.line(line.number - 1);
  return line;
}

/** Si un bloque con widget termina en esa línea, la especificación para salir de él. */
function exitBlockAt(state: EditorState, pos: number): TransactionSpec | null {
  const line = lastFilledLine(state, pos);
  const ends = previewBlocks(state.doc.toString()).some((b) => state.doc.lineAt(b.to).number === line.number);
  return ends ? lineAfterBlock(state, line.number) : null;
}

/** Tras pegar Markdown que termina en un bloque, el cursor queda en una línea nueva debajo. */
const exitPastedBlock = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || !tr.isUserEvent("input.paste")) return tr;
  let end = -1;
  tr.changes.iterChanges((_fromA, _toA, _fromB, toB, text) => {
    if (text.length) end = toB;
  });
  if (end < 0) return tr;
  const spec = exitBlockAt(tr.state, end);
  return spec ? [tr, { ...spec, sequential: true }] : tr;
});

/** Si la nota termina en un bloque, prepara la línea de debajo (clic bajo el texto). */
const trailingBlockSpec = (state: EditorState) => exitBlockAt(state, state.doc.length);

// Texto con dibujos de caja (árboles de carpetas, diagramas ASCII): sin
// valla de código, el Markdown lo deshace. Se pega ya dentro de ``` … ```.
const boxDrawing = /[\u2500-\u257F]/;
function looksLikeAsciiArt(text: string) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  return lines.length >= 2 && lines.filter((l) => boxDrawing.test(l)).length >= 2 && !/^\s*(```|~~~)/m.test(text);
}

function insideCode(state: EditorState, pos: number) {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent)
    if (["FencedCode", "CodeBlock", "InlineCode"].includes(node.name)) return true;
  return false;
}

function pasteAsCodeBlock(editor: EditorView, text: string) {
  const { state } = editor;
  const nl = state.lineBreak;
  const { from, to } = state.selection.main;
  const before = state.sliceDoc(state.doc.lineAt(from).from, from).trim() ? nl : "";
  const after = state.sliceDoc(to, state.doc.lineAt(to).to).trim() ? nl : "";
  const body = text.replace(/\r?\n/g, nl).replace(/\s+$/, "");
  const insert = `${before}\`\`\`${nl}${body}${nl}\`\`\`${after}`;
  editor.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.slice(0, insert.length - after.length).replace(/\r\n/g, "\n").length },
    userEvent: "input.paste",
    scrollIntoView: true,
  });
}

// ---------- Estado de CodeMirror ----------

function createState(id: string, content: string) {
  const initial = EditorState.create({
    doc: content,
    extensions: [
      EditorState.lineSeparator.of(content.includes("\r\n") ? "\r\n" : "\n"),
      markdown({ extensions: [GFM] }),
      history(),
      EditorState.phrases.of({ "Fold line": "Plegar", "Unfold line": "Desplegar" }),
      codeFolding({
        preparePlaceholder: (state, range) => state.doc.lineAt(range.to).number - state.doc.lineAt(range.from).number,
        placeholderDOM(_view, expand, count) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "cm-foldPlaceholder";
          button.textContent = count === 1 ? "1 línea" : count + " líneas";
          button.title = "Desplegar";
          button.onmousedown = (event) => event.preventDefault();
          button.onclick = expand;
          return button;
        },
      }),
      foldGutter({ openText: "⌄", closedText: "›" }),
      drawSelection(),
      highlightActiveLine(),
      EditorView.lineWrapping,
      syntaxHighlighting(markdownHighlightStyle),
      placeholder("Escribe algo, o pulsa «/» para insertar títulos, listas, imágenes, tablas…"),
      sourceNote.of(id),
      liveDecorations,
      exitPastedBlock,
      autocompletion({
        override: [completions],
        icons: false,
        activateOnTypingDelay: 60,
        optionClass: () => "ctx-item",
        addToOptions: [{ position: 20, render: completionIcon }],
      }),
      keymap.of([
        { key: "Mod-k", run: (v) => (insertLink(v), true) },
        { key: "Mod-b", run: (v) => (toggleWrap(v, "**"), true) },
        { key: "Mod-i", run: (v) => (toggleWrap(v, "*"), true) },
        { key: "Mod-e", run: (v) => (toggleWrap(v, "`"), true) },
        { key: "Mod-Shift-x", run: (v) => (toggleWrap(v, "~~"), true) },
        { key: "Mod-Alt-1", run: (v) => (setBlock(v, "h1"), true) },
        { key: "Mod-Alt-2", run: (v) => (setBlock(v, "h2"), true) },
        { key: "Mod-Alt-3", run: (v) => (setBlock(v, "h3"), true) },
        { key: "Mod-Alt-0", run: (v) => (setBlock(v, "paragraph"), true) },
        ...completionKeymap,
        ...foldKeymap,
        ...markdownKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        indentWithTab,
      ]),
      EditorView.contentAttributes.of({ "aria-label": "Contenido de la nota", "aria-multiline": "true", spellcheck: "true", lang: "es" }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged || update.selectionSet) hidePreview();
        if (
          props.typewriter &&
          !restoring &&
          update.view.hasFocus &&
          update.selectionSet &&
          update.state.selection.main.empty &&
          update.transactions.some((tr) => tr.isUserEvent("input") || tr.isUserEvent("delete") || tr.isUserEvent("select.keyboard"))
        ) {
          update.view.requestMeasure({
            key: scrollElement,
            read(editor) {
              const canvas = scrollElement();
              const cursor = editor.coordsAtPos(editor.state.selection.main.head);
              if (!canvas || !cursor) return 0;
              const bounds = canvas.getBoundingClientRect();
              return (cursor.top + cursor.bottom - bounds.top - bounds.bottom) / 2;
            },
            write(delta) {
              if (Math.abs(delta) > 1) scrollElement()?.scrollBy(0, delta);
            },
          });
        }
        if (update.docChanged && !restoring) emit("change", id, update.state.sliceDoc());
        if (update.selectionSet || update.docChanged || update.focusChanged || update.geometryChanged) updateBubble();
      }),
      EditorView.domEventHandlers({
        focus: (_e, editor) => void editor.dispatch({ effects: focusEffect.of(true) }),
        blur: (_e, editor) => {
          editor.dispatch({ effects: focusEffect.of(false) });
          bubble.visible = false;
        },
        paste: (event, editor) => {
          if (!hasImage(event.clipboardData?.files)) {
            const text = event.clipboardData?.getData("text/plain") ?? "";
            if (
              !looksLikeAsciiArt(text) ||
              insideFormula(editor.state.doc, editor.state.selection.main.from) ||
              insideCode(editor.state, editor.state.selection.main.from)
            )
              return false;
            event.preventDefault();
            pasteAsCodeBlock(editor, text);
            return true;
          }
          event.preventDefault();
          void insertImages(Array.from(event.clipboardData!.files));
          return true;
        },
        drop: (event, editor) => {
          if (!hasImage(event.dataTransfer?.files)) return false;
          event.preventDefault();
          const pos = editor.posAtCoords({ x: event.clientX, y: event.clientY }) ?? undefined;
          void insertImages(Array.from(event.dataTransfer!.files), pos);
          return true;
        },
        // Un enlace ya renderizado se sigue con un clic (como en Obsidian y Notion);
        // si su Markdown está a la vista (cursor dentro), el clic edita. Ctrl+clic siempre lo sigue.
        mousedown: (event, editor) => {
          if (event.button !== 0) return false;
          const link = linkAt(editor, event.target as HTMLElement);
          if (!link) return false;
          const editing = editor.hasFocus && selectionTouches(editor.state, link.from, link.to);
          if (editing && !(event.ctrlKey || event.metaKey)) return false;
          event.preventDefault();
          followLink(link);
          return true;
        },
        contextmenu: (event, editor) => editorMenu(event, editor),
      }),
    ],
  });
  if (props.sourceMode || !content.includes("]-")) return initial;
  const folds: ReturnType<typeof foldEffect.of>[] = [];
  syntaxTree(initial).iterate({
    enter({ name, from, to }) {
      if (name !== "Blockquote") return;
      const first = initial.doc.lineAt(from);
      if (first.to < to && readCallout(first.text.slice(from - first.from + 1))?.fold === "-") {
        folds.push(foldEffect.of({ from: first.to, to }));
      }
    },
  });
  return folds.length ? initial.update({ effects: folds }).state : initial;
}

function scrollElement() {
  return host.value?.closest<HTMLElement>(".main-canvas");
}

function remember() {
  if (view && currentId) sessions.set(currentId, { state: view.state, scroll: scrollElement()?.scrollTop || 0 });
}

/** Sincroniza CodeMirror con las props: cambio de nota, cambios externos y modo. */
function sync() {
  if (!view) return;
  restoring = true;
  try {
    if (currentId !== props.fileId) {
      endDrag();
      hidePreview();
      remember();
      currentId = props.fileId;
      const cached = sessions.get(currentId);
      view.setState(cached?.state || createState(currentId, props.content));
      bubble.visible = plus.visible = false;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = scrollElement();
        if (el) el.scrollTop = cached?.scroll || 0;
      });
    }
    if (view.state.sliceDoc() !== props.content) {
      const anchor = Math.min(view.state.selection.main.anchor, props.content.length);
      const head = Math.min(view.state.selection.main.head, props.content.length);
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: props.content }, selection: { anchor, head }, annotations: external });
    }
    const effects: StateEffect<unknown>[] = [liveModeEffect.of(!props.sourceMode), focusEffect.of(view.hasFocus)];
    if (props.sourceMode && view.state.field(liveDecorations).enabled) {
      foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
        effects.push(unfoldEffect.of({ from, to }));
      });
    }
    view.dispatch({ effects });
  } finally {
    restoring = false;
  }
}

const onCanvasScroll = () => {
  if (!drag) plus.visible = false;
  hidePreview();
  updateBubble();
};
onMounted(() => {
  currentId = props.fileId;
  view = new EditorView({ state: createState(currentId, props.content), parent: host.value });
  sync();
  scrollElement()?.addEventListener("scroll", onCanvasScroll, { passive: true });
});
watch(() => [props.fileId, props.content, props.sourceMode], sync, { flush: "post" });
watch(
  () => props.openFileIds,
  (ids) => {
    for (const id of sessions.keys()) if (!ids.includes(id)) sessions.delete(id);
  },
);
onBeforeUnmount(() => {
  endDrag();
  hidePreview();
  cancelAnimationFrame(frame);
  scrollElement()?.removeEventListener("scroll", onCanvasScroll);
  view?.destroy();
  sessions.clear();
});
defineExpose({
  properties(old: string, insert: string) {
    if (!view) return;
    const to = old.replace(/\r\n/g, "\n").length;
    if (view.state.sliceDoc(0, to) !== old) return;
    const length = insert.replace(/\r\n/g, "\n").length;
    view.dispatch({
      changes: { from: 0, to, insert },
      selection: { anchor: Math.min(length + (old && insert ? 1 : 0), view.state.doc.length - to + length) },
      annotations: isolateHistory.of("full"),
    });
  },
  focus: () => view?.focus(),
  /** Desplaza la vista para dejar `pos` arriba, sin mover el cursor (el esquema lo usa). */
  scrollToPos: (pos: number) => {
    if (!view) return;
    const at = Math.min(pos, view.state.doc.length);
    const effects = [EditorView.scrollIntoView(at, { y: "start", yMargin: 24 })];
    foldedRanges(view.state).between(at, at, (from, to) => {
      if (from < at) effects.push(unfoldEffect.of({ from, to }));
    });
    view.dispatch({ effects });
  },
  /** Coordenada vertical (en pantalla) de la línea que contiene `pos`. */
  topOf: (pos: number) => (view ? view.lineBlockAt(Math.min(pos, view.state.doc.length)).top + view.documentTop : null),
  focusEnd: () => {
    if (!view) return;
    view.focus();
    view.dispatch(trailingBlockSpec(view.state) ?? { selection: { anchor: view.state.doc.length }, scrollIntoView: true });
  },
});
</script>

<template>
  <div
    ref="wrapper"
    class="live-editor"
    :class="{ 'live-editor-source': sourceMode }"
    @click.capture="
      keyboardGrip($event);
      onLayoutLink($event);
    "
    @pointerdown.capture="startDrag"
    @pointermove="moveDrag"
    @pointerup="endDrag"
    @pointercancel="endDrag()"
    @lostpointercapture.self="endDrag()"
    @mousemove="onMouseMove"
    @mouseleave="
      plus.visible = false;
      hidePreview();
    "
    @keydown.esc="hidePreview"
  >
    <button
      v-show="plus.visible && plus.canInsert && !sourceMode"
      type="button"
      class="line-plus"
      :style="{ top: plus.top + 'px' }"
      aria-label="Insertar bloque"
      title="Insertar bloque (o escribe «/»)"
      @mousedown.prevent
      @click="onPlus"
    >
      <Plus :size="16" aria-hidden="true" />
    </button>
    <button
      v-show="plus.visible && !sourceMode"
      class="line-plus block-grip"
      type="button"
      :style="{ top: plus.top + 'px' }"
      title="Arrastra para mover. Mayús + clic selecciona hasta este bloque"
      aria-label="Acciones del bloque"
    >
      <GripVertical :size="15" />
    </button>
    <div v-if="dropTop !== undefined" class="drop-rule" :style="{ top: dropTop + 'px' }"></div>
    <Teleport to="body"
      ><div
        v-if="ghost.active"
        class="drag-preview"
        aria-hidden="true"
        :style="{ left: 'clamp(8px,' + (ghost.x + 14) + 'px,100vw - 242px)', top: 'clamp(8px,' + (ghost.y + 14) + 'px,100vh - 46px)' }"
      >
        <GripVertical :size="15" /><span>{{ ghost.text }}</span>
      </div></Teleport
    >
    <div ref="host"></div>

    <Teleport to="body">
      <Transition name="note-peek">
        <aside v-if="preview" class="note-preview" :style="{ left: preview.x + 'px', top: preview.y + 'px' }">
          <small v-if="preview.path">{{ preview.path }}</small>
          <strong>{{ preview.title }}</strong>
          <p>{{ preview.excerpt }}</p>
          <div v-if="preview.tags.length" class="preview-tags">
            <span v-for="tag in preview.tags.slice(0, 3)" :key="tag">#{{ tag }}</span>
            <span v-if="preview.tags.length > 3">+{{ preview.tags.length - 3 }}</span>
          </div>
        </aside>
      </Transition>
      <div
        v-show="bubble.visible"
        class="format-bubble"
        role="toolbar"
        aria-label="Formato de la selección"
        :style="{ left: bubble.x + 'px', top: bubble.y + 'px' }"
        @mousedown.prevent
      >
        <button type="button" class="bubble-text" title="Convertir en…" @click="openBlockMenu">Convertir en ▾</button>
        <span class="bubble-sep" aria-hidden="true"></span>
        <button type="button" aria-label="Negrita" title="Negrita (Ctrl+B)" @click="view && toggleWrap(view, '**')">
          <Bold :size="15" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Cursiva" title="Cursiva (Ctrl+I)" @click="view && toggleWrap(view, '*')">
          <Italic :size="15" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Tachado" title="Tachado (Ctrl+Mayús+X)" @click="view && toggleWrap(view, '~~')">
          <Strikethrough :size="15" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Código" title="Código (Ctrl+E)" @click="view && toggleWrap(view, '`')"><Code :size="15" aria-hidden="true" /></button>
        <span class="bubble-sep" aria-hidden="true"></span>
        <button type="button" aria-label="Enlace" title="Enlace (Ctrl+K)" @click="view && insertLink(view)"><Link :size="15" aria-hidden="true" /></button>
        <button type="button" aria-label="Enlace a nota" title="Enlace a nota [[ ]]" @click="view && insertWikiLink(view)">
          <Link2 :size="15" aria-hidden="true" />
        </button>
      </div>
    </Teleport>
  </div>
</template>
