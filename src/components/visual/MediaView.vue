<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from "vue";
import { api, errorMessage, attachmentUrl } from "../../lib/api";
import { fileName, type Config } from "../../lib/visual";
import AudioWave from "./AudioWave.vue";
const props = defineProps<{ config: Config }>();
const name = ref(""),
  url = ref(""),
  error = ref(""),
  kind = ref("");
const page = ref(1),
  count = ref(0),
  canvas = ref<HTMLCanvasElement>(),
  busy = ref(false);
let alive = true;
let doc: import("pdfjs-dist").PDFDocumentProxy | undefined;
async function draw(n: number) {
  if (!doc || !canvas.value || busy.value) return;
  busy.value = true;
  try {
    const pdfPage = await doc.getPage(n);
    if (!alive) return;
    const view = pdfPage.getViewport({ scale: 1 });
    const viewport = pdfPage.getViewport({ scale: Math.min(2, 1800 / Math.max(view.width, view.height)) });
    canvas.value.width = viewport.width;
    canvas.value.height = viewport.height;
    await pdfPage.render({ canvas: canvas.value, viewport }).promise;
    page.value = n;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(async () => {
  if (!props.config.file) return;
  try {
    name.value = fileName(props.config.file);
    const ext = name.value.split(".").pop()!.toLowerCase();
    if (["jpg", "jpeg", "gif", "png", "webp"].includes(ext)) {
      kind.value = "image";
      return;
    }
    const data = await api.mediaBytes(name.value);
    if (!alive) return;
    if (ext === "pdf") {
      kind.value = "pdf";
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
      doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
      if (!alive) {
        void doc.loadingTask.destroy();
        return;
      }
      count.value = doc.numPages;
      await draw(1);
    } else {
      const types: Record<string, string> = {
        mp4: "video/mp4",

        mp3: "audio/mpeg",
        m4a: "audio/mp4",
        wav: "audio/wav",
        ogg: "audio/ogg",
        webm: name.value.endsWith(".video.webm") ? "video/webm" : "audio/webm",
      };
      const type = types[ext];
      if (!type) throw Error("Formato no admitido.");
      kind.value = type.split("/")[0];
      url.value = URL.createObjectURL(new Blob([data], { type }));
    }
  } catch (e) {
    error.value = errorMessage(e);
  }
});
onBeforeUnmount(() => {
  alive = false;
  if (url.value) URL.revokeObjectURL(url.value);
  void doc?.loadingTask.destroy();
});
</script>
<template>
  <div class="media-block">
    <p v-if="!config.file">Importa una grabación, un vídeo, una imagen o un PDF desde la cabecera.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <AudioWave v-if="kind === 'audio'" :src="url" :start="config.start" :end="config.end" />
    <video v-if="kind === 'video'" :src="url" controls playsinline preload="metadata" @error="error = 'El sistema no puede reproducir este vídeo.'" />
    <img v-if="kind === 'image'" :src="attachmentUrl(name)" :alt="name" />
    <template v-if="kind === 'pdf'"
      ><div class="visual-tools">
        <button class="btn" :disabled="busy || page <= 1" @click="draw(page - 1)">Anterior</button>{{ page }} / {{ count
        }}<button class="btn" :disabled="busy || page >= count" @click="draw(page + 1)">Siguiente</button>
      </div>
      <canvas ref="canvas"
    /></template>
  </div>
</template>
<style scoped>
video,
img,
canvas {
  display: block;
  max-height: var(--visual-height);
  max-width: 100%;
  object-fit: contain;
  margin: auto;
}
</style>
