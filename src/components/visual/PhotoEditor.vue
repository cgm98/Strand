<script setup lang="ts">
import { ref, reactive, onMounted, onBeforeUnmount, watch } from "vue";
import { RotateCw, RotateCcw } from "lucide-vue-next";
import { api, errorMessage } from "../../lib/api";
import Modal from "../Modal.vue";
const props = defineProps<{ name: string }>();
const emit = defineEmits<{ close: []; copy: [file: Blob] }>();
const preview = ref<HTMLCanvasElement>(),
  error = ref(""),
  ready = ref(false),
  working = ref(false);
const defaults = { rotation: 0, ratio: 0, x: 50, y: 50, zoom: 100, quality: 88, format: "image/jpeg", scale: 100 };
const state = reactive({ ...defaults });
const image = new Image();
let alive = true;
function paint(target: HTMLCanvasElement, small: boolean) {
  const sw = image.naturalWidth,
    sh = image.naturalHeight;
  const ratio = state.ratio || sw / sh;
  const width = (Math.min(sw, sh * ratio) * 100) / state.zoom,
    height = width / ratio;
  const k = small ? Math.min(1, 1100 / Math.max(width, height)) : state.scale / 100;
  const w = Math.max(1, Math.round(width * k)),
    h = Math.max(1, Math.round(height * k));
  target.width = state.rotation % 2 ? h : w;
  target.height = state.rotation % 2 ? w : h;
  const ctx = target.getContext("2d")!;
  if (state.format === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, target.width, target.height);
  }
  ctx.translate(target.width / 2, target.height / 2);
  ctx.rotate((state.rotation * Math.PI) / 2);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, ((sw - width) * state.x) / 100, ((sh - height) * state.y) / 100, width, height, -w / 2, -h / 2, w, h);
}
onMounted(async () => {
  let url = "";
  try {
    const data = await api.mediaBytes(props.name);
    if (!alive) return;
    url = URL.createObjectURL(new Blob([data]));
    image.src = url;
    await image.decode();
    if (!preview.value || !alive) return;
    if (image.naturalWidth * image.naturalHeight > 40000000) throw Error("La imagen supera los 40 megapíxeles.");
    if (props.name.endsWith(".png")) state.format = "image/png";
    paint(preview.value, true);
    ready.value = true;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
});
onBeforeUnmount(() => (alive = false));
watch(state, () => {
  if (ready.value && preview.value) paint(preview.value, true);
});
function copy() {
  working.value = true;
  const out = document.createElement("canvas");
  try {
    paint(out, false);
    out.toBlob(
      (blob) => {
        working.value = false;
        if (!alive) return;
        if (!blob || blob.size > 20971520) {
          error.value = "Reduce el tamaño de la imagen para guardar una copia de hasta 20 MB.";
          return;
        }
        emit("copy", blob);
      },
      state.format,
      state.quality / 100,
    );
  } catch (e) {
    working.value = false;
    error.value = errorMessage(e);
  }
}
</script>
<template>
  <Modal title="Editar imagen" size="lg" @close="emit('close')">
    <div class="photo-edit">
      <canvas ref="preview" />
      <div class="adjustments">
        <label
          >Recorte<select v-model.number="state.ratio" class="field">
            <option :value="0">Original</option>
            <option :value="1">Cuadrado</option>
            <option :value="4 / 3">4 ∶ 3</option>
            <option :value="16 / 9">16 ∶ 9</option>
            <option :value="9 / 16">9 ∶ 16</option>
          </select></label
        >
        <label>Acercar<input v-model.number="state.zoom" type="range" min="100" max="400" /></label>
        <label>Horizontal<input v-model.number="state.x" type="range" min="0" max="100" /></label>
        <label>Vertical<input v-model.number="state.y" type="range" min="0" max="100" /></label>
        <div>
          <button class="icon-btn" title="Girar a la izquierda" @click="state.rotation--"><RotateCcw :size="16" /></button
          ><button class="icon-btn" title="Girar a la derecha" @click="state.rotation++"><RotateCw :size="16" /></button>
        </div>
        <label
          >Formato<select v-model="state.format" class="field">
            <option value="image/jpeg">JPEG</option>
            <option value="image/png">PNG</option>
            <option value="image/webp">WebP</option>
          </select></label
        >
        <label>Tamaño · {{ state.scale }} %<input v-model.number="state.scale" type="range" min="10" max="100" /></label>
        <label v-if="state.format !== 'image/png'"
          >Calidad · {{ state.quality }} %<input v-model.number="state.quality" type="range" min="20" max="100"
        /></label>
      </div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template #footer
      ><button class="btn" @click="Object.assign(state, defaults)">Restablecer</button
      ><button class="btn primary" :disabled="!ready || working" @click="copy">Guardar como copia</button></template
    >
  </Modal>
</template>
<style scoped>
.photo-edit {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 214px;
  gap: 20px;
  align-items: center;
}
canvas {
  max-width: 100%;
  max-height: 52vh;
  justify-self: center;
}
.adjustments,
label {
  display: grid;
  gap: 6px;
  font-size: 13px;
}
@media (max-width: 640px) {
  .photo-edit {
    grid-template-columns: 1fr;
  }
  .adjustments {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
