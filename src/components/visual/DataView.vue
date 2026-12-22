<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { parseCsv, profileColumns, pivotRows, formatCompact, type PivotAgg } from "../../lib/analytics";
import { parseNumericCell } from "../editor/formulas";
import type { Config } from "../../lib/visual";

const props = defineProps<{ config: Config }>();
const tab = ref<"table" | "profile" | "pivot">("table");
const query = ref("");
const sortCol = ref(-1);
const sortDir = ref<1 | -1>(1);

const dataset = computed<{ columns: string[]; rows: string[][] }>(() => {
  if (typeof props.config.csv === "string" && props.config.csv.trim()) return parseCsv(props.config.csv);
  if (Array.isArray(props.config.rows) && props.config.rows.length) {
    const rawRows = props.config.rows.filter(Array.isArray) as unknown[][];
    const columns = Array.isArray(props.config.columns) ? props.config.columns.map(String) : (rawRows[0] ?? []).map((_, i) => `Col ${i + 1}`);
    const rows = rawRows.map((r) => columns.map((_, i) => (r[i] == null ? "" : String(r[i]))));
    return { columns, rows };
  }
  return { columns: [], rows: [] };
});

const schema = computed(() => profileColumns(dataset.value.columns, dataset.value.rows));
const numericColumns = computed(() => schema.value.filter((p) => p.kind === "number").map((p) => p.name));

const pivotRowKey = ref("");
const pivotColKey = ref("");
const pivotValKey = ref("");
const pivotAgg = ref<PivotAgg>("sum");

watch(
  [() => dataset.value.columns, numericColumns],
  ([cols, nums]) => {
    if (!cols.includes(pivotRowKey.value)) {
      const cfgRow = typeof props.config.groupBy === "string" && cols.includes(props.config.groupBy) ? props.config.groupBy : "";
      pivotRowKey.value = cfgRow || cols.find((c) => !nums.includes(c)) || cols[0] || "";
    }
    if (pivotColKey.value && !cols.includes(pivotColKey.value)) pivotColKey.value = "";
    if (!nums.includes(pivotValKey.value)) {
      const cfgVal = typeof props.config.value === "string" && nums.includes(props.config.value) ? props.config.value : "";
      pivotValKey.value = cfgVal || nums[0] || "";
    }
  },
  { immediate: true },
);

const matches = computed(() => {
  const q = query.value.trim().toLowerCase();
  const rows = dataset.value.rows;
  return q ? rows.filter((row) => row.some((cell) => cell.toLowerCase().includes(q))) : rows;
});
const profiles = computed(() => (matches.value === dataset.value.rows ? schema.value : profileColumns(dataset.value.columns, matches.value)));

const pageSize = 100;
const page = ref(0);
const pageCount = computed(() => Math.ceil(matches.value.length / pageSize));
watch([dataset, query, sortCol, sortDir], () => {
  page.value = 0;
});
watch(dataset, () => {
  sortCol.value = -1;
});

const sortedRows = computed(() => {
  const idx = sortCol.value;
  if (idx < 0 || idx >= dataset.value.columns.length) return matches.value;
  const dir = sortDir.value;
  const numeric = schema.value[idx].kind === "number";
  return [...matches.value].sort((a, b) => {
    if (numeric) {
      const left = parseNumericCell(a[idx]);
      const right = parseNumericCell(b[idx]);
      if (left !== null && right !== null) return (left - right) * dir;
      if (left !== right) return left === null ? 1 : -1;
    }
    return a[idx].localeCompare(b[idx]) * dir;
  });
});
const visibleRows = computed(() => sortedRows.value.slice(page.value * pageSize, (page.value + 1) * pageSize));

const pivot = computed(() =>
  pivotRows(
    dataset.value.columns,
    matches.value,
    pivotRowKey.value,
    pivotValKey.value || undefined,
    pivotValKey.value ? pivotAgg.value : "count",
    pivotColKey.value || undefined,
  ),
);

function toggleSort(idx: number) {
  if (sortCol.value === idx) sortDir.value = sortDir.value === 1 ? -1 : 1;
  else {
    sortCol.value = idx;
    sortDir.value = 1;
  }
}

