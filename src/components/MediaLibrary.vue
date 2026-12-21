<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, nextTick, shallowRef } from "vue";
import { FileText, Music, Mic, Square, ImagePlus } from "lucide-vue-next";
import Modal from "./Modal.vue";
import { api, attachmentUrl, errorMessage, type Media } from "../lib/api";
import type { Card } from "../lib/library";
import type { PDFDocumentProxy } from "pdfjs-dist";
const props = defineProps<{ cards: Card[]; canInsert: boolean; initial?: string }>();
const emit = defineEmits<{ close: []; insert: [markdown: string]; open: [id: string]; create: [title: string, text: string] }>();
const files = ref<Media[]>([]),
  selected = ref<Media>(),
  query = ref(""),
  kind = ref("Todos"),
  sort = ref("Nombre");
const error = ref(""),
  text = ref(""),
  lang = ref("spa"),
  busy = ref(false);
const pdf = shallowRef<PDFDocumentProxy>(),
  canvas = ref<HTMLCanvasElement>(),
  page = ref(1);
const audio = ref(""),
  recording = ref(false),
  input = ref<HTMLInputElement>();
let recorder: MediaRecorder | undefined,
  alive = true,
  seq = 0;
const links = computed(() => {
  const map = new Map<string, Card[]>();
  for (const card of props.cards)
    for (const name of card.files ?? []) {
      if (!map.has(name)) map.set(name, []);
      map.get(name)!.push(card);
    }
  return map;
});
function type(f: Media) {
  return f.mime.startsWith("audio") ? "Audio" : f.mime === "application/pdf" ? "PDF" : "Imágenes";
}
const duplicates = ref(new Set<string>());
async function findDuplicates() {
  busy.value = true;
  error.value = "";
  try {
    const first = new Map<string, string>(),
      repeat = new Set<string>(),
      counts = new Map<number, number>();
    for (const f of files.value) counts.set(f.size, (counts.get(f.size) ?? 0) + 1);
    for (const f of files.value) {
      if (!alive) return;
      if (counts.get(f.size) === 1) continue;
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await api.mediaBytes(f.name)))).join(".");
      const other = first.get(hash);
      if (other) {
        repeat.add(other);
        repeat.add(f.name);
      } else first.set(hash, f.name);
    }
    duplicates.value = repeat;
    kind.value = repeat.size ? "Duplicados" : "Todos";
    if (!repeat.size) error.value = "No hay archivos idénticos.";
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
const matching = computed(() =>
  files.value
    .filter(
      (f) =>
        (kind.value === "Todos" ||
          (kind.value === "Duplicados" && duplicates.value.has(f.name)) ||
          (kind.value === "Sin uso" ? !links.value.has(f.name) : type(f) === kind.value)) &&
        [f.name, ...(links.value.get(f.name)?.map((n) => n.title) ?? [])].some((s) => s.toLocaleLowerCase().includes(query.value.toLocaleLowerCase())),
    )
    .sort((a, b) => (sort.value === "Tamaño" ? b.size - a.size : a.name.localeCompare(b.name))),
);
async function load(name?: string) {
  files.value = await api.listMedia();
  const file = files.value.find((f) => f.name === name);
  if (file) await select(file);
}
async function draw(n: number) {
  if (!pdf.value || !canvas.value) return;
  busy.value = true;
  try {
    const target = canvas.value;
    const p = await pdf.value.getPage(n);
    page.value = n;
    const initial = p.getViewport({ scale: 1 });
    const viewport = p.getViewport({ scale: Math.min(2, 1800 / Math.max(initial.width, initial.height)) });
    target.width = viewport.width;
    target.height = viewport.height;
    await p.render({ canvas: target, viewport }).promise;
    const result = await p.getTextContent();
    text.value = result.items.map((i) => ("str" in i ? i.str : "")).join(" ");
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
function clear() {
  if (audio.value) URL.revokeObjectURL(audio.value);
  audio.value = "";
  void pdf.value?.loadingTask.destroy();
  pdf.value = undefined;
}
async function select(file: Media) {
  const ticket = ++seq;
  selected.value = file;
  clear();
  text.value = "";
  error.value = "";
  if (type(file) === "Imágenes") return;
  busy.value = true;
  try {
    const data = await api.mediaBytes(file.name);
    if (ticket !== seq || !alive) return;
    if (type(file) === "Audio") audio.value = URL.createObjectURL(new Blob([data], { type: file.mime }));
    else {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
      const document = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
      if (!alive || ticket !== seq) {
        void document.loadingTask.destroy();
        return;
      }
      pdf.value = document;
      await nextTick();
      await draw(1);
    }
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function ocr() {
  if (!selected.value) return;
  busy.value = true;
  error.value = "";
  try {
    text.value = (await api.mediaText(selected.value.name, lang.value)) || "No se encontró texto.";
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function save(blob: Blob) {
  busy.value = true;
  error.value = "";
  try {
    if (blob.size > 20 * 1024 * 1024) throw Error("El archivo supera 20 MB.");
    const name = await api.saveAttachment(new Uint8Array(await blob.arrayBuffer()));
    if (alive) {
      kind.value = "Todos";
      query.value = "";
      await load(name);
    }
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function record() {
  error.value = "";
  try {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw Error("Esta vista web no ofrece grabación de micrófono.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!alive) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    try {
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream);
      recorder = r;
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        recording.value = false;
        if (alive) void save(new Blob(chunks, { type: r.mimeType }));
      };
      r.start();
      recording.value = true;
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
  } catch (e) {
    error.value = errorMessage(e);
  }
}
function link(f: Media) {
  return (type(f) === "Imágenes" ? "!" : "") + "[" + type(f) + "](attachments/" + f.name + ")";
}
function added(event: Event) {
  const el = event.target as HTMLInputElement;
  const file = el.files?.[0];
  if (file) void save(file);
  el.value = "";
}
function close() {
  if (recording.value) {
    error.value = "Detén la grabación antes de cerrar.";
    return;
  }
  emit("close");
}
onMounted(() => load(props.initial).catch((e) => (error.value = errorMessage(e))));
onBeforeUnmount(() => {
  alive = false;
  clear();
  if (recorder?.state === "recording") recorder.stop();
});
</script>
<template>
  <Modal title="Archivos y grabaciones" size="lg" @close="close">
    <div class="tools">
      <button class="btn" :disabled="busy || recording" @click="input?.click()"><ImagePlus :size="15" />Importar</button>
      <input ref="input" hidden type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,audio/*" @change="added" />
      <button v-if="recording" class="btn" @click="recorder?.stop()"><Square :size="15" />Detener y guardar</button>
      <button v-else class="btn" :disabled="busy" @click="record"><Mic :size="15" />Grabar audio</button>
      <button type="button" class="btn" :disabled="busy || recording" @click="findDuplicates">Buscar duplicados</button>
      <select v-model="kind" aria-label="Filtrar archivos">
        <option v-for="k in ['Todos', 'Imágenes', 'PDF', 'Audio', 'Sin uso', ...(duplicates.size ? ['Duplicados'] : [])]" :key="k">{{ k }}</option>
      </select>
      <select v-model="sort" aria-label="Ordenar">
        <option>Nombre</option>
        <option>Tamaño</option>
      </select>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="media">
      <section>
        <input v-model="query" placeholder="Archivo o nota" type="search" />
        <button v-for="f in matching" :key="f.name" :disabled="busy" :class="{ selected: f.name === selected?.name }" @click="select(f)">
          <img v-if="type(f) === 'Imágenes'" :src="attachmentUrl(f.name)" loading="lazy" alt="" /><component
            :is="type(f) === 'PDF' ? FileText : Music"
            v-else
          />
          <span
            >{{ f.name }}<small>{{ Math.ceil(f.size / 1024) }} KB · {{ links.get(f.name)?.length || 0 }} notas activas</small></span
          >
        </button>
      </section>
      <section v-if="selected">
        <img v-if="type(selected) === 'Imágenes'" :src="attachmentUrl(selected.name)" :alt="selected.name" />
        <audio v-if="audio" controls :src="audio"></audio>
        <template v-if="pdf">
          <div class="tools">
            <button class="btn" :disabled="busy || page <= 1" @click="draw(page - 1)">Anterior</button>{{ page }} / {{ pdf.numPages
            }}<button class="btn" :disabled="busy || page >= pdf.numPages" @click="draw(page + 1)">Siguiente</button>
          </div>
          <canvas ref="canvas"></canvas
        ></template>
        <p>{{ selected.name }}</p>
        <div class="tools">
          <button class="btn primary" :disabled="!canInsert || recording" @click="emit('insert', link(selected))">Insertar en nota</button>
          <button class="btn" :disabled="recording" @click="emit('create', type(selected) + ' · ' + new Date().toLocaleString(), link(selected))">
            Nueva nota
          </button>
          <template v-if="type(selected) === 'Imágenes'"
            ><select v-model="lang" aria-label="Idioma OCR">
              <option value="spa">Español</option>
              <option value="eng">Inglés</option>
              <option value="spa+eng">Ambos</option></select
            ><button class="btn" :disabled="busy" @click="ocr">Extraer texto</button></template
          >
        </div>
        <template v-if="text">
          <textarea v-model="text" rows="5" aria-label="Texto extraído"></textarea
          ><button class="btn" :disabled="!canInsert || recording" @click="emit('insert', text)">Insertar texto</button></template
        >
        <button v-for="note in links.get(selected.name)" :key="note.id" class="btn" :disabled="recording" @click="emit('open', note.id)">
          {{ note.title }}
        </button>
      </section>
      <p v-else>Elige un archivo o graba una nota de voz. Inserta los archivos en una nota para incluirlos en las copias ZIP.</p>
    </div>
  </Modal>
</template>
<style scoped>
.tools,
.media section:first-child button {
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
}
.tools {
  flex-wrap: wrap;
  margin-block: 9px;
}
.media {
  display: grid;
  grid-template-columns: minmax(160px, 32%) 1fr;
  gap: 14px;
}
section {
  min-width: 0;
  max-height: 56vh;
  overflow: auto;
  overflow-wrap: anywhere;
}
input,
textarea,
select {
  padding: 7px;
  background: var(--surface);
  color: var(--fg);
  border: 1px solid var(--border);
  border-radius: 6px;
}
section button {
  margin-block: 3px;
  padding: 7px;
  border-radius: 6px;
}
section:first-child button,
textarea,
input,
audio,
canvas {
  width: 100%;
}
img {
  max-width: 100%;
  max-height: 34vh;
  object-fit: contain;
}
section:first-child img,
section:first-child svg {
  width: 38px;
  height: 38px;
  object-fit: cover;
  border-radius: 5px;
  flex: none;
}
section:first-child button:hover,
.selected {
  background: var(--primary-soft);
}
span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
small {
  display: block;
  color: var(--muted);
}
</style>
