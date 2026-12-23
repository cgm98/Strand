<script setup lang="ts">
// Diálogo modal sobre <dialog> nativo: showModal() atrapa el foco, Esc lo cierra
// y el resto de la página queda inerte para lectores de pantalla.
// Se monta con v-if: al desmontarse, el diálogo desaparece.
import { onBeforeUnmount, onMounted, ref, useId } from "vue";
import { X, Maximize2, Minimize2 } from "lucide-vue-next";

withDefaults(defineProps<{ title: string; expandable?: boolean; size?: "sm" | "md" | "lg"; placement?: "center" | "top" }>(), {
  size: "md",
  placement: "center",
});
const emit = defineEmits<{ (e: "close"): void; (e: "keydown", event: KeyboardEvent): void }>();
const dialog = ref<HTMLDialogElement>();
const expanded = ref(false);
const titleId = useId();
// Devolver el foco a donde estaba al cerrar (WebKitGTK no siempre lo hace solo).
const previous = document.activeElement as HTMLElement | null;

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => {
  dialog.value?.close();
  previous?.focus?.();
});
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="modal"
      :class="[`modal-${size}`, `modal-${placement}`, { 'modal-expandable': expandable, 'modal-expanded': expanded }]"
      :aria-labelledby="titleId"
      @keydown="emit('keydown', $event)"
      @cancel.prevent="emit('close')"
      @click.self="emit('close')"
    >
      <div class="modal-card">
        <header class="modal-header">
          <h2 :id="titleId">{{ title }}</h2>
          <button
            v-if="expandable"
            class="icon-btn"
            type="button"
            :aria-label="expanded ? 'Restaurar tamaño' : 'Expandir'"
            :title="expanded ? 'Restaurar tamaño' : 'Expandir'"
            @click="expanded = !expanded"
          >
            <component :is="expanded ? Minimize2 : Maximize2" :size="16" />
          </button>
          <button type="button" class="icon-btn" aria-label="Cerrar" @click="emit('close')"><X :size="16" aria-hidden="true" /></button>
        </header>
        <div class="modal-body"><slot /></div>
        <footer v-if="$slots.footer" class="modal-footer"><slot name="footer" /></footer>
      </div>
    </dialog>
  </Teleport>
</template>

<style>
.modal {
  --modal-limit: min(760px, 82vh);
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--fg);
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 32px);
  overflow: visible;
}
.modal::backdrop {
  background: rgb(0 0 0 / 0.45);
}
.modal-top {
  margin-top: 12vh;
  --modal-limit: min(720px, 76vh);
}
.modal-sm .modal-card {
  width: 420px;
}
.modal-md .modal-card {
  width: 560px;
}
.modal-lg .modal-card {
  width: 880px;
}
.modal-card {
  display: flex;
  flex-direction: column;
  max-width: 100%;
  max-height: min(var(--modal-limit), 100vh - 32px);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow);
  overflow: hidden;
}
.modal-expandable .modal-card {
  width: min(1180px, 94vw);
  --modal-limit: min(840px, 86vh);
  height: var(--modal-limit);
}
.modal-expanded .modal-card {
  width: calc(100vw - 32px);
  --modal-limit: calc(100vh - 32px);
  height: var(--modal-limit);
}
.modal-body:has(> [role="listbox"]) {
  display: flex;
  flex-direction: column;
}
.modal-body:has(> [role="listbox"]) > :not([role="listbox"]) {
  flex: none;
}
.modal-body > [role="listbox"]:not(:empty) {
  min-height: 4rem;
}
.modal-expandable .modal-body {
  display: flex;
  flex-direction: column;
  flex: 1;
}
.modal-expandable .modal-header h2 {
  margin-right: auto;
}
.modal-header,
.modal-footer {
  flex: none;
}
.modal-header h2,
.modal-body,
.modal-footer {
  min-width: 0;
  overflow-wrap: anywhere;
}
.modal-body {
  overscroll-behavior: contain;
  scroll-padding-block: 12px;
}
.modal :is(.btn, .field) {
  max-width: 100%;
}
.modal .btn {
  white-space: normal;
}
.modal-body > :first-child:is(p, h3) {
  margin-top: 0;
}
.modal-body > :last-child:is(p, ul) {
  margin-bottom: 0;
}
.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 12px 12px 18px;
  border-bottom: 1px solid var(--border);
}
.modal-header h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}
.modal-body {
  padding: 16px 18px;
  overflow: auto;
  min-height: 0;
}
.modal-footer {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--border);
  background: var(--surface);
}
@media (max-height: 520px), (max-width: 540px) {
  .modal-header,
  .modal-footer {
    padding: 8px 12px;
    gap: 6px;
  }
  .modal-body {
    padding: 12px;
  }
}
@media (max-height: 420px) {
  .modal-top {
    margin-top: 5vh;
    --modal-limit: 90vh;
  }
  .modal-footer {
    max-height: 30vh;
    overflow: auto;
  }
}
</style>
