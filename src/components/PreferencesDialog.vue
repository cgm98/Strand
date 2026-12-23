<script setup lang="ts">
// Preferencias generales (no de apariencia: eso tiene su propio diálogo).
import { onMounted, reactive, ref } from "vue";
import { library } from "../lib/library";
import { Plug, Unplug } from "lucide-vue-next";
import { AUTOSAVE_DELAYS, usePreferences } from "../composables/usePreferences";
import { api, errorMessage, type McpClientStatus } from "../lib/api";
import Modal from "./Modal.vue";
import { open } from "@tauri-apps/plugin-dialog";
import ExtensionsSettings from "./ExtensionsSettings.vue";
import GithubSettings from "./GithubSettings.vue";

const emit = defineEmits<{ (e: "close"): void }>();
const sections = ["General", "Respaldos", "Modelos locales", "Extensiones", "GitHub", "Conectar con IA"];
const category = ref(sections[0]);
const preferencesPanel = ref<HTMLElement>();
function selectSection(section: string) {
  category.value = section;
  preferencesPanel.value?.scrollIntoView({ block: "start" });
}
async function pickModel() {
  try {
    const file = await open({ multiple: false, filters: [{ name: "Whisper", extensions: ["bin"] }] });
    if (file) library.whisperModel = file;
  } catch (e) {
    modelError.value = errorMessage(e);
  }
}
const modelError = ref("");
const preferences = usePreferences();
const hotkey = ref(library.shortcut);
const shortcutError = ref("");
async function setShortcut() {
  try {
    await api.captureShortcut(hotkey.value);
    library.shortcut = hotkey.value;
    shortcutError.value = "";
  } catch (e) {
    shortcutError.value = errorMessage(e);
    hotkey.value = library.shortcut;
    await api.captureShortcut(library.shortcut).catch(() => {});
  }
}

// Estado de "Conectar con IA": nunca se cachea en localStorage (a diferencia
// del resto de Preferencias) porque vive en archivos que algo fuera de
// Strand puede cambiar; se relee del disco cada vez que se abre el diálogo.
const clients = ref<McpClientStatus[]>([]);
const loadingClients = ref(true);
const pending = reactive(new Set<string>());
const clientErrors = reactive<Record<string, string>>({});

async function loadClients() {
  loadingClients.value = true;
  try {
    clients.value = await api.listMcpClients();
  } catch (e) {
    clients.value = [];
    clientErrors["*"] = errorMessage(e);
  } finally {
    loadingClients.value = false;
  }
}

async function toggle(client: McpClientStatus) {
  if (pending.has(client.id)) return;
  pending.add(client.id);
  delete clientErrors[client.id];
  try {
    const updated = client.connected ? await api.disconnectMcpClient(client.id) : await api.connectMcpClient(client.id);
    const i = clients.value.findIndex((c) => c.id === client.id);
    if (i >= 0) clients.value[i] = updated;
  } catch (e) {
    clientErrors[client.id] = errorMessage(e);
  } finally {
    pending.delete(client.id);
  }
}

onMounted(loadClients);
</script>

