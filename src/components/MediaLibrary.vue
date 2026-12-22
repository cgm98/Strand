<script setup lang="ts">
import { defineAsyncComponent, computed, ref, onMounted, onBeforeUnmount, nextTick, shallowRef } from "vue";
import { Box, Film, Grid2X2, List, FileText, Music, Mic, Square, Upload } from "lucide-vue-next";
import ImageLightbox from "./ImageLightbox.vue";
import Modal from "./Modal.vue";
import { api, attachmentUrl, errorMessage, type Media } from "../lib/api";
import { library, type Card } from "../lib/library";
import type { PDFDocumentProxy } from "pdfjs-dist";
import AudioWave from "./visual/AudioWave.vue";
import { attachmentBlock } from "../lib/visual";
const PhotoEditor = defineAsyncComponent(() => import("./visual/PhotoEditor.vue"));
const editPhoto = ref(false);
function copyPhoto(file: Blob) {
  editPhoto.value = false;
  void save(file);
}
const SceneView = defineAsyncComponent(() => import("./visual/SceneView.vue"));
const imageInfo = ref("");
const props = defineProps<{ cards: Card[]; canInsert: boolean; initial?: string }>();
const emit = defineEmits<{ close: []; insert: [markdown: string]; open: [id: string]; create: [title: string, text: string] }>();
const zoom = ref(false);
const grid = ref(false);
function fileSize(bytes: number) {
  return bytes < 1048576 ? Math.ceil(bytes / 1024) + " KB" : (bytes / 1048576).toLocaleString("es", { maximumFractionDigits: 1 }) + " MB";
}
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
  if (f.mime.startsWith("model/")) return "3D";
  if (f.mime.startsWith("video/")) return "Vídeo";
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
const pictures = computed(() => matching.value.filter((f) => type(f) === "Imágenes"));
function step(delta: number) {
  const items = pictures.value;
  const index = items.findIndex((f) => f.name === selected.value?.name);
  void select(items[(index + items.length + delta) % items.length]);
}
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
  imageInfo.value = "";
  if (type(file) === "3D") return;
  if (type(file) === "Imágenes") {
    if (file.mime === "image/jpeg")
      try {
        const { parse } = await import("exifr");
        const info = await parse(await api.mediaBytes(file.name), ["Make", "Model", "DateTimeOriginal", "FNumber", "ISO"]);
        if (info && alive && seq === ticket)
          imageInfo.value = [info.Make, info.Model, info.DateTimeOriginal?.toLocaleString(), info.FNumber && "ƒ/" + info.FNumber, info.ISO && "ISO " + info.ISO]
            .filter(Boolean)
            .join(" · ");
      } catch {
        /* La ausencia de EXIF no impide ver la foto. */
      }
    return;
  }
  busy.value = true;
  try {
    const data = await api.mediaBytes(file.name);
    if (ticket !== seq || !alive) return;
    if (type(file) === "Audio" || type(file) === "Vídeo") audio.value = URL.createObjectURL(new Blob([data], { type: file.mime }));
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
const speech = ref("auto");
const speed = ref(1);
async function transcribe() {
  if (!selected.value) return;
  busy.value = true;
  error.value = "";
  try {
    text.value = await api.transcribe(selected.value.name, library.whisperModel, speech.value);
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
  if (["3D", "Vídeo", "Audio", "PDF"].includes(type(f))) return attachmentBlock(f.name);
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
  <Modal title="Archivos y grabaciones" expandable @close="close">
    <div class="tools toolbar">
      <button class="btn" :disabled="busy || recording" @click="input?.click()"><Upload :size="15" />Importar</button>
      <input
        ref="input"
        hidden
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,audio/*,video/mp4,video/webm,.glb,.gltf,.obj,.stl,.fbx,.ply"
        @change="added"
      />
      <button v-if="recording" class="btn" @click="recorder?.stop()"><Square :size="15" />Detener y guardar</button>
      <button v-else class="btn" :disabled="busy" @click="record"><Mic :size="15" />Grabar audio</button>
      <button type="button" class="btn" :disabled="busy || recording" @click="findDuplicates">Buscar duplicados</button>
      <select v-model="kind" aria-label="Filtrar archivos">
        <option v-for="k in ['Todos', 'Imágenes', 'PDF', 'Audio', 'Vídeo', '3D', 'Sin uso', ...(duplicates.size ? ['Duplicados'] : [])]" :key="k">
          {{ k }}
        </option>
      </select>
      <select v-model="sort" aria-label="Ordenar">
        <option>Nombre</option>
        <option>Tamaño</option>
      </select>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="media">
      <section class="browser">
        <div class="search-row">
          <input v-model="query" aria-label="Buscar archivo o nota" placeholder="Buscar archivo o nota" type="search" /><button
            class="icon-btn"
            :title="grid ? 'Ver lista' : 'Ver cuadrícula'"
            @click="grid = !grid"
          >
            <component :is="grid ? List : Grid2X2" :size="16" />
          </button>
        </div>
        <div class="results" :class="{ grid }">
          <p v-if="!matching.length">{{ files.length ? "No hay coincidencias." : "Aún no hay archivos." }}</p>
          <button
            v-for="f in matching"
            :key="f.name"
            :title="f.name"
            :aria-pressed="selected?.name === f.name"
            :disabled="busy"
            :class="{ selected: f.name === selected?.name }"
            @click="select(f)"
          >
            <img v-if="type(f) === 'Imágenes'" :src="attachmentUrl(f.name)" loading="lazy" alt="" /><component
              :is="type(f) === '3D' ? Box : type(f) === 'Vídeo' ? Film : type(f) === 'PDF' ? FileText : Music"
              v-else
            />
            <span
              ><span>{{ f.name }}</span
              ><small
                >{{ f.mime.split("/")[1]?.toUpperCase() }} · {{ fileSize(f.size) }} · {{ links.get(f.name)?.length || 0 }}
                {{ links.get(f.name)?.length === 1 ? "nota" : "notas" }}</small
              ></span
            >
          </button>
        </div>
      </section>
      <section v-if="selected" class="detail">
        <div class="filename">
          <strong>{{ selected.name }}</strong><small>{{ fileSize(selected.size) }}</small>
        </div>
        <div class="preview">
          <button v-if="type(selected) === 'Imágenes'" class="picture" title="Ampliar imagen" @click="zoom = true">
            <img :src="attachmentUrl(selected.name)" :alt="selected.name" />
          </button>
          <SceneView v-else-if="type(selected) === '3D'" :key="selected.name" :config="{ file: '[Modelo](attachments/' + selected.name + ')' }" />
          <video
            v-else-if="type(selected) === 'Vídeo' && audio"
            :src="audio"
            controls
            playsinline
            @error="error = 'El sistema no puede reproducir este vídeo.'"
          />
          <div v-else-if="audio" class="player">
            <Music :size="48" :stroke-width="1.4" /><strong>Audio · {{ selected.mime.split("/")[1]?.toUpperCase() }}</strong
            ><AudioWave
              :key="audio"
              :src="audio"
              :speed="speed"
              :can-link="canInsert && !recording"
              @link="([start, end]) => emit('insert', attachmentBlock(selected!.name, { start, end }))"
            />
            <div class="tools">
              <select v-model.number="speed" aria-label="Velocidad">
                <option v-for="v in [0.5, 0.75, 1, 1.25, 1.5, 2]" :key="v" :value="v">{{ v }}×</option>
              </select>
              <select v-model="speech" aria-label="Idioma de voz">
                <option value="auto">Detectar idioma</option>
                <option value="es">Español</option>
                <option value="en">Inglés</option>
              </select>
              <button class="btn" :disabled="busy || recording" @click="transcribe">{{ busy ? "Procesando…" : "Transcribir" }}</button>
            </div>
          </div>
          <p v-else-if="busy && !pdf">Cargando…</p>
          <template v-if="pdf">
            <div class="tools">
              <button class="btn" :disabled="busy || page <= 1" @click="draw(page - 1)">Anterior</button>{{ page }} / {{ pdf.numPages
              }}<button class="btn" :disabled="busy || page >= pdf.numPages" @click="draw(page + 1)">Siguiente</button>
            </div>
            <canvas ref="canvas"></canvas
          ></template>
        </div>
        <PhotoEditor v-if="editPhoto" :name="selected.name" @close="editPhoto = false" @copy="copyPhoto" />
        <small v-if="imageInfo">{{ imageInfo }}</small>
        <ImageLightbox
          v-if="zoom"
          :sequence="pictures.length > 1"
          :src="attachmentUrl(selected.name)"
          :alt="selected.name"
          @step="step"
          @close="zoom = false"
        />
        <div class="tools">
          <button class="btn primary" :disabled="!canInsert || recording" @click="emit('insert', link(selected))">Insertar en nota</button>
          <button class="btn" :disabled="recording" @click="emit('create', type(selected) + ' · ' + new Date().toLocaleString(), link(selected))">
            Nueva nota
          </button>
          <template v-if="type(selected) === 'Imágenes'"
            ><button
              v-if="['image/png', 'image/jpeg', 'image/webp'].includes(selected.mime)"
              class="btn"
              :disabled="busy || recording"
              @click="editPhoto = true"
            >
              Editar imagen</button
            ><select v-model="lang" aria-label="Idioma OCR">
              <option value="spa">Español</option>
              <option value="eng">Inglés</option>
              <option value="spa+eng">Ambos</option></select
            ><button class="btn" :disabled="busy" @click="ocr">Extraer texto</button></template
          >
        </div>
        <template v-if="text">
          <textarea v-model="text" rows="5" aria-label="Texto extraído"></textarea
          ><button class="btn" :disabled="!canInsert || recording" @click="emit('insert', text)">Insertar texto</button
          ><button class="btn" :disabled="recording" @click="emit('create', 'Texto · ' + selected.name, link(selected) + '\n\n' + text)">
            Crear nota con texto
          </button></template
        >
        <button v-for="note in links.get(selected.name)" :key="note.id" class="btn" :disabled="recording" @click="emit('open', note.id)">
          {{ note.title }}
        </button>
      </section>
      <div v-else class="empty">
        <FileText :size="36" :stroke-width="1.4" /><strong>Selecciona un archivo para verlo aquí</strong
        ><small>Inserta los archivos en una nota para incluirlos en las copias ZIP.</small>
      </div>
    </div>
  </Modal>
</template>
<style scoped>
video {
  display: block;
  max-height: 52vh;
  width: 100%;
}
.preview :deep(.visual-tools) {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  flex-wrap: wrap;
}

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

.toolbar {
  margin: 0 0 14px;
}
.toolbar select:first-of-type {
  margin-left: auto;
}
.media {
  display: grid;
  grid-template-columns: minmax(220px, 29%) minmax(0, 1fr);
  grid-template-rows: 100%;
  flex: 1;
  min-height: 220px;
  gap: 20px;
}
.browser {
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-right: 1px solid var(--border);
  padding-right: 14px;
}
.results,
.detail {
  overflow: auto;
  overflow-wrap: anywhere;
}
.results button {
  width: 100%;
  padding: 8px;
  border-radius: 8px;
  margin-bottom: 3px;
}
.search-row {
  display: flex;
  gap: 4px;
}
.search-row input {
  flex: 1;
}
.results.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(94px, 1fr));
  gap: 6px;
}
.results.grid button {
  flex-direction: column;
  min-width: 0;
}
.results.grid button span {
  max-width: 100%;
}
.results.grid small {
  display: none;
}
.results.grid img,
.results.grid svg {
  width: 100%;
  height: 88px;
}
.results.grid svg {
  padding: 25px;
}
.results button:hover {
  background: var(--surface);
}
.results button.selected {
  background: var(--primary-soft);
  box-shadow: inset 3px 0 var(--primary);
}
.results img,
.results svg {
  width: 46px;
  height: 46px;
  object-fit: cover;
  border-radius: 6px;
  flex: none;
}
.results svg {
  padding: 11px;
  background: var(--surface-2);
  color: var(--primary);
}
span {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
small,
.results p {
  display: block;
  color: var(--muted);
  margin-top: 3px;
  font-size: 12px;
}
input,
textarea,
select {
  padding: 8px;
  background: var(--surface);
  color: var(--fg);
  border: 1px solid var(--border);
  border-radius: 7px;
  min-width: 0;
}
textarea,
audio,
canvas {
  width: 100%;
}
.filename {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin: 4px 0 14px;
}
.filename small {
  flex: none;
}
.preview,
.empty {
  background: var(--surface);
  border-radius: 10px;
  overflow: hidden;
}
.preview:has(canvas) {
  padding: 0 12px 12px;
}
.preview .tools {
  justify-content: center;
  position: sticky;
  top: 0;
  background: var(--surface);
  padding: 6px;
}
.preview:has(canvas) {
  overflow: clip;
}
.picture {
  width: 100%;
  display: block;
  cursor: zoom-in;
  padding: 0;
}
.picture img {
  display: block;
  width: 100%;
  height: clamp(160px, 49vh, 580px);
  object-fit: contain;
}
.modal-expanded .picture img {
  height: calc(100vh - 300px);
  min-height: 180px;
}
.player,
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 12px;
  padding: 24px;
}
.player {
  min-height: clamp(160px, 38vh, 400px);
  color: var(--primary);
}
.player audio {
  max-width: 480px;
}
.detail > .btn {
  margin: 4px 6px 4px 0;
  max-width: 100%;
  white-space: normal;
}
@media (max-width: 720px) {
  .media {
    display: flex;
    flex-direction: column;
    flex: none;
    gap: 12px;
  }
  .browser {
    border: 0;
    padding: 0;
  }
  .results {
    max-height: 155px;
  }
  .toolbar select:first-of-type {
    margin-left: 0;
  }
  .detail {
    overflow: visible;
  }
}
</style>
