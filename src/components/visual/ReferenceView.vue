<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api } from "../../lib/api";
import { sharedBlocks } from "../../lib/references";
import { visualCards, visualTitles, type Config } from "../../lib/visual";
import { activeSpace } from "../../lib/spaces";
import { workspace } from "../../lib/queries";
import { fields, planningData } from "../../lib/planning";
const props = defineProps<{ config: Config }>();
const emit = defineEmits<{ update: [config: Config]; duplicate: [kind: "decision" | "comparador", config: Config] }>();
const selecting = ref(!props.config.block);
const note = ref("");
const busy = ref(false);
const blocks = ref<ReturnType<typeof sharedBlocks>>([]);
const source = computed(() =>
  visualCards.value.find((c) => c.id === (selecting.value ? note.value : props.config.space === activeSpace.id ? props.config.note : "")),
);
watch(
  () => [source.value?.id, source.value?.version] as const,
  async ([id, version], _, onCleanup) => {
    let current = true;
    onCleanup(() => (current = false));
    blocks.value = [];
    busy.value = false;
    if (!id) return;
    busy.value = true;
    try {
      const result = await api.getNote(id);
      if (current && !result.deletedAt && result.version === version) blocks.value = sharedBlocks(result.body);
    } catch {
      if (current) blocks.value = [];
    } finally {
      if (current) busy.value = false;
    }
  },
  { immediate: true, flush: "sync" },
);
const block = computed(() => blocks.value.find((b) => b.id === props.config.block));
const comparison = computed(() => block.value && planningData(block.value.kind, block.value.config));
function link(id: string) {
  emit("update", { ...props.config, space: activeSpace.id, note: note.value, block: id });
  selecting.value = false;
}
function duplicate() {
  if (!block.value) return;
  const copy = { ...block.value.config };
  delete copy.blockId;
  emit("duplicate", block.value.kind, copy);
}
</script>
<template>
  <div class="reference">
    <div v-if="selecting" class="visual-tools">
      <select v-model="note" class="field" aria-label="Nota de origen">
        <option value="">Elige una nota</option>
        <option v-for="card in visualCards" :key="card.id" :value="card.id">{{ card.title }} · {{ card.id.slice(0, 6) }}</option>
      </select>
      <button v-for="b in blocks" :key="b.id" class="btn" @click="link(b.id)">
        {{ b.config.title || b.config.question || visualTitles[b.kind] }} · {{ b.id.slice(0, 6) }}
      </button>
      <span v-if="note && !busy && !blocks.length"
        >Sin bloques disponibles. Activa «Permitir referencias» en la decisión o el comparador y guarda la nota. Los identificadores repetidos se omiten.</span
      >
      <button v-if="config.block" class="btn" @click="selecting = false">Cancelar</button>
    </div>
    <template v-else>
      <div class="visual-tools">
        <button v-if="source" class="btn" @click="workspace?.open(source.id)">Abrir {{ source.title }}</button>
        <button class="btn" @click="selecting = true">Cambiar origen</button>
        <button v-if="block" class="btn" title="Reemplazar esta referencia por una copia independiente" @click="duplicate">Convertir en copia</button>
      </div>
      <p v-if="!busy && !block" role="status">Origen no disponible</p>
      <template v-if="block?.kind === 'decision'">
        <strong>{{ block.config.status }}</strong>
        <dl class="data-scroll">
          <template v-for="(label, key) in fields" :key="key"
            ><dt>{{ label }}</dt>
            <dd>{{ block.config[key] || "—" }}</dd></template
          >
        </dl>
      </template>
      <div v-else-if="comparison?.kind === 'comparador'" class="data-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Alternativa</th>
              <th v-for="(c, j) in comparison.criteria" :key="j">{{ c.name }} · peso {{ c.weight }}</th>
              <th>Promedio</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(o, i) in comparison.options" :key="i">
              <td>{{ o.name }}</td>
              <td v-for="(n, j) in o.scores" :key="j">{{ n }}</td>
              <td>{{ comparison.totals[i]?.toFixed(2) ?? "—" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <span v-if="busy" role="status">Leyendo origen…</span>
  </div>
</template>
<style scoped src="./visual-table.css"></style>
<style scoped>
.reference {
  font: 13px/1.5 var(--font-sans);
  overflow-wrap: anywhere;
}
dt {
  color: var(--muted);
  font-size: 12px;
}
dd {
  margin: 0 0 8px;
  white-space: pre-wrap;
}
</style>
