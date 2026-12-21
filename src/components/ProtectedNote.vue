<script setup lang="ts">
import { ref } from "vue";
import { LockKeyhole } from "lucide-vue-next";
import Modal from "./Modal.vue";
import { api, errorMessage, type Note } from "../lib/api";
import { isProtected } from "../lib/library";
const props = defineProps<{ note: Note }>();
const emit = defineEmits<{ close: []; saved: [note: Note] }>();
const password = ref(""),
  confirmation = ref(""),
  body = ref<string>(),
  initial = ref(""),
  busy = ref(false),
  error = ref("");
const locked = isProtected(props.note.body);
function close() {
  if (busy.value) return;
  if (body.value !== undefined && body.value !== initial.value && !window.confirm("¿Descartar la edición sin guardar?")) return;
  emit("close");
}
async function submit() {
  if (busy.value) return;
  error.value = "";
  busy.value = true;
  try {
    if (locked && body.value === undefined) {
      body.value = await api.protectedRead(props.note.id, password.value);
      initial.value = body.value;
    } else {
      if (!locked && confirmation.value !== password.value) {
        error.value = "Las contraseñas no coinciden.";
        return;
      }
      const result = await api.protectedSave(props.note.id, props.note.version, password.value, body.value);
      password.value = "";
      body.value = undefined;
      emit("saved", result);
    }
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal :title="note.title" :size="body === undefined ? 'sm' : 'lg'" @close="close">
    <form @submit.prevent="submit">
      <template v-if="body === undefined">
        <LockKeyhole :size="24" />
        <p v-if="!locked">
          Se cifrarán el cuerpo y sus versiones en Strand. El título, las etiquetas, los adjuntos y las copias anteriores de Git o ZIP seguirán visibles. Guarda
          tu contraseña en un lugar seguro. No se puede recuperar.
        </p>
        <input
          v-model="password"
          type="password"
          :autocomplete="locked ? 'current-password' : 'new-password'"
          minlength="12"
          placeholder="Contraseña de 12 caracteres o más"
          required
        />
        <input v-if="!locked" v-model="confirmation" type="password" autocomplete="new-password" placeholder="Repite la contraseña" required />
      </template>
      <template v-else
        ><small>Edición Markdown privada. Guarda antes de cerrar la aplicación.</small
        ><textarea v-model="body" :disabled="busy" rows="16" spellcheck="false" aria-label="Contenido protegido" />
      </template>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="busy" class="btn primary">
        {{ busy ? "Procesando…" : body !== undefined ? "Guardar y bloquear" : locked ? "Desbloquear" : "Cifrar nota" }}
      </button>
    </form></Modal
  >
</template>
<style scoped>
form {
  display: grid;
  gap: 12px;
}
textarea,
input {
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--fg);
}
textarea {
  font: 15px/1.6 var(--font-mono);
  resize: vertical;
}
p {
  line-height: 1.6;
}
</style>
