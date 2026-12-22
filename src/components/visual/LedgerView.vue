<script setup lang="ts">
import { computed } from "vue";
import { evaluateLedger } from "../../lib/analytics";
import type { Config } from "../../lib/visual";

const props = defineProps<{ config: Config }>();
const result = computed(() => {
  try {
    return { summary: evaluateLedger(props.config.entries ?? props.config.rows ?? props.config.data) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Asiento no válido." };
  }
});
const summary = computed(() => result.value.summary);
const hasDate = computed(() => summary.value?.entries.some((e) => e.date));
const hasConcept = computed(() => summary.value?.entries.some((e) => e.concept));
const currency = computed(() => (typeof props.config.currency === "string" ? props.config.currency : "$"));
const debitLabel = computed(() => (typeof props.config.debitLabel === "string" ? props.config.debitLabel : "Debe"));
const creditLabel = computed(() => (typeof props.config.creditLabel === "string" ? props.config.creditLabel : "Haber"));

function fmt(n: number): string {
  if (!n) return "—";
  const prefix = currency.value;
  return `${prefix}${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtTotal(n: number): string {
  const prefix = currency.value;
  const formatted = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `(${prefix}${formatted})` : `${prefix}${formatted}`;
}
</script>
<template>
  <p v-if="!summary" role="alert">{{ result.error }}</p>
  <div v-else class="ledger">
    <div v-if="summary.entries.length" class="visual-tools">
      <span class="ledger-pill" :class="summary.balanced ? 'ok' : 'err'">
        {{ summary.balanced ? "Cuadrado · " + debitLabel + " = " + creditLabel : "Descuadre: " + fmtTotal(summary.difference) }}
      </span>
      <span>{{ summary.entries.length }} movimientos</span>
    </div>
    <p v-if="!summary.entries.length" role="alert">Añade movimientos en entries con cuenta, concepto, debe y haber.</p>
    <div v-else class="data-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th v-if="hasDate">Fecha</th>
            <th>Cuenta</th>
            <th v-if="hasConcept">Concepto</th>
            <th class="num">{{ debitLabel }}</th>
            <th class="num">{{ creditLabel }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(entry, i) in summary.entries" :key="i">
            <td v-if="hasDate" class="muted">{{ entry.date || "—" }}</td>
            <td>{{ entry.account }}</td>
            <td v-if="hasConcept" class="muted">{{ entry.concept || "—" }}</td>
            <td class="num">{{ fmt(entry.debit) }}</td>
            <td class="num">{{ fmt(entry.credit) }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td :colspan="1 + (hasDate ? 1 : 0) + (hasConcept ? 1 : 0)"><strong>Total</strong></td>
            <td class="num">
              <strong>{{ fmtTotal(summary.totalDebit) }}</strong>
            </td>
            <td class="num">
              <strong>{{ fmtTotal(summary.totalCredit) }}</strong>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>
</template>
<style scoped src="./visual-table.css"></style>
<style scoped>
.ledger-pill {
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.ledger-pill.ok {
  color: var(--success);
  border-color: var(--success);
}
.ledger-pill.err {
  color: var(--danger);
  border-color: var(--danger);
}
.muted {
  color: var(--muted);
}
</style>
