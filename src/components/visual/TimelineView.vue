<script setup lang="ts">
import { computed, ref } from "vue";
import { timelineEvents, type Config } from "../../lib/visual";
const props = defineProps<{ config: Config }>();
const reverse = ref(false);
const events = computed(() => {
  try {
    return { rows: timelineEvents(props.config.events, reverse.value) };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : "Revisa las fechas." };
  }
});
</script>
<template>
  <div class="timeline">
    <button class="btn" @click="reverse = !reverse">{{ reverse ? "Más recientes primero" : "Más antiguos primero" }}</button>
    <p v-if="!events.rows.length" role="alert">{{ events.error }}</p>
    <ol>
      <li v-for="([date, title, description], i) in events.rows" :key="i">
        <time>{{ date }}</time>
        <details v-if="description">
          <summary>{{ title }}</summary>
          {{ description }}
        </details>
        <strong v-else>{{ title }}</strong>
      </li>
    </ol>
  </div>
</template>
<style scoped>
.timeline {
  padding: 12px 20px;
  max-height: var(--visual-height);
  overflow: auto;
}
ol {
  list-style: none;
  padding-left: 12px;
}
li {
  border-left: 1px solid var(--border);
  padding: 0 0 20px 22px;
  position: relative;
  overflow-wrap: anywhere;
}
li:before {
  content: "";
  position: absolute;
  left: -5px;
  top: 6px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--primary);
}
time {
  display: block;
  color: var(--muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
</style>
