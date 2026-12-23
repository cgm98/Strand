<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { Clipboard, Lightbulb, MessageCircle, Plus, ScanSearch, Sparkles } from "lucide-vue-next";
import Modal from "./Modal.vue";
import { api, errorMessage, type McpClientStatus, type Note } from "../lib/api";

import { useNotesStore } from "../stores/notes";
import { isProtected } from "../lib/library";
const store = useNotesStore();
const contextSearch = ref("");
const contextIds = ref<string[]>([]);
const model = ref("llama3.2");
type ActionId = "create" | "review" | "ask" | "expand";

const props = defineProps<{ note?: Note; noteCount: number }>();
const emit = defineEmits<{
  (e: "close"): void;
  (e: "create-note", title: string, body: string): void;
  (e: "insert", text: string): void;
  (e: "notify", type: "success" | "error" | "info", text: string): void;
}>();

const action = ref<ActionId>(props.note ? "review" : "create");
const question = ref("");
const responses = ref<Partial<Record<ActionId, string>>>({});
const response = computed({
  get: () => responses.value[action.value] ?? "",
  set: (text: string) => {
    responses.value[action.value] = text;
  },
});
const draftTitle = ref("");
const clients = ref<McpClientStatus[]>([]);
const loadingClients = ref(true);
const clientId = ref("");
const busy = ref(false);
const failure = ref("");

watch(action, () => {
  failure.value = "";
});

const actions: { id: ActionId; label: string; description: string; icon: typeof Sparkles }[] = [
  { id: "create", label: "Crear nota", description: "Convierte una idea o tema en una nota estructurada.", icon: Plus },
  { id: "review", label: "Revisar nota", description: "Detecta vacíos, errores, conceptos confusos y próximos pasos.", icon: ScanSearch },
  { id: "ask", label: "Preguntar a la IA", description: "Consulta el contexto y recibe una respuesta con referencias.", icon: MessageCircle },
  { id: "expand", label: "Expandir estudio", description: "Encuentra temas relacionados, fuentes y conexiones para seguir.", icon: Lightbulb },
];

const available = computed(() => clients.value.filter((client) => client.id !== "claude-desktop" && client.installed));
const noteContext = computed(() => {
  if (!props.note) return "No hay una nota abierta. Trabaja con la idea que escriba la persona.";
  return `Nota actual: ${props.note.title}\n\n${props.note.body.slice(0, 12000)}`;
});

const prompt = computed(() => {
  const instruction = {
    create: `Crea una nota de estudio completa a partir de esta idea: ${question.value || "[escribe aquí el tema o idea]"}. Devuelve primero una línea TITLE: con un título claro y después Markdown listo para guardar. Incluye definición, ideas clave, ejemplos, dudas abiertas y enlaces [[a notas relacionadas]] cuando tenga sentido.`,
    review:
      "Revisa esta nota como tutor experto. Señala afirmaciones dudosas, conceptos incompletos, contradicciones, preguntas que conviene responder y una lista priorizada de mejoras. No edites la nota todavía.",
    ask: `Responde esta pregunta usando la nota y el contexto disponible: ${question.value || "[escribe aquí tu pregunta]"}. Distingue hechos de inferencias, cita qué parte de la nota usaste y sugiere referencias o búsquedas concretas si falta evidencia.`,
    expand:
      "Ayúdame a expandir mi área de estudio. Propón temas relacionados, prerrequisitos, conexiones con otras notas, autores o fuentes para investigar y un plan de siguientes pasos. Evita inventar referencias: marca lo que deba verificarse.",
  }[action.value];
  return `Actúa como copiloto de estudio dentro de Strand. Responde solo con el contenido solicitado; no uses herramientas ni modifiques archivos. Hay ${props.noteCount} notas en el espacio.\n\n${instruction}\n\nCONTEXTO:\n${noteContext.value}`;
});

async function loadClients() {
  try {
    clients.value = await api.listMcpClients();
    clientId.value = available.value.find((client) => client.connected)?.id ?? available.value[0]?.id ?? "ollama";
  } catch (e) {
    emit("notify", "info", `No se pudo consultar el estado de los clientes: ${errorMessage(e)}`);
  } finally {
    loadingClients.value = false;
  }
}

