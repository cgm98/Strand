<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Link2, X, Minus, Plus, LocateFixed, Network } from "lucide-vue-next";
import Modal from "./Modal.vue";
import { spaceKey } from "../lib/spaces";
import { api, errorMessage } from "../lib/api";
import type { Card } from "../lib/library";
const props = defineProps<{ cards: Card[]; active: string | null }>();
const emit = defineEmits<{ close: []; open: [id: string] }>();
type Tile = { id: string; x: number; y: number; text: string; note?: string };
type Board = { x: number; y: number; scale: number; tiles: Tile[]; links: [string, string][] };
const key = spaceKey("strand.board.1");
const error = ref("");
function load(): Board {
  const value = localStorage.getItem(key);
  if (value) return JSON.parse(value);
  return { x: 0, y: 0, scale: 1, tiles: [], links: [] };
}
const board = ref(load());
const view = ref<HTMLElement>();
const selected = ref(props.active ?? "");
const source = ref("");
const cards = computed(() => new Map(props.cards.map((c) => [c.id, c])));
const tiles = computed(() => new Map(board.value.tiles.map((t) => [t.id, t])));
const edges = computed(() => board.value.links.map(([a, b]) => ({ a: tiles.value.get(a)!, b: tiles.value.get(b)! })));
let drag: { id: number; x: number; y: number; target: Tile | Board } | undefined;
function start(e: PointerEvent, target: Tile | Board) {
  if (e.button !== 0) return;
  view.value!.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, target };
}
function move(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return;
  const scale = drag.target === board.value ? 1 : board.value.scale;
  drag.target.x += (e.clientX - drag.x) / scale;
  drag.target.y += (e.clientY - drag.y) / scale;
  drag.x = e.clientX;
  drag.y = e.clientY;
}
function zoom(factor: number, event?: WheelEvent) {
  const b = board.value,
    r = view.value!.getBoundingClientRect();
  const x = event ? event.clientX - r.left : r.width / 2,
    y = event ? event.clientY - r.top : r.height / 2;
  const scale = Math.max(0.2, Math.min(3, b.scale * factor));
  b.x = x - ((x - b.x) * scale) / b.scale;
  b.y = y - ((y - b.y) * scale) / b.scale;
  b.scale = scale;
}
function fit() {
  const b = board.value,
    r = view.value!;
  if (!b.tiles.length) return;
  const xs = b.tiles.map((t) => t.x),
    ys = b.tiles.map((t) => t.y);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const w = Math.max(...xs) - minX + 230,
    h = Math.max(...ys) - minY + 156;
  b.scale = Math.max(0.2, Math.min(1, (r.clientWidth - 40) / w, (r.clientHeight - 40) / h));
  b.x = (r.clientWidth - w * b.scale) / 2 - minX * b.scale;
  b.y = (r.clientHeight - h * b.scale) / 2 - minY * b.scale;
}
function add(note?: string) {
  const b = board.value,
    r = view.value!;
  let tile = note ? b.tiles.find((t) => t.note === note) : undefined;
  if (!tile) {
    const x = (r.clientWidth / 2 - b.x) / b.scale - 115,
      y = (r.clientHeight / 2 - b.y) / b.scale - 78;
    tile = { id: crypto.randomUUID(), x, y, note, text: "" };
    while (b.tiles.some((t) => Math.abs(t.x - tile!.x) < 24 && Math.abs(t.y - tile!.y) < 24)) {
      tile.x += 32;
      tile.y += 32;
    }
    b.tiles.push(tile);
  } else {
    b.x = r.clientWidth / 2 - (tile.x + 115) * b.scale;
    b.y = r.clientHeight / 2 - (tile.y + 78) * b.scale;
  }
  return tile;
}
function connect(a: string, b: string) {
  if (a !== b && !board.value.links.some((pair) => pair.includes(a) && pair.includes(b))) board.value.links.push([a, b]);
}
function link(id: string) {
  if (source.value) {
    connect(source.value, id);
    source.value = "";
  } else source.value = id;
}
function remove(tile: Tile) {
  const b = board.value;
  b.links = b.links.filter((pair) => !pair.includes(tile.id));
  b.tiles = b.tiles.filter((t) => t.id !== tile.id);
  source.value = "";
}
async function graph() {
  const id = selected.value;
  if (!id) return;
  try {
    const [out, back] = await Promise.all([api.outgoingLinks(id), api.backlinks(id)]);
    const ids = new Set([...back.map((x) => x.id), ...out.map((x) => x.noteId)]);
    const center = add(id);
    let n = 0;
    for (const target of ids) {
      if (!target || target === id || !cards.value.has(target)) continue;
      const existing = board.value.tiles.find((t) => t.note === target);
      const neighbor = existing ?? add(target);
      if (!existing) {
        neighbor.x = center.x + 300 * (1 + Math.floor(n / 4));
        neighbor.y = center.y + ((n % 4) - 1.5) * 192;
        n++;
      }
      connect(center.id, neighbor.id);
    }
    fit();
  } catch (e) {
    error.value = errorMessage(e);
  }
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(board.value));
    error.value = "";
  } catch {
    error.value = "No se pudo guardar el lienzo. Revisa el espacio disponible.";
  }
}
watch(board, save, { deep: true });
</script>
<template>
  <Modal title="Lienzo" expandable @close="emit('close')">
    <div class="toolbar">
      <button class="btn primary" @click="add()"><Plus :size="14" />Idea</button>
      <select v-model="selected" class="field" aria-label="Nota para el lienzo">
        <option value="">Seleccionar nota…</option>
        <option v-for="c in cards.values()" :key="c.id" :value="c.id">{{ c.title }}</option>
      </select>
      <button class="btn" :disabled="!selected" @click="add(selected)">Añadir nota</button>
      <button class="btn" :disabled="!selected" @click="graph"><Network :size="15" />Con enlaces</button>
      <button class="icon-btn" title="Alejar" @click="zoom(0.8)"><Minus :size="16" /></button>
      <span>{{ Math.round(board.scale * 100) }}%</span>
      <button class="icon-btn" title="Acercar" @click="zoom(1.25)"><Plus :size="16" /></button>
      <button class="icon-btn" title="Encuadrar todo" @click="fit"><LocateFixed :size="16" /></button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div
      ref="view"
      class="viewport"
      :style="{ backgroundPosition: board.x + 'px ' + board.y + 'px', backgroundSize: 24 * board.scale + 'px ' + 24 * board.scale + 'px' }"
      @pointerdown="start($event, board)"
      @pointermove="move"
      @lostpointercapture="drag = undefined"
      @wheel.prevent="zoom($event.deltaY > 0 ? 0.9 : 1.1, $event)"
    >
      <div v-if="!board.tiles.length" class="empty">
        <Network :size="40" /><strong>Empieza con una idea o una nota</strong>Arrastra el fondo para moverte. Usa la rueda para ampliar.
      </div>
      <div class="plane" :style="{ transform: 'translate(' + board.x + 'px,' + board.y + 'px) scale(' + board.scale + ')' }">
        <svg width="1" height="1" overflow="visible">
          <line
            v-for="({ a, b }, i) in edges"
            :key="i"
            :x1="a.x + 115"
            :y1="a.y + 78"
            :x2="b.x + 115"
            :y2="b.y + 78"
            stroke="var(--primary)"
            stroke-width="3"
            @dblclick.stop="board.links.splice(i, 1)"
          />
        </svg>
        <article
          v-for="tile in board.tiles"
          :key="tile.id"
          :class="{ chosen: source === tile.id }"
          :style="{ left: tile.x + 'px', top: tile.y + 'px' }"
          @pointerdown.stop
        >
          <header @pointerdown.stop="start($event, tile)">
            <strong>{{ tile.note ? "Nota" : "Idea" }}</strong>
            <button class="icon-btn" title="Conectar tarjetas" @pointerdown.stop @click="link(tile.id)"><Link2 :size="15" /></button>
            <button class="icon-btn" title="Quitar del lienzo" @pointerdown.stop @click="remove(tile)"><X :size="15" /></button>
          </header>
          <button v-if="tile.note" class="note" :disabled="!cards.has(tile.note)" @click="emit('open', tile.note)">
            <strong>{{ cards.get(tile.note)?.title || "Nota no disponible" }}</strong>{{ cards.get(tile.note)?.preview }}
          </button>
          <textarea v-else v-model="tile.text" aria-label="Texto de la idea" placeholder="Escribe una idea…" @wheel.stop />
        </article>
      </div>
    </div>
    <small>{{
      source
        ? "Pulsa el enlace de otra tarjeta para conectarlas o repite para cancelar."
        : "Arrastra la cabecera para mover. Doble clic en una línea para quitarla."
    }}</small>
  </Modal>
