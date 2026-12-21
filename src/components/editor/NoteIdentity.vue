<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from "vue";
import { ImagePlus, Plus, X, Settings2 } from "lucide-vue-next";
import { frontmatter, updateProperties } from "../../lib/frontmatter";
import { imageUrl, pickImageFiles, uploadImages } from "../../lib/images";
import { useToast } from "../../composables/useToast";
import type { Card } from "../../lib/library";
const props = defineProps<{ source: string; cards?: Card[]; id?: string }>();
const emit = defineEmits<{ open: [id: string]; change: [old: string, insert: string] }>();
const data = computed(() => frontmatter(props.source));
const field = (name: string) => data.value?.fields.find((f) => f.name === name)?.text ?? "";
const cover = computed(() => imageUrl(field("cover")));
const relations = computed(() => {
  const result: { key: string; title: string; id: string }[] = [];
  for (const card of props.cards ?? []) {
    if (card.id === props.id) continue;
    for (const [k, v] of Object.entries(card.fields))
      if (k.startsWith("rel.") && v === props.id) result.push({ key: "← " + k.slice(4), title: card.title, id: card.id });
    for (const f of data.value?.fields ?? [])
      if (f.name.startsWith("rel.") && f.text === card.id) result.push({ key: f.name.slice(4) + " →", title: card.title, id: card.id });
  }
  return result;
});
const open = ref(false);
const rows = ref<{ key: string; value: string; original: string }[]>([]);
const icon = ref(""),
  picture = ref("");
const toast = useToast();
let baseline = "";
let alive = true;
onBeforeUnmount(() => (alive = false));
function edit() {
  baseline = data.value?.raw ?? "";
  icon.value = field("icon");
  picture.value = field("cover");
  rows.value = (data.value?.fields ?? [])
    .filter((f) => f.editable && !["icon", "cover"].includes(f.name))
    .map((f) => ({ key: f.name, value: f.text, original: f.name }));
  open.value = true;
}
async function pick() {
  const files = await pickImageFiles(false);
  if (!alive || !open.value || !files.length) return;
  const [image] = await uploadImages(files, toast.error);
  if (alive && open.value && image) picture.value = image.src;
}
function save() {
  try {
    if (baseline !== (data.value?.raw ?? "")) throw Error("La cabecera cambió. Cierra y vuelve a abrir las propiedades.");
    const values = new Map<string, string | null>();
    for (const key of ["icon", "cover"]) {
      const value = (key === "icon" ? icon.value : picture.value).trim();
      if (value !== field(key)) values.set(key, value || null);
    }
    for (const f of data.value?.fields ?? []) {
      if (f.editable && !["icon", "cover"].includes(f.name) && !rows.value.some((r) => r.original === f.name)) values.set(f.name, null);
    }
    const keys = new Set(["icon", "cover"]);
    for (const row of rows.value) {
      const name = row.original || row.key.trim();
      if (keys.has(name)) throw Error("Hay una propiedad repetida.");
      keys.add(name);
      if (!row.original || field(name) !== row.value) values.set(name, row.value);
    }
    if (values.size) {
      const { old, insert } = updateProperties(props.source, values);
      emit("change", old, insert);
    }
    open.value = false;
  } catch (e) {
    toast.error((e as Error).message);
  }
}
</script>
<template>
  <section class="identity">
    <img v-if="cover" class="cover" :src="cover" alt="Portada de la nota" />
    <div class="summary">
      <span v-if="field('icon')" class="icon">{{ field("icon") }}</span>
      <button type="button" :aria-expanded="open" @click="open ? (open = false) : edit()"><Settings2 :size="14" />Portada y propiedades</button>
    </div>
    <div v-if="relations.length" class="summary">
      <button v-for="r in relations" :key="r.key + r.id" type="button" @click="emit('open', r.id)">{{ r.key }} {{ r.title }}</button>
    </div>
    <form v-if="open" @submit.prevent="save" @keydown.esc.stop="open = false">
      <label>Icono <input v-model="icon" placeholder="📚" maxlength="32" /></label>
      <label
        >Portada <input v-model="picture" placeholder="attachments/… o https://…" /><button type="button" title="Elegir imagen" @click="pick">
          <ImagePlus :size="16" /></button
      ></label>
      <div v-for="(row, i) in rows" :key="i" class="pair">
        <input v-model="row.key" required :readonly="!!row.original" aria-label="Nombre de propiedad" placeholder="Propiedad" />
        <select v-if="row.key.startsWith('rel.')" v-model="row.value" class="field" aria-label="Nota relacionada">
          <option v-for="card in cards" :key="card.id" :value="card.id">{{ card.title }}</option>
        </select>
        <input v-else v-model="row.value" aria-label="Valor" placeholder="Valor" />
        <button type="button" title="Quitar propiedad" @click="rows.splice(i, 1)"><X :size="15" /></button>
      </div>
      <small v-if="data?.fields.some((f) => !f.editable)">Los valores complejos se conservan. Puedes editarlos en modo Markdown.</small>
      <footer>
        <button type="button" @click="rows.push({ key: 'rel.relacionada', original: '', value: '' })">Relación</button>
        <button type="button" @click="rows.push({ key: '', original: '', value: '' })"><Plus :size="14" />Propiedad</button>
        <button type="button" @click="open = false">Cancelar</button><button class="btn primary" type="submit">Aplicar</button>
      </footer>
    </form>
  </section>
</template>
<style scoped>
.identity {
  margin-block: 10px;
  font: 13px/1.5 var(--font-sans);
}
.cover {
  display: block;
  width: 100%;
  height: clamp(100px, 20vh, 240px);
  object-fit: cover;
  border-radius: 12px;
}
.summary,
footer,
button,
label,
.pair {
  display: flex;
  align-items: center;
  gap: 8px;
}
.summary {
  margin-top: 6px;
  flex-wrap: wrap;
}
.icon {
  font-size: 2.6em;
  overflow-wrap: anywhere;
}
button {
  color: var(--muted);
  padding: 5px 8px;
  border-radius: 6px;
}
button:hover {
  background: var(--surface-2);
  color: var(--fg);
}
form {
  display: grid;
  gap: 10px;
  padding: 14px;
  background: var(--surface);
  border-radius: 10px;
}
input {
  min-width: 0;
  flex: 1;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 5px;
  padding: 6px;
  color: var(--fg);
}
.pair input:first-child {
  flex: 0.55;
}
footer {
  flex-wrap: wrap;
}
footer button:first-child {
  margin-right: auto;
}
@media (prefers-reduced-motion: no-preference) {
  form {
    animation: open-panel 0.16s ease-out;
  }
}
@keyframes open-panel {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
</style>
