<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { api, errorMessage } from "../../lib/api";
import { wavClip } from "../../lib/wav";
const props = defineProps<{ src: string; speed?: number; canLink?: boolean; start?: unknown; end?: unknown }>();
const emit = defineEmits<{ link: [range: [number, number]] }>();
const root = ref<HTMLElement>(),
  media = ref<HTMLAudioElement>(),
  range = ref<[number, number]>(),
  error = ref("");
let wave: import("wavesurfer.js").default | undefined;
let clear = () => {};
let alive = true;
onMounted(async () => {
  try {
    const [{ default: WaveSurfer }, { default: Regions }] = await Promise.all([import("wavesurfer.js"), import("wavesurfer.js/plugins/regions")]);
    if (!alive || !root.value || !media.value) return;
    const regions = Regions.create();
    const colors = getComputedStyle(root.value);
    wave = WaveSurfer.create({
      container: root.value,
      media: media.value,
      plugins: [regions],
      height: 92,
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      waveColor: colors.getPropertyValue("--muted").trim(),
      progressColor: colors.getPropertyValue("--primary").trim(),
      sampleRate: 16000,
    });
    wave.on("error", () => (error.value = "No se pudo generar la forma de onda."));
    regions.on("region-created", (r) => {
      for (const other of regions.getRegions()) if (other !== r) other.remove();
      range.value = [r.start, r.end];
    });
    regions.on("region-updated", (r) => (range.value = [r.start, r.end]));
    wave.on("ready", (duration) => {
      const { start, end } = props;
      if (typeof start === "number" && typeof end === "number" && start >= 0 && start < end && end <= duration + 0.1) {
        regions.addRegion({ start, end: Math.min(end, duration), color: "rgba(211,113,62,.3)" });
        wave?.setTime(start);
      }
    });
    regions.enableDragSelection({ color: "rgba(211,113,62,.3)" });
    clear = () => {
      regions.clearRegions();
      range.value = undefined;
    };
  } catch (e) {
    error.value = errorMessage(e);
  }
});
onBeforeUnmount(() => {
  alive = false;
  wave?.destroy();
});
async function save() {
  try {
    const buffer = wave?.getDecodedData();
    if (buffer && range.value) await api.exportVisual("wav", wavClip(buffer, ...range.value));
  } catch (e) {
    error.value = errorMessage(e);
  }
}
</script>
<template>
  <div class="wave">
    <div ref="root" title="Arrastra para seleccionar un fragmento" />
    <audio ref="media" controls :src="src" :playbackRate.prop="speed ?? 1" @loadedmetadata="($event.target as HTMLAudioElement).playbackRate = speed ?? 1" />
    <div v-if="range" class="wave-controls">
      <span>{{ range[0].toFixed(1) }} – {{ range[1].toFixed(1) }} s</span><button class="btn" @click="wave?.play(range[0], range[1])">Escuchar</button
      ><button v-if="canLink" class="btn" @click="emit('link', range)">Vincular fragmento</button><button class="btn" @click="save">Exportar WAV</button
      ><button class="btn" @click="clear()">Quitar selección</button>
    </div>
    <small v-else>{{ error || "Arrastra sobre la onda para recortar un fragmento." }}</small>
    <p v-if="range && error" role="alert">{{ error }}</p>
  </div>
</template>
<style scoped>
.wave {
  width: 100%;
  min-width: 0;
  text-align: center;
  color: var(--muted);
}
audio {
  width: 100%;
  margin: 8px 0;
}
.wave-controls {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
}
</style>
