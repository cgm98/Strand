<script setup lang="ts">
import { onBeforeUnmount } from "vue";
const width = defineModel<number>({ required: true });
const props = defineProps<{ min: number; max: number; label: string }>();
let start = 0,
  original = 0;
function set(n: number) {
  width.value = Math.min(props.max, Math.max(props.min, n));
}
function move(e: PointerEvent) {
  set(original + e.clientX - start);
}
function end() {
  window.removeEventListener("pointermove", move);
  window.removeEventListener("pointerup", end);
  window.removeEventListener("pointercancel", end);
}
function down(e: PointerEvent) {
  start = e.clientX;
  original = width.value;
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}
onBeforeUnmount(end);
</script>
<template>
  <div
    role="separator"
    tabindex="0"
    :aria-label="label"
    aria-orientation="vertical"
    :aria-valuenow="width"
    :aria-valuemin="min"
    :aria-valuemax="max"
    @pointerdown.prevent="down"
    @keydown.left.prevent="set(width - 12)"
    @keydown.right.prevent="set(width + 12)"
  ></div>
</template>
<style scoped>
div {
  width: 6px;
  flex: none;
  cursor: col-resize;
  margin-inline: -3px;
  z-index: 4;
  touch-action: none;
}
div:hover,
div:focus-visible {
  background: var(--primary);
}
</style>