async function generate() {
  busy.value = true;
  failure.value = "";
  response.value = "";
  try {
    const extra = await Promise.all(
      contextIds.value.slice(0, 5).map(async (id) => {
        const note = await store.ensureNote(id);
        if (isProtected(note.body)) throw Error("Quita las notas protegidas del contexto.");
        return note.title + "\n" + note.body.slice(0, 6000);
      }),
    );
    const client = clientId.value === "ollama" ? "ollama:" + model.value.trim() : clientId.value;
    response.value = await api.askAi(client, [prompt.value, ...extra].join("\n\n"));
    if (action.value === "create") createFromResponse();
  } catch (e) {
    failure.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}

function createFromResponse() {
  const body = response.value.trim();
  if (!body) return;
  const title = draftTitle.value.trim() || (body.match(/^TITLE:\s*(.+)$/im)?.[1]?.trim() ?? "Nota creada con IA");
  const cleanBody = body.replace(/^TITLE:\s*.+\n?/im, "").trim();
  emit("create-note", title, cleanBody || body);
}

function insertResponse() {
  if (response.value.trim()) emit("insert", `\n\n## Aporte de IA\n\n${response.value.trim()}\n`);
}

onMounted(loadClients);
</script>

<template>
  <Modal title="Copiloto de estudio" size="lg" placement="top" @close="emit('close')">
    <div class="ai-copilot">
      <div class="ai-intro">
        <div class="ai-intro-icon"><Sparkles :size="18" aria-hidden="true" /></div>
        <div>
          <p class="ai-kicker">Strand + IA</p>
          <p class="ai-help">Elige una acción y un cliente de IA instalado. La nota abierta se incluye como contexto.</p>
        </div>
      </div>

      <div class="ai-actions" role="tablist" aria-label="Acciones del copiloto">
        <button
          v-for="item in actions"
          :key="item.id"
          type="button"
          class="ai-action"
          :class="{ selected: action === item.id }"
          role="tab"
          :disabled="busy"
          :aria-selected="action === item.id"
          @click="action = item.id"
        >
          <component :is="item.icon" :size="16" aria-hidden="true" />
          <span
            ><strong>{{ item.label }}</strong
            ><small>{{ item.description }}</small></span
          >
        </button>
      </div>

      <label v-if="action === 'create' || action === 'ask'" class="ai-field">
        {{ action === "create" ? "Idea o tema" : "Pregunta" }}
        <textarea
          v-model="question"
          :disabled="busy"
          rows="2"
          :placeholder="action === 'create' ? 'Ej.: teoría de grafos para entender redes neuronales' : 'Ej.: ¿qué relación tiene esto con…?'"
        />
      </label>

      <div class="ai-context"><strong>Contexto incluido:</strong> {{ note ? `«${note.title}» y hasta 12 000 caracteres` : "sin nota abierta" }}</div>
      <details>
        <summary>Incluir otras notas ({{ contextIds.length }} de 5)</summary>
        <p>El cliente elegido recibirá hasta 6000 caracteres de cada nota adicional.</p>
        <input v-model="contextSearch" type="search" class="field" aria-label="Buscar notas adicionales" placeholder="Buscar notas…" />
        <div role="group" aria-label="Notas adicionales" class="context-list">
          <label
            v-for="item in store.files.filter((f) => f.id !== note?.id && f.name.toLocaleLowerCase().includes(contextSearch.trim().toLocaleLowerCase()))"
            :key="item.id"
          >
            <input v-model="contextIds" type="checkbox" :value="item.id" :disabled="busy || (contextIds.length >= 5 && !contextIds.includes(item.id))" />{{
              item.name
            }}
          </label>
        </div>
      </details>
      <label class="ai-field"
        >Cliente de IA
        <select v-model="clientId" :disabled="busy">
          <option value="ollama">Ollama local</option>
          <option v-for="client in available" :key="client.id" :value="client.id">{{ client.name }}</option>
        </select>
      </label>
      <label v-if="clientId === 'ollama'" class="ai-field">Modelo instalado<input v-model="model" class="field" placeholder="llama3.2" /></label>
      <p v-if="!loadingClients && !available.length && clientId !== 'ollama'" class="ai-client-status">
        Instala e inicia sesión en Codex CLI, Claude Code o Gemini CLI para usar el copiloto.
      </p>
      <p v-if="failure" role="alert">{{ failure }}</p>
      <button
        type="button"
        class="btn primary"
        :disabled="busy || !clientId || ((action === 'create' || action === 'ask') && !question.trim())"
        @click="generate"
      >
        {{ busy ? "Generando…" : action === "create" ? "Crear nota con IA" : "Consultar IA" }}
      </button>

      <section v-if="response" class="ai-response" aria-labelledby="ai-response-title">
        <div class="ai-prompt-label"><span id="ai-response-title">Respuesta de la IA</span></div>
        <textarea v-model="response" rows="8" placeholder="Pega aquí la respuesta de Claude, Codex o Gemini…" />
        <div class="ai-response-actions">
          <button v-if="action === 'create'" type="button" class="btn primary" :disabled="!response.trim()" @click="createFromResponse">
            <Plus :size="14" /> Crear nota
          </button>
          <button v-else type="button" class="btn primary" :disabled="!response.trim() || !note" @click="insertResponse">
            <Clipboard :size="14" /> Insertar al final de la nota
          </button>
        </div>
      </section>
    </div>
  </Modal>
</template>

<style scoped>
.ai-copilot {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
}
.ai-intro {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 11px;
  border-radius: 8px;
  background: var(--primary-soft);
}
.ai-intro-icon {
  display: grid;
  place-items: center;
  color: var(--primary);
}
.ai-kicker {
  margin: 0 0 2px;
  font-weight: 700;
}
.ai-help {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
.ai-actions {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.ai-action {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  text-align: left;
  padding: 9px;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--muted);
}
.ai-action svg {
  flex: none;
}
.ai-action:hover,
.ai-action.selected {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--fg);
}
.ai-action strong,
.ai-action small {
  display: block;
}
.ai-action strong {
  font-size: 12px;
}
.ai-action small {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.3;
}
.ai-field,
.ai-response {
  display: grid;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
}
.ai-field textarea,
.ai-response textarea,
.ai-title {
  width: 100%;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  resize: vertical;
}
.ai-context,
.ai-client-status {
  color: var(--muted);
  font-size: 11px;
}
.ai-prompt-label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  font-weight: 600;
}
.ai-prompt-label .btn {
  font-size: 11px;
  min-height: 28px;
}
.ai-prompt {
  width: 100%;
  padding: 9px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--muted);
  font: 11px/1.45 var(--font-mono);
  resize: vertical;
}
.ai-client-status {
  display: flex;
  align-items: center;
  gap: 5px;
}
.ai-client-status svg {
  vertical-align: middle;
}
.ai-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
}
.ai-muted {
  color: var(--muted);
  font-size: 11px;
  font-weight: 400;
}
.ai-response {
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.ai-response-actions {
  display: flex;
  justify-content: flex-end;
}
.ai-response-actions .btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
@media (max-width: 700px) {
  .ai-actions {
    grid-template-columns: repeat(2, 1fr);
  }
}

.context-list {
  max-height: 160px;
  overflow: auto;
  margin-top: 5px;
}
.context-list label {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 6px;
  padding: 6px;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.context-list label:hover {
  background: var(--surface);
}
.context-list label:has(:checked) {
  background: var(--primary-soft);
  color: var(--primary);
}
.context-list label:has(:disabled) {
  opacity: 0.6;
  cursor: not-allowed;
}
.context-list input {
  accent-color: var(--primary);
}
.context-list:empty::before {
  content: "Sin coincidencias";
  color: var(--muted);
}
@media (max-width: 480px) {
  .ai-actions {
    grid-template-columns: 1fr;
  }
  .ai-action {
    align-items: center;
  }
}
</style>
