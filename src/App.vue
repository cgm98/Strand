<script setup lang="ts">
// Shell de la app. Portado de cogni-vault (views/NotesView/Index.vue) sin
// cerebros, facetas ni inspector epistémico. Coordina pestañas y el copiloto
// de estudio, además de
// autoguardado con control de versión, atajos y diálogos.
import { listen } from "@tauri-apps/api/event";
import TasksDialog from "./components/TasksDialog.vue";
import LiveEditor from "./components/editor/LiveEditor.vue";
import { tasksFrom, toggleTask, updateTask, type Task } from "./lib/tasks";
import { folderOptions } from "./lib/noteTree";
import { folders, lastChange, queryConfig, workspace } from "./lib/queries";
import { changeStatusField } from "./lib/frontmatter";
import type { Filter } from "./lib/library";
import { visualCards, visualSource } from "./lib/visual";
import MoveSpaceDialog from "./components/MoveSpaceDialog.vue";
import SpacesDialog from "./components/SpacesDialog.vue";
import CanvasDialog from "./components/CanvasDialog.vue";
import { activeSpace, type Space } from "./lib/spaces";
import { extensions, readExtensions } from "./lib/extensions";
import { ListChecks, Columns2, X, Network, Focus, Layers, Library, FolderOpen, LockKeyhole, GitBranch, NotebookPen, Files } from "lucide-vue-next";
import LibraryPanel from "./components/LibraryPanel.vue";
import PanelDivider from "./components/PanelDivider.vue";
import TemplateDialog from "./components/TemplateDialog.vue";
import MediaLibrary from "./components/MediaLibrary.vue";
import ProtectedNote from "./components/ProtectedNote.vue";
import GitHistory from "./components/GitHistory.vue";
import { library, reloadLibrary, dateKey, describe, isProtected, type Entry } from "./lib/library";
import { watch, shallowRef, computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Archive,
  CalendarDays,
  Ellipsis,
  Clipboard,
  Copy,
  FilePlus,
  HardDrive,
  Import,
  Palette,
  PanelLeft,
  Scissors,
  Search,
  Settings,
  Sparkles,
  SquareDashed,
  Command,
  Tags,
  Trash2,
} from "lucide-vue-next";
import Sidebar from "./components/Sidebar.vue";
import MarkdownEditor from "./components/editor/MarkdownEditor.vue";
import CommandPalette, { type PaletteAction } from "./components/CommandPalette.vue";
import SearchPanel from "./components/SearchPanel.vue";
import TrashDialog from "./components/TrashDialog.vue";
import VaultDialog from "./components/VaultDialog.vue";
import AppearanceDialog from "./components/AppearanceDialog.vue";
import TagsDialog from "./components/TagsDialog.vue";
import PreferencesDialog from "./components/PreferencesDialog.vue";
import AiCopilot from "./components/AiCopilot.vue";
import Modal from "./components/Modal.vue";
import ContextMenu from "./components/ContextMenu.vue";
import { api, ApiError, errorMessage, type Note } from "./lib/api";
import { parseFrontmatter } from "./lib/frontmatter";
import { useNotesStore } from "./stores/notes";
import { useSaveCoordinator } from "./composables/useSaveCoordinator";
import { useToast } from "./composables/useToast";
import { useConfirm } from "./composables/useConfirm";
import { useContextMenu, type MenuEntry } from "./composables/useContextMenu";
import { useAppearance } from "./composables/useAppearance";
import { usePreferences } from "./composables/usePreferences";
import type { TabItem } from "./types";

const store = useNotesStore();
const toast = useToast();
const { pending: confirmRequest, confirm, answer } = useConfirm();
const contextMenu = useContextMenu();
const preferences = usePreferences();
const message = errorMessage;

const tabs = ref<TabItem[]>([]);
const activeTabId = ref<string | null>(null);
const activeFileId = ref<string | null>(null);
const showSidebar = ref(window.matchMedia("(min-width: 760px)").matches);
const creatingNote = ref(false);
const showAiCopilot = ref(false);
const dialog = ref<
  | ""
  | "tasks"
  | "canvas"
  | "moveSpace"
  | "spaces"
  | "templates"
  | "media"
  | "git"
  | "lock"
  | "palette"
  | "search"
  | "trash"
  | "vault"
  | "import"
  | "storage"
  | "appearance"
  | "tags"
  | "preferences"
>("");
const sidebar = ref<InstanceType<typeof Sidebar>>();