</template>
<style scoped>
.toolbar,
header {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.toolbar select {
  width: min(210px, 100%);
}
.viewport {
  position: relative;
  overflow: hidden;
  touch-action: none;
  flex: 1;
  min-height: 210px;
  cursor: grab;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: radial-gradient(var(--border) 1px, transparent 1.4px) var(--surface);
  margin: 12px 0;
}
.plane {
  transform-origin: 0 0;
  width: 0;
  height: 0;
}
article {
  width: 230px;
  height: 156px;
  position: absolute;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  box-shadow: 0 3px 9px #0001;
  overflow: hidden;
  cursor: auto;
}
.chosen {
  outline: 2px solid var(--primary);
}
header {
  padding: 4px 8px 4px 14px;
  background: var(--primary-soft);
  color: var(--primary);
  cursor: move;
  user-select: none;
  font-size: 12px;
}
header strong {
  margin-right: auto;
}
textarea,
.note {
  display: block;
  resize: none;
  width: 100%;
  height: 114px;
  padding: 12px 14px;
  border: 0;
  background: transparent;
  color: var(--fg);
  text-align: left;
  line-height: 1.5;
}
.note {
  overflow: hidden;
  overflow-wrap: anywhere;
  color: var(--muted);
}
.note strong {
  display: block;
  color: var(--fg);
}
.empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 10px;
  text-align: center;
  color: var(--muted);
  pointer-events: none;
}
.empty strong {
  color: var(--fg);
  font-size: 18px;
}
small {
  color: var(--muted);
}
line {
  cursor: pointer;
}
</style>
