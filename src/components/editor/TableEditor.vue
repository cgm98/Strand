<script setup lang="ts">
import { AlignLeft, AlignCenter, AlignRight, ArrowDownAZ, ArrowUpZA, CopyPlus, Rows3, Columns3, Rows4, Plus } from "lucide-vue-next";
import { ref, watch, nextTick } from "vue";
import { sanitizeHtml } from "../../lib/sanitize";
import { renderMarkdown } from "../../lib/markdown";
import { parseMarkdownTable, serializeMarkdownTable, pasteTableCells, sortTableRows } from "./markdownTable";
import { calculate, columnLabel } from "./formulas";
function total() {
  const col = active.value.column;
  const label = columnLabel(col);
  const rows = table.value.rows;
  rows.push(table.value.alignments.map((_, i) => (i === col ? "=SUMA(" + label + "2:" + label + rows.length + ")" : "")));
  editing.value = false;
  active.value = { row: rows.length - 1, column: col };
  commit();
}
const props = defineProps<{ source: string }>();
const emit = defineEmits<{ (e: "change", source: string): void; (e: "undo"): void; (e: "redo"): void }>();
const table = ref(parseMarkdownTable(props.source));
const active = ref({ row: 0, column: 0 });
const editing = ref(false);
const compact = ref(false);
const alignmentOptions = [
  { value: "left", label: "Alinear a la izquierda", icon: AlignLeft },
  { value: "center", label: "Centrar", icon: AlignCenter },
  { value: "right", label: "Alinear a la derecha", icon: AlignRight },
] as const;

function sort(direction: 1 | -1) {
  const current = table.value.rows[active.value.row];
  table.value.rows = sortTableRows(table.value.rows, active.value.column, direction);
  active.value.row = table.value.rows.indexOf(current);
  commit();
}

