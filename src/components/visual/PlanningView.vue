<script setup lang="ts">
import { computed, ref } from "vue";
import { Trash2 } from "lucide-vue-next";
import { fields, planningData, stages, statuses } from "../../lib/planning";
import type { Config } from "../../lib/visual";
const props = defineProps<{ kind: string; config: Config }>();
const emit = defineEmits<{ update: [config: Config] }>();
const model = computed(() => planningData(props.kind, props.config));
const task = ref("");
function save(patch: Config) {
  const next = { ...props.config, ...patch };
  if (planningData(props.kind, next)) emit("update", next);
}
function edit(key: string, index: number, patch: Config) {
  const items = props.config[key] as Config[];
  save({ [key]: items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
}
function remove(key: string, index: number) {
  const items = props.config[key] as Config[];
  save({ [key]: items.filter((_, i) => i !== index) });
}
function value(event: Event) {
  return (event.target as HTMLInputElement).value;
}
function number(event: Event, previous: number) {
  const el = event.target as HTMLInputElement;
  if (!el.value || !el.checkValidity() || el.valueAsNumber > Number.MAX_SAFE_INTEGER || (el.min === "0" && el.dataset.positive && !el.valueAsNumber)) {
    el.value = String(previous);
    return previous;
  }
  return el.valueAsNumber;
}
function addTask() {
  const m = model.value;
  if (m?.kind !== "kanban" || !task.value.trim()) return;
  save({ tasks: [...m.tasks, { name: task.value.trim(), stage: 0 }] });
  task.value = "";
}
function changeCriteria(index?: number) {
  const m = model.value;
  if (m?.kind !== "comparador") return;
  const add = index === undefined;
  save({
    criteria: add ? [...m.criteria, { name: "Nuevo criterio", weight: 1 }] : m.criteria.filter((_, i) => i !== index),
    options: m.options.map((o) => ({ ...o, scores: add ? [...o.scores, 0] : o.scores.filter((_, i) => i !== index) })),
  });
}
function score(row: number, col: number, event: Event) {
  const m = model.value;
  if (m?.kind !== "comparador") return;
  const scores = [...m.options[row].scores];
  scores[col] = number(event, scores[col]);
  edit("options", row, { scores });
}
</script>
<template>
  <div class="planning" @keydown.stop>
    <p v-if="!model" role="alert">Revisa los campos del bloque en Configurar. Comprueba los nombres, los valores y la cantidad de puntuaciones.</p>
    <template v-else-if="model.kind === 'kanban'">
      <form class="visual-tools" @submit.prevent="addTask">
        <input v-model="task" class="field grow" placeholder="Nueva tarea" aria-label="Nueva tarea" />
        <button class="btn" :disabled="!task.trim()">Añadir tarea</button>
      </form>
      <div class="lanes data-scroll">
        <section v-for="(stage, s) in stages" :key="stage">
          <strong>{{ stage }} · {{ model.tasks.filter((t) => t.stage === s).length }}</strong>
          <template v-for="(t, i) in model.tasks" :key="i">
            <div v-if="t.stage === s" class="card">
              <textarea rows="2" :value="t.name" aria-label="Tarea" @change="edit('tasks', i, { name: value($event) })" />
              <div class="line">
                <select :value="s" :aria-label="'Estado de ' + t.name" @change="edit('tasks', i, { stage: Number(value($event)) })">
                  <option v-for="(label, j) in stages" :key="label" :value="j">{{ label }}</option>
                </select>
                <button class="icon-btn" :aria-label="'Eliminar ' + t.name" @click="remove('tasks', i)"><Trash2 :size="14" /></button>
              </div>
            </div>
          </template>
        </section>
      </div>
    </template>
    <div v-else-if="model.kind === 'progreso'" class="data-scroll">
      <div v-for="(goal, i) in model.goals" :key="i" class="goal">
        <div class="line">
          <input class="grow" :value="goal.name" aria-label="Nombre de meta" @change="edit('goals', i, { name: value($event) })" />
          <div class="counter">
            <button class="btn" :disabled="goal.current <= 0" aria-label="Restar uno" @click="edit('goals', i, { current: Math.max(0, goal.current - 1) })">
              −
            </button>
            <input
              type="number"
              min="0"
              step="any"
              :value="goal.current"
              aria-label="Avance"
              @change="edit('goals', i, { current: number($event, goal.current) })"
            />
            <button class="btn" aria-label="Sumar uno" @click="edit('goals', i, { current: goal.current + 1 })">+</button>
            <span>de</span>
            <input
              type="number"
              min="0"
              data-positive="true"
              step="any"
              :value="goal.target"
              aria-label="Objetivo"
              @change="edit('goals', i, { target: number($event, goal.target) })"
            />
          </div>
          <strong>{{ Math.round((goal.current / goal.target) * 100) }}%</strong>
          <button class="icon-btn" :aria-label="'Eliminar ' + goal.name" @click="remove('goals', i)"><Trash2 :size="14" /></button>
        </div>
        <progress :value="goal.current" :max="goal.target" :aria-label="goal.name" />
      </div>
      <button class="btn" @click="save({ goals: [...model.goals, { name: 'Nueva meta', current: 0, target: 10 }] })">Añadir meta</button>
    </div>
    <template v-else-if="model.kind === 'decision'">
      <label
        >Estado
        <select :value="config.status" @change="save({ status: value($event) })">
          <option v-for="status in statuses" :key="status">{{ status }}</option>
        </select></label
      >
      <div class="record data-scroll">
        <label v-for="(label, key) in fields" :key="key"
          >{{ label }} <textarea rows="3" :value="String(config[key])" @change="save({ [key]: value($event) })" />
        </label>
      </div>
    </template>
    <template v-else>
      <div class="visual-tools">
        <button class="btn" @click="save({ options: [...model.options, { name: 'Nueva opción', scores: model.criteria.map(() => 0) }] })">Añadir opción</button>
        <button class="btn" @click="changeCriteria()">Añadir criterio</button>
        <span>Puntúa de 0 a 5. Un peso mayor da más importancia al criterio.</span>
      </div>
      <p v-if="!model.weight" role="status">Asigna un peso positivo a algún criterio para calcular el promedio.</p>
      <div class="data-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Alternativa</th>
              <th v-for="(criterion, j) in model.criteria" :key="j">
                <div class="line">
                  <input :value="criterion.name" aria-label="Criterio" @change="edit('criteria', j, { name: value($event) })" />
                  <button class="icon-btn" :disabled="model.criteria.length === 1" :aria-label="'Eliminar ' + criterion.name" @click="changeCriteria(j)">
                    <Trash2 :size="14" />
                  </button>
                </div>
                <label
                  >Peso
                  <input type="number" min="0" step="any" :value="criterion.weight" @change="edit('criteria', j, { weight: number($event, criterion.weight) })"
                /></label>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(option, i) in model.options" :key="i">
              <td>
                <div class="line">
                  <input :value="option.name" aria-label="Alternativa" @change="edit('options', i, { name: value($event) })" />
                  <button class="icon-btn" :aria-label="'Eliminar ' + option.name" @click="remove('options', i)"><Trash2 :size="14" /></button>
                </div>
                <div class="average">
                  Promedio <strong>{{ model.totals[i]?.toFixed(2) ?? "—" }}</strong>
                </div>
              </td>
              <td v-for="(n, j) in option.scores" :key="j">
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="any"
                  :aria-label="option.name + ' · ' + model.criteria[j].name"
                  :value="n"
                  @change="score(i, j, $event)"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
<style scoped src="./visual-table.css"></style>
<style scoped>
.average {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--muted);
  font-size: 12px;
  margin-top: 4px;
}
.average strong {
  color: var(--fg);
  font-size: 14px;
}
.planning {
  font: 13px/1.5 var(--font-sans);
  color: var(--fg);
  font-variant-numeric: tabular-nums;
}
.lanes,
.record {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 165px), 1fr));
  gap: 10px;
}
.record {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  margin-top: 10px;
}
section {
  background: var(--surface-2);
  padding: 9px;
  border-radius: var(--radius);
}
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  padding: 6px;
  margin-top: 8px;
  border-radius: var(--radius);
}
.line {
  display: flex;
  align-items: center;
  gap: 5px;
  justify-content: space-between;
}
.planning {
  container-type: inline-size;
}
.counter {
  display: flex;
  gap: 5px;
  align-items: center;
  min-width: 0;
}
@container (max-width: 490px) {
  .goal .line {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
  }
  .goal .grow {
    grid-column: 1;
    grid-row: 1;
    width: 100%;
  }
  .goal .counter {
    grid-column: 1/-1;
    grid-row: 2;
    justify-content: center;
  }
  .goal .counter input {
    flex: 1;
    max-width: 9em;
  }
}
.goal .line {
  flex-wrap: wrap;
}
.grow {
  flex: 1 1 120px;
}
input,
select,
textarea {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  font: inherit;
  color: var(--fg);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 5px;
  padding: 4px 6px;
}
textarea {
  display: block;
  width: 100%;
  resize: vertical;
  margin: 4px 0;
}
.card textarea {
  border-color: transparent;
  margin-top: 0;
}
input:focus-visible,
select:focus-visible,
textarea:focus-visible {
  outline: 2px solid var(--primary);
}
input[type="number"] {
  width: 6em;
  text-align: right;
}
table input:not([type]) {
  width: 11em;
  min-width: 8em;
}
label,
section > strong {
  color: var(--muted);
  font-size: 12px;
}
progress {
  width: 100%;
  height: 8px;
  accent-color: var(--primary);
  margin: 5px 0 12px;
}
</style>
