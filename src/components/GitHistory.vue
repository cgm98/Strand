<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api, errorMessage, type Note } from "../lib/api";
import Modal from "./Modal.vue";
const props = defineProps<{ note: Note }>();
const emit = defineEmits<{ close: []; copy: [text: string] }>();
const log = ref<string[]>([]),
  body = ref<string>(),
  error = ref(""),
  busy = ref(false);
async function run(action: string) {
  error.value = "";
  busy.value = true;
  try {
    const result = await api.noteGit(props.note.id, action);
    if (action === "list" || action === "save") {
      log.value = result.trim().split("\n").filter(Boolean);
      body.value = undefined;
    } else body.value = result;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(() => run("list"));
</script>
<template>
  <Modal title="Historial Git local" @close="emit('close')">
    <p>{{ note.title }}</p>
    <p>Las versiones Markdown se guardan en historial-git, dentro de los datos locales de Strand. Las copias anteriores seguirán ahí si proteges esta nota.</p>
    <button class="btn primary" :disabled="busy" @click="run('save')">Guardar versión</button>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-for="line in log" :key="line">
      <button class="btn" :disabled="busy" @click="run(line.split(' ')[0])">
        {{ line.slice(0, 8) }} · {{ new Date(line.split(" ")[1]).toLocaleString() }}
      </button>
    </div>
    <template v-if="body !== undefined">
      <textarea readonly :value="body" rows="8" aria-label="Versión Markdown"></textarea>
      <button class="btn" @click="emit('copy', body)">Restaurar como nota nueva</button></template
    >
  </Modal>
</template>
<style scoped>
div {
  margin-top: 6px;
}
textarea {
  display: block;
  width: 100%;
  margin-block: 10px;
  background: var(--surface);
  color: var(--fg);
  font-family: var(--font-mono);
}
</style>
