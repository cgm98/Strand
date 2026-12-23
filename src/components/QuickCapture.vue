<script setup lang="ts">
import { ref, watch, onMounted } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { emitTo } from "@tauri-apps/api/event";
import { api, errorMessage } from "../lib/api";
import { uploadImages, serializeImage } from "../lib/images";
import { spaceKey } from "../lib/spaces";
const key = spaceKey("strand.capture.draft");
const body = ref(localStorage.getItem(key) || "");
const busy = ref(false),
  message = ref(""),
  area = ref<HTMLTextAreaElement>();
watch(body, (text) => localStorage.setItem(key, text));
onMounted(() => area.value?.focus());
async function paste(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.files ?? []);
  if (!files.length) return;
  event.preventDefault();
  busy.value = true;
  try {
    const images = await uploadImages(files, (e) => (message.value = e));
    body.value += "\n" + images.map(serializeImage).join("\n") + "\n";
  } finally {
    busy.value = false;
  }
}
async function save() {
  if (!body.value.trim() || busy.value) return;
  busy.value = true;
  try {
    const note = await api.createNote({ title: body.value.trim().split("\n")[0].slice(0, 80), body: body.value });
    localStorage.removeItem(key);
    body.value = "";
    await emitTo("main", "capture-saved", note.id);
    await getCurrentWindow().destroy();
  } catch (e) {
    message.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <main>
    <strong>Nota rápida</strong>
    <textarea
      ref="area"
      v-model="body"
      placeholder="Escribe o pega una imagen…"
      :disabled="busy"
      @paste="paste"
      @keydown.ctrl.enter.prevent="save"
      @keydown.meta.enter.prevent="save"
    />
    <footer>
      <small>{{ message || "Borrador local · Entrada" }}</small><button class="btn primary" :disabled="busy || !body.trim()" @click="save">Guardar</button>
    </footer>
  </main>
</template>
<style scoped>
main {
  height: 100%;
  overflow: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--bg);
  color: var(--fg);
}
textarea {
  padding: 6px;
  min-height: 3em;
  flex: 1;
  resize: none;
  border: 0;
  background: transparent;
  color: inherit;
  font: 16px/1.6 var(--font-sans);
}
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
small {
  overflow-wrap: anywhere;
  color: var(--muted);
}
</style>
