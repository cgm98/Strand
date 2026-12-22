<script setup lang="ts">
import Konva from "konva";
import { ref, onMounted, onBeforeUnmount, computed, watch } from "vue";
import {
  MousePointer2,
  Hand,
  PenLine,
  Square,
  Circle,
  ArrowUpRight,
  StickyNote,
  Undo2,
  Redo2,
  Trash2,
  LocateFixed,
  ImagePlus,
  Group,
  Ungroup,
  BringToFront,
  SendToBack,
} from "lucide-vue-next";
import { api, errorMessage } from "../../lib/api";
import { fileName, type Config, yaml } from "../../lib/visual";
import Modal from "../Modal.vue";
import MediaView from "./MediaView.vue";
import { canvasPDF } from "../../lib/visualExport";
const props = defineProps<{ config: Config }>();
const emit = defineEmits<{ update: [config: Config] }>();
type Item = {
  id: string;
  kind: string;
  x: number;
  y: number;
  color: string;
  sx: number;
  sy: number;
  text?: string;
  points?: number[];
  group?: string;
  file?: string;
  from?: string;
  to?: string;
};
const opened = ref<string>();
const root = ref<HTMLDivElement>();
const error = ref(""),
  tool = ref("select"),
  color = ref("#bc572c"),
  label = ref("Idea");
const selected = ref<string[]>([]),
  items = ref<Item[]>([]),
  history = ref<string[]>([]),
  cursor = ref(-1);
const format = ref<"png" | "svg" | "pdf">("png");
const snap = ref(true),
  zoom = ref(1),
  busy = ref(false),
  upload = ref<HTMLInputElement>();
