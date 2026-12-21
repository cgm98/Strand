<script setup lang="ts">
// Preferencias generales (no de apariencia: eso tiene su propio diálogo).
import { onMounted, reactive, ref } from "vue";
import { library } from "../lib/library";
import { Plug, Unplug } from "lucide-vue-next";
import { AUTOSAVE_DELAYS, usePreferences } from "../composables/usePreferences";
import { api, errorMessage, type McpClientStatus } from "../lib/api";
import Modal from "./Modal.vue";
import GithubSettings from "./GithubSettings.vue";

const emit = defineEmits<{ (e: "close"): void }>();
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
  <Modal title="Preferencias" size="md" @close="emit('close')">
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

    <section class="pref-section"><GithubSettings /></section>
    <section class="pref-section" aria-labelledby="pref-mcp">
      <h3 id="pref-mcp">Conectar con IA</h3>
      <p class="pref-help">
        Deja que Claude, Codex o Gemini lean y editen tus notas directamente, vía un servidor MCP local (<code>strand-mcp</code>). Conectar agrega la entrada en
        el archivo de configuración de cada herramienta; no se toca nada más de ese archivo.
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
  </Modal>
</template>

<style scoped>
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
  min-width: 0;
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
</style>