const root = ref<HTMLElement>();
watch(
  () => props.source,
  (source) => {
    if (source === serializeMarkdownTable(table.value)) return;
    table.value = parseMarkdownTable(source);
    active.value.row = Math.min(active.value.row, table.value.rows.length - 1);
    active.value.column = Math.min(active.value.column, table.value.alignments.length - 1);
  },
);
const preview = (value: string) => sanitizeHtml(renderMarkdown(value));
function commit() {
  emit("change", serializeMarkdownTable(table.value));
}
async function select(row: number, column: number) {
  active.value = { row, column };
  editing.value = true;
  await nextTick();
  root.value?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
}
function addRow(duplicate = false) {
  const index = active.value.row + 1;
  table.value.rows.splice(index, 0, duplicate ? [...table.value.rows[active.value.row]] : table.value.alignments.map(() => ""));
  commit();
  void select(index, active.value.column);
}
function addColumn() {
  const index = active.value.column + 1;
  table.value.alignments.splice(index, 0, null);
  table.value.rows.forEach((row) => row.splice(index, 0, ""));
  commit();
  void select(active.value.row, index);
}
function removeRow() {
  if (!active.value.row) return;
  table.value.rows.splice(active.value.row, 1);
  active.value.row = Math.min(active.value.row, table.value.rows.length - 1);
  commit();
}
function removeColumn() {
  if (table.value.alignments.length === 1) return;
  table.value.alignments.splice(active.value.column, 1);
  table.value.rows.forEach((row) => row.splice(active.value.column, 1));
  active.value.column = Math.min(active.value.column, table.value.alignments.length - 1);
  commit();
}
function navigate(event: KeyboardEvent, row: number, column: number) {
  const offsets: Record<string, number[]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  const delta = offsets[event.key];
  if (!delta) return;
  event.preventDefault();
  focusCell(row + delta[0], column + delta[1]);
}
function focusCell(row: number, column: number) {
  root.value?.querySelector<HTMLButtonElement>(`tr:nth-child(${row + 1}) > :nth-child(${column + 1}) .table-cell`)?.focus();
}
function key(event: KeyboardEvent, row: number, column: number) {
  if (event.isComposing) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    event.stopPropagation();
    event.shiftKey ? emit("redo") : emit("undo");
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    editing.value = false;
    void nextTick(() => focusCell(row, column));
    return;
  }
  if (event.key !== "Tab" && event.key !== "Enter") return;
  event.preventDefault();
  event.stopPropagation();
  const width = table.value.alignments.length;
  const index = row * width + column + (event.key === "Enter" ? width : 1) * (event.shiftKey ? -1 : 1);
  if (index < 0) return;
  if (index >= table.value.rows.length * width) {
    table.value.rows.push(table.value.alignments.map(() => ""));
    commit();
  }
  void select(Math.floor(index / width), index % width);
}
function paste(event: ClipboardEvent, row: number, column: number) {
  const text = event.clipboardData?.getData("text/plain") || "";
  if (!/[\t\n]/.test(text)) return;
  event.preventDefault();
  table.value = pasteTableCells(table.value, row, column, text);
  commit();
}
</script>
<template>
  <div ref="root" class="editable-table" :class="{ compact }">
    <div class="table-controls" role="group" aria-label="Editar tabla">
      <button type="button" :disabled="table.rows.length < 2" title="Sumar la columna seleccionada al final de la tabla" @click="total">Σ Suma</button>
      <button type="button" title="Insertar fila debajo" @click="addRow()"><Plus />Fila</button>
      <button type="button" title="Insertar columna a la derecha" @click="addColumn"><Plus />Columna</button>
      <button type="button" title="Duplicar fila" aria-label="Duplicar fila" :disabled="!active.row" @click="addRow(true)"><CopyPlus /></button>
      <div class="tools">
        <button
          v-for="option in alignmentOptions"
          :key="option.value"
          type="button"
          :title="option.label"
          :aria-label="option.label"
          :aria-pressed="(table.alignments[active.column] || 'left') === option.value"
          @click="
            table.alignments[active.column] = option.value;
            commit();
          "
        >
          <component :is="option.icon" />
        </button>
      </div>
      <div class="tools">
        <button
          v-for="direction in [1, -1] as const"
          :key="direction"
          type="button"
          :disabled="table.rows.length < 3"
          :title="direction === 1 ? 'Orden ascendente' : 'Orden descendente'"
          :aria-label="`Ordenar por columna ${active.column + 1} en orden ${direction === 1 ? 'ascendente' : 'descendente'}`"
          @click="sort(direction)"
        >
          <component :is="direction === 1 ? ArrowDownAZ : ArrowUpZA" />
        </button>
        <button type="button" title="Vista compacta" aria-label="Vista compacta" :aria-pressed="compact" @click="compact = !compact">
          <Rows4 />
        </button>
      </div>
      <div class="tools remove">
        <button type="button" :disabled="!active.row" title="Quitar fila" @click="removeRow"><Rows3 />− Fila</button>
        <button type="button" :disabled="table.alignments.length === 1" title="Quitar columna" @click="removeColumn"><Columns3 />− Columna</button>
      </div>
    </div>
    <div class="table-scroll">
      <table aria-label="Tabla editable">
        <tbody>
          <tr v-for="(row, r) in table.rows" :key="r">
            <component
              :is="r === 0 ? 'th' : 'td'"
              v-for="(cell, c) in row"
              :key="c"
              :class="{ selected: active.row === r && active.column === c, current: active.column === c }"
              :style="{ textAlign: table.alignments[c] || 'left' }"
            >
              <textarea
                v-if="editing && active.row === r && active.column === c"
                v-model="row[c]"
                rows="1"
                :aria-label="`Fila ${r + 1}, columna ${c + 1}`"
                @input="commit"
                @keydown="key($event, r, c)"
                @paste="paste($event, r, c)"
                @blur="active.row === r && active.column === c && (editing = false)"
              />
              <button
                v-else
                type="button"
                class="table-cell"
                :aria-label="`Editar fila ${r + 1}, columna ${c + 1}: ${cell || 'Vacía'}`"
                @focus="active = { row: r, column: c }"
                @keydown="navigate($event, r, c)"
                @click="select(r, c)"
              >
                <span v-if="cell" class="markdown-reading" v-html="preview(calculate(cell, table.rows, r, c))"></span
                ><span v-else class="empty-cell">Escribir…</span>
              </button>
            </component>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="table-hint">
      <span>Fila {{ active.row + 1 }} · Columna {{ active.column + 1 }}</span>
      <Transition name="hint" mode="out-in">
        <span v-if="editing"><kbd>Tab</kbd> Siguiente celda · <kbd>Enter</kbd> Siguiente fila · <kbd>Esc</kbd> Salir</span>
        <span v-else>Usa las flechas para desplazarte o pega un rango de celdas</span>
      </Transition>
    </div>
  </div>
