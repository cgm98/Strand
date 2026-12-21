<script setup lang="ts">
// El menú y la paleta abren directamente la operación elegida.
import { Archive, ArrowDownToLine, ChevronRight, Database, FileArchive, FileText, ImageOff, Trash2 } from "lucide-vue-next";
import { ref } from "vue";
import { open, save } from "@tauri-apps/plugin-dialog";
import Modal from "./Modal.vue";
import { api, errorMessage } from "../lib/api";
import { useConfirm } from "../composables/useConfirm";

defineProps<{ mode: "vault" | "import" | "storage" }>();
const titles = { vault: "Copia de seguridad", import: "Importar notas", storage: "Almacenamiento" };
const emit = defineEmits<{ (e: "markdown", files: File[]): void; (e: "close"): void; (e: "changed"): void }>();
const picker = ref<HTMLInputElement>();
const result = ref("");
const failure = ref("");
function importMarkdown() {
  const files = Array.from(picker.value?.files ?? []);
  if (!files.length) return;
  emit("markdown", files);
  emit("close");
}
const { confirm } = useConfirm();
const includeTrash = ref(false);
const busy = ref<"" | "export" | "import" | "legacy" | "prune">("");

const fail = (label: string, e: unknown) => {
  failure.value = label + ". " + errorMessage(e);
};

async function exportZip() {
  const date = new Date().toISOString().slice(0, 10);
  busy.value = "export";
  result.value = failure.value = "";
  try {
    const dest = await save({ defaultPath: `notas-${date}.zip`, filters: [{ name: "Zip", extensions: ["zip"] }] });
    if (!dest) return;
    const r = await api.exportVault(dest, includeTrash.value);
    result.value = `Exportadas ${r.notes} notas, ${r.folders} carpetas y ${r.attachments} imágenes`;
  } catch (e) {
    fail("No se pudo exportar", e);
  } finally {
    busy.value = "";
  }
}

async function importZip() {
  busy.value = "import";
  result.value = failure.value = "";
  try {
    const src = await open({ filters: [{ name: "Zip", extensions: ["zip"] }] });
    if (!src) return;
    const r = await api.importVault(src);
    result.value = `Importadas ${r.notesCreated} notas (${r.notesSkipped} ya existían) y ${r.attachmentsImported} imágenes`;
    if (r.attachmentsMissing) result.value += `. Faltan ${r.attachmentsMissing} imágenes referenciadas en el zip`;
    emit("changed");
  } catch (e) {
    fail("No se pudo importar", e);
  } finally {
    busy.value = "";
  }
}

async function importLegacy() {
  busy.value = "legacy";
  result.value = failure.value = "";
  try {
    const src = await open({ filters: [{ name: "Base de datos SQLite", extensions: ["db", "sqlite", "sqlite3"] }] });
    if (!src) return;
    const r = await api.importCogniVaultDb(src);
    result.value = `Migradas ${r.notesCreated} notas, ${r.foldersCreated} carpetas y ${r.versionsImported} versiones`;
    if (r.attachmentsMissing) result.value += `. No se encontraron ${r.attachmentsMissing} imágenes junto a la base`;
    emit("changed");
  } catch (e) {
    fail("No se pudo migrar", e);
  } finally {
    busy.value = "";
  }
}

