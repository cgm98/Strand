<script setup lang="ts">
import { ref, computed } from "vue";
import Modal from "./Modal.vue";
import { toggleTask, schedule, type Task } from "../lib/tasks";
import { errorMessage } from "../lib/api";
const props = defineProps<{ tasks: Task[]; save: (task: Task, line: string) => Promise<void> }>();
const emit = defineEmits<{ close: []; open: [id: string] }>();
const filter = ref("Pendientes"),
  query = ref(""),
  busy = ref(false),
  error = ref("");
const filtered = computed(() =>
  props.tasks.filter(
    (t) =>
      (filter.value === "Todas" || t.done === (filter.value === "Completadas")) && (t.label + " " + t.title).toLowerCase().includes(query.value.toLowerCase()),
  ),
);
async function change(t: Task, text: string) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await props.save(t, text);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal title="Mis tareas" size="lg" @close="!busy && emit('close')">
    <div class="tools">
      <input v-model="query" class="field" placeholder="Filtrar por tarea o nota" aria-label="Buscar tarea" /><select
        v-model="filter"
        class="field"
        aria-label="Estado"
      >
        <option>Pendientes</option>
        <option>Completadas</option>
        <option>Todas</option>
      </select>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="!filtered.length">No hay tareas en esta vista. Escribe «- [ ] » en una nota para crear una.</p>
    <div v-for="t in filtered" :key="t.id + ':' + t.index + t.raw" class="row">
      <input type="checkbox" :disabled="busy" :aria-label="t.label || 'Sin descripción'" :checked="t.done" @click.prevent="change(t, toggleTask(t))" />
      <button :disabled="busy" class="task" @click="emit('open', t.id)">
        <span :class="{ done: t.done }">{{ t.label || "Sin descripción" }}</span><small>{{ t.title }}</small>
      </button>
      <form @submit.prevent="change(t, schedule(t.raw, ($event.target as HTMLFormElement).due.value, ($event.target as HTMLFormElement).cycle.value))">
        <input
          :disabled="busy"
          name="due"
          class="field"
          :class="{ late: !t.done && Date.parse(t.date) < Date.now() }"
          type="datetime-local"
          :value="t.date"
          aria-label="Vencimiento"
        />
        <select :disabled="busy" name="cycle" :value="t.repeat" class="field" aria-label="Repetir">
          <option value="">Una vez</option>
          <option value="diaria">Cada día</option>
          <option value="semanal">Cada semana</option>
        </select>
        <button class="btn" :disabled="busy">Aplicar</button>
      </form>
    </div>
    <small>Los avisos se muestran dentro de Strand mientras el espacio está abierto.</small>
  </Modal>
</template>
<style scoped>
.tools,
.row,
form {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.row {
  border-bottom: 1px solid var(--border);
  padding: 12px 0;
}
.field {
  width: auto;
  max-width: 100%;
  font-size: 12px;
}
.tools input,
.task {
  flex: 1;
  min-width: 135px;
}
.task {
  text-align: left;
  overflow-wrap: anywhere;
}
small {
  display: block;
  color: var(--muted);
  margin-top: 6px;
}
.done {
  text-decoration: line-through;
}
.late {
  color: var(--danger);
}
</style>