</template>
<style scoped>
.editable-table {
  --cell-y: 10px;
  --line: color-mix(in srgb, var(--border) 62%, transparent);
  font: 14px/1.5 var(--font-sans);
  font-variant-numeric: tabular-nums;
  margin: 12px 0 20px;
  min-width: 0;
  white-space: normal;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--bg);
}
.table-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  padding: 6px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}
.tools {
  display: flex;
  border-inline-start: 1px solid var(--border);
  padding-inline-start: 4px;
  gap: 2px;
}
.remove {
  margin-inline-start: auto;
  border: 0;
}
.table-controls button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 30px;
  font-size: 12px;
  font-weight: 500;
  padding: 4px 7px;
  color: var(--muted);
  border-radius: 4px;
  background: transparent;
}
.table-controls :deep(svg) {
  width: 16px;
  height: 16px;
}
.table-controls button:hover:enabled {
  background: var(--bg);
  color: var(--fg);
}
.table-controls button:disabled {
  opacity: 0.48;
}
@media screen {
  .table-scroll {
    max-height: var(--block-max-height);
    scroll-padding-top: 3rem;
  }
  tr:first-child th {
    position: sticky;
    top: 0;
    z-index: 1;
  }
}
.table-scroll {
  overflow: auto;
  scrollbar-width: thin;
}
table {
  width: 100%;
  border-collapse: collapse;
}
th,
td {
  min-width: 124px;
  max-width: 36rem;
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  padding: 0;
  vertical-align: top;
}
th {
  background: var(--surface);
  font-weight: 600;
}
.table-cell {
  display: block;
  width: 100%;
  min-height: calc(22px + 2 * var(--cell-y));
  padding: var(--cell-y) 13px;
  overflow-wrap: anywhere;
  text-align: inherit;
  cursor: text;
}
.table-cell:hover {
  background: color-mix(in srgb, var(--primary) 8%, transparent);
}
.table-cell :deep(p) {
  margin: 0;
  font-size: 14px;
}
.table-cell :deep(.katex) {
  font-size: 1.05em;
}
.empty-cell {
  color: var(--muted);
  font-size: 12px;
  opacity: 0.6;
}
textarea {
  display: block;
  width: 100%;
  min-height: calc(22px + 2 * var(--cell-y));
  resize: none;
  field-sizing: content;
  padding: var(--cell-y) 13px;
  overflow-wrap: anywhere;
  background: var(--bg);
  color: var(--fg);
  font: inherit;
  text-align: inherit;
  border: 0;
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}
.table-hint {
  padding: 7px 10px;
  color: var(--muted);
  font-size: 11px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
.compact {
  --cell-y: 4px;
}
tr > :last-child {
  border-right: 0;
}
tr:nth-child(odd) td {
  background: color-mix(in srgb, var(--surface) 38%, transparent);
}
tr:hover td {
  background: color-mix(in srgb, var(--primary) 4%, transparent);
}
th.current,
.table-controls button[aria-pressed="true"] {
  background: var(--primary-soft);
  color: var(--primary);
}
th.current {
  box-shadow: inset 0 -2px var(--primary);
}
.selected .table-cell {
  box-shadow: inset 0 0 0 1px var(--primary);
}
.table-controls .remove button:hover:enabled {
  color: var(--danger);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.table-hint span:first-child {
  font-weight: 600;
}
kbd {
  font: 11px var(--font-mono);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 0 3px;
  background: var(--surface);
}
@media (prefers-reduced-motion: no-preference) {
  button,
  th,
  td,
  textarea {
    transition:
      background-color 0.16s,
      color 0.16s,
      box-shadow 0.18s,
      padding 0.2s ease,
      min-height 0.2s ease,
      opacity 0.15s,
      transform 0.14s;
  }
  .table-controls button:active:enabled {
    transform: scale(0.94);
  }
  .hint-enter-active,
  .hint-leave-active {
    transition:
      opacity 0.1s,
      transform 0.1s;
  }
  .hint-enter-from,
  .hint-leave-to {
    opacity: 0;
    transform: translateY(3px);
  }
  textarea {
    animation: focus-cell 0.2s ease-out;
  }
}
@keyframes focus-cell {
  from {
    box-shadow: inset 0 0 0 6px var(--primary-soft);
  }
  to {
    box-shadow: inset 0 0 0 0 transparent;
  }
}
</style>