const focused = ref(false);
const compactWindow = window.matchMedia("(max-width: 949px)");
const compact = ref(compactWindow.matches);
function syncWidth() {
  compact.value = compactWindow.matches;
}
const expandedLibrary = ref(false);
const wide = computed(() => library.panel && !focused.value && (compact.value || expandedLibrary.value));
const mediaName = ref("");
const entries = shallowRef(new Map<string, Entry>());
let requestIndex = 0;
async function refreshIndex() {
  const ticket = ++requestIndex;
  try {
    const rows = await api.libraryEntries();
    if (ticket === requestIndex) entries.value = new Map(rows.map((r) => [r.id, r]));
  } catch (e) {
    toast.error(message(e));
  }
}
let timer: ReturnType<typeof setTimeout>;
watch(
  () => store.summaries.map((n) => [n.id, n.updatedAt, store.noteTags[n.id]?.map((t) => t.id)]),
  () => {
    clearTimeout(timer);
    timer = setTimeout(refreshIndex, 350);
  },
);
let previousEdit: { id: string; version: number; body: string } | null = null;
const cards = computed(() => store.summaries.map((n) => describe(n, entries.value.get(n.id))));
watch(
  () => store.folderItems,
  (value) => (folders.value = folderOptions(value)),
  { immediate: true },
);
watch(
  cards,
  (value) => {
    visualCards.value = value.filter((c) => c.version !== undefined && !c.locked && !isProtected(store.notes[c.id]?.body ?? ""));
    if (previousEdit && !visualCards.value.some((c) => c.id === previousEdit?.id && c.version === previousEdit?.version)) {
      previousEdit = null;
      lastChange.value = "";
    }
  },
  { immediate: true },
);
function insertQuery(filter: Filter) {
  if (!current.value || locked.value) return toast.error("Abre una nota sin protección para insertar la vista.");
  try {
    const config = queryConfig(filter, filter.layout === "Lista" ? "list" : "table");
    insertMedia(visualSource("consulta", config));
    expandedLibrary.value = false;
    if (compact.value) library.panel = false;
    toast.success("Vista añadida al final de la nota.");
  } catch (e) {
    toast.error(message(e));
  }
}
const current = computed(() => (activeFileId.value ? store.notes[activeFileId.value] : undefined));
const locked = computed(() => isProtected(current.value?.body ?? ""));
function toggleLibrary() {
  library.panel = focused.value || !library.panel;
  focused.value = false;
  expandedLibrary.value = false;
  if (wide.value) showSidebar.value = false;
}
function media(name = "") {
  mediaName.value = name;
  dialog.value = "media";
}
function quick() {
  void api.openCapture().catch((e) => toast.error(message(e)));
}
async function noteDialog(kind: "lock" | "git") {
  const id = activeFileId.value;
  if (id && (await persist(id)) && activeFileId.value === id) dialog.value = kind;
}
function insertMedia(text: string) {
  if (!current.value || locked.value) return;
  updateContent(current.value.id, current.value.body + "\n\n" + text + "\n");
  dialog.value = "";
}
function stored(note: import("./lib/api").Note) {
  clearSaveTracking(note.id);
  store.cache(note);
  dialog.value = "";
  void refreshIndex();
}
async function newFromDialog(title: string, body: string) {
  const id = await createFile(null, title, body);
  if (id) dialog.value = "";
}
function onMedia(e: Event) {
  media((e as CustomEvent<string>).detail);
}
const titleOf = (id: string) => store.notes[id]?.title || store.summaries.find((s) => s.id === id)?.title || "Sin título";

// ---------- Autoguardado ----------
const { saveStates, saveErrors, hasUnsavedChanges, scheduleSave, persist, saveNow, flushUnsaved, clearSaveTracking } = useSaveCoordinator({
  exists: (id) => !!store.notes[id],
  save: (id) => store.saveNote(id),
  delay: () => preferences.state.autosaveDelayMs,
  // Reintentar no arregla un conflicto de versión ni un dato inválido.
  isRetryable: (e) => !(e instanceof ApiError && ["CONFLICT", "VALIDATION", "NOT_FOUND"].includes(e.code)),
  onSaveSuccess: (id) => toast.success(`«${titleOf(id)}» guardada`),
  onSaveError: (id, e) => {
    if (e instanceof ApiError && e.code === "CONFLICT") toast.warning(`«${titleOf(id)}» cambió fuera del editor; elige qué versión conservar`);
    else toast.error(`No se pudo guardar «${titleOf(id)}»: ${message(e)}`);
  },
});

function updateContent(id: string, content: string) {
  const note = store.notes[id];
  if (!note || isProtected(note.body) || note.body === content) return;
  note.body = content;
  scheduleSave(id);
}

function updateTitle(id: string, title: string) {
  const note = store.notes[id];
  if (!note) return;
  note.title = title;
  scheduleSave(id);
}

function createAiNote(title: string, body: string) {
  void createFile(null, title, body);
  showAiCopilot.value = false;
}

function insertAiResponse(text: string) {
  if (!activeFileId.value) return;
  const note = store.notes[activeFileId.value];
  if (!note || isProtected(note.body)) return;
  updateContent(note.id, note.body + text);
  showAiCopilot.value = false;
  toast.success("Aporte de IA insertado; revísalo antes de guardar");
}

async function resolveConflict(id: string, action: "reload" | "overwrite") {
  try {
    if (action === "reload") {
      await store.reloadNote(id);
      clearSaveTracking(id);
      toast.info(`Se recargó «${titleOf(id)}» tal como está guardada`);
    } else {
      await store.adoptServerVersion(id);
      await saveNow(id);
    }
  } catch (e) {
    toast.error(message(e));
  }
}

// ---------- Pestañas ----------
let openRequest = 0;
async function openFile(id: string) {
  const request = ++openRequest;
  try {
    await store.ensureNote(id);
  } catch (e) {
    toast.error(`No se pudo abrir la nota: ${message(e)}`);
    return;
  }
  if (request !== openRequest) return;
  if (wide.value || compact.value) library.panel = false;
  expandedLibrary.value = false;
  activeFileId.value = id;
  const existing = tabs.value.find((t) => t.fileId === id);
  if (existing) activeTabId.value = existing.id;
  else {
    const tab = { id: `tab-${Date.now()}-${id}`, fileId: id };
    tabs.value.push(tab);
    activeTabId.value = tab.id;
  }
  if (window.matchMedia("(max-width: 759px)").matches) showSidebar.value = false;
}

function selectTab(tabId: string) {
  const tab = tabs.value.find((t) => t.id === tabId);
  if (!tab) return;
  ++openRequest;
  activeTabId.value = tabId;
  activeFileId.value = tab.fileId;
}

function dropTab(tabId: string) {
  const index = tabs.value.findIndex((t) => t.id === tabId);
  if (index < 0) return;
  tabs.value.splice(index, 1);
  if (activeTabId.value === tabId) {
    const next = tabs.value[Math.min(index, tabs.value.length - 1)];
    activeTabId.value = next?.id ?? null;
    activeFileId.value = next?.fileId ?? null;
  }
}

