<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from "vue";
import { Columns2, Images, Maximize2, Plus, Pencil, Check, Trash2, ArrowLeft, ArrowRight } from "lucide-vue-next";
import { layoutParts, layoutSource, type LayoutKind } from "../../lib/layouts";
import { renderMarkdown } from "../../lib/markdown";
import { sanitizeHtml } from "../../lib/sanitize";
import { imageUrl, parseImage, pickImageFiles, serializeImage, uploadImages } from "../../lib/images";
import ImageLightbox from "../ImageLightbox.vue";
import { useToast } from "../../composables/useToast";
const props = defineProps<{ kind: LayoutKind; content: string }>();
const emit = defineEmits<{ update: [source: string]; remove: [] }>();
const rows = ref(layoutParts(props.kind, props.content));
const editing = ref(false);
const zoom = ref<number>();
const gallery = props.kind === "gallery";
const cells = computed(() =>
  rows.value.map((text) => {
    const image = gallery ? parseImage(text) : null;
    return { image, html: gallery ? "" : sanitizeHtml(renderMarkdown(text)), src: image && imageUrl(image.src), caption: image?.title || image?.alt || text };
  }),
);
const photos = computed(() => cells.value.flatMap((c, i) => (c.src ? [{ src: c.src, alt: c.caption, i }] : [])));
const photo = computed(() => photos.value.find((p) => p.i === zoom.value));
function step(delta: number) {
  const items = photos.value;
  const index = items.findIndex((p) => p.i === zoom.value);
  zoom.value = items[(items.length + index + delta) % items.length].i;
}
let alive = true;
onBeforeUnmount(() => (alive = false));
const toast = useToast();
function save() {
  if (!rows.value.length) return;
  if (!gallery && rows.value.some((text) => /^\s*:::next\s*$/m.test(text))) return toast.error("La línea :::next está reservada para separar columnas.");
  emit("update", layoutSource(props.kind, rows.value));
  editing.value = false;
}
async function append() {
  if (!gallery) {
    rows.value.push("");
    editing.value = true;
    return;
  }
  const files = await pickImageFiles(true);
  if (!alive || !files.length) return;
  const images = await uploadImages(files, toast.error);
  if (!alive || !images.length) return;
  rows.value.push(...images.map(serializeImage));
  if (!editing.value) save();
}
function caption(index: number, value: string) {
  const image = parseImage(rows.value[index]);
  if (image) rows.value[index] = serializeImage({ ...image, title: value });
}
function move(i: number, j: number) {
  const item = rows.value.splice(i, 1)[0];
  rows.value.splice(j, 0, item);
}
</script>
<template>
  <section class="layout-card" :class="{ album: gallery }">
    <header>
      <component :is="gallery ? Images : Columns2" :size="16" />
      <strong
        >{{ gallery ? "Galería" : "Columnas" }} <span v-if="gallery">{{ cells.length }}</span></strong
      >
      <button type="button" @click="append"><Plus :size="14" />{{ gallery ? "Fotos" : "Columna" }}</button>
      <button
        v-if="editing"
        type="button"
        @click="
          rows = layoutParts(kind, content);
          editing = false;
        "
      >
        Cancelar
      </button>
      <button type="button" @click="editing ? save() : (editing = true)">
        <component :is="editing ? Check : Pencil" :size="14" />{{ editing ? "Aplicar" : "Editar" }}
      </button>
      <button v-if="!editing" type="button" title="Eliminar bloque" @click="emit('remove')"><Trash2 :size="14" /></button>
    </header>
    <div :class="gallery ? 'strand-gallery' : 'strand-columns'">
      <div v-for="(cell, i) in cells" :key="i">
        <template v-if="editing">
          <div class="actions">
            <button type="button" :disabled="!i" title="Mover a la izquierda" @click="move(i, i - 1)"><ArrowLeft :size="14" /></button>
            <button type="button" :disabled="i === rows.length - 1" title="Mover a la derecha" @click="move(i, i + 1)"><ArrowRight :size="14" /></button>
            <button type="button" title="Quitar" :disabled="rows.length <= (gallery ? 1 : 2)" @click="rows.splice(i, 1)"><Trash2 :size="14" /></button>
          </div>
          <textarea v-if="!gallery" v-model="rows[i]" :aria-label="'Columna ' + (i + 1)" rows="6" />
          <input
            v-else-if="cell.image"
            :value="cell.image.title"
            :placeholder="cell.image.alt || 'Pie de imagen'"
            :aria-label="'Pie de imagen ' + (i + 1)"
            @change="caption(i, ($event.target as HTMLInputElement).value)"
          />
          <input v-else v-model="rows[i]" :aria-label="'Imagen ' + (i + 1)" />
        </template>
        <button v-if="gallery && cell.src" type="button" class="photo" @click="zoom = i">
          <img :src="cell.src" :alt="cell.caption" loading="lazy" />
          <span class="caption">{{ cell.caption }}</span><Maximize2 :size="16" aria-hidden="true" />
        </button>
        <span v-else-if="gallery">{{ cell.caption }}</span>
        <div v-else-if="!editing" class="markdown-reading" v-html="cell.html"></div>
      </div>
    </div>
    <ImageLightbox v-if="photo" :src="photo.src" :alt="photo.alt" :sequence="photos.length > 1" @step="step" @close="zoom = undefined" />
  </section>
</template>
<style scoped>
.layout-card {
  white-space: normal;
  margin: 14px 0;
  overflow-wrap: anywhere;
  font: 14px/1.5 var(--font-sans);
}
header,
.actions,
button {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
header {
  color: var(--muted);
  font-size: 12px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 6px;
}
strong {
  margin-right: auto;
}
button {
  padding: 5px;
  border-radius: 5px;
}
button:hover {
  background: var(--surface);
  color: var(--primary);
}
input,
textarea {
  width: 100%;
  border-radius: 6px;
  padding: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--fg);
  resize: vertical;
}

.album header {
  border: 0;
  padding: 0;
  margin-bottom: 10px;
  gap: 8px;
}
.album strong {
  color: var(--fg);
  font-size: 14px;
}
.album strong span {
  color: var(--muted);
  font-weight: 400;
  margin-left: 4px;
}
.album .actions {
  justify-content: center;
}
.album input {
  margin-bottom: 6px;
}
.photo {
  position: relative;
  display: block;
  width: 100%;
  cursor: zoom-in;
  overflow: hidden;
  padding: 0;
  border-radius: 10px;
  background: var(--surface);
}
.photo img {
  display: block;
  width: 100%;
  aspect-ratio: 4/3;
  max-height: 48vh;
  object-fit: cover;
}

.caption {
  position: absolute;
  inset: auto 0 0;
  padding: 32px 12px 10px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.76));
  color: white;
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.photo svg {
  position: absolute;
  right: 8px;
  top: 8px;
  background: rgb(0 0 0 / 0.6);
  color: white;
  padding: 5px;
  box-sizing: content-box;
  border-radius: 6px;
  opacity: 0;
}
.photo:is(:hover, :focus-visible) svg {
  opacity: 1;
}
@media (prefers-reduced-motion: no-preference) {
  .photo img {
    transition: transform 0.2s;
  }
  .photo:hover img {
    transform: scale(1.035);
  }
}
</style>
