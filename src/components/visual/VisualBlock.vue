<script setup lang="ts">
import { ref, computed, defineAsyncComponent, onBeforeUnmount } from "vue";
import {
  Expand,
  Pencil,
  Trash2,
  FileUp,
  Box,
  ChartSpline,
  ChartColumn,
  MapPin,
  PanelsTopLeft,
  CalendarRange,
  PenTool,
  AudioLines,
  Gauge,
  Database,
  Scale,
  Grid2x2,
  FileSearch,
  Columns3,
  ListFilter,
  Target,
  ClipboardCheck,
} from "lucide-vue-next";
import { api, errorMessage } from "../../lib/api";
import { csvImport, bound, visualSource, visualTitles, yaml, decode, modelExtensions, type Visual, type Config } from "../../lib/visual";
import Modal from "../Modal.vue";
import TimelineView from "./TimelineView.vue";
import KpiView from "./KpiView.vue";
import LedgerView from "./LedgerView.vue";
import MatrixView from "./MatrixView.vue";
import TextView from "./TextView.vue";
const ChartView = defineAsyncComponent(() => import("./ChartView.vue"));
const SceneView = defineAsyncComponent(() => import("./SceneView.vue"));
const BoardView = defineAsyncComponent(() => import("./BoardView.vue"));
const MediaView = defineAsyncComponent(() => import("./MediaView.vue"));
const DataView = defineAsyncComponent(() => import("./DataView.vue"));
const PlanningView = defineAsyncComponent(() => import("./PlanningView.vue"));
const QueryView = defineAsyncComponent(() => import("./QueryView.vue"));
const ReferenceView = defineAsyncComponent(() => import("./ReferenceView.vue"));
const icons = {
  consulta: Database,
  referencia: ClipboardCheck,
  kanban: Columns3,
  comparador: ListFilter,
  progreso: Target,
  decision: ClipboardCheck,
  "3d": Box,
  plot: ChartSpline,
  chart: ChartColumn,
  map: MapPin,
  dashboard: PanelsTopLeft,
  kpi: Gauge,
  data: Database,
  ledger: Scale,
  matrix: Grid2x2,
  text: FileSearch,
  timeline: CalendarRange,
  board: PenTool,
  media: AudioLines,
};
const props = defineProps<{ kind: Visual; content: string; owner?: string }>();
const emit = defineEmits<{ update: [source: string, preserve?: boolean]; remove: [] }>();
const error = ref(""),
  draft = ref(props.content.trimEnd()),
  editError = ref("");
