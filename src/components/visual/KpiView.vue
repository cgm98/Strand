<script setup lang="ts">
import { computed } from "vue";
import { parseNumericCell } from "../editor/formulas";
import type { Config } from "../../lib/visual";

interface KpiCard {
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  note: string;
  progress: number | null;
  targetLabel: string;
}

const props = defineProps<{ config: Config }>();

const cards = computed<KpiCard[]>(() => {
  const raw = props.config.items ?? props.config.metrics ?? props.config.data;
  if (!Array.isArray(raw)) return [];
  const out: KpiCard[] = [];
  for (const item of raw) {
    if (Array.isArray(item)) {
      const label = String(item[0] ?? "").trim();
      const value = String(item[1] ?? "").trim();
      const delta = item[2] != null ? String(item[2]).trim() : "";
      const note = item[3] != null ? String(item[3]).trim() : "";
      if (!label && !value) continue;
      out.push({
        label: label || "Indicador",
        value: value || "—",
        delta,
        tone: delta.startsWith("+") ? "up" : delta.startsWith("-") || delta.startsWith("−") ? "down" : "flat",
        note,
        progress: null,
        targetLabel: "",
      });
    } else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const label = String(rec.label ?? rec.name ?? rec.nombre ?? "").trim();
      const value = rec.value != null ? String(rec.value).trim() : rec.valor != null ? String(rec.valor).trim() : "";
      const delta = rec.delta != null ? String(rec.delta).trim() : "";
      const note = rec.note != null ? String(rec.note).trim() : rec.nota != null ? String(rec.nota).trim() : "";
      const targetRaw = rec.target ?? rec.meta ?? rec.objetivo;
      let progress: number | null = null;
      let targetLabel = "";
      if (targetRaw != null) {
        const cur = parseNumericCell(value);
        const tgt = parseNumericCell(String(targetRaw));
        if (cur !== null && tgt !== null && tgt > 0) {
          progress = Math.max(0, Math.min(100, (cur / tgt) * 100));
          targetLabel = `Meta ${String(targetRaw)} (${Math.round((cur / tgt) * 100)}%)`;
        }
      }
      const explicitTone = String(rec.tone ?? "").toLowerCase();
      const tone: "up" | "down" | "flat" =
        explicitTone === "up" || explicitTone === "good"
          ? "up"
          : explicitTone === "down" || explicitTone === "bad"
            ? "down"
            : delta.startsWith("+")
              ? "up"
              : delta.startsWith("-") || delta.startsWith("−")
                ? "down"
                : "flat";
      if (!label && !value) continue;
      out.push({ label: label || "Indicador", value: value || "—", delta, tone, note, progress, targetLabel });
    }
  }
  return out;
});
</script>
<template>
  <div class="kpi-wrap">
    <p v-if="!cards.length" role="alert">Añade items con label, value y opcionalmente delta, target o note.</p>
    <div v-else class="kpi-grid">
      <article v-for="(card, i) in cards" :key="i" class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">{{ card.label }}</span>
          <span v-if="card.delta" class="kpi-delta" :class="card.tone">{{ card.delta }}</span>
        </div>
        <strong class="kpi-value">{{ card.value }}</strong>
        <div v-if="card.progress !== null" class="kpi-bar" :title="card.targetLabel">
          <div class="kpi-fill" :style="{ width: card.progress + '%' }" />
        </div>
        <span v-if="card.targetLabel || card.note" class="kpi-note">{{ card.targetLabel || card.note }}</span>
      </article>
    </div>
  </div>
</template>
<style scoped>
.kpi-wrap {
  padding: 4px 0;
}
.kpi-grid {
  max-height: var(--visual-height);
  overflow: auto;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
  gap: 10px;
}
.kpi-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  min-width: 0;
}
.kpi-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.kpi-label {
  font-size: 11.5px;
  color: var(--muted);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kpi-value {
  font-size: 22px;
  line-height: 1.2;
  color: var(--fg);
  font-variant-numeric: tabular-nums;
}
.kpi-delta {
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--muted);
}
.kpi-delta.up {
  color: var(--success);
}
.kpi-delta.down {
  color: var(--danger);
}
.kpi-bar {
  height: 5px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
}
.kpi-fill {
  height: 100%;
  background: var(--primary);
  border-radius: 999px;
}
.kpi-note {
  font-size: 11.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
</style>
