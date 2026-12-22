<script setup lang="ts">
import { computed } from "vue";
import { confusionFromPairs, evaluateConfusionMatrix } from "../../lib/analytics";
import type { Config } from "../../lib/visual";

const props = defineProps<{ config: Config }>();

function evaluate() {
  const c = props.config;
  if (Array.isArray(c.pairs) && c.pairs.length) {
    const pairs = c.pairs.map((row, i): [string, string] => {
      if (!Array.isArray(row) || row.length !== 2 || row.some((x) => x == null || !String(x).trim()))
        throw Error(`Fila ${i + 1}: indica la clase real y la predicción.`);
      return [String(row[0]), String(row[1])];
    });
    const { labels, matrix } = confusionFromPairs(pairs);
    return evaluateConfusionMatrix(labels, matrix);
  }
  if (!Array.isArray(c.matrix) || !c.matrix.length) throw Error("Usa una matriz o pares de valores reales y predichos.");
  const labels = c.labels === undefined ? c.matrix.map((_, i) => `Clase ${i + 1}`) : Array.isArray(c.labels) ? c.labels.map((x) => String(x ?? "").trim()) : [];
  return evaluateConfusionMatrix(labels, c.matrix);
}
const result = computed(() => {
  try {
    return { summary: evaluate() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Matriz no válida." };
  }
});
const summary = computed(() => result.value.summary);

const maxCell = computed(() => {
  if (!summary.value) return 1;
  return Math.max(1, ...summary.value.matrix.flat());
});

function cellBg(value: number, diagonal: boolean): string {
  const pct = Math.round((value / maxCell.value) * (diagonal ? 42 : 28));
  const tone = diagonal ? "var(--primary)" : "var(--danger)";
  return `color-mix(in srgb, ${tone} ${pct}%, var(--surface))`;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}
</script>
<template>
  <div class="matrix-view">
    <p v-if="!summary" role="alert">{{ result.error }}</p>
    <template v-else>
      <div class="metric-strip">
        <div class="m-chip">
          <span>Exactitud</span><strong>{{ pct(summary.accuracy) }}</strong>
        </div>
        <div class="m-chip">
          <span>Precisión</span><strong>{{ pct(summary.macroPrecision) }}</strong>
        </div>
        <div class="m-chip">
          <span>Recall</span><strong>{{ pct(summary.macroRecall) }}</strong>
        </div>
        <div class="m-chip">
          <span>F1 macro</span><strong>{{ pct(summary.macroF1) }}</strong>
        </div>
        <div v-if="summary.mcc !== null" class="m-chip">
          <span>MCC</span><strong>{{ summary.mcc.toFixed(3) }}</strong>
        </div>
        <div class="m-chip">
          <span>Muestras</span><strong>{{ summary.total }}</strong>
        </div>
      </div>

      <div class="matrix-layout">
        <div class="matrix-scroll">
          <table class="cm-table">
            <thead>
              <tr>
                <th class="corner">Real \ Pred.</th>
                <th v-for="label in summary.labels" :key="label" class="num">{{ label }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, i) in summary.matrix" :key="i">
                <th>{{ summary.labels[i] }}</th>
                <td v-for="(val, j) in row" :key="j" class="cm-cell" :class="{ diag: i === j }" :style="{ background: cellBg(val, i === j) }">
                  {{ val }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="matrix-scroll">
          <table class="cls-table">
            <thead>
              <tr>
                <th>Clase</th>
                <th class="num">Prec.</th>
                <th class="num">Recall</th>
                <th class="num">F1</th>
                <th class="num">Sop.</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="cls in summary.perClass" :key="cls.label">
                <td>{{ cls.label }}</td>
                <td class="num">{{ pct(cls.precision) }}</td>
                <td class="num">{{ pct(cls.recall) }}</td>
                <td class="num">
                  <strong>{{ pct(cls.f1) }}</strong>
                </td>
                <td class="num muted">{{ cls.support }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.metric-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.m-chip {
  display: flex;
  flex-direction: column;
  padding: 6px 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-variant-numeric: tabular-nums;
}
.m-chip span {
  font-size: 11px;
  color: var(--muted);
}
.m-chip strong {
  font-size: 15px;
  color: var(--fg);
}
.matrix-layout {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 14px;
  align-items: start;
}
.matrix-scroll {
  overflow: auto;
  max-height: var(--visual-height);
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 7px 10px;
  border: 1px solid var(--border);
  text-align: left;
}
th {
  background: var(--surface);
  color: var(--muted);
  font-weight: 600;
}
.corner {
  font-size: 11px;
}
.cm-cell {
  text-align: right;
  font-weight: 600;
}
.cm-cell.diag {
  color: var(--fg);
}
.num {
  text-align: right;
  white-space: nowrap;
}
.muted {
  color: var(--muted);
}
</style>