const dialog = ref<"edit" | "view" | "">("");
const input = ref<HTMLInputElement>();
const busy = ref(false);
let alive = true;
onBeforeUnmount(() => (alive = false));
const localContent = ref("");
const config = computed(() => {
  try {
    return decode(localContent.value || props.content);
  } catch {
    return null;
  }
});
const title = computed(() => (typeof config.value?.title === "string" ? config.value.title : visualTitles[props.kind]));
const modes: Partial<Record<Visual, string>> = { kanban: "tasks", progreso: "progress", dashboard: "summary", kpi: "summary" };
const connected = computed(() => !!modes[props.kind] && config.value?.useQuery !== false && !!config.value?.query && typeof config.value.query === "object");
function switchMode() {
  const next = { ...config.value };
  next.useQuery = !connected.value;
  if (!next.query) next.query = { version: 1, source: "notes", view: modes[props.kind], filter: {}, operation: "count" };
  update(next);
}
function share() {
  const next = { ...config.value };
  if (next.blockId) delete next.blockId;
  else next.blockId = crypto.randomUUID();
  update(next);
}
function duplicate(kind: Visual, c: Config) {
  dialog.value = "";
  emit("update", visualSource(kind, c));
}
const viewer = computed(() => {
  if (connected.value || props.kind === "consulta") return QueryView;
  if (props.kind === "referencia") return ReferenceView;
  switch (props.kind) {
    case "kanban":
    case "comparador":
    case "progreso":
    case "decision":
      return PlanningView;
    case "media":
      return MediaView;
    case "3d":
      return SceneView;
    case "timeline":
      return TimelineView;
    case "board":
      return BoardView;
    case "kpi":
      return KpiView;
    case "data":
      return DataView;
    case "ledger":
      return LedgerView;
    case "matrix":
      return MatrixView;
    case "text":
      return TextView;
    case "plot":
      return config.value?.type === "line" ? ChartView : SceneView;
    default:
      return ChartView;
  }
});
const chartPresets: Record<string, Config> = {
  "Multi-serie": {
    title: "Ingresos vs. Costos",
    categories: ["Ene", "Feb", "Mar", "Abr"],
    series: [
      { name: "Ingresos", type: "bar", data: [42, 48, 55, 61] },
      { name: "Costos", type: "bar", data: [28, 31, 34, 37] },
      { name: "Margen", type: "line", data: [14, 17, 21, 24] },
    ],
  },
  Histograma: { title: "Distribución", type: "histogram", bins: 6, values: [12, 14, 15, 15, 16, 17, 17, 18, 19, 21, 22, 24, 28] },
  Boxplot: { title: "Comparación de grupos", type: "boxplot", groups: { A: [10, 12, 14, 15, 18, 22], B: [14, 16, 19, 20, 24, 29] } },
  "Mapa de calor": {
    title: "Correlación",
    type: "heatmap",
    x: ["Edad", "Ingreso", "Gasto"],
    y: ["Edad", "Ingreso", "Gasto"],
    matrix: [
      [1, 0.72, 0.48],
      [0.72, 1, 0.86],
      [0.48, 0.86, 1],
    ],
  },
  Cascada: {
    title: "Estado de resultados",
    type: "waterfall",
    data: [
      ["Ventas", 1000],
      ["Costo", -420],
      ["Operación", -230],
      ["Impuestos", -95],
      ["Utilidad", "total"],
    ],
  },
  Regresión: {
    title: "Dispersión con tendencia",
    type: "scatter",
    trendline: "linear",
    data: [
      [1, 2.1],
      [2, 3.9],
      [3, 6.2],
      [4, 7.8],
      [5, 10.3],
    ],
  },
};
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
  "Normal (σ=a)": { type: "line", function: "exp(-0.5*(x/max(0.2,abs(a)))^2)/(max(0.2,abs(a))*sqrt(2*PI))", x: [-6, 6], a: 1 },
  Sigmoide: { type: "line", function: "1/(1+exp(-a*x))", x: [-8, 8], a: 1 },
  "GELU (IA)": { type: "line", function: "0.5*x*(1+tanh(sqrt(2/PI)*(x+0.044715*x^3)))", x: [-5, 5], a: 1 },
  "SiLU / Swish": { type: "line", function: "x/(1+exp(-a*x))", x: [-6, 6], a: 1 },
};
function update(c: Config) {
  if (props.kind === "board" || viewer.value === PlanningView || viewer.value === QueryView || viewer.value === ReferenceView || modes[props.kind]) {
    if (!alive) return;
    draft.value = localContent.value = yaml(c);
    emit("update", visualSource(props.kind, draft.value), true);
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
    if (props.kind === "data") {
      if (file.size > 450000) throw Error("El archivo CSV supera 450 KB.");
      const raw = await file.text();
      update(csvImport(config.value ?? {}, file.name, raw));
      return;
    }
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
  <section class="strand-visual" :style="{ '--visual-height': 'min(' + bound(config?.height, 200, 800, 360) + 'px, max(200px, 52vh))' }">
    <header>
      <component :is="icons[kind]" :size="16" /><strong :title="title">{{ title }}</strong>
      <template v-if="kind === '3d' || kind === 'media' || kind === 'data'">
        <input
          ref="input"
          hidden
          type="file"
          :accept="
            kind === '3d'
              ? '.glb,.gltf,.obj,.stl,.fbx,.ply'
              : kind === 'data'
                ? '.csv,.tsv,text/csv,text/tab-separated-values'
                : 'audio/*,video/mp4,video/webm,application/pdf,image/png,image/jpeg,image/gif,image/webp'
          "
          @change="attach"
        />
        <button :disabled="busy" class="btn" @click="input?.click()">
          <FileUp :size="14" />{{ busy ? "Guardando…" : kind === "data" ? "Importar CSV" : "Importar" }}
        </button></template
      >
      <button class="icon-btn" title="Configurar bloque" @click="dialog = 'edit'"><Pencil :size="15" /></button>
      <button class="icon-btn" title="Ampliar bloque" :disabled="!config" @click="dialog = 'view'"><Expand :size="15" /></button>
      <button class="icon-btn" title="Eliminar bloque" @click="emit('remove')"><Trash2 :size="15" /></button>
    </header>
    <div v-if="config && (modes[kind] || kind === 'decision' || kind === 'comparador')" class="visual-tools">
      <button v-if="modes[kind]" class="btn" @click="switchMode">
        {{ connected ? "Volver al bloque original" : kind === "kanban" || kind === "progreso" ? "Usar tareas de notas" : "Resumir notas relacionadas" }}
      </button>
      <template v-else
        ><button class="btn" @click="share">{{ config.blockId ? "Desactivar referencias" : "Permitir referencias" }}</button
        ><span v-if="config.blockId">ID · {{ String(config.blockId).slice(0, 6) }}</span></template
      >
    </div>
    <p v-if="!config || error" role="alert">{{ error || "Revisa la configuración YAML del bloque." }}</p>
    <component
      :is="viewer"
      v-if="config && dialog !== 'view'"
      :kind="kind"
      :math="kind === 'plot'"
      :config="config"
      v-bind="viewer === QueryView ? { owner } : viewer === ReferenceView ? { onDuplicate: duplicate } : {}"
      @update="update"
    />
    <Modal v-if="dialog === 'view' && config" expandable :title="title" @close="dialog = ''">
      <div class="strand-visual enlarged">
        <component
          :is="viewer"
          :kind="kind"
          :math="kind === 'plot'"
          :config="config"
          v-bind="viewer === QueryView ? { owner } : viewer === ReferenceView ? { onDuplicate: duplicate } : {}"
          @update="update"
        />
      </div>
    </Modal>
    <Modal v-if="dialog === 'edit'" :title="'Configurar · ' + visualTitles[kind]" @close="dialog = ''">
      <div v-if="kind === 'plot'" class="visual-tools">
        <button v-for="(options, label) in formulas" :key="label" class="btn" @click="draft = yaml(options)">{{ label }}</button>
      </div>
      <div v-else-if="kind === 'chart'" class="visual-tools">
        <button v-for="(options, label) in chartPresets" :key="label" class="btn" @click="draft = yaml(options)">{{ label }}</button>
      </div>
      <p v-if="kind === 'dashboard'">Usa property para agrupar, measure + aggregate (count, sum, avg, min, max), filter o view: table con columns.</p>
      <p v-else-if="kind === 'map'">Usa points ([nombre, lon, lat]) con route opcional, o values ([país, valor]) para mapa coroplético.</p>
      <p v-else-if="kind === '3d'">Usa shape con cube, sphere o torus para geometrías sin archivo. Importa modelos autónomos desde la cabecera.</p>
      <p v-else-if="kind === 'chart'">
        Tipos: bar, line, pie, scatter (con trendline: linear), waterfall, funnel, treemap, histogram, boxplot, heatmap, radar o series múltiples.
      </p>
      <p v-else-if="kind === 'kpi'">Usa items con label, value y opcionalmente delta, target o note.</p>
      <p v-else-if="kind === 'data'">Pega datos en csv: | (o columns + rows) o usa Importar CSV desde la cabecera.</p>
      <p v-else-if="kind === 'ledger'">Usa entries con cuenta, concepto, debe y haber. Valida automáticamente si el asiento cuadra.</p>
      <p v-else-if="kind === 'matrix'">Usa labels y matrix (o pairs con [real, predicho]) para matriz de confusión y métricas ML.</p>
      <p v-else-if="kind === 'text'">Usa text: | junto con goal (meta de palabras), chunk, overlap y context (ventana de tokens).</p>
      <textarea v-model="draft" class="visual-source" aria-label="Opciones YAML" spellcheck="false" rows="14" />
      <p v-if="editError" role="alert">{{ editError }}</p>
      <template #footer
        ><button
          class="btn"
          @click="
            draft = localContent || content.trimEnd();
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
  flex-wrap: wrap;
  margin: 0 0 8px;
  color: var(--muted);
}
.strand-visual > header strong {
  color: var(--fg);
  flex: 1 1 7rem;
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
.visual-tools .btn {
  max-width: 100%;
  white-space: normal;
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
