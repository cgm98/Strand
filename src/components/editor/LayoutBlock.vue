<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from "vue";
import { Columns2, Images, Plus, Pencil, Check, Trash2, ArrowLeft, ArrowRight } from "lucide-vue-next";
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
const zoom = ref<{ src: string; alt: string }>();
const gallery = props.kind === "gallery";
const cells = computed(() =>
  rows.value.map((text) => {
    const image = gallery ? parseImage(text) : null;
    return { image, html: gallery ? "" : sanitizeHtml(renderMarkdown(text)), src: image && imageUrl(image.src), caption: image?.title || image?.alt || text };
  }),
);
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
  <section class="layout-card">
    <header>
      <component :is="gallery ? Images : Columns2" :size="16" />
      <strong>{{ gallery ? "Galería" : "Columnas" }}</strong>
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
        <button v-if="gallery && cell.src" type="button" class="photo" @click="zoom = { src: cell.src, alt: cell.caption }">
          <img :src="cell.src" :alt="cell.caption" />{{ cell.caption }}
        </button>
        <span v-else-if="gallery">{{ cell.caption }}</span>
        <div v-else-if="!editing" class="markdown-reading" v-html="cell.html"></div>
      </div>
    </div>
    <ImageLightbox v-if="zoom" v-bind="zoom" @close="zoom = undefined" />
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
.photo {
  display: block;
  width: 100%;
  cursor: zoom-in;
  color: var(--muted);
  font-size: 12px;
}
.photo img {
  display: block;
  width: 100%;
  aspect-ratio: 4/3;
  object-fit: cover;
  border-radius: 8px;
  margin-bottom: 6px;
}
@media (prefers-reduced-motion: no-preference) {
  .photo img {
    transition: transform 0.2s;
  }
  .photo:hover img {
    transform: translateY(-3px);
  }
}
</style>
