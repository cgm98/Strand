<script setup lang="ts">
// El menú y la paleta abren directamente la operación elegida.
import { Archive, ArrowDownToLine, ChevronRight, Database, FileArchive, FileText, ImageOff, Trash2 } from "lucide-vue-next";
import { computed, onMounted, ref, watch } from "vue";
import { open, save } from "@tauri-apps/plugin-dialog";
import Modal from "./Modal.vue";
import { api, errorMessage, type BackupScope, type Folder } from "../lib/api";
import { useConfirm } from "../composables/useConfirm";

import { activeSpace, type Space } from "../lib/spaces";
import { folderPath } from "../lib/noteTree";

const props = defineProps<{ flush: () => Promise<boolean>; mode: "vault" | "import" | "storage" }>();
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

const scope = ref<BackupScope["kind"]>("workspace");
const spaceId = ref(activeSpace.id);
const folderId = ref("");
const spaces = ref<Space[]>([]);
const folders = ref<Folder[]>([]);
const loading = ref(true);
const loadingFolders = ref(false);
const space = computed(() => spaces.value.find((s) => s.id === spaceId.value));
const choices = computed(() =>
  folders.value
    .map((f) => ({ id: f.id, path: folderPath(folders.value, f.id).join(" / ") }))
    .sort((a, b) => a.path.localeCompare(b.path, "es", { numeric: true })),
);
const selected = computed<BackupScope | null>(() => {
  if (loading.value || !spaces.value.length) return null;
  if (scope.value === "all") return { kind: "all" };
  if (!space.value) return null;
  if (scope.value === "workspace") return { kind: "workspace", spaceId: spaceId.value };
  if (loadingFolders.value || !folders.value.some((f) => f.id === folderId.value)) return null;
  return { kind: "folder", spaceId: spaceId.value, folderId: folderId.value };
});
onMounted(async () => {
  if (props.mode !== "vault") return;
  try {
    const [current, list] = await api.spaces();
    spaceId.value = current;
    spaces.value = list;
  } catch (e) {
    fail("No se pudieron consultar los espacios", e);
  } finally {
    loading.value = false;
  }
});
watch([scope, spaceId], async ([kind, id], _, onCleanup) => {
  let current = true;
  onCleanup(() => (current = false));
  folderId.value = "";
  folders.value = [];
  result.value = failure.value = "";
  loadingFolders.value = kind === "folder";
  if (kind !== "folder") return;
  try {
    const list = await api.backupFolders(id);
    if (current) folders.value = list;
  } catch (e) {
    if (current) fail("No se pudieron leer las carpetas", e);
  } finally {
    if (current) loadingFolders.value = false;
  }
});
watch([folderId, includeTrash], () => {
  result.value = "";
});
async function exportZip() {
  const target = selected.value;
  if (!target || busy.value) return;
  const label =
    target.kind === "all" ? "todos-los-espacios" : target.kind === "folder" ? folders.value.find((f) => f.id === target.folderId)?.name : space.value?.name;
  const file = (label ?? "notas").replace(/[\\/:*?"<>|]/g, "-").slice(0, 70);
  const date = new Date().toISOString().slice(0, 10);
  busy.value = "export";
  result.value = failure.value = "";
  try {
    const dest = await save({ defaultPath: `strand-${file}-${date}.zip`, filters: [{ name: "Zip", extensions: ["zip"] }] });
    if (!dest) return;
    if ((target.kind === "all" || target.spaceId === activeSpace.id) && !(await props.flush()))
      throw Error("Hay cambios pendientes. Guarda las notas antes de crear la copia.");
    const r = await api.exportVault(dest, includeTrash.value, target);
    result.value = `Copia guardada en ${r.path} · ${r.notes} notas, ${r.folders} carpetas y ${r.attachments} adjuntos.`;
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
    <section v-if="mode === 'vault'" class="backup">
      <h3><Archive :size="18" aria-hidden="true" /> ¿Qué quieres guardar?</h3>
      <p v-if="loading" role="status">Consultando espacios…</p>
      <fieldset :disabled="!!busy || loading || !spaces.length">
        <legend class="sr-only">Alcance de la copia</legend>
        <div class="scope">
          <label><input v-model="scope" type="radio" value="folder" name="backup-scope" />Una carpeta</label>
          <label><input v-model="scope" type="radio" value="workspace" name="backup-scope" />Un espacio</label>
          <label><input v-model="scope" type="radio" value="all" name="backup-scope" />Todos los espacios</label>
        </div>
        <label v-if="scope !== 'all'" class="picker"
          >Espacio de trabajo
          <select v-model="spaceId" class="field">
            <option v-for="s in spaces" :key="s.id" :value="s.id">{{ s.name }}{{ s.id === activeSpace.id ? " (activo)" : "" }}</option>
          </select>
        </label>
        <label v-if="scope === 'folder'" class="picker"
          >Carpeta
          <select v-model="folderId" :disabled="loadingFolders || !choices.length" class="field">
            <option value="" disabled>{{ loadingFolders ? "Cargando carpetas…" : choices.length ? "Elige una carpeta" : "Sin carpetas disponibles" }}</option>
            <option v-for="f in choices" :key="f.id" :value="f.id">{{ f.path }}</option>
          </select>
        </label>
        <p v-if="scope === 'all'">
          Se guardará un ZIP con una copia independiente de cada espacio ({{ spaces.length }}). Para recuperar uno, extrae su ZIP e impórtalo en el espacio de
          destino.
        </p>
        <p v-else-if="scope === 'folder'">Incluye esta carpeta, sus subcarpetas, las notas y sus adjuntos.</p>
        <p v-else>Incluye todas las carpetas, notas y adjuntos referenciados del espacio elegido.</p>
        <label class="check"
          ><input v-model="includeTrash" type="checkbox" />
          {{ scope === "folder" ? "Incluir notas eliminadas de esta carpeta y sus subcarpetas" : "Incluir el contenido de la papelera" }}</label
        >
      </fieldset>
      <p class="hint">El ZIP no añade cifrado. Las versiones anteriores y las preferencias se quedan en Strand.</p>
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
      <button v-if="mode === 'vault'" type="button" class="btn primary" :disabled="!!busy || !selected" @click="exportZip">
        <ArrowDownToLine :size="16" aria-hidden="true" /> Guardar ZIP…
      </button>
      <button v-else type="button" class="btn danger" :disabled="!!busy" @click="pruneOrphans">
        <Trash2 :size="16" aria-hidden="true" /> Eliminar imágenes sin usar…
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.backup h3,
.scope,
.scope label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.backup h3 svg {
  color: var(--primary);
}
.backup fieldset {
  border: 0;
  min-width: 0;
  margin: 14px 0 0;
  padding: 0;
}
.scope {
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.scope label {
  padding: 9px 10px;
  font-size: 13px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
}
.scope label:has(:checked) {
  border-color: var(--primary);
  background: var(--primary-soft);
}
.scope input {
  margin: 0;
  accent-color: var(--primary);
}
.picker {
  display: grid;
  gap: 5px;
  font-size: 13px;
  margin-bottom: 12px;
}
.picker select {
  width: 100%;
  min-width: 0;
}
.hint {
  border-top: 1px solid var(--border);
  padding-top: 12px;
  margin-top: 16px;
  font-size: 12px;
}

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
