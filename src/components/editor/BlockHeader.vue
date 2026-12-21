<script setup lang="ts">
// Barra superior de un bloque de código renderizado (estilo chat de IA: etiqueta a
// la izquierda, acciones a la derecha). La monta `liveDecorations.ts` dentro del
// widget de vista previa; «Eliminar» borra el bloque completo del documento.
// También la usa MermaidRenderer.vue (slot «extra» para «Ampliar»): antes tenía
// su propia barra con el mismo marcado y el mismo CSS copiado a mano.
import { onBeforeUnmount, ref } from "vue";
import LanguagePicker from "./LanguagePicker.vue";
import { useToast } from "../../composables/useToast";
import { GripVertical, Check, Copy, Pencil, Trash2, WrapText, ListOrdered, ChevronDown, ChevronRight } from "lucide-vue-next";

const props = defineProps<{ codeBlock?: boolean; label?: string; copyText: string; copyTitle?: string; editTitle?: string; removeTitle?: string }>();
const emit = defineEmits<{
  (e: "language", value: string): void;
  (e: "numbers", value: boolean): void;
  (e: "wrap", value: boolean): void;
  (e: "collapse", value: boolean): void;
  (e: "edit"): void;
  (e: "remove"): void;
}>();

const numbers = ref(false);
const wrap = ref(false);
const collapsed = ref(false);
const copied = ref(false);
let timer: ReturnType<typeof setTimeout>;
onBeforeUnmount(() => clearTimeout(timer));

async function copy() {
  try {
    await navigator.clipboard.writeText(props.copyText);
  } catch {
    copied.value = false;
    useToast().error("No se pudo copiar al portapapeles");
    return;
  }
  copied.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => (copied.value = false), 1500);
}
</script>

<template>
  <div class="cm-block-header" role="toolbar" aria-label="Acciones del bloque">
    <button type="button" class="card-grip" aria-label="Mover bloque" title="Arrastra para mover o pulsa para ver acciones"><GripVertical :size="16" /></button>
    <button
      v-if="codeBlock"
      type="button"
      :aria-expanded="!collapsed"
      :title="collapsed ? 'Mostrar código' : 'Plegar código'"
      @click="
        collapsed = !collapsed;
        emit('collapse', collapsed);
      "
    >
      <component :is="collapsed ? ChevronRight : ChevronDown" :size="15" />
    </button>
    <LanguagePicker v-if="codeBlock && label !== undefined" :value="label" @choose="emit('language', $event)" />
    <span v-else-if="label" class="cm-block-label">{{ label }}</span>
    <span class="cm-block-spacer"></span>
    <slot name="extra" />
    <button
      v-if="codeBlock"
      type="button"
      title="Numerar líneas"
      aria-label="Numerar líneas"
      :aria-pressed="numbers"
      @click="
        numbers = !numbers;
        emit('numbers', numbers);
      "
    >
      <ListOrdered :size="15" />
    </button>
    <button
      v-if="codeBlock"
      type="button"
      title="Ajustar líneas"
      aria-label="Ajustar líneas"
      :aria-pressed="wrap"
      @click="
        wrap = !wrap;
        emit('wrap', wrap);
      "
    >
      <WrapText :size="15" />
    </button>
    <button type="button" :aria-label="copied ? 'Copiado' : (copyTitle ?? 'Copiar')" :title="copied ? 'Copiado' : (copyTitle ?? 'Copiar')" @click="copy">
      <Check v-if="copied" :size="14" aria-hidden="true" />
      <Copy v-else :size="14" aria-hidden="true" />
    </button>
    <button type="button" :aria-label="editTitle ?? 'Editar'" :title="editTitle ?? 'Editar'" @click="emit('edit')">
      <Pencil :size="14" aria-hidden="true" />
    </button>
    <button type="button" class="danger" :aria-label="removeTitle ?? 'Eliminar bloque'" :title="removeTitle ?? 'Eliminar bloque'" @click="emit('remove')">
      <Trash2 :size="14" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.cm-block-header {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px;
  flex-wrap: wrap;
}
.cm-block-label {
  font-size: 11px;
  color: var(--muted);
  font-family: var(--font-mono);
}
.cm-block-spacer {
  flex: 1;
}
/* `:slotted()` para que el botón «extra» que pasa MermaidRenderer.vue (p. ej.
   «Ampliar») se vea idéntico a los que renderiza este propio componente: el
   contenido de un slot lleva el atributo de scope del padre, no el de aquí,
   así que un selector sin `:slotted()` no lo alcanzaría. */
.cm-block-header > button:not(.language-trigger),
.cm-block-header :slotted(button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 5px;
  color: var(--muted);
}
.cm-block-header > button:not(.language-trigger):hover,
.cm-block-header :slotted(button:hover) {
  color: var(--fg);
  background: var(--surface-2);
}
.cm-block-header > button:not(.language-trigger).danger:hover,
.cm-block-header :slotted(button.danger:hover) {
  color: var(--danger);
}
</style>
