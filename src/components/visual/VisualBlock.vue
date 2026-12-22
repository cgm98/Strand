<script setup lang="ts">
import { ref, computed, defineAsyncComponent, onBeforeUnmount } from "vue";
import { Expand, Pencil, Trash2, FileUp, Box, ChartSpline, ChartColumn, MapPin, PanelsTopLeft, CalendarRange, PenTool, AudioLines } from "lucide-vue-next";
import { api, errorMessage } from "../../lib/api";
import { bound, visualSource, visualTitles, yaml, decode, modelExtensions, type Visual, type Config } from "../../lib/visual";
import Modal from "../Modal.vue";
import TimelineView from "./TimelineView.vue";
const ChartView = defineAsyncComponent(() => import("./ChartView.vue"));
const SceneView = defineAsyncComponent(() => import("./SceneView.vue"));
const BoardView = defineAsyncComponent(() => import("./BoardView.vue"));
const MediaView = defineAsyncComponent(() => import("./MediaView.vue"));
const icons = {
  "3d": Box,
  plot: ChartSpline,
  chart: ChartColumn,
  map: MapPin,
  dashboard: PanelsTopLeft,
  timeline: CalendarRange,
  board: PenTool,
  media: AudioLines,
};
const props = defineProps<{ kind: Visual; content: string }>();
const emit = defineEmits<{ update: [source: string, preserve?: boolean]; remove: [] }>();
const error = ref(""),
  draft = ref(props.content.trimEnd()),
  editError = ref("");
