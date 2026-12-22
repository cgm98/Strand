<script setup lang="ts">
// Visor a pantalla completa de una imagen. Sobre <dialog> nativo: Esc cierra
// y el foco vuelve a donde estaba.
import { onBeforeUnmount, onMounted, ref } from "vue";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut, RefreshCcw } from "lucide-vue-next";
import { useZoomPan } from "../composables/useZoomPan";

const props = defineProps<{ src: string; alt: string; sequence?: boolean }>();
const emit = defineEmits<{ close: []; step: [delta: number] }>();
const dialog = ref<HTMLDialogElement>();
const zoomImg = ref<HTMLElement>();
const viewport = ref<HTMLElement>();
const zoom = useZoomPan(viewport, {
  contentSize() {
    const img = zoomImg.value;
    if (img) return { width: img.clientWidth, height: img.clientHeight };
  },
});
const previous = document.activeElement as HTMLElement | null;

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => {
  dialog.value?.close();
  previous?.focus?.();
});

function step(delta: number) {
  zoom.reset();
  emit("step", delta);
}
function onKey(event: KeyboardEvent) {
  if (props.sequence && zoom.state.scale === 1 && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
  } else zoom.onKeydown(event);
}
function onViewportClick(event: MouseEvent) {
  if (event.target === event.currentTarget) emit("close");
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="lightbox" :aria-label="alt ? `Imagen ampliada: ${alt}` : 'Imagen ampliada'" @cancel.prevent="emit('close')" @keydown="onKey">
      <div
        ref="viewport"
        class="lightbox-viewport"
        @click="onViewportClick"
        @wheel="zoom.onWheel"
        @lostpointercapture="zoom.onPointerUp"
        @pointermove="zoom.onPointerMove"
        @pointerup="zoom.onPointerUp"
        @pointercancel="zoom.onPointerUp"
        @dblclick="zoom.onDoubleClick"
      >
        <figure class="lightbox-figure">
          <div class="lightbox-canvas" :style="zoom.transformStyle()">
            <img ref="zoomImg" :src="src" :alt="alt" draggable="false" @pointerdown="zoom.onPointerDown" />
          </div>
          <figcaption v-if="alt" @wheel.stop @dblclick.stop>{{ alt }}</figcaption>
        </figure>
      </div>
      <div class="lightbox-toolbar">
        <button v-if="sequence" type="button" aria-label="Imagen anterior" @click="step(-1)"><ChevronLeft :size="18" /></button>
        <button type="button" aria-label="Alejar" title="Alejar (-)" @click="zoom.zoomOut">
          <ZoomOut :size="18" aria-hidden="true" />
        </button>
        <span class="lightbox-zoom-level" aria-live="polite">{{ Math.round(zoom.state.scale * 100) }}%</span>
        <button type="button" aria-label="Acercar" title="Acercar (+)" @click="zoom.zoomIn">
          <ZoomIn :size="18" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Restablecer zoom" title="Restablecer zoom (0)" @click="zoom.reset">
          <RefreshCcw :size="18" aria-hidden="true" />
        </button>
        <button v-if="sequence" type="button" aria-label="Imagen siguiente" @click="step(1)"><ChevronRight :size="18" /></button>
      </div>
      <button type="button" class="lightbox-close" aria-label="Cerrar" title="Cerrar (Esc)" @click="emit('close')">
        <X :size="20" aria-hidden="true" />
      </button>
    </dialog>
  </Teleport>
</template>

<style>
.lightbox {
  width: 100vw;
  height: 100vh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  position: relative;
}
.lightbox::backdrop {
  background: rgb(0 0 0 / 0.82);
}
.lightbox-viewport {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
}
.lightbox-figure {
  margin: 0;
  width: 100%;
  height: 100%;
  overflow: clip;
  user-select: none;
  pointer-events: none;
}
.lightbox-canvas {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
}
.lightbox-figure img {
  max-width: calc(100vw - 64px);
  max-height: calc(max(40vh, 100vh - 250px));
  object-fit: contain;
  border-radius: 6px;
  background: #fff;
  pointer-events: auto;
}
.lightbox-figure figcaption {
  position: absolute;
  bottom: 76px;
  left: 10%;
  width: 80%;
  max-height: 3em;
  overflow: auto;
  overflow-wrap: anywhere;
  background: rgb(0 0 0 / 0.65);
  border-radius: 6px;
  pointer-events: auto;
  color: #f1f1f1;
  font-size: 14px;
  text-align: center;
}
.lightbox-close {
  position: fixed;
  top: 16px;
  right: 16px;
  display: inline-flex;
  padding: 8px;
  border-radius: 999px;
  color: #fff;
  background: rgb(255 255 255 / 0.12);
}
.lightbox-close:hover {
  background: rgb(255 255 255 / 0.24);
}
.lightbox-toolbar {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  border-radius: 10px;
  background: rgb(0 0 0 / 0.55);
}
.lightbox-toolbar button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 7px;
  color: #fff;
  background: rgb(255 255 255 / 0.12);
}
.lightbox-toolbar button:hover {
  background: rgb(255 255 255 / 0.24);
}
.lightbox-zoom-level {
  min-width: 3.2em;
  text-align: center;
  font-size: 12px;
  position: absolute;
  bottom: 76px;
  left: 10%;
  width: 80%;
  max-height: 3em;
  overflow: auto;
  overflow-wrap: anywhere;
  background: rgb(0 0 0 / 0.65);
  border-radius: 6px;
  pointer-events: auto;
  color: #f1f1f1;
}
</style>
