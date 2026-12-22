<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { emptyFilter, library, type Card } from "../../lib/library";
import {
  folders,
  lastChange,
  orders,
  portableCategories,
  queryCards,
  queryConfig,
  readFilter,
  summarize,
  views,
  workspace,
  type View,
} from "../../lib/queries";
import { tasksFrom } from "../../lib/tasks";
import { visualCards, type Config } from "../../lib/visual";
import { errorMessage } from "../../lib/api";

const props = defineProps<{ kind: string; config: Config; owner?: string }>();
const emit = defineEmits<{ update: [config: Config] }>();
const settings = computed(() => (props.kind === "consulta" ? props.config : (props.config.query as Config)));
const editing = ref(false),
  busy = ref(false),
  error = ref("");
const filter = ref(emptyFilter()),
  relation = ref(""),
  columns = ref(""),
  operation = ref("count"),
  measure = ref("");
const properties = computed(() => [...new Set(visualCards.value.flatMap((c) => Object.keys(c.fields)))].sort());
const tags = computed(() => [...new Set(visualCards.value.flatMap((c) => c.tags ?? []))].sort());
const view = computed(() => settings.value.view as View);
const fields = computed(() => (Array.isArray(settings.value.columns) ? settings.value.columns.map(String).filter((c) => c !== "title") : []));
const result = computed(() => {
  try {
    const q = settings.value;
    const cards = queryCards(visualCards.value, q, props.owner ?? "");
    const f = readFilter(q);
    const labels = [
      f.category,
      folders.value.find((folder) => folder.id === f.folder)?.name,
      f.tag,
      f.query,
      f.property && [f.property, f.value].filter(Boolean).join(" = "),
      q.relation && String(q.relation) + " → esta nota",
    ];
    return {
      cards,
      labels: labels.filter(Boolean).join(" · "),
      summary: view.value === "summary" ? summarize(cards, String(q.measure ?? ""), String(q.operation ?? "count")) : null,
    };
  } catch (e) {
    return { cards: [], error: errorMessage(e) };
  }
});
const tasks = computed(() => tasksFrom(result.value.cards));
const pageSize = 100;
const shown = ref(pageSize);
watch(settings, () => {
  shown.value = pageSize;
});
const lanes = computed(() => [tasks.value.filter((t) => !t.done), tasks.value.filter((t) => t.done)]);
const done = computed(() => tasks.value.filter((t) => t.done).length);
function configure() {
  error.value = "";
  const q = settings.value;
  try {
    filter.value = readFilter(q);
  } catch {
    filter.value = emptyFilter();
  }
  relation.value = String(q.relation ?? "");
  columns.value = fields.value.join(", ");
  operation.value = String(q.operation ?? "count");
  measure.value = String(q.measure ?? "");
  editing.value = true;
}
function commit(q: Config) {
  emit("update", props.kind === "consulta" ? { ...props.config, ...q } : { ...props.config, query: q });
}
function apply() {
  try {
    const q = {
      ...queryConfig(filter.value, view.value),
      relation: relation.value,
      measure: measure.value,
      operation: operation.value,
      columns: [
        "title",
        ...new Set(
          columns.value
            .split(",")
            .map((c) => c.trim())
            .filter((c) => c && c !== "title"),
        ),
      ],
    };
    if (!filter.value.folder) Object.assign(q, { space: undefined });
    queryCards(visualCards.value, q, props.owner ?? "");
    if (view.value === "summary") summarize([], measure.value, operation.value);
    commit(q);
    editing.value = false;
    error.value = "";
  } catch (e) {
    error.value = errorMessage(e);
  }
}
function load(event: Event) {
  error.value = "";
  const selected = library.filters[(event.target as HTMLSelectElement).selectedIndex - 1];
  if (selected) {
    try {
      filter.value = readFilter(queryConfig(selected.filter, view.value));
    } catch (e) {
      error.value = errorMessage(e);
    }
  }
}
async function run(action: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await action();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
function changeStatus(event: Event, card: Card) {
  const input = event.target as HTMLInputElement;

  const next = input.value.trim();
  input.value = card.fields.estado ?? "";
  if (next && workspace.value) void run(() => workspace.value!.status(card, next));
}
</script>
<template>
  <div class="query" @keydown.stop>
    <div class="visual-tools">
      <select
        v-if="kind === 'consulta'"
        class="field"
        aria-label="Presentación"
        :value="view"
        @change="commit({ ...settings, view: ($event.target as HTMLSelectElement).value })"
      >
        <option v-for="(name, key) in views" :key="key" :value="key">{{ name }}</option>
      </select>
      <button class="btn" @click="editing ? (editing = false) : configure()">{{ editing ? "Cancelar" : "Filtros" }}</button>
      <span>{{ result.labels }}</span>
      <span v-if="!result.error">{{ result.cards.length }} notas</span>
      <button v-if="lastChange && visualCards.some((c) => c.id === lastChange)" :disabled="busy" class="btn" @click="run(() => workspace!.undo())">
        Deshacer en {{ visualCards.find((c) => c.id === lastChange)?.title }}
      </button>
    </div>
    <form v-if="editing" @submit.prevent="apply">
      <label v-if="library.filters.length"
        >Vista guardada<select class="field" @change="load">
          <option>Seleccionar</option>
          <option v-for="v in library.filters" :key="v.name">{{ v.name }}</option>
        </select></label
      >
      <label
        >Colección<select v-model="filter.category" class="field">
          <option v-for="c in portableCategories" :key="c">{{ c }}</option>
        </select></label
      >
      <label
        >Carpeta<select v-model="filter.folder" class="field">
          <option value="">Todas</option>
          <option v-for="f in folders" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select></label
      >
      <label
        >Etiqueta<select v-model="filter.tag" class="field">
          <option value="">Todas</option>
          <option v-for="tag in tags" :key="tag">{{ tag }}</option>
        </select></label
      >
      <label>Texto<input v-model="filter.query" class="field" /></label>
      <label
        >Propiedad<select v-model="filter.property" class="field" @change="filter.value = ''">
          <option value="">Cualquiera</option>
          <option v-for="p in properties" :key="p">{{ p }}</option>
        </select></label
      >
      <label>Valor exacto<input v-model="filter.value" class="field" :disabled="!filter.property" /></label>
      <label
        >Relación con esta nota<select v-model="relation" class="field">
          <option value="">Sin restricción</option>
          <option v-for="p in properties.filter((p) => p.startsWith('rel.'))" :key="p">{{ p }}</option>
        </select></label
      >
      <label
        >Orden<select v-model="filter.sort" class="field">
          <option v-for="o in orders" :key="o">{{ o }}</option>
        </select></label
      >
      <label v-if="view === 'table'">Columnas separadas por coma<input v-model="columns" class="field" /></label>
      <template v-if="view === 'summary'">
        <label
          >Operación<select v-model="operation" class="field">
            <option value="count">Conteo</option>
            <option value="sum">Suma</option>
            <option value="avg">Promedio</option>
          </select></label
        >
        <label v-if="operation !== 'count'"
          >Medida<select v-model="measure" class="field" required>
            <option value="">Seleccionar</option>
            <option v-for="p in properties" :key="p">{{ p }}</option>
          </select></label
        >
      </template>
      <button class="btn primary">Aplicar filtros</button>
    </form>
    <p v-if="error || result.error" role="alert">{{ error || result.error }}</p>
    <template v-if="!result.error">
      <template v-if="view === 'tasks' || view === 'progress'">
        <p v-if="!tasks.length">Sin tareas</p>
        <template v-else>
          <strong>{{ done }} de {{ tasks.length }} · {{ Math.round((done / tasks.length) * 100) }} %</strong>
          <progress :value="done" :max="tasks.length" aria-label="Tareas completadas" />
          <small v-if="tasks.some((t) => t.repeat)">Al completar una tarea recurrente se programa la siguiente.</small>
          <div class="lanes data-scroll">
            <section v-for="(lane, state) in lanes" :key="state">
              <strong>{{ state ? "Completadas" : "Pendientes" }}</strong>
              <div v-for="t in lane.slice(0, shown)" :key="t.id + ':' + t.index" class="task">
                <input
                  v-if="view === 'tasks'"
                  type="checkbox"
                  :aria-label="t.label"
                  :checked="t.done"
                  :disabled="busy"
                  @click.prevent="run(() => workspace!.change(t))"
                />
                <button class="origin" @click="workspace?.open(t.id)">
                  {{ t.label }}<small>{{ t.title }} {{ t.date?.replace("T", " ") }}</small>
                </button>
              </div>
              <button v-if="lane.length > shown" class="btn" @click="shown += pageSize">Mostrar más tareas</button>
            </section>
          </div>
        </template>
      </template>
      <template v-else>
        <div v-if="result.summary" class="metric">
          <small
            >{{ settings.operation === "avg" ? "Promedio" : settings.operation === "sum" ? "Suma" : "Conteo" }}
            {{ settings.operation !== "count" ? settings.measure : "" }}</small
          >
          <strong>{{ result.summary.value?.toLocaleString("es-PE", { maximumFractionDigits: 4 }) ?? "—" }}</strong>
          <small v-if="result.summary.missing">{{ result.summary.missing }} sin valor numérico</small>
        </div>
        <p v-if="!result.cards.length">Sin notas que coincidan con estos filtros.</p>
        <details v-else :open="view !== 'summary'">
          <summary>Ver registros</summary>
          <div class="data-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Nota</th>
                  <th
                    v-for="col in view === 'table'
                      ? fields
                      : view === 'summary' && settings.operation !== 'count' && settings.measure
                        ? [String(settings.measure)]
                        : []"
                    :key="col"
                  >
                    {{ col }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="card in result.cards.slice(0, shown)" :key="card.id">
                  <td>
                    <button class="origin" @click="workspace?.open(card.id)">{{ card.title || "Sin título" }}</button>
                  </td>
                  <template v-if="view === 'table'"
                    ><td v-for="col in fields" :key="col">
                      <input
                        v-if="col === 'estado'"
                        class="field"
                        :disabled="busy"
                        :aria-label="'Estado de ' + card.title"
                        :value="card.fields.estado ?? ''"
                        @change="changeStatus($event, card)"
                      />
                      <template v-else>{{ card.fields[col] ?? "—" }}</template>
                    </td></template
                  >
                  <td v-else-if="view === 'summary' && settings.operation !== 'count' && settings.measure">
                    {{ card.fields[String(settings.measure)] ?? "—" }}
                  </td>
                </tr>
              </tbody>
            </table>
            <button v-if="shown < result.cards.length" class="btn" @click="shown += pageSize">Mostrar más notas</button>
          </div>
        </details>
      </template>
    </template>
  </div>
</template>
<style scoped src="./visual-table.css"></style>
<style scoped>
.query {
  font: 13px/1.5 var(--font-sans);
  overflow-wrap: anywhere;
}
form,
.lanes {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 165px), 1fr));
  align-items: end;
  margin: 10px 0;
}
form {
  padding: 10px;
  background: var(--surface-2);
  border-radius: var(--radius);
}
label,
small {
  display: block;
  color: var(--muted);
  font-size: 12px;
}
.field {
  width: 100%;
  min-width: 0;
}
td .field {
  min-width: 9em;
}
.lanes {
  align-items: start;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
}
section {
  padding: 10px;
  background: var(--surface-2);
  border-radius: var(--radius);
}
.task {
  display: flex;
  align-items: start;
  gap: 7px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
}
.origin {
  color: var(--primary);
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
}
.origin:hover {
  text-decoration: underline;
}
progress {
  display: block;
  width: 100%;
  accent-color: var(--primary);
  height: 9px;
}
.metric strong {
  font-size: 24px;
  font-variant-numeric: tabular-nums;
}
summary {
  cursor: pointer;
  color: var(--muted);
  margin: 8px 0;
}
</style>
