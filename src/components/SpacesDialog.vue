<script setup lang="ts">
import { onMounted, ref } from "vue";
import Modal from "./Modal.vue";
import { api, errorMessage } from "../lib/api";
import { activeSpace, type Space } from "../lib/spaces";
const props = defineProps<{ flush: () => Promise<boolean> }>();
const emit = defineEmits<{ close: []; changed: [space: Space] }>();
const name = ref(""),
  error = ref(""),
  items = ref<Space[]>([]),
  busy = ref(false);
async function perform(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await fn();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(() =>
  perform(async () => {
    items.value = (await api.spaces())[1];
  }),
);
function create() {
  return perform(async () => {
    items.value.push(await api.createSpace(name.value));
    name.value = "";
  });
}
function change(space: Space) {
  return perform(async () => {
    if (!(await props.flush())) throw Error("Hay notas sin guardar. Resuelve los cambios pendientes.");
    await api.switchSpace(space.id);
    emit("changed", space);
  });
}
</script>
<template>
  <Modal title="Espacios de trabajo" @close="!busy && emit('close')">
    <p>Cada espacio tiene notas, adjuntos e historial propios. Al cambiar, Strand guarda los cambios y cierra las notas abiertas.</p>
    <form @submit.prevent="create">
      <input v-model="name" :disabled="busy" class="field" maxlength="48" aria-label="Nombre del espacio" placeholder="Nuevo espacio" /><button
        :disabled="busy || !name.trim()"
        class="btn primary"
      >
        Crear
      </button>
    </form>
    <p v-if="busy" role="status">Procesando…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-for="item in items" :key="item.id" class="row">
      <strong>{{ item.name }}</strong><span v-if="item.id === activeSpace.id">En uso</span
      ><button v-else :aria-label="'Abrir espacio ' + item.name" class="btn" :disabled="busy" @click="change(item)">Abrir</button>
    </div>
  </Modal>
</template>
<style scoped>
form,
.row {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 0;
}
.row {
  border-top: 1px solid var(--border);
}
input,
strong {
  min-width: 0;
}
strong {
  overflow-wrap: anywhere;
}
button,
span {
  flex: none;
}
span {
  color: var(--primary);
}
</style>