async function pruneOrphans() {
  const ok = await confirm({
    title: "Eliminar imágenes sin usar",
    message: "Se borrarán para siempre las imágenes que ninguna nota ni versión guardada utilice. Esta acción no se puede deshacer.",
    confirmLabel: "Eliminar imágenes",
    destructive: true,
  });
  if (!ok) return;
  busy.value = "prune";
  result.value = failure.value = "";
  try {
    const r = await api.pruneOrphanAttachments();
    result.value = r.removed.length ? `Imágenes eliminadas: ${r.removed.length}` : "No hay imágenes sin usar.";
  } catch (e) {
    fail("No se pudo limpiar", e);
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <Modal :title="titles[mode]" @close="!busy && emit('close')">
    <section v-if="mode === 'vault'" class="vault-detail">
      <Archive :size="24" aria-hidden="true" />
      <div>
        <h3>Crear una copia en ZIP</h3>
        <p>Guarda tus notas en Markdown junto con sus imágenes. Podrás abrir el archivo en otro editor o recuperarlo desde «Importar notas».</p>
        <label class="check"><input v-model="includeTrash" type="checkbox" :disabled="!!busy" /> Incluir el contenido de la papelera</label>
      </div>
    </section>
    <template v-else-if="mode === 'import'">
      <input ref="picker" hidden type="file" accept=".md,.markdown,text/markdown" multiple @change="importMarkdown" />
      <ul class="sources" aria-label="Origen de las notas">
        <li>
          <button type="button" :disabled="!!busy" @click="importZip">
            <FileArchive aria-hidden="true" />
            <span><strong>Archivo ZIP</strong>Recupera una copia de Strand o importa un ZIP de Obsidian o cogni-vault. Se omiten las notas existentes.</span>
            <ChevronRight aria-hidden="true" />
          </button>
        </li>
        <li>
          <button type="button" :disabled="!!busy" @click="picker?.click()">
            <FileText aria-hidden="true" />
            <span><strong>Archivos Markdown</strong>Añade uno o varios archivos .md o .markdown a la raíz de Notas.</span>
            <ChevronRight aria-hidden="true" />
          </button>
        </li>
        <li>
          <button type="button" :disabled="!!busy" @click="importLegacy">
            <Database aria-hidden="true" />
            <span
              ><strong>Base de datos de cogni-vault</strong>Migra desde cogni_vault.db sin modificar el original. Los espacios y la taxonomía se convierten en
              carpetas.</span
            >
            <ChevronRight aria-hidden="true" />
          </button>
        </li>
      </ul>
    </template>
    <section v-else class="vault-detail">
      <ImageOff :size="24" aria-hidden="true" />
      <div>
        <h3>Imágenes sin usar</h3>
        <p>Libera espacio eliminando los adjuntos que ninguna nota ni versión guardada utiliza.</p>
        <p class="warning">Los archivos se borran definitivamente. Esta acción no se puede deshacer.</p>
      </div>
    </section>
    <p v-if="failure" class="warning" role="alert">{{ failure }}</p>
    <p v-else-if="busy || result" class="result" role="status">
      {{ busy ? { export: "Preparando copia…", import: "Importando notas…", legacy: "Migrando notas…", prune: "Eliminando imágenes…" }[busy] : result }}
    </p>
    <template v-if="mode !== 'import'" #footer>
      <button type="button" class="btn" :disabled="!!busy" @click="emit('close')">{{ result ? "Cerrar" : "Cancelar" }}</button>
      <button v-if="mode === 'vault'" type="button" class="btn primary" :disabled="!!busy" @click="exportZip">
        <ArrowDownToLine :size="16" aria-hidden="true" /> Guardar ZIP…
      </button>
      <button v-else type="button" class="btn danger" :disabled="!!busy" @click="pruneOrphans">
        <Trash2 :size="16" aria-hidden="true" /> Eliminar imágenes sin usar…
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.vault-detail,
.sources button {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}
.vault-detail {
  padding: 6px 2px;
}
.vault-detail > svg,
.sources svg:first-child {
  flex: none;
  color: var(--primary);
}
h3,
strong {
  display: block;
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 600;
  color: var(--fg);
}
p,
.sources button {
  font-size: 13px;
  color: var(--muted);
  line-height: 1.55;
  margin: 0;
  overflow-wrap: anywhere;
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
  font-size: 13px;
}
.check input {
  margin: 0;
  accent-color: var(--primary);
}
.sources {
  list-style: none;
  margin: 0;
  padding: 0;
}
.sources li + li {
  border-top: 1px solid var(--border);
}
.sources button {
  width: 100%;
  text-align: left;
  padding: 14px 10px;
  border-radius: var(--radius);
}
.sources svg {
  width: 20px;
  height: 20px;
}
.sources svg:last-child {
  margin-left: auto;
  align-self: center;
  flex: none;
  width: 16px;
}
.sources button:hover:not(:disabled) {
  background: var(--surface);
}
.warning,
.result {
  margin-top: 12px;
}
.warning {
  color: var(--danger);
}
.result {
  color: var(--fg);
}
</style>
