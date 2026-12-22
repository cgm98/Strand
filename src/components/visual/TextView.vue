<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { analyzeText, chunkSettings } from "../../lib/analytics";
import type { Config } from "../../lib/visual";

const props = defineProps<{ config: Config }>();
const tab = ref<"writing" | "llm">(props.config.mode === "llm" ? "llm" : "writing");
const settings = ref(chunkSettings(props.config.chunk, props.config.overlap));
watch(
  () => props.config,
  (c) => {
    settings.value = chunkSettings(c.chunk, c.overlap);
  },
);
function changeSetting(event: Event, field: "size" | "overlap") {
  const input = event.target as HTMLInputElement;
  const previous = settings.value;
  const n = input.valueAsNumber;
  if (Number.isFinite(n)) settings.value = chunkSettings(field === "size" ? n : previous.size, field === "overlap" ? n : previous.overlap);
  input.value = String(settings.value[field]);
}

const sourceText = computed(() => (typeof props.config.text === "string" ? props.config.text : ""));
const goal = computed(() => (typeof props.config.goal === "number" && props.config.goal > 0 ? props.config.goal : null));
const contextWindow = computed(() => (typeof props.config.context === "number" && props.config.context > 0 ? props.config.context : 128000));
const analysis = computed(() => analyzeText(sourceText.value, settings.value.size, settings.value.overlap));
const goalPct = computed(() => (goal.value ? Math.min(100, Math.round((analysis.value.words / goal.value) * 100)) : null));
const contextPct = computed(() => Number(((analysis.value.estimatedTokens / contextWindow.value) * 100).toFixed(2)));
</script>
<template>
  <div class="text-view">
    <div class="visual-tools">
      <button class="btn" :class="{ primary: tab === 'writing' }" @click="tab = 'writing'">Escritura</button>
      <button class="btn" :class="{ primary: tab === 'llm' }" @click="tab = 'llm'">Tokens y RAG</button>
      <template v-if="tab === 'llm'">
        <label
          >Fragmento <input :value="settings.size" class="field tiny" type="number" min="20" max="4000" step="1" @change="changeSetting($event, 'size')"
        /></label>
        <label
          >Solapamiento
          <input
            :value="settings.overlap"
            class="field tiny"
            type="number"
            min="0"
            :max="settings.maxOverlap"
            step="1"
            @change="changeSetting($event, 'overlap')"
        /></label>
        <small role="status">Ajustes temporales en tokens estimados. Solapamiento máximo de {{ settings.maxOverlap }} (60 % del fragmento, hasta 1 000).</small>
      </template>
    </div>

    <p v-if="!sourceText.trim()" role="alert">Añade el texto en el campo text: | dentro de la configuración YAML del bloque.</p>

    <template v-else-if="tab === 'writing'">
      <div class="metric-strip">
        <div class="m-chip">
          <span>Palabras</span><strong>{{ analysis.words }}</strong>
        </div>
        <div class="m-chip">
          <span>Caracteres</span><strong>{{ analysis.chars }}</strong>
        </div>
        <div class="m-chip">
          <span>Oraciones</span><strong>{{ analysis.sentences }}</strong>
        </div>
        <div class="m-chip">
          <span>Párrafos</span><strong>{{ analysis.paragraphs }}</strong>
        </div>
        <div class="m-chip">
          <span>Lectura</span><strong>{{ analysis.readingMinutes }} min</strong>
        </div>
        <div class="m-chip">
          <span>Pal./oración</span><strong>{{ analysis.avgWordsPerSentence }}</strong>
        </div>
      </div>

      <div v-if="goal !== null && goalPct !== null" class="goal-box">
        <div class="goal-head">
          <span>Meta de escritura</span>
          <strong>{{ analysis.words }} / {{ goal }} palabras ({{ goalPct }}%)</strong>
        </div>
        <div class="goal-bar"><div class="goal-fill" :style="{ width: goalPct + '%' }" /></div>
      </div>

      <div v-if="analysis.topWords.length" class="freq-section">
        <span class="sub-label">Términos más repetidos</span>
        <div class="freq-chips">
          <span v-for="[word, count] in analysis.topWords" :key="word" class="freq-chip">
            {{ word }} <strong>×{{ count }}</strong>
          </span>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="metric-strip">
        <div class="m-chip">
          <span>Tokens aprox.</span><strong>{{ analysis.estimatedTokens }}</strong>
        </div>
        <div class="m-chip">
          <span>Chunks</span><strong>{{ analysis.chunks.length }}</strong>
        </div>
        <div class="m-chip">
          <span>Ventana ({{ (contextWindow / 1000).toFixed(0) }}k)</span><strong>{{ contextPct }}%</strong>
        </div>
        <div class="m-chip">
          <span>Tokens/pal.</span><strong>{{ analysis.words ? (analysis.estimatedTokens / analysis.words).toFixed(2) : "—" }}</strong>
        </div>
      </div>

      <ol class="chunk-list">
        <li v-for="chunk in analysis.chunks" :key="chunk.index" class="chunk-item">
          <header>
            <strong>Chunk #{{ chunk.index }}</strong>
            <span>{{ chunk.tokens }} tokens · {{ chunk.words }} pal.</span>
          </header>
          <p>{{ chunk.text }}</p>
        </li>
      </ol>
    </template>
  </div>
</template>
<style scoped>
.tiny {
  width: 72px;
}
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
.goal-box {
  padding: 10px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  margin-bottom: 12px;
}
.goal-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  margin-bottom: 6px;
  font-variant-numeric: tabular-nums;
}
.goal-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
}
.goal-fill {
  height: 100%;
  background: var(--primary);
}
.sub-label {
  display: block;
  font-size: 11.5px;
  color: var(--muted);
  margin-bottom: 6px;
}
.freq-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.freq-chip {
  font-size: 12px;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
  font-variant-numeric: tabular-nums;
}
.chunk-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: var(--visual-height);
  overflow: auto;
}
.chunk-item {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 12px;
}
.chunk-item header {
  display: flex;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--muted);
  margin-bottom: 4px;
  font-variant-numeric: tabular-nums;
}
.chunk-item header strong {
  color: var(--primary);
}
.chunk-item p {
  margin: 0;
  font-size: 12.5px;
  color: var(--fg);
  line-height: 1.45;
}
</style>