const tools = [
  ["select", "Seleccionar", MousePointer2],
  ["hand", "Mover vista", Hand],
  ["pen", "Lápiz", PenLine],
  ["rect", "Rectángulo", Square],
  ["circle", "Círculo", Circle],
  ["text", "Nota adhesiva", StickyNote],
  ["arrow", "Conectar", ArrowUpRight],
] as const;
let stage: Konva.Stage, layer: Konva.Layer, transformer: Konva.Transformer, observer: ResizeObserver;
let drawing: Item | undefined;
const images = new Map<string, HTMLImageElement>();
let alive = true;
const picked = computed(() => items.value.filter((t) => selected.value.includes(t.id)));
const vertices = computed(() => items.value.filter((t) => t.kind !== "arrow"));
const mini = computed(() => {
  const xs = vertices.value.map((t) => t.x),
    ys = vertices.value.map((t) => t.y);
  const x = Math.min(...xs, 0),
    y = Math.min(...ys, 0);
  return [x - 25, y - 25, Math.max(...xs, 0) - x + 240, Math.max(...ys, 0) - y + 180].join(" ");
});
function valid(v: Item) {
  return (
    v &&
    ["rect", "circle", "text", "pen", "arrow", "file"].includes(v.kind) &&
    typeof v.id === "string" &&
    /^[\w-]{1,80}$/.test(v.id) &&
    /^#[a-f\d]{6}$/i.test(v.color) &&
    [v.x, v.y, v.sx, v.sy].every((n) => Number.isFinite(n) && Math.abs(n) < 1e7) &&
    (!v.points || (Array.isArray(v.points) && v.points.every(Number.isFinite))) &&
    v.sx > 0 &&
    v.sy > 0 &&
    (v.file === undefined || typeof v.file === "string") &&
    (v.text === undefined || typeof v.text === "string")
  );
}
function checkpoint() {
  const value = JSON.stringify(items.value);
  if (value === history.value[cursor.value]) return;
  history.value.splice(cursor.value + 1);
  history.value.push(value);
  if (history.value.length > 40) history.value.shift();
  cursor.value = history.value.length - 1;
  apply();
}
function go(offset: number) {
  cursor.value += offset;
  items.value = JSON.parse(history.value[cursor.value]);
  selected.value = [];
  paint();
  apply();
}
function center(t: Item) {
  return { x: t.x + 80 * t.sx, y: t.y + 48 * t.sy };
}
function edges() {
  for (const edge of items.value.filter((t) => t.kind === "arrow")) {
    const a = items.value.find((t) => t.id === edge.from),
      b = items.value.find((t) => t.id === edge.to);
    if (!a || !b) continue;
    const p = center(a),
      q = center(b),
      dx = q.x - p.x,
      dy = q.y - p.y;
    const r = Math.min(0.45, 1 / Math.max(Math.abs(dx / (80 * b.sx)), Math.abs(dy / (48 * b.sy))));
    const arrow = layer.findOne("#" + edge.id) as Konva.Arrow;
    arrow?.points([p.x, p.y, q.x - r * dx, q.y - r * dy]);
  }
}
function select(ids: string[]) {
  selected.value = ids;
  const nodes = ids.map((id) => layer.findOne("#" + id)).filter((n): n is Konva.Node => !!n);
  transformer.nodes(nodes.filter((n) => n.getClassName() !== "Arrow"));
  if (picked.value.length === 1 && picked.value[0].kind === "text") label.value = picked.value[0].text ?? "";
}
function shape(t: Item): Konva.Shape | Konva.Group {
  const params = {
    id: t.id,
    x: t.x,
    y: t.y,
    scaleX: t.sx,
    scaleY: t.sy,
    stroke: t.color,
    strokeWidth: 2,
    draggable: t.kind !== "arrow" && tool.value === "select",
  };
  if (t.kind === "arrow") return new Konva.Arrow({ ...params, points: [], fill: t.color, hitStrokeWidth: 12 });
  if (t.kind === "pen") return new Konva.Line({ ...params, points: t.points || [], lineCap: "round", lineJoin: "round", hitStrokeWidth: 10 });
  if (t.kind === "circle") return new Konva.Ellipse({ ...params, radiusX: 80, radiusY: 48, offsetX: -80, offsetY: -48, fill: t.color + "33" });
  if (t.kind === "file" && t.file && images.has(t.file))
    return new Konva.Image({ ...params, image: images.get(t.file), width: 160, height: 96, strokeWidth: 0 });
  if (t.kind === "text" || t.kind === "file") {
    const group = new Konva.Group(params);
    group.add(new Konva.Rect({ width: 160, height: 96, cornerRadius: 8, fill: t.color }));
    group.add(new Konva.Text({ text: t.text || "Archivo", width: 160, height: 96, padding: 12, lineHeight: 1.35, fontSize: 15, ellipsis: true, fill: "#fff" }));
    return group;
  }
  return new Konva.Rect({ ...params, width: 160, height: 96, cornerRadius: 8, fill: t.color + "33" });
}
function paint() {
  if (!layer) return;
  transformer.nodes([]);
  transformer.remove();
  layer.destroyChildren();
  for (const t of items.value) {
    const object = shape(t);
    layer.add(object);
    const node: Konva.Node = object;
    if (t.kind === "arrow") node.moveToBottom();
    if (t.file)
      node.on("dblclick dbltap", () => {
        opened.value = t.file;
      });
    node.on("pointerdown", (e) => {
      if (tool.value !== "select" && tool.value !== "arrow") return;
      e.cancelBubble = true;
      if (tool.value === "arrow") {
        const first = selected.value[0];
        if (t.kind === "arrow") return;
        if (first && first !== t.id && items.value.find((item) => item.id === first)?.kind !== "arrow") {
          items.value.push({ ...base("arrow", 0, 0), from: first, to: t.id });
          select([]);
          checkpoint();
          tool.value = "select";
          paint();
        } else select([t.id]);
        return;
      }
      const ids = t.group ? items.value.filter((it) => it.group === t.group).map((it) => it.id) : [t.id];
      if (e.evt.shiftKey) select([...new Set([...selected.value, ...ids])]);
      else if (!selected.value.includes(t.id)) select(ids);
    });
    node.on("dragmove transform", () => {
      if (snap.value && !node.isDragging()) return;
      if (snap.value) node.position({ x: Math.round(node.x() / 10) * 10, y: Math.round(node.y() / 10) * 10 });
      t.x = node.x();
      t.y = node.y();
      t.sx = node.scaleX();
      t.sy = node.scaleY();
      edges();
    });
    node.on("dragend transformend", () => {
      for (const item of picked.value) {
        const n = layer.findOne("#" + item.id);
        if (n) {
          item.x = n.x();
          item.y = n.y();
          item.sx = n.scaleX();
          item.sy = n.scaleY();
        }
      }
      edges();
      checkpoint();
    });
  }
  edges();
  layer.add(transformer);
  select(selected.value);
  layer.batchDraw();
}
function base(kind: string, x: number, y: number): Item {
  return { id: crypto.randomUUID(), kind, x, y, color: color.value, sx: 1, sy: 1 };
}
function start(e: Konva.KonvaEventObject<PointerEvent>) {
  if (e.target !== stage && tool.value !== "pen") return;
  select([]);
  if (["select", "hand", "arrow"].includes(tool.value)) return;
  const p = stage.getRelativePointerPosition()!;
  const t = base(tool.value, p.x, p.y);
  if (t.kind === "text") t.text = label.value;
  if (t.kind === "pen") {
    t.points = [0, 0];
    drawing = t;
  }
  items.value.push(t);
  paint();
  if (!drawing) {
    select([t.id]);
    checkpoint();
    tool.value = "select";
  }
}
function move() {
  if (!drawing) return;
  const p = stage.getRelativePointerPosition()!;
  const points = drawing.points!;
  if (points.length >= 12000) return;
  points.push(Math.round(p.x - drawing.x), Math.round(p.y - drawing.y));
  (layer.findOne("#" + drawing.id) as Konva.Line).points(points.slice());
}
function end() {
  if (drawing) {
    drawing = undefined;
    checkpoint();
  }
}
function modify(action: string) {
  const group = crypto.randomUUID();
  if (action === "remove") {
    items.value = items.value.filter((t) => ![t.id, t.from, t.to].some((id) => id && selected.value.includes(id)));
    selected.value = [];
  } else if (action === "front" || action === "back") {
    const rest = items.value.filter((t) => !selected.value.includes(t.id));
    items.value = action === "front" ? [...rest, ...picked.value] : [...picked.value, ...rest];
  } else
    for (const t of picked.value) {
      if (action === "group") t.group = group;
      if (action === "ungroup") delete t.group;
      if (action === "color") t.color = color.value;
      if (action === "label" && t.kind === "text") t.text = label.value;
    }
  paint();
  checkpoint();
}
function scale(factor: number) {
  const old = stage.scaleX(),
    next = Math.min(5, Math.max(0.08, old * factor));
  const p = stage.getPointerPosition() ?? { x: stage.width() / 2, y: stage.height() / 2 };
  stage.position({ x: p.x - ((p.x - stage.x()) * next) / old, y: p.y - ((p.y - stage.y()) * next) / old });
  stage.scale({ x: next, y: next });
  zoom.value = next;
}
function fit() {
  select([]);
  const rect = layer.getClientRect({ relativeTo: stage });
  if (!rect.width || !rect.height) return;
  const s = Math.min(1, (stage.width() - 32) / rect.width, (stage.height() - 32) / rect.height);
  zoom.value = s;
  stage.scale({ x: s, y: s });
  stage.position({ x: (stage.width() - rect.width * s) / 2 - rect.x * s, y: (stage.height() - rect.height * s) / 2 - rect.y * s });
}
async function loadImage(file: string) {
  if (images.has(file)) return;
  const name = fileName(file);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([await api.mediaBytes(name)]));
  try {
    img.src = url;
    await img.decode();
    images.set(file, img);
    if (alive) paint();
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function addFile(e: Event) {
  const el = e.target as HTMLInputElement,
    file = el.files?.[0];
  el.value = "";
  if (!file) return;
  busy.value = true;
  try {
    if (file.size > 20971520) throw Error("El archivo supera 20 MB.");
    const name = await api.saveAttachment(new Uint8Array(await file.arrayBuffer()));
    const link = "[Archivo](attachments/" + name + ")";
    const t = base("file", (stage.width() / 2 - stage.x()) / zoom.value - 80, (stage.height() / 2 - stage.y()) / zoom.value - 48);
    t.file = link;
    t.text = file.name;
    items.value.push(t);
    checkpoint();
    paint();
    if (/\.(jpg|png|webp|gif)$/i.test(name)) await loadImage(link);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
function boardSVG() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  type Attrs = Record<string, string | number>;
  function add(parent: SVGElement, tag: string, attributes: Attrs) {
    const node = document.createElementNS(svg.namespaceURI, tag) as SVGElement;
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    parent.append(node);
    return node;
  }
  svg.setAttribute("viewBox", "0 0 " + stage.width() + " " + stage.height());
  svg.setAttribute("width", String(stage.width()));
  svg.setAttribute("height", String(stage.height()));
  const group = add(svg, "g", { transform: "translate(" + stage.x() + " " + stage.y() + ") scale(" + stage.scaleX() + ")" });
  for (const node of layer.getChildren()) {
    const t = items.value.find((it) => it.id === node.id());
    if (!t) continue;
    if (t.kind === "arrow") {
      const [x, y, u, v] = (node as Konva.Arrow).points();
      if (![x, y, u, v].every(Number.isFinite)) continue;
      add(group, "line", { x1: x, y1: y, x2: u, y2: v, stroke: t.color, "stroke-width": 2 });
      add(group, "path", {
        d: "M0 0 L-10 -5 L-10 5Z",
        fill: t.color,
        transform: "translate(" + u + " " + v + ") rotate(" + (Math.atan2(v - y, u - x) * 180) / Math.PI + ")",
      });
      continue;
    }
    const row = add(group, "g", { transform: "translate(" + t.x + " " + t.y + ") scale(" + t.sx + " " + t.sy + ")" });
    const common = { stroke: t.color, "stroke-width": 2, fill: t.color, "fill-opacity": 0.2 };
    if (t.kind === "rect") add(row, "rect", { ...common, width: 160, height: 96, rx: 8 });
    else if (t.kind === "circle") add(row, "ellipse", { ...common, cx: 80, cy: 48, rx: 80, ry: 48 });
    else if (t.kind === "pen")
      add(row, "polyline", { points: t.points?.join(" ") ?? "", stroke: t.color, "stroke-width": 2, fill: "none", "stroke-linecap": "round" });
    else if (t.kind === "file" && t.file && images.has(t.file)) add(row, "image", { width: 160, height: 96, href: node.toDataURL({ pixelRatio: 2 }) });
    else {
      add(row, "rect", { width: 160, height: 96, rx: 8, fill: t.color });
      const text = add(row, "text", { fill: "white", "font-size": 15, "font-family": "sans-serif" });
      const lines = (t.text || "Archivo").match(/.{1,16}/gu) ?? [];
      lines.slice(0, 4).forEach((line, i) => {
        add(text, "tspan", { x: 12, y: 25 + i * 19 }).textContent = line;
      });
    }
  }
  return new TextEncoder().encode(new XMLSerializer().serializeToString(svg));
}

async function output() {
  try {
    select([]);
    layer.draw();
    if (format.value === "svg") {
      await api.exportVisual("svg", boardSVG());
      return;
    }
    const canvas = stage.toCanvas({ pixelRatio: 2 });
    const ctx = canvas.getContext("2d")!;
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = getComputedStyle(root.value!).getPropertyValue("--bg").trim();
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (format.value === "pdf") await api.exportVisual("pdf", canvasPDF(canvas));
    else
      await api.exportVisual(
        "png",
        Uint8Array.from(atob(canvas.toDataURL().split(",")[1]), (c) => c.charCodeAt(0)),
      );
  } catch (e) {
    error.value = errorMessage(e);
  }
}
function apply() {
  const config = { ...props.config, items: items.value };
  try {
    if (yaml(config).length > 500000) throw Error("El dibujo supera el tamaño máximo. Simplifica algunos trazos.");
    if (items.value.length > 1500) throw Error("Máximo de 1500 objetos por pizarra.");
    emit("update", config);
  } catch (e) {
    error.value = errorMessage(e);
  }
}
watch(tool, () => {
  stage.draggable(tool.value === "hand");
  select([]);
  paint();
});
onMounted(() => {
  if (!root.value) return;
  const data = props.config.items;
  if (!Array.isArray(data) || data.length > 1500 || !data.every(valid) || new Set(data.map((t) => t.id)).size !== data.length) {
    error.value = "Configuración de pizarra inválida.";
    return;
  }
  items.value = JSON.parse(JSON.stringify(data));
  stage = new Konva.Stage({ container: root.value, width: root.value.clientWidth, height: root.value.clientHeight });
  layer = new Konva.Layer();
  transformer = new Konva.Transformer({ rotateEnabled: false, flipEnabled: false, anchorSize: 7, ignoreStroke: true });
  stage.add(layer);
  stage.on("pointerdown", start);
  stage.on("pointermove", move);
  stage.on("pointerup pointerleave pointercancel", end);
  stage.on("wheel", (e) => {
    e.evt.preventDefault();
    scale(e.evt.deltaY < 0 ? 1.1 : 1 / 1.1);
  });
  observer = new ResizeObserver(() => {
    if (root.value) stage.size({ width: root.value.clientWidth, height: root.value.clientHeight });
  });
  observer.observe(root.value);
  history.value = [JSON.stringify(items.value)];
  cursor.value = 0;
  paint();
  fit();
  for (const t of items.value) if (t.file && /\.(jpg|png|webp|gif)\)$/i.test(t.file)) void loadImage(t.file).catch((e) => (error.value = errorMessage(e)));
});
onBeforeUnmount(() => {
  alive = false;
  observer?.disconnect();
  stage?.destroy();
});
</script>
<template>
  <div>
    <Modal v-if="opened" title="Archivo de la pizarra" expandable @close="opened = undefined"
      ><div class="strand-visual enlarged"><MediaView :config="{ file: opened }" /></div
    ></Modal>
    <div v-if="cursor >= 0" class="visual-tools">
      <button v-for="[id, title, icon] in tools" :key="id" class="icon-btn" :title="title" :aria-label="title" :aria-pressed="tool === id" @click="tool = id">
        <component :is="icon" :size="16" />
      </button>
      <input v-model="color" type="color" aria-label="Color" @change="modify('color')" />
      <input ref="upload" hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/webm" @change="addFile" />
      <button class="icon-btn" title="Añadir archivo" :disabled="busy" @click="upload?.click()"><ImagePlus :size="16" /></button>
      <button class="icon-btn" title="Deshacer" :disabled="cursor <= 0" @click="go(-1)"><Undo2 :size="15" /></button>
      <button class="icon-btn" title="Rehacer" :disabled="cursor >= history.length - 1" @click="go(1)"><Redo2 :size="15" /></button>
      <button class="icon-btn" title="Encuadrar" @click="fit"><LocateFixed :size="15" /></button>
      <span>{{ Math.round(zoom * 100) }} %</span><label><input v-model="snap" type="checkbox" />Ajustar</label>
      <small v-if="busy">Importando…</small>
    </div>
    <div v-if="picked.length || tool === 'text'" class="visual-tools">
      <input
        v-if="tool === 'text' || picked.some((i) => i.kind === 'text')"
        v-model="label"
        class="field"
        placeholder="Texto"
        aria-label="Texto adhesivo"
        @change="modify('label')"
      />
      <button v-if="picked.length > 1" title="Agrupar" @click="modify('group')"><Group :size="16" /></button>
      <button v-if="picked.some((i) => i.group)" title="Desagrupar" @click="modify('ungroup')"><Ungroup :size="16" /></button>
      <button title="Al frente" @click="modify('front')"><BringToFront :size="16" /></button>
      <button title="Al fondo" @click="modify('back')"><SendToBack :size="16" /></button>
      <button title="Eliminar selección" @click="modify('remove')"><Trash2 :size="16" /></button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div ref="root" class="drawing" :class="tool" />
    <div v-if="cursor >= 0" class="visual-tools">
      <svg v-if="vertices.length" class="mini" :viewBox="mini">
        <rect v-for="t in vertices" :key="t.id" :x="t.x" :y="t.y" :width="160 * t.sx" :height="96 * t.sy" :fill="t.color" />
      </svg>
      <span>{{ tool === "arrow" ? "Elige dos objetos para conectarlos." : "Mayús + clic para seleccionar varios objetos." }}</span>
      <select v-model="format" class="field" aria-label="Formato">
        <option>png</option>
        <option>svg</option>
        <option>pdf</option>
      </select>
      <button class="btn" @click="output">Exportar vista</button>
    </div>
  </div>
</template>
<style scoped>
.drawing {
  height: var(--visual-height);
  overflow: hidden;
  touch-action: none;
  background: radial-gradient(var(--border) 1px, transparent 1px) 0 0/20px 20px var(--surface);
  border-radius: 8px;
}
.hand {
  cursor: grab;
}
.pen,
.arrow,
.rect,
.text,
.circle {
  cursor: crosshair;
}
button[aria-pressed="true"] {
  background: var(--primary-soft);
  color: var(--primary);
}
input[type="color"] {
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
}
.mini {
  height: 44px;
  width: 88px;
  border: 1px solid var(--border);
  margin-right: auto;
}
</style>
