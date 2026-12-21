<script setup lang="ts">
import { onMounted, ref, computed } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, errorMessage, type Note } from "../lib/api";
import { library, isProtected } from "../lib/library";
import Modal from "./Modal.vue";
import GithubSettings from "./GithubSettings.vue";
const props = defineProps<{ note: Note }>();
const emit = defineEmits<{ close: []; copy: [text: string] }>();
const log = ref<string[]>([]),
  body = ref<string>(),
  error = ref(""),
  busy = ref(false),
  local = ref(""),
  revision = ref(""),
  published = ref("");
const file = computed(() =>
  btoa(Array.from(new TextEncoder().encode(props.note.id), (b) => String.fromCharCode(b)).join(""))
    .split("/")
    .join("_")
    .split("+")
    .join("-"),
);
async function run(action: string) {
  busy.value = true;
  error.value = "";
  published.value = "";
  body.value = undefined;
  revision.value = "";
  try {
    const result = await api.noteGit(props.note.id, action);
    if (action === "list" || action === "save") {
      log.value = result.trim().split("\n").filter(Boolean);
      if (action === "list") return;
      revision.value = log.value[0].split(" ")[0];
      body.value = await api.noteGit(props.note.id, revision.value);
    } else {
      body.value = result;
      revision.value = action;
    }
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function publish() {
  if (!library.github || !revision.value || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    published.value = await api.githubPublish(library.github, props.note.id, revision.value);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(() => {
  void api
    .getAppInfo()
    .then((info) => (local.value = info.dataDir))
    .catch(() => {});
  void run("list");
});
</script>
<template>
  <Modal title="Historial Git y GitHub" size="lg" @close="!busy && emit('close')">
    <h3>{{ note.title }}</h3>
    <p>Archivo local</p>
    <code>{{ local }}/historial-git/{{ file }}.md</code>
    <p>Las versiones locales anteriores siguen disponibles aunque protejas la nota.</p>
    <button class="btn primary" :disabled="busy" @click="run('save')">Guardar versión local</button>
    <div class="versions">
      <button
        v-for="line in log"
        :key="line"
        class="btn"
        :aria-pressed="line.startsWith(revision) && !!revision"
        :disabled="busy"
        @click="run(line.split(' ')[0])"
      >
        {{ line.slice(0, 8) }} · {{ new Date(line.split(" ")[1]).toLocaleString() }}
      </button>
    </div>
    <template v-if="body !== undefined">
      <textarea readonly :value="body" rows="5" aria-label="Versión Markdown"></textarea>
      <button class="btn" :disabled="busy" @click="emit('copy', body)">Restaurar como nota nueva</button>
    </template>
    <GithubSettings :disabled="busy" />
    <template v-if="library.github">
      <p v-if="isProtected(note.body)">No se pueden subir versiones de una nota protegida.</p>
      <template v-else-if="body !== undefined">
        <p>Solo se enviará el Markdown de esta versión, sin adjuntos ni otras notas.</p>
        <code>{{ library.github.repo }} · {{ library.github.branch }} / strand/{{ file.replace(/=+$/, "") }}/{{ revision }}.md</code>
        <button v-if="!published" class="btn primary" :disabled="busy" @click="publish">{{ busy ? "Subiendo…" : "Subir esta versión a GitHub" }}</button>
      </template>
      <p v-else>Guarda o selecciona una versión local para revisar y subir su contenido.</p>
    </template>
    <button v-if="published" class="btn" @click="openUrl(published)">Ver versión publicada en GitHub</button>
    <p v-if="error" role="alert">{{ error }}</p>
  </Modal>
</template>
<style scoped>
.versions {
  display: flex;
  gap: 6px;
  overflow: auto;
  padding: 8px 0;
}
.versions button {
  flex: none;
}
[aria-pressed="true"] {
  border-color: var(--accent);
}
textarea,
code {
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 9px;
  border-radius: 7px;
  margin-block: 9px;
  background: var(--surface);
  color: var(--fg);
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
  user-select: text;
  font-size: 12px;
}
fieldset {
  margin: 14px 0;
}
p {
  font-size: 13px;
}
</style>