const dialog = ref<"edit" | "view" | "">("");
const input = ref<HTMLInputElement>();
const busy = ref(false);
let alive = true;
onBeforeUnmount(() => (alive = false));
const boardContent = ref("");
const config = computed(() => {
  try {
    return decode(boardContent.value || props.content);
  } catch {
    return null;
  }
});
const title = computed(() => (typeof config.value?.title === "string" ? config.value.title : visualTitles[props.kind]));
const viewer = computed(() => {
  switch (props.kind) {
    case "media":
      return MediaView;
    case "3d":
      return SceneView;
    case "timeline":
      return TimelineView;
    case "board":
      return BoardView;
    case "plot":
      return config.value?.type === "line" ? ChartView : SceneView;
    default:
      return ChartView;
  }
});
const formulas: Record<string, Config> = {
  "Curva 2D": { type: "line", function: "a*sin(x)", x: [-10, 10], a: 1 },
  Superficie: { type: "surface", function: "a*sin(sqrt(x^2+y^2))", x: [-10, 10], y: [-10, 10], a: 1 },
  Paramétrica: {
    type: "parametric",
    xFunction: "(3+cos(v))*cos(u)",
    yFunction: "(3+cos(v))*sin(u)",
    zFunction: "a*sin(v)",
    x: [0, 6.283185],
    y: [0, 6.283185],
    a: 1,
  },
  Vectores: { type: "vectors", dx: "-y", dy: "x", dz: "a", matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
  Péndulo: { type: "pendulum", angle: 50, length: 2, gravity: 9.81 },
};
function update(c: Config) {
  if (props.kind === "board") {
    if (!alive) return;
    draft.value = boardContent.value = yaml(c);
    emit("update", visualSource("board", draft.value), true);
    return;
  }
  if (!alive) return;
  dialog.value = "";
  emit("update", visualSource(props.kind, c));
}
function apply() {
  try {
    decode(draft.value);
    dialog.value = "";
    emit("update", visualSource(props.kind, draft.value));
  } catch (e) {
    editError.value = errorMessage(e);
  }
}
async function attach(ev: Event) {
  const target = ev.target as HTMLInputElement;
  const file = target.files?.[0];
  target.value = "";
  if (!file) return;
  error.value = "";
  busy.value = true;
  try {
    if (file.size > 20971520) throw Error("El archivo supera 20 MB.");
    const name = await api.saveAttachment(new Uint8Array(await file.arrayBuffer()));
    const ext = name.split(".").pop()!;
    if (!(props.kind === "3d" ? modelExtensions : ["mp3", "m4a", "ogg", "wav", "webm", "mp4", "pdf", "png", "jpg", "gif", "webp"]).includes(ext))
      throw Error("El archivo no corresponde a este tipo de bloque.");
    const next: Config = { ...config.value, title: file.name, file: "[Archivo](attachments/" + name + ")" };
    delete next.model;
    update(next);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="strand-visual" :style="{ '--visual-height': bound(config?.height, 200, 800, 360) + 'px' }">
    <header>
      <component :is="icons[kind]" :size="16" /><strong :title="title">{{ title }}</strong>
      <template v-if="kind === '3d' || kind === 'media'">
        <input
          ref="input"
          hidden
          type="file"
          :accept="kind === '3d' ? '.glb,.gltf,.obj,.stl,.fbx,.ply' : 'audio/*,video/mp4,video/webm,application/pdf,image/png,image/jpeg,image/gif,image/webp'"
          @change="attach"
        />
        <button :disabled="busy" class="btn" @click="input?.click()"><FileUp :size="14" />{{ busy ? "Guardando…" : "Importar" }}</button></template
      >
      <button class="icon-btn" title="Configurar bloque" @click="dialog = 'edit'"><Pencil :size="15" /></button>
      <button class="icon-btn" title="Ampliar bloque" :disabled="!config" @click="dialog = 'view'"><Expand :size="15" /></button>
      <button class="icon-btn" title="Eliminar bloque" @click="emit('remove')"><Trash2 :size="15" /></button>
    </header>
    <p v-if="!config || error" role="alert">{{ error || "Revisa la configuración YAML del bloque." }}</p>
    <component :is="viewer" v-if="config && dialog !== 'view'" :kind="kind" :math="kind === 'plot'" :config="config" @update="update" />
    <Modal v-if="dialog === 'view' && config" expandable :title="title" @close="dialog = ''">
      <div class="strand-visual enlarged"><component :is="viewer" :kind="kind" :math="kind === 'plot'" :config="config" @update="update" /></div>
    </Modal>
    <Modal v-if="dialog === 'edit'" :title="'Configurar · ' + visualTitles[kind]" @close="dialog = ''">
      <div v-if="kind === 'plot'" class="visual-tools">
        <button v-for="(options, label) in formulas" :key="label" class="btn" @click="draft = yaml(options)">{{ label }}</button>
      </div>
      <p v-if="kind === 'dashboard'">Usa property para agrupar las notas y sum para sumar otra propiedad numérica.</p>
      <p v-else-if="kind === 'map'">Cada punto incluye el nombre, la longitud y la latitud, en ese orden.</p>
      <p v-else-if="kind === '3d'">Usa shape con cube, sphere o torus para geometrías sin archivo. Importa modelos autónomos desde la cabecera.</p>
      <p v-else-if="kind === 'chart'">Elige bar, line, pie o scatter. Cada fila contiene una etiqueta y un valor numérico.</p>
      <textarea v-model="draft" class="visual-source" aria-label="Opciones YAML" spellcheck="false" rows="14" />
      <p v-if="editError" role="alert">{{ editError }}</p>
      <template #footer
        ><button
          class="btn"
          @click="
            draft = boardContent || content.trimEnd();
            dialog = '';
          "
        >
          Cancelar</button
        ><button class="btn primary" @click="apply">Aplicar</button></template
      >
    </Modal>
  </section>
</template>
<style>
.strand-visual {
  white-space: normal;
  font: 13px/1.5 var(--font-sans);
  color: var(--fg);
  margin: 14px 0;
  min-width: 0;
  border-block: 1px solid var(--border);
  padding: 6px 0 12px;
  overflow-wrap: anywhere;
  break-inside: avoid;
}
.strand-visual.enlarged {
  --visual-height: max(220px, 65vh);
  margin: 0;
  border: 0;
}
.modal-expanded .strand-visual.enlarged {
  --visual-height: max(220px, calc(100vh - 225px));
}
.strand-visual > header,
.visual-tools,
.visual-tools label {
  display: flex;
  gap: 7px;
  align-items: center;
}
.strand-visual > header {
  margin: 0 0 8px;
  color: var(--muted);
}
.strand-visual > header strong {
  color: var(--fg);
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.visual-tools {
  flex-wrap: wrap;
  color: var(--muted);
  font: 12px/1.45 var(--font-sans);
  margin: 6px 0 10px;
}
.visual-tools .field {
  width: auto;
  max-width: 100%;
}
.visual-source {
  width: 100%;
  max-height: 45vh;
  resize: vertical;
  background: var(--surface);
  border-radius: 8px;
  padding: 12px;
  border: 1px solid var(--border);
  color: var(--fg);
  font: 13px/1.6 monospace;
}
.strand-visual [role="alert"] {
  color: var(--danger);
}
@media print {
  .visual-tools,
  .strand-visual button {
    display: none !important;
  }
}
</style>
