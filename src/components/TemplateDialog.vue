<script setup lang="ts">
import { ref, computed } from "vue";
import { stringify } from "yaml";
import Modal from "./Modal.vue";
import { library, dateKey, type Template } from "../lib/library";
import { useNotesStore } from "../stores/notes";
const emit = defineEmits<{ close: []; create: [title: string, body: string] }>();
const store = useNotesStore();
const index = ref(0),
  title = ref(""),
  editing = ref(false),
  error = ref("");
const draft = ref<Template>({ name: "", icon: "", fields: [], body: "" });
const template = computed(() => library.templates[index.value]);
const values = ref<Record<string, string | string[]>>({});
function choices(options: string) {
  return [
    ...new Set(
      options
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
}
function toggle(name: string, option: string) {
  const current = values.value[name];
  const list = Array.isArray(current) ? current : [];
  values.value[name] = list.includes(option) ? list.filter((v) => v !== option) : [...list, option];
}
function edit(add: boolean) {
  draft.value = add ? { name: "", icon: "", fields: [], body: "" } : JSON.parse(JSON.stringify(template.value));
  editing.value = true;
  error.value = "";
}
function save() {
  const t = draft.value;
  const names = t.fields.map((f) => f.name.trim());
  if (
    !t.name.trim() ||
    names.some((n) => !n || ["icon", "tipo", "__proto__", "constructor", "prototype"].includes(n)) ||
    new Set(names).size !== names.length
  ) {
    error.value = "Usa nombres únicos y completos.";
    return;
  }
  t.fields.forEach((f, i) => (f.name = names[i]));
  const found = library.templates.findIndex((item) => item.name === t.name);
  if (found < 0) library.templates.push(t);
  else library.templates[found] = t;
  index.value = library.templates.indexOf(t);
  values.value = {};
  editing.value = false;
  error.value = "";
}
function create() {
  const t = template.value;
  const data: Record<string, unknown> = { tipo: t.name, icon: t.icon };
  for (const field of t.fields) {
    const value = values.value[field.name];
    if (field.type === "Casilla") {
      data[field.name] = !!value;
      continue;
    }
    if (!value || (Array.isArray(value) && !value.length)) continue;
    if (field.type === "Relación") data["rel." + field.name] = value;
    else data[field.name] = field.type === "Número" ? Number(value) : value;
  }
  emit(
    "create",
    title.value.trim() || t.name + " · " + dateKey(new Date()),
    "---\n" + stringify(data) + "---\n" + t.body.replace(/\{\{fecha\}\}/g, dateKey(new Date())),
  );
}
</script>
<template>
  <Modal title="Tipos y plantillas" @close="emit('close')">
    <form v-if="editing" @submit.prevent="save">
      <div class="row"><input v-model.trim="draft.name" required placeholder="Nombre del tipo" /><input v-model="draft.icon" placeholder="Icono" /></div>
      <div v-for="(field, i) in draft.fields" :key="i" class="row">
        <input v-model="field.name" placeholder="Propiedad" required />
        <select v-model="field.type">
          <option v-for="kind in ['Texto', 'Número', 'Fecha', 'Casilla', 'URL', 'Selección', 'Múltiple', 'Relación']" :key="kind">{{ kind }}</option>
        </select>
        <input v-if="['Selección', 'Múltiple'].includes(field.type)" v-model="field.options" placeholder="Opciones con coma" required />
        <button type="button" class="btn" @click="draft.fields.splice(i, 1)">Quitar</button>
      </div>
      <button type="button" class="btn" @click="draft.fields.push({ name: '', options: '', type: 'Texto' })">Añadir propiedad</button>
      <label>Contenido Markdown<textarea v-model="draft.body" rows="7" placeholder="Usa {{fecha}} para insertar el día actual" /></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="row"><button class="btn" type="button" @click="editing = false">Cancelar</button><button class="btn primary">Guardar plantilla</button></div>
    </form>
    <form v-else @submit.prevent="create">
      <div class="row">
        <select v-model="index" aria-label="Plantilla" @change="values = {}">
          <option v-for="(t, i) in library.templates" :key="i" :value="i">{{ t.icon }} {{ t.name }}</option>
        </select>
        <button class="btn" type="button" @click="edit(false)">Editar</button>
        <button class="btn" type="button" @click="edit(true)">Crear tipo</button>
      </div>
      <label>Título<input v-model="title" :placeholder="template.name" /></label>
      <template v-for="field in template.fields" :key="field.name">
        <fieldset v-if="field.type === 'Múltiple'">
          <legend>{{ field.name }}</legend>
          <button
            v-for="option in choices(field.options)"
            :key="option"
            type="button"
            :aria-pressed="values[field.name]?.includes(option) ?? false"
            @click="toggle(field.name, option)"
          >
            {{ option }}
          </button>
        </fieldset>
        <label v-else
          >{{ field.name }}
          <select v-if="field.type === 'Relación'" v-model="values[field.name]">
            <option value="">Sin relación</option>
            <option v-for="n in store.files" :key="n.id" :value="n.id">{{ n.name }}</option>
          </select>
          <select v-else-if="field.type === 'Selección'" v-model="values[field.name]">
            <option value="">Sin seleccionar</option>
            <option v-for="v in choices(field.options)" :key="v">{{ v }}</option>
          </select>
          <input
            v-else
            v-model="values[field.name]"
            :type="
              field.type === 'Fecha'
                ? 'date'
                : field.type === 'Número'
                  ? 'number'
                  : field.type === 'URL'
                    ? 'url'
                    : field.type === 'Casilla'
                      ? 'checkbox'
                      : 'text'
            "
          /> </label
      ></template>
      <button class="btn primary">Crear nota</button>
    </form></Modal
  >
</template>
<style scoped>
form,
label {
  display: grid;
  gap: 10px;
}
input,
select,
textarea {
  padding: 9px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--fg);
  min-width: 0;
}
.row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.row input,
.row select {
  flex: 1 1 120px;
}
input[type="checkbox"] {
  justify-self: start;
}
textarea {
  font-family: var(--font-mono);
}

fieldset {
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0;
}
fieldset button {
  font-size: 13px;
  border-radius: 18px;
  padding: 5px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  margin: 6px 5px 0 0;
}
fieldset button:hover {
  background: var(--surface-2);
}
fieldset button[aria-pressed="true"] {
  color: var(--primary);
  border-color: var(--primary);
  background: var(--primary-soft);
}
fieldset button[aria-pressed="true"]::before {
  content: "✓ ";
  font-weight: 600;
}
</style>
