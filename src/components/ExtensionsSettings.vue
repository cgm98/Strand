<script setup lang="ts">
import { ref } from "vue";
import { extensions, saveExtensions, parseExtension, type Extension } from "../lib/extensions";
import { errorMessage } from "../lib/api";
const error = ref("");
function save(items: Extension[]) {
  try {
    saveExtensions(items);
    error.value = "";
  } catch (e) {
    error.value = errorMessage(e);
  }
}
async function add(event: Event) {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 128000) throw Error("Archivo demasiado grande.");
    const item = parseExtension(await file.text());
    if (extensions.value.some((x) => x.name === item.name)) throw Error("Ya existe ese comando.");
    save([...extensions.value, item]);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    target.value = "";
  }
}
</script>
<template>
  <h3>Comandos de la paleta</h3>
  <p>Importa un archivo JSON y revisa su contenido antes de activarlo. Ejecuta los comandos con Ctrl + P.</p>
  <input type="file" accept=".json" aria-label="Importar extensión" @change="add" />
  <p v-if="error" role="alert">{{ error }}</p>
  <details v-for="x in extensions" :key="x.name">
    <summary>{{ x.name }} · {{ x.enabled ? "Activa" : "Inactiva" }}</summary>
    <p>{{ x.action === "create" ? "Crea una nota" : "Añade al final de la nota abierta" }}</p>
    <pre>{{ x.text }}</pre>
    <button class="btn" @click="save(extensions.map((y) => (y === x ? { ...y, enabled: !y.enabled } : y)))">{{ x.enabled ? "Desactivar" : "Activar" }}</button>
    <button class="btn" @click="save(extensions.filter((y) => y !== x))">Quitar</button>
  </details>
  <details>
    <summary>Ejemplo de archivo JSON</summary>
    <pre v-pre>{"name":"Registrar avance","action":"append","text":"## Avance {{ fecha }}\n- [ ] "}</pre>
  </details>
</template>
<style scoped>
details {
  padding: 12px 0;
  border-bottom: 1px solid var(--border);
}
summary {
  cursor: pointer;
}
pre {
  white-space: pre-wrap;
  background: var(--surface);
  padding: 10px;
}
input {
  max-width: 100%;
}
</style>