async function closeTab(tabId: string) {
  const tab = tabs.value.find((t) => t.id === tabId);
  if (!tab) return;
  if (saveStates.value[tab.fileId] && saveStates.value[tab.fileId] !== "saved" && !(await persist(tab.fileId))) {
    const discard = await confirm({
      title: "Cambios sin guardar",
      message: `«${titleOf(tab.fileId)}» no se pudo guardar. Si cierras la pestaña, perderás esos cambios.`,
      confirmLabel: "Cerrar y descartar",
      destructive: true,
    });
    if (!discard) return;
    try {
      await store.reloadNote(tab.fileId);
    } catch (e) {
      toast.error("No se pudo recuperar la versión guardada. " + message(e));
      return;
    }
  }
  clearSaveTracking(tab.fileId);
  dropTab(tabId);
}

/** Cierra las pestañas de notas que ya no existen (papelera, purga, importación). */
function pruneTabs() {
  const alive = new Set(store.summaries.map((s) => s.id));
  if (!alive.has(secondaryId.value)) secondaryId.value = "";
  for (const id of Object.keys(saveStates.value)) {
    if (!alive.has(id)) clearSaveTracking(id);
  }
  for (const tab of [...tabs.value]) {
    if (!alive.has(tab.fileId)) dropTab(tab.id);
  }
}

const movingItem = ref<{ kind: "note" | "folder"; id: string; name: string }>();
function chooseSpace(kind: "note" | "folder", id: string, name: string) {
  movingItem.value = { kind, id, name };
  dialog.value = "moveSpace";
}
async function movedToSpace(name: string) {
  ++openRequest;
  await reloadAll();
  dialog.value = "";
  movingItem.value = undefined;
  toast.success(`Traslado completado a «${name}».`);
}

async function changeSpace(space: Space) {
  ++openRequest;
  ++requestIndex;
  clearSaveTracking();
  tabs.value = [];
  activeTabId.value = activeFileId.value = null;
  secondaryId.value = "";
  split.value = focused.value = expandedLibrary.value = showAiCopilot.value = false;
  showSidebar.value = true;
  entries.value = new Map();
  previousEdit = null;
  lastChange.value = "";
  reminded.clear();
  store.resetSpace();
  Object.assign(activeSpace, space);
  reloadLibrary();
  if (compact.value) library.panel = false;
  extensions.value = readExtensions();
  dialog.value = "";
  void useAppearance()
    .reload()
    .catch((e) => toast.warning(message(e)));
  void api.captureShortcut(library.shortcut).catch(() => toast.info("Atajo global no disponible."));
  await reloadAll();
}

async function reloadAll() {
  try {
    await store.loadAll();
  } catch (e) {
    toast.error(`No se pudieron cargar las notas: ${message(e)}`);
  }
  pruneTabs();
}

// ---------- Notas ----------
async function createFile(folderId: string | null = null, title?: string, body = "") {
  if (creatingNote.value) return;
  creatingNote.value = true;
  try {
    const note = await store.createNote({ title: title || `Nota sin título ${store.summaries.length + 1}`, body, folderId });
    await openFile(note.id);
    if (!title) {
      await nextTick();
      const input = document.getElementById("note-title") as HTMLTextAreaElement | null;
      input?.focus();
      input?.select();
    }
    return note.id;
  } catch (e) {
    toast.error(`No se pudo crear la nota: ${message(e)}`);
  } finally {
    creatingNote.value = false;
  }
}