function fmtCell(v: number | null): string {
  return v === null ? "—" : formatCompact(v);
}
</script>
<template>
  <div class="data-view">
    <p v-if="!dataset.columns.length" role="alert">Añade datos con csv: | (o columns y rows) o importa un archivo CSV.</p>
    <template v-else>
      <div class="visual-tools">
        <button class="btn" :class="{ primary: tab === 'table' }" :aria-pressed="tab === 'table'" @click="tab = 'table'">Tabla</button>
        <button class="btn" :class="{ primary: tab === 'profile' }" :aria-pressed="tab === 'profile'" @click="tab = 'profile'">Perfil</button>
        <button class="btn" :class="{ primary: tab === 'pivot' }" :aria-pressed="tab === 'pivot'" @click="tab = 'pivot'">Tabla dinámica</button>
        <input v-model="query" class="field data-filter" type="search" placeholder="Filtrar filas…" aria-label="Filtrar filas" />
        <span class="data-meta">{{ matches.length }} / {{ dataset.rows.length }} filas · {{ dataset.columns.length }} cols</span>
      </div>

      <div v-if="!matches.length" class="visual-tools" role="status">
        {{ dataset.rows.length ? "No hay filas que coincidan." : "La tabla solo tiene encabezados." }}
        <button v-if="query" class="btn" @click="query = ''">Limpiar filtro</button>
      </div>
      <template v-else-if="tab === 'table'">
        <div v-if="pageCount > 1" class="visual-tools">
          <button class="btn" :disabled="page === 0" @click="page--">Anterior</button>
          <span aria-live="polite">Página {{ page + 1 }} de {{ pageCount }}</span>
          <button class="btn" :disabled="page + 1 >= pageCount" @click="page++">Siguiente</button>
        </div>
        <div class="data-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th v-for="(col, idx) in dataset.columns" :key="idx" :aria-sort="sortCol !== idx ? 'none' : sortDir === 1 ? 'ascending' : 'descending'">
                  <button class="sort-btn" @click="toggleSort(idx)">
                    {{ col }}
                    <span v-if="sortCol === idx" aria-hidden="true">{{ sortDir === 1 ? "↑" : "↓" }}</span>
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, r) in visibleRows" :key="r">
                <td v-for="(cell, c) in row" :key="c" :class="{ num: schema[c]?.kind === 'number' }">{{ cell || "—" }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <div v-else-if="tab === 'profile'" class="profile-grid">
        <article v-for="col in profiles" :key="col.name" class="profile-card">
          <div class="profile-head">
            <strong>{{ col.name }}</strong>
            <span class="type-pill">{{ col.kind === "number" ? "Número" : "Texto" }}</span>
          </div>
          <div class="profile-meta">
            <span>{{ col.unique }} únicos</span>
            <span>{{ col.nulls }} nulos ({{ col.nullPct.toFixed(0) }}%)</span>
          </div>
          <dl v-if="col.stats" class="stats-dl">
            <div>
              <dt>Media</dt>
              <dd>{{ formatCompact(col.stats.mean) }}</dd>
            </div>
            <div>
              <dt>Mediana</dt>
              <dd>{{ formatCompact(col.stats.median) }}</dd>
            </div>
            <div>
              <dt>Desv. est.</dt>
              <dd>{{ formatCompact(col.stats.std) }}</dd>
            </div>
            <div>
              <dt>Mín – Máx</dt>
              <dd>{{ formatCompact(col.stats.min) }} – {{ formatCompact(col.stats.max) }}</dd>
            </div>
          </dl>
          <ul v-else class="top-list">
            <li v-for="[label, count] in col.top" :key="label">
              <span class="top-label">{{ label }}</span>
              <span class="top-bar"><span class="top-fill" :style="{ width: (count / Math.max(1, col.count)) * 100 + '%' }" /></span>
              <span class="top-count">{{ count }}</span>
            </li>
          </ul>
        </article>
      </div>

      <div v-else class="pivot-panel">
        <div class="visual-tools">
          <label>
            Filas
            <select v-model="pivotRowKey" class="field">
              <option v-for="col in dataset.columns" :key="col" :value="col">{{ col }}</option>
            </select>
          </label>
          <label>
            Columnas
            <select v-model="pivotColKey" class="field">
              <option value="">Ninguna</option>
              <option v-for="col in dataset.columns" :key="col" :value="col">{{ col }}</option>
            </select>
          </label>
          <label>
            Valor
            <select v-model="pivotValKey" class="field">
              <option value="">(Conteo)</option>
              <option v-for="col in numericColumns" :key="col" :value="col">{{ col }}</option>
            </select>
          </label>
          <label v-if="pivotValKey">
            Cálculo
            <select v-model="pivotAgg" class="field">
              <option value="sum">Suma</option>
              <option value="avg">Promedio</option>
              <option value="count">Conteo</option>
              <option value="min">Mínimo</option>
              <option value="max">Máximo</option>
            </select>
          </label>
        </div>
        <div class="data-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>{{ pivot.rowKey }}</th>
                <th v-for="col in pivot.colLabels" :key="col" class="num">{{ col }}</th>
                <th v-if="pivot.colLabels.length > 1" class="num">Total</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in pivot.rows" :key="row.label">
                <td>{{ row.label }}</td>
                <td v-for="(val, i) in row.cells" :key="i" class="num">{{ fmtCell(val) }}</td>
                <td v-if="pivot.colLabels.length > 1" class="num">
                  <strong>{{ fmtCell(row.total) }}</strong>
                </td>
              </tr>
            </tbody>
            <tfoot v-if="pivot.rows.length">
              <tr>
                <td><strong>Total general</strong></td>
                <td :colspan="pivot.colLabels.length + (pivot.colLabels.length > 1 ? 1 : 0)" class="num">
                  <strong>{{ fmtCell(pivot.grandTotal) }}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped src="./visual-table.css"></style>
<style scoped>
.data-filter {
  min-width: 140px;
}
.data-meta {
  font-variant-numeric: tabular-nums;
}
.sort-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  color: inherit;
}
.profile-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  gap: 10px;
  max-height: var(--visual-height);
  overflow: auto;
}
.profile-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.profile-head,
.profile-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.profile-meta {
  font-size: 11.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.type-pill {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--muted);
}
.stats-dl {
  margin: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 10px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.stats-dl dt {
  color: var(--muted);
  font-size: 11px;
}
.stats-dl dd {
  margin: 0;
  font-weight: 600;
}
.top-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
}
.top-list li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 64px 28px;
  align-items: center;
  gap: 6px;
}
.top-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.top-bar {
  height: 5px;
  background: var(--surface-2);
  border-radius: 999px;
  overflow: hidden;
}
.top-fill {
  display: block;
  height: 100%;
  background: var(--primary);
}
.top-count {
  text-align: right;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
</style>