<template>
  <Modal title="Preferencias" size="lg" @close="emit('close')">
    <div ref="preferencesPanel" class="preferences">
      <nav aria-label="Secciones de preferencias">
        <select class="field" aria-label="Sección de preferencias" :value="category" @change="selectSection(($event.target as HTMLSelectElement).value)">
          <option v-for="item in sections" :key="item">{{ item }}</option>
        </select>
        <button v-for="item in sections" :key="item" type="button" :aria-pressed="category === item" @click="selectSection(item)">
          {{ item }}
        </button>
      </nav>
      <div class="settings">
        <div v-show="category === 'General'">
          <section class="pref-section">
            <h3>Inicio</h3>
            <label class="pref-option"><input v-model="library.restoreTabs" type="checkbox" />Recuperar las pestañas de este espacio al iniciar</label>
          </section>
          <section class="pref-section">
            <h3>Nota rápida</h3>
            <label
              >Atajo global
              <select v-model="hotkey" class="field" @change="setShortcut">
                <option value="">Desactivado</option>
                <option value="CommandOrControl+Alt+N">Ctrl / ⌘ + Alt + N</option>
                <option value="CommandOrControl+Alt+Space">Ctrl / ⌘ + Alt + Espacio</option>
                <option value="Control+Shift+F12">Ctrl + Mayús + F12</option>
              </select></label
            >
            <p v-if="shortcutError" role="alert">{{ shortcutError }}</p>
          </section>
          <section class="pref-section" aria-labelledby="pref-autosave">
            <h3 id="pref-autosave">Autoguardado</h3>
            <p class="pref-help">Cuánto esperar después de dejar de escribir antes de guardar.</p>
            <div class="pref-options" role="radiogroup" aria-labelledby="pref-autosave">
              <label v-for="delay in AUTOSAVE_DELAYS" :key="delay.ms" class="pref-option">
                <input
                  type="radio"
                  name="autosave-delay"
                  :checked="preferences.state.autosaveDelayMs === delay.ms"
                  @change="preferences.setAutosaveDelay(delay.ms)"
                />
                {{ delay.label }}
              </label>
            </div>
          </section>
        </div>
        <section v-show="category === 'Respaldos'" class="pref-section">
          <h3>Copias locales de este espacio</h3>
          <label class="pref-option"><input v-model="library.dailyBackup" type="checkbox" />Crear un ZIP diario al abrir Strand o al cambiar de día</label>
          <p>
            Se conservan siete copias con las notas, la papelera y los adjuntos vinculados. Los ZIP no añaden cifrado. Puedes restaurarlos desde Importar notas.
          </p>
          <p v-if="library.lastBackup">Última copia · {{ library.lastBackup }}</p>
        </section>
        <section v-show="category === 'Modelos locales'" class="pref-section">
          <h3>Transcripción de audio</h3>
          <p>Instala FFmpeg y whisper-cli de whisper.cpp. Elige un modelo multilingüe GGML que tengas en tu equipo.</p>
          <button class="btn" @click="pickModel">Elegir modelo .bin</button>
          <p>{{ modelError || library.whisperModel || "Sin modelo seleccionado" }}</p>
          <h3>Búsqueda por significado</h3>
          <p>Requiere curl y Ollama en este equipo. Instala el modelo con <code>ollama pull embeddinggemma</code> y elige «Por significado» en la búsqueda.</p>
        </section>
        <section v-show="category === 'Extensiones'" class="pref-section"><ExtensionsSettings /></section>
        <section v-show="category === 'GitHub'" class="pref-section"><GithubSettings /></section>
        <section v-show="category === 'Conectar con IA'" class="pref-section" aria-labelledby="pref-mcp">
          <h3 id="pref-mcp">Conectar con IA</h3>
          <p class="pref-help">
            Al iniciar, <code>strand-mcp</code> abre el espacio activo de Strand. Claude, Codex o Gemini pueden consultar y cambiar de espacio en su propia
            sesión sin cambiar el del escritorio. Si defines <code>STRAND_DB_PATH</code>, el cliente solo podrá usar esa base.
          </p>
          <p v-if="clientErrors['*']" class="pref-mcp-error">{{ clientErrors["*"] }}</p>
          <p v-else-if="loadingClients" class="pref-help">Buscando clientes instalados…</p>
          <ul v-else class="pref-mcp-list">
            <li v-for="client in clients" :key="client.id" class="pref-mcp-row">
              <span class="pref-mcp-name">
                {{ client.name }}
                <span v-if="!client.installed" class="pref-mcp-hint">no se detectó instalado</span>
              </span>
              <span class="pref-mcp-status" :class="{ connected: client.connected }">{{ client.connected ? "Conectado" : "No conectado" }}</span>
              <button type="button" class="btn" :class="{ danger: client.connected }" :disabled="pending.has(client.id)" @click="toggle(client)">
                <component :is="client.connected ? Unplug : Plug" :size="14" aria-hidden="true" />
                {{ pending.has(client.id) ? "Actualizando…" : client.connected ? "Desconectar" : "Conectar" }}
              </button>
              <p v-if="clientErrors[client.id]" class="pref-mcp-error">{{ clientErrors[client.id] }}</p>
            </li>
          </ul>
        </section>
      </div>
    </div></Modal
  >
</template>

<style scoped>
.preferences {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
nav {
  flex-direction: column;
  display: flex;
  gap: 4px;
  border-right: 1px solid var(--border);
  position: sticky;
  top: 0;
  background: var(--bg);
}
nav select.field {
  display: none;
}
nav button {
  padding: 8px 12px;
  color: var(--muted);
  text-align: left;
  border-left: 2px solid transparent;
  font-size: 13px;
}
nav button:hover {
  background: var(--surface);
}
nav button[aria-pressed="true"] {
  color: var(--primary);
  border-color: currentColor;
  background: var(--primary-soft);
  font-weight: 600;
}
.settings {
  min-width: 0;
  overflow-wrap: anywhere;
  padding: 6px 4px;
}
.pref-section select {
  max-width: 100%;
}

.pref-section + .pref-section {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}
.pref-section h3 {
  margin: 0 0 4px;
  font-size: 14px;
}
.pref-help {
  margin: 0 0 10px;
  color: var(--muted);
  font-size: 13px;
}
.pref-options {
  display: grid;
  gap: 2px;
}
.pref-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
}
.pref-option:hover {
  background: var(--surface);
}
.pref-option:has(input:checked) {
  background: var(--primary-soft);
}
.pref-option input {
  accent-color: var(--primary);
  margin: 0;
  flex-shrink: 0;
}

.pref-mcp-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
}
.pref-mcp-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
}
.pref-mcp-row:hover {
  background: var(--surface);
}
.pref-mcp-name {
  flex: 1;
  min-width: min(120px, 100%);
  display: flex;
  flex-direction: column;
}
.pref-mcp-hint {
  font-size: 11px;
  color: var(--muted);
}
.pref-mcp-status {
  font-size: 12px;
  color: var(--muted);
  flex-shrink: 0;
}
.pref-mcp-status.connected {
  color: var(--success);
  font-weight: 600;
}
.pref-mcp-row .btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.pref-mcp-error {
  flex-basis: 100%;
  margin: 0;
  color: var(--danger);
  font-size: 12px;
}
@media (max-width: 680px), (max-height: 440px) {
  .preferences {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
  nav {
    top: -1px;
    z-index: 1;
    border: 0;
    padding-bottom: 8px;
  }
  nav select.field {
    display: block;
  }
  nav button {
    display: none;
  }
}
</style>