async function createDailyNote() {
  const today = new Date();
  const title = dateKey(today);
  const existing = store.summaries.find((s) => s.title === title);
  if (existing) return openFile(existing.id);
  const readable = today.toLocaleDateString("es", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  await createFile(null, title, `> ${readable}\n\n## Registro del día\n\n- [ ] `);
}

async function trashNote(id: string) {
  if (!(await persist(id))) return toast.error("Guarda la nota antes de moverla a la papelera.");
  try {
    await store.trashNote(id);
    pruneTabs();
    toast.success("Nota movida a la papelera");
  } catch (e) {
    toast.error(message(e));
  }
}

async function moveNote(id: string, folderId: string | null) {
  // Primero guardar: mover incrementa la versión y un guardado en vuelo daría CONFLICT.
  if (!(await persist(id))) return toast.error("Guarda la nota antes de moverla");
  try {
    await store.moveNote(id, folderId);
  } catch (e) {
    toast.error(message(e));
  }
}

function fileRestored(note: Note) {
  clearSaveTracking(note.id);
  toast.success(`Versión restaurada en «${note.title}»`);
}

async function wikiLinkClick(target: string) {
  try {
    const match = await api.resolveLink(target);
    if (match) return openFile(match.id);
    // Como en Obsidian: seguir un enlace a una nota inexistente la crea.
    const id = await createFile(null, target.trim());
    if (id) toast.success(`Nota «${target.trim()}» creada`);
  } catch (e) {
    toast.error(message(e));
  }
}

async function importMarkdownFiles(folderId: string | null, files: File[]) {
  let ok = 0;
  const failed: string[] = [];
  for (const file of files) {
    try {
      const body = await file.text();
      const { data } = parseFrontmatter(body);
      await store.createNote({ title: data.title || file.name.replace(/\.(md|markdown)$/i, ""), body, folderId });
      ok++;
    } catch (e) {
      failed.push(`${file.name} (${message(e)})`);
    }
  }
  if (ok) toast.success(`${ok} nota(s) importada(s)`);
  if (failed.length) toast.error(`No se importaron: ${failed.join(", ")}`);
}

// ---------- Carpetas ----------
async function createFolder(parentId: string | null, name: string) {
  try {
    await store.createFolder(name, parentId);
  } catch (e) {
    toast.error(message(e));
  }
}

async function renameFolder(id: string, name: string) {
  try {
    await store.renameFolder(id, name);
  } catch (e) {
    toast.error(message(e));
  }
}

async function moveFolder(id: string, target: string | null) {
  try {
    await store.moveFolder(id, target);
  } catch (e) {
    toast.error(message(e));
    if (e instanceof ApiError && e.code === "CONFLICT") await store.refreshFolders();
  }
}

async function deleteFolder(id: string) {
  if (!(await flushUnsaved())) return toast.error("Hay notas sin guardar; guárdalas antes de mover la carpeta a la papelera");
  try {
    const r = await store.trashFolder(id);
    pruneTabs();
    toast.success(`Movidas a la papelera ${r.folders} carpeta(s) y ${r.notes} nota(s)`);
  } catch (e) {
    toast.error(message(e));
  }
}

// ---------- Menú «Más» ----------
const tasks = computed(() => tasksFrom(cards.value));
async function editOrigin(id: string, version: number | undefined, modify: (body: string) => string, remember = true) {
  const note = await store.ensureNote(id);
  if (isProtected(note.body) || !visualCards.value.some((c) => c.id === id)) throw Error("Origen no disponible.");
  if (saveStates.value[id] && saveStates.value[id] !== "saved") throw Error("Guarda los cambios pendientes en la nota de origen y vuelve a intentarlo.");
  if (note.version !== version) {
    await refreshIndex();
    throw Error("La nota cambió. Revisa la vista actualizada.");
  }
  const body = note.body;
  const next = modify(body);
  if (next === body) return;
  updateContent(id, next);
  if (!(await persist(id))) throw Error("No se pudo guardar. Revisa la nota de origen.");
  previousEdit = remember && note.body === next && note.version === version + 1 ? { id, version: note.version, body } : null;
  lastChange.value = previousEdit ? id : "";
  await refreshIndex();
}
async function saveTask(task: Task, line: string) {
  await editOrigin(task.id, task.version, (body) => updateTask(body, task, line));
}
workspace.value = {
  open: openFile,
  change: (t) => saveTask(t, toggleTask(t)),
  undo: async () => {
    const edit = previousEdit;
    if (edit) await editOrigin(edit.id, edit.version, () => edit.body, false);
  },
  status: (card, value) => editOrigin(card.id, card.version, (body) => changeStatusField(body, value)),
};
const reminded = new Set<string>();
function remind() {
  const due = tasks.value.filter((t) => !t.done && Date.parse(t.date) <= Date.now() && !reminded.has(t.id + t.index + t.date));
  if (!due.length) return;
  due.forEach((t) => reminded.add(t.id + t.index + t.date));
  toast.info(due.length === 1 ? "Tarea vencida · " + due[0].label : due.length + " tareas vencidas");
}
let maintenance: ReturnType<typeof setInterval>;
async function backup() {
  if (!library.dailyBackup) return;
  try {
    const id = activeSpace.id;
    const path = await api.dailyBackup();
    if (id === activeSpace.id) library.lastBackup = path;
  } catch (e) {
    toast.error(message(e));
  }
}
watch(() => library.dailyBackup, backup);
const split = ref(false);
const secondaryId = ref("");
const secondary = computed(() => store.notes[secondaryId.value]);
async function selectSecondary(id: string) {
  secondaryId.value = id;
  if (!id) return;
  try {
    await store.ensureNote(id);
  } catch (e) {
    toast.error(message(e));
  }
}
function toggleSplit() {
  split.value = !split.value;
  if (split.value) {
    focused.value = false;
    expandedLibrary.value = false;
    if (window.innerWidth < 1100) {
      showSidebar.value = false;
      library.panel = false;
    }
    if (!secondaryId.value) void selectSecondary(tabs.value.find((t) => t.fileId !== activeFileId.value)?.fileId ?? "");
  }
}

const sidebarVisible = computed(() => showSidebar.value && !focused.value && !wide.value);
function revealSidebar() {
  focused.value = expandedLibrary.value = false;
  if (compact.value) library.panel = false;
  showSidebar.value = true;
}
function toggleSidebar() {
  if (sidebarVisible.value) showSidebar.value = false;
  else revealSidebar();
}
function focusMode() {
  focused.value = !focused.value;
  expandedLibrary.value = false;
}
const extraActions = [
  {
    id: "tasks",
    label: "Mis tareas",
    icon: ListChecks,
    action: async () => {
      if (await flushUnsaved()) {
        await refreshIndex();
        dialog.value = "tasks";
      }
    },
  },
  { id: "split", label: "Alternar vista dividida", icon: Columns2, action: toggleSplit },
  { id: "canvas", label: "Lienzo y conexiones", icon: Network, action: () => (dialog.value = "canvas") },
  { id: "spaces", label: "Espacios de trabajo", icon: Layers, action: () => (dialog.value = "spaces") },
  { id: "focus", label: "Alternar concentración", icon: Focus, action: focusMode },
  { id: "library", label: "Biblioteca y vistas", icon: Library, action: toggleLibrary },
  { id: "templates", label: "Tipos y plantillas", icon: Files, action: () => (dialog.value = "templates") },
  { id: "quick", label: "Nota rápida", icon: NotebookPen, action: quick },
  { id: "media", label: "Archivos y grabaciones", icon: FolderOpen, action: () => media() },
  { id: "git", label: "Historial Git y GitHub", icon: GitBranch, action: () => noteDialog("git") },
  { id: "lock", label: "Proteger o desbloquear nota", icon: LockKeyhole, action: () => noteDialog("lock") },
];
const menuActions = [
  { id: "tags", group: "Organización", label: "Etiquetas", icon: Tags },
  { id: "trash", group: "Organización", label: "Papelera", icon: Trash2 },
  { id: "vault", group: "Datos", label: "Copia de seguridad", icon: Archive, keywords: "backup exportar zip" },
  { id: "import", group: "Datos", label: "Importar notas", icon: Import, keywords: "migrar restaurar zip markdown obsidian cogni-vault" },
  { id: "storage", group: "Datos", label: "Almacenamiento", icon: HardDrive, keywords: "limpieza borrar adjuntos imágenes" },
  { id: "appearance", group: "Configuración", label: "Apariencia", icon: Palette, keywords: "temas css" },
  { id: "preferences", group: "Configuración", label: "Preferencias", icon: Settings },
] as const;

function openMoreMenu(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const entries: MenuEntry[] = menuActions.map(({ id, label, group, icon }) => ({
    label,
    group,
    icon,
    action: () => (dialog.value = id),
  }));
  entries.unshift(...extraActions.map((a) => ({ ...a, group: "Biblioteca", disabled: ["lock", "git"].includes(a.id) && !current.value })));
  contextMenu.openAt(rect.right - 240, rect.bottom + 4, entries);
}

// ---------- Paleta y atajos ----------
const paletteActions = computed<PaletteAction[]>(() => [
  { id: "new", label: "Nueva nota", hint: "Ctrl+N", icon: FilePlus },
  { id: "daily", label: "Nota diaria de hoy", icon: CalendarDays },
  { id: "search", label: "Buscar en el contenido", hint: "Ctrl+K", icon: Search },
  { id: "ai", label: "Copiloto de estudio", keywords: "IA crear revisar expandir", icon: Sparkles },
  { id: "sidebar", label: "Mostrar u ocultar el explorador", hint: "Ctrl+\\", icon: PanelLeft },
  ...extraActions,
  ...menuActions,
  ...extensions.value.filter((x) => x.enabled).map((x) => ({ id: "ext:" + x.name, label: x.name, group: "Extensiones" })),
]);

function runAction(id: string) {
  const extension = extensions.value.find((x) => x.enabled && id === "ext:" + x.name);
  if (extension) {
    const body = extension.text.replace(/{{fecha}}/g, new Date().toLocaleDateString()).replace(/{{hora}}/g, new Date().toLocaleTimeString());
    if (extension.action === "create") void newFromDialog(extension.name, body);
    else if (!current.value || locked.value) toast.info("Abre una nota sin proteger para añadir contenido.");
    else insertMedia(body);
    return;
  }
  const extra = extraActions.find((a) => a.id === id);
  if (extra) {
    extra.action();
    return;
  }
  if (id === "new") void createFile();
  else if (id === "ai") showAiCopilot.value = true;
  else if (id === "daily") void createDailyNote();
  else if (id === "search") dialog.value = "search";
  else if (id === "sidebar") toggleSidebar();
  else {
    const entry = menuActions.find((item) => item.id === id);
    if (entry) dialog.value = entry.id;
  }
}

function onKey(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (e.defaultPrevented || e.isComposing) return;
  const key = e.key.toLowerCase();
  if (document.querySelector("dialog[open]")) {
    if (!confirmRequest.value && ((key === "p" && dialog.value === "palette") || (key === "k" && dialog.value === "search"))) {
      e.preventDefault();
      dialog.value = "";
    }
    return;
  }
  const toggle = (name: typeof dialog.value) => (dialog.value = dialog.value === name ? "" : name);
  if (key === "p") toggle("palette");
  else if (key === "k") toggle("search");
  else if (key === "n" && e.shiftKey) quick();
  else if (key === "l" && e.shiftKey) toggleLibrary();
  else if (key === "n" && !e.shiftKey) void createFile();
  else if (key === "s") {
    const right = e.target instanceof Element && e.target.closest(".second");
    const id = right ? secondaryId.value : activeFileId.value;
    if (id && !wide.value && store.notes[id] && !isProtected(store.notes[id].body)) void saveNow(id);
  } else if (key === "w") {
    if (e.target instanceof Element && e.target.closest(".second")) split.value = false;
    else if (activeTabId.value && !wide.value) void closeTab(activeTabId.value);
  } else if (key === "\\") toggleSidebar();
  else if (key === "f" && e.shiftKey) {
    revealSidebar();
    void nextTick(() => sidebar.value?.focusFilter());
  } else return;
  e.preventDefault();
}

// ---------- Menú contextual global ----------
// El menú del navegador (Recargar, Inspeccionar…) no pinta nada en una app de
// escritorio. Cada zona abre el suyo; los campos de texto, uno de portapapeles.
// En desarrollo, Mayús + clic derecho sigue dando el menú nativo para depurar.
function onContextMenu(e: MouseEvent) {
  if (e.defaultPrevented) return;
  if (import.meta.env.DEV && e.shiftKey) return;
  e.preventDefault();
  const field = (e.target as HTMLElement).closest<HTMLInputElement | HTMLTextAreaElement>(
    "input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea",
  );
  if (!field || field.disabled) return;
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? 0;
  const selected = field.value.slice(start, end);
  const replace = (text: string) => {
    field.focus();
    field.setRangeText(text, start, end, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  contextMenu.open(e, [
    {
      label: "Cortar",
      icon: Scissors,
      shortcut: "Ctrl+X",
      disabled: !selected || field.readOnly,
      action: async () => (await navigator.clipboard.writeText(selected), replace("")),
    },
    { label: "Copiar", icon: Copy, shortcut: "Ctrl+C", disabled: !selected, action: () => navigator.clipboard.writeText(selected) },
    {
      label: "Pegar",
      icon: Clipboard,
      shortcut: "Ctrl+V",
      disabled: field.readOnly,
      action: async () => {
        try {
          replace(await navigator.clipboard.readText());
        } catch {
          toast.info("El sistema no deja pegar desde el menú; usa Ctrl+V");
        }
      },
    },
    "separator",
    { label: "Seleccionar todo", icon: SquareDashed, shortcut: "Ctrl+A", action: () => (field.focus(), field.select()) },
  ]);
}

// ---------- Ciclo de vida ----------
let restoringTabs = false;
function rememberTabs() {
  if (restoringTabs) return;
  library.session = library.restoreTabs ? tabs.value.map((t) => t.fileId) : [];
  library.sessionActive = library.restoreTabs ? (activeFileId.value ?? "") : "";
}
watch([() => tabs.value.map((t) => t.fileId), activeFileId, () => library.restoreTabs], rememberTabs);
async function restoreTabs() {
  if (!library.restoreTabs || store.loadError || tabs.value.length) return;
  restoringTabs = true;
  const ids = new Set(store.summaries.map((n) => n.id));
  try {
    for (const id of library.session) {
      if (!ids.has(id)) continue;
      const next = openRequest + 1;
      await openFile(id);
      if (openRequest !== next) return;
    }
    const active = tabs.value.find((t) => t.fileId === library.sessionActive);
    if (active) selectTab(active.id);
  } finally {
    restoringTabs = false;
    rememberTabs();
  }
}
let unlistenCapture: (() => void) | undefined;
let unlistenClose: (() => void) | undefined;
onMounted(async () => {
  compactWindow.addEventListener("change", syncWidth);
  window.addEventListener("keydown", onKey);
  document.addEventListener("contextmenu", onContextMenu);
  // El tema no debe impedir abrir las notas: si falla, se queda el predeterminado.
  void useAppearance()
    .reload()
    .catch((e) => toast.warning(`No se pudo aplicar el tema: ${message(e)}`));
  const initialSpace = activeSpace.id;
  await reloadAll();
  if (initialSpace === activeSpace.id) await restoreTabs();
  void backup();
  let day = new Date().toDateString();
  maintenance = setInterval(() => {
    remind();
    const today = new Date().toDateString();
    if (day !== today) {
      day = today;
      void backup();
    }
  }, 30000);
  window.addEventListener("strand-media", onMedia);
  if ("__TAURI_INTERNALS__" in window) {
    unlistenCapture = await listen("capture-saved", () => void store.loadAll().catch((e) => toast.error(message(e))));
    if (library.shortcut) void api.captureShortcut(library.shortcut).catch(() => toast.info("Atajo global no disponible. Usa Ctrl+Mayús+N en Strand."));
  }
  // Al cerrar la ventana: guardar lo pendiente y, si no se puede, preguntar.
  const win = getCurrentWindow();
  unlistenClose = await win.onCloseRequested(async (event) => {
    if (dialog.value === "lock" || dialog.value === "media" || dialog.value === "moveSpace") {
      event.preventDefault();
      toast.info("Cierra primero el diálogo para terminar de guardar.");
      return;
    }
    if (!hasUnsavedChanges.value) return;
    event.preventDefault();
    if (
      (await flushUnsaved()) ||
      (await confirm({
        title: "Cambios sin guardar",
        message: "Algunas notas no se pudieron guardar. Si cierras ahora, perderás esos cambios.",
        confirmLabel: "Cerrar sin guardar",
        destructive: true,
      }))
    )
      await win.destroy();
  });
});
onUnmounted(() => {
  compactWindow.removeEventListener("change", syncWidth);
  window.removeEventListener("keydown", onKey);
  document.removeEventListener("contextmenu", onContextMenu);
  clearInterval(maintenance);
  unlistenClose?.();
  unlistenCapture?.();
  clearTimeout(timer);
  window.removeEventListener("strand-media", onMedia);
});

const prepareHistory = async () => (activeFileId.value ? persist(activeFileId.value) : true);
const noteCount = computed(() => store.summaries.length);
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <button
        type="button"
        class="icon-btn"
        :aria-pressed="sidebarVisible"
        aria-label="Explorador"
        title="Mostrar u ocultar el explorador (Ctrl+\)"
        @click="toggleSidebar"
      >
        <PanelLeft :size="16" aria-hidden="true" />
      </button>
      <button class="icon-btn" :aria-pressed="library.panel && !focused" aria-label="Biblioteca" title="Biblioteca (Ctrl+Mayús+L)" @click="toggleLibrary">
        <Library :size="17" />
      </button>
      <button class="icon-btn" aria-label="Captura rápida" title="Nota rápida (Ctrl+Mayús+N)" @click="quick"><NotebookPen :size="17" /></button>
      <button class="app-brand" :title="'Espacios de trabajo · ' + activeSpace.name" @click="dialog = 'spaces'">
        <svg class="app-logo" viewBox="0 0 512 512" width="20" height="20" aria-hidden="true">
          <rect width="512" height="512" rx="114" fill="#1C1B1A" />
          <path d="M150,362 Q210,310 262,258 T372,156" fill="none" stroke="#E2754A" stroke-opacity="0.5" stroke-width="16" stroke-linecap="round" />
          <circle cx="372" cy="156" r="30" fill="#E2754A" fill-opacity="0.75" />
          <circle cx="262" cy="258" r="38" fill="#E2754A" />
          <circle cx="150" cy="362" r="46" fill="#F7F5F2" />
        </svg>
        <span class="app-title">{{ activeSpace.id === "main" ? "Strand" : activeSpace.name }}</span><Layers :size="14" />
      </button>
      <button v-if="focused" class="icon-btn" title="Salir de concentración" @click="focusMode"><Focus :size="16" /></button>
      <span class="app-count">{{ noteCount }} {{ noteCount === 1 ? "nota" : "notas" }}</span>
      <div class="app-actions">
        <button type="button" aria-label="Copiloto IA" class="header-btn ai-header-btn" title="Abrir copiloto de estudio" @click="showAiCopilot = true">
          <Sparkles :size="16" aria-hidden="true" /><span>Copiloto IA</span>
        </button>
        <button type="button" aria-label="Ir a…" class="header-btn" title="Abrir nota o acción (Ctrl+P)" @click="dialog = 'palette'">
          <Command :size="16" aria-hidden="true" /><span>Ir a…</span><kbd>Ctrl P</kbd>
        </button>
        <button type="button" aria-label="Buscar" class="header-btn" title="Buscar en el contenido (Ctrl+K)" @click="dialog = 'search'">
          <Search :size="16" aria-hidden="true" /><span>Buscar</span><kbd>Ctrl K</kbd>
        </button>
        <button type="button" aria-label="Más" class="header-btn" aria-haspopup="menu" title="Más opciones" @click="openMoreMenu">
          <span>Más</span><Ellipsis :size="16" aria-hidden="true" />
        </button>
      </div>
    </header>

    <div v-if="store.loadError" class="load-error" role="alert">
      No se pudieron cargar las notas: {{ store.loadError }}
      <button type="button" class="btn" @click="reloadAll">Reintentar</button>
    </div>

    <div :key="activeSpace.id" class="app-main" :style="{ '--tree-width': library.tree + 'px' }">
      <Sidebar
        v-show="sidebarVisible"
        ref="sidebar"
        :files="store.files"
        :folders="store.folderItems"
        :active-file-id="activeFileId"
        :loading="store.loading && !store.summaries.length"
        :error="store.loadError"
        :creating="creatingNote"
        @select-file="openFile"
        @create-file="(folderId) => createFile(folderId)"
        @create-folder="createFolder"
        @rename-folder="renameFolder"
        @move-folder="moveFolder"
        @delete-folder="deleteFolder"
        @import-markdown-files="importMarkdownFiles"
        @move-note="moveNote"
        @move-to-space="chooseSpace"
        @trash-note="trashNote"
      />
      <PanelDivider v-if="sidebarVisible" v-model="library.tree" :min="220" :max="390" label="Ancho del explorador" />
      <LibraryPanel
        v-if="library.panel && !focused"
        :cards="cards"
        :wide="wide"
        :compact="compact"
        :active="locked ? null : activeFileId"
        @insert="insertQuery"
        @open="openFile"
        @expand="expandedLibrary = !expandedLibrary"
        @close="toggleLibrary"
        @create="dialog = 'templates'"
      />
      <PanelDivider v-if="library.panel && !wide && !focused" v-model="library.width" :min="240" :max="480" label="Ancho de biblioteca" />
      <main v-show="!wide" class="app-content">
        <MarkdownEditor
          :cards="cards"
          :files="store.files"
          :folders="store.folderItems"
          :active-file-id="activeFileId"
          :tabs="tabs"
          :active-tab-id="activeTabId"
          :save-states="saveStates"
          :save-errors="saveErrors"
          :prepare-history="prepareHistory"
          @unlock="noteDialog('lock')"
          @select-tab="selectTab"
          @close-tab="closeTab"
          @update-content="updateContent"
          @update-title="updateTitle"
          @save-now="(id) => saveNow(id)"
          @move-note="moveNote"
          @move-to-space="chooseSpace"
          @trash-note="trashNote"
          @resolve-conflict="resolveConflict"
          @wiki-link-click="wikiLinkClick"
          @open-note="openFile"
          @file-restored="fileRestored"
          @notify="(type, text) => toast.show(text, type)"
        />
      </main>
      <aside v-if="split && !focused && !wide" class="second">
        <div class="second-tools">
          <select class="field" :value="secondaryId" aria-label="Segunda nota" @change="selectSecondary(($event.target as HTMLSelectElement).value)">
            <option value="">Elegir segunda nota…</option>
            <option v-for="n in store.summaries" :key="n.id" :value="n.id">{{ n.title }}</option>
          </select>
          <button class="icon-btn" title="Cerrar vista dividida" @click="split = false"><X :size="16" /></button>
        </div>
        <div class="second-content">
          <p v-if="secondaryId === activeFileId">Elige una nota diferente para comparar.</p>
          <p v-else-if="secondary && isProtected(secondary.body)">Nota protegida</p>
          <LiveEditor
            v-else-if="secondary && store.summaries.some((n) => n.id === secondaryId)"
            :key="secondaryId"
            :file-id="secondaryId"
            :content="secondary.body"
            :files="store.files"
            :folders="store.folderItems"
            :open-file-ids="[secondaryId]"
            @change="updateContent"
            @wiki-link-click="wikiLinkClick"
            @notify="(type, text) => toast.show(text, type)"
          />
        </div>
      </aside>
    </div>

    <TasksDialog
      v-if="dialog === 'tasks'"
      :tasks="tasks"
      :save="saveTask"
      @open="
        (id) => {
          dialog = '';
          void openFile(id);
        }
      "
      @close="dialog = ''"
    />
    <MoveSpaceDialog
      v-if="dialog === 'moveSpace' && movingItem"
      :item="movingItem"
      :flush="flushUnsaved"
      @close="dialog = ''"
      @moved="movedToSpace"
      @manage="dialog = 'spaces'"
    />
    <SpacesDialog v-if="dialog === 'spaces'" :flush="flushUnsaved" @changed="changeSpace" @close="dialog = ''" />
    <CanvasDialog
      v-if="dialog === 'canvas'"
      :cards="cards"
      :active="activeFileId"
      @open="
        (id) => {
          dialog = '';
          void openFile(id);
        }
      "
      @close="dialog = ''"
    />
    <CommandPalette
      v-if="dialog === 'palette'"
      :files="store.files"
      :actions="paletteActions"
      @close="dialog = ''"
      @select-file="openFile"
      @action="runAction"
      @create-file="(title) => createFile(null, title)"
    />
    <SearchPanel v-if="dialog === 'search'" :folders="store.folderItems" @close="dialog = ''" @select-file="openFile" />
    <TrashDialog v-if="dialog === 'trash'" @close="dialog = ''" @changed="reloadAll" />
    <TagsDialog v-if="dialog === 'tags'" @close="dialog = ''" @select-file="openFile" />
    <PreferencesDialog v-if="dialog === 'preferences'" @close="dialog = ''" />
    <TemplateDialog v-if="dialog === 'templates'" @close="dialog = ''" @create="newFromDialog" />
    <ProtectedNote v-if="dialog === 'lock' && current" :key="current.id" :note="current" @close="dialog = ''" @saved="stored" />
    <GitHistory
      v-if="dialog === 'git' && current"
      :key="current?.id"
      :note="current"
      @close="dialog = ''"
      @copy="(text) => newFromDialog(current!.title + ' · copia', text)"
    />
    <MediaLibrary
      v-if="dialog === 'media'"
      :can-insert="!!current && !locked"
      :cards="cards"
      :initial="mediaName"
      @insert="insertMedia"
      @create="newFromDialog"
      @close="dialog = ''"
      @open="
        (id) => {
          dialog = '';
          openFile(id);
        }
      "
    />
    <AiCopilot
      v-if="showAiCopilot"
      :note="locked ? undefined : current"
      :note-count="noteCount"
      @close="showAiCopilot = false"
      @create-note="createAiNote"
      @insert="insertAiResponse"
      @notify="(type, text) => toast.show(text, type)"
    />
    <VaultDialog
      v-if="dialog === 'vault' || dialog === 'import' || dialog === 'storage'"
      :flush="flushUnsaved"
      :mode="dialog"
      @markdown="(files) => importMarkdownFiles(null, files)"
      @close="dialog = ''"
      @changed="reloadAll"
    />
    <AppearanceDialog v-if="dialog === 'appearance'" @close="dialog = ''" />

    <Modal v-if="confirmRequest" :title="confirmRequest.title" size="sm" @close="answer(false)">
      <p class="confirm-message">{{ confirmRequest.message }}</p>
      <template #footer>
        <button type="button" class="btn" @click="answer(false)">Cancelar</button>
        <button type="button" class="btn" :class="confirmRequest.destructive ? 'danger solid' : 'primary'" @click="answer(true)">
          {{ confirmRequest.confirmLabel || "Aceptar" }}
        </button>
      </template>
    </Modal>

    <ContextMenu />

    <TransitionGroup tag="ul" name="notice" class="toasts" aria-live="polite" aria-label="Avisos">
      <li v-for="t in toast.toasts.value" :key="t.id" class="toast" :class="t.type" :role="t.type === 'error' ? 'alert' : undefined">
        <span>{{ t.text }}</span>
        <button type="button" class="toast-close" aria-label="Cerrar aviso" @click="toast.dismiss(t.id)">×</button>
      </li>
    </TransitionGroup>
  </div>
</template>

<style>
.app-shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
}
.app-header {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 4px 10px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  flex-shrink: 0;
}
.app-brand {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
}
.app-brand svg {
  flex-shrink: 0;
  border-radius: 4px;
}
.app-title {
  max-width: 120px;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.app-count {
  color: var(--muted);
  font-size: 12px;
}
.app-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 4px;
}
.header-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 10px;
  border-radius: 6px;
  color: var(--fg);
  font-size: 12px;
}
.header-btn:hover {
  background: var(--surface-2);
}
.header-btn kbd {
  color: var(--muted);
  font-size: 11px;
}
.ai-header-btn {
  color: var(--primary);
}
.load-error {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 14px;
  background: color-mix(in srgb, var(--danger) 10%, var(--bg));
  border-bottom: 1px solid var(--danger);
}
.app-main {
  overflow: hidden;
  flex: 1;
  display: flex;
  min-height: 0;
}
.second {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-left: 1px solid var(--border);
}
.second-content {
  flex: 1;
  overflow: auto;
  padding: 16px;
}
.second-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border-bottom: 1px solid var(--border);
}
.second-tools select {
  min-width: 0;
  flex: 1;
}
@media print {
  .second {
    display: none;
  }
}
.app-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.confirm-message {
  margin: 0;
  line-height: 1.6;
}
.toasts {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 9000;
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: min(420px, calc(100vw - 32px));
}
.toast {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-left: 4px solid var(--primary);
  border-radius: 8px;
  background: var(--bg);
  box-shadow: var(--shadow);
  font-size: 13px;
}
.toast span {
  flex: 1;
}
.toast.success {
  border-left-color: var(--success);
}
.toast.warning {
  border-left-color: var(--warning);
}
.toast.error {
  border-left-color: var(--danger);
}
.toast-close {
  color: var(--muted);
  font-size: 16px;
  line-height: 1;
  padding: 0 2px;
}
@media (max-width: 540px) {
  .app-header {
    gap: 4px;
    padding-inline: 4px;
  }
  .app-actions {
    gap: 0;
  }
  .header-btn span {
    display: none;
  }
  .header-btn {
    padding: 0 7px;
  }
}
@media (max-width: 759px) {
  .app-count,
  .header-btn kbd {
    display: none;
  }
  .app-main .file-explorer {
    position: absolute;
    max-width: 100%;
    height: auto;
    top: 44px;
    bottom: 0;
    left: 0;
    z-index: 100;
    box-shadow: var(--shadow);
  }
}
</style>
