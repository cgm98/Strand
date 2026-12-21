<script setup lang="ts">
import { ref } from "vue";
import { GitBranch, ExternalLink } from "lucide-vue-next";
import { openUrl } from "@tauri-apps/plugin-opener";
import { library } from "../lib/library";
import { api, errorMessage } from "../lib/api";
defineProps<{ disabled?: boolean }>();
const repo = ref(library.github?.repo ?? ""),
  busy = ref(false),
  error = ref(""),
  editing = ref(!library.github);
async function link() {
  busy.value = true;
  error.value = "";
  try {
    library.github = await api.githubVerify(repo.value);
    editing.value = false;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
function unlink() {
  library.github = null;
  repo.value = "";
  editing.value = true;
  error.value = "";
}
</script>
<template>
  <fieldset :disabled="disabled || busy">
    <legend><GitBranch :size="16" /> GitHub</legend>
    <template v-if="library.github">
      <strong>@{{ library.github.account }} · Privado</strong>
      <button class="btn repo" @click="openUrl('https://github.com/' + library.github.repo)">{{ library.github.repo }} <ExternalLink :size="14" /></button>
      <span>Rama · {{ library.github.branch }}</span>
      <div>
        <button class="btn" @click="editing = !editing">{{ editing ? "Cancelar" : "Cambiar destino" }}</button>
        <button class="btn" @click="unlink">Desvincular</button>
      </div>
    </template>
    <form v-if="editing" @submit.prevent="link">
      <p>Usa la cuenta activa de GitHub CLI. Si aún no iniciaste sesión, ejecuta en tu terminal</p>
      <code>gh auth login --hostname github.com --web</code>
      <label>Repositorio privado<input v-model.trim="repo" placeholder="usuario/mis-notas" required autocomplete="off" /></label>
      <button class="btn primary" :disabled="!repo">{{ busy ? "Verificando…" : "Verificar y vincular" }}</button>
      <button type="button" class="btn" @click="openUrl('https://cli.github.com/')">Instalar gh</button>
      <p v-if="error" role="alert">{{ error }}</p>
    </form>
    <small>Vincular el destino no sube notas. Cada subida requiere tu confirmación.</small>
  </fieldset>
</template>
<style scoped>
fieldset {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px;
  display: grid;
  gap: 9px;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 13px;
}
legend {
  font-weight: 600;
  padding: 0 6px;
}
svg {
  vertical-align: middle;
}
.repo {
  justify-self: start;
  white-space: normal;
  word-break: break-all;
}
code,
input {
  display: block;
  padding: 9px;
  background: var(--surface);
  border-radius: 6px;
  color: var(--fg);
  margin: 6px 0 12px;
  width: 100%;
  box-sizing: border-box;
  user-select: text;
}
input {
  border: 1px solid var(--border);
}
p {
  margin: 0 0 6px;
}
small {
  opacity: 0.8;
}
[role="alert"] {
  margin-top: 8px;
  color: var(--danger);
}
</style>
