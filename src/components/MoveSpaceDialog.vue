<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { api, errorMessage } from "../lib/api";
import { activeSpace, type Space } from "../lib/spaces";
import { folderOptions } from "../lib/noteTree";
import Modal from "./Modal.vue";

const props = defineProps<{
  item: { kind: "note" | "folder"; id: string; name: string };
  flush: () => Promise<boolean>;
}>();
const emit = defineEmits<{ close: []; moved: [name: string]; manage: [] }>();
const spaces = ref<Space[]>([]);
const spaceId = ref("");
const destination = computed(() => spaces.value.find((s) => s.id === spaceId.value));
const folders = ref<ReturnType<typeof folderOptions>>([]);
const folderId = ref("");
const loading = ref(true);
const busy = ref(false);
const error = ref("");
const ready = ref(false);

onMounted(async () => {
  try {
    const [, list] = await api.spaces();
    spaces.value = list.filter((s) => s.id !== activeSpace.id);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
});

watch(spaceId, async (id, _, cleanup) => {
  let current = true;
  cleanup(() => (current = false));
  folderId.value = "";
  folders.value = [];
  ready.value = false;
  error.value = "";
  loading.value = true;
  try {
    const rows = await api.backupFolders(id);
    if (!current) return;
    folders.value = folderOptions(rows);
    ready.value = true;
  } catch (e) {
    if (current) error.value = errorMessage(e);
  } finally {
    if (current) loading.value = false;
  }
});

async function move() {
  const space = destination.value;
  if (!space || !ready.value || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    if (!(await props.flush())) throw Error("Resuelve los cambios sin guardar antes de mover.");
    await api.moveToSpace(props.item.kind, props.item.id, space.id, folderId.value || null);
    emit("moved", space.name);
  } catch (e) {
    error.value = errorMessage(e);
    busy.value = false;
  }
}
</script>
<template>
  <Modal :title="item.kind === 'folder' ? 'Mover carpeta a otro espacio' : 'Mover nota a otro espacio'" size="sm" @close="!busy && emit('close')">
    <p>
      <strong>{{ item.name || "Sin título" }}</strong> · {{ activeSpace.name }}
    </p>
    <template v-if="spaces.length">
      <label
        >Espacio de destino
        <select v-model="spaceId" class="field" :disabled="busy">
          <option value="" disabled>Elige un espacio</option>
          <option v-for="s in spaces" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </label>
      <label
        >Carpeta de destino
        <select v-model="folderId" class="field" :disabled="busy || !ready">
          <option value="">Raíz</option>
          <option v-for="folder in folders" :key="folder.id" :value="folder.id">{{ folder.name }}</option>
        </select>
      </label>
      <p class="hint">
        Se moverá {{ item.kind === "folder" ? "la carpeta con todas sus subcarpetas y notas" : "la nota" }}. Los enlaces a notas que permanezcan en el espacio
        original podrían dejar de funcionar.
      </p>
    </template>
    <p v-else-if="!loading && !error">Crea otro espacio para poder mover contenido.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="loading || busy" role="status">{{ busy ? "Moviendo…" : "Cargando…" }}</p>
    <template #footer>
      <button class="btn" :disabled="busy" @click="emit('close')">Cancelar</button>
      <button v-if="!spaces.length && !loading && !error" class="btn primary" @click="emit('manage')">Gestionar espacios</button>
      <button v-else class="btn primary" :disabled="busy || !ready" @click="move">Mover</button>
    </template>
  </Modal>
</template>
<style scoped>
label {
  display: grid;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 13px;
}
.hint {
  color: var(--muted);
  font-size: 13px;
}
[role="alert"] {
  color: var(--danger);
}
</style>
