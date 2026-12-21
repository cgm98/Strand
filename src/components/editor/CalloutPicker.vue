<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronDown } from "lucide-vue-next";
import { useContextMenu } from "../../composables/useContextMenu";
import { callouts } from "../../lib/callouts";
import { calloutIcons, type CalloutKind } from "./calloutIcons";

const props = defineProps<{ kind: CalloutKind }>();
const emit = defineEmits<{ choose: [kind: CalloutKind] }>();
const button = ref<HTMLButtonElement>();
const menu = useContextMenu();
const expanded = computed(() => !!button.value && menu.state.value?.returnFocus === button.value);
function open() {
  const el = button.value;
  if (!el) return;
  el.focus({ preventScroll: true });
  const rect = el.getBoundingClientRect();
  menu.openAt(
    rect.left,
    rect.bottom + 5,
    (Object.keys(callouts) as CalloutKind[]).map((kind) => ({
      label: callouts[kind][0],
      icon: calloutIcons[kind],
      checked: kind === props.kind,
      action: () => {
        if (kind !== props.kind) emit("choose", kind);
      },
    })),
  );
}
</script>
<template>
  <button
    ref="button"
    class="callout-label"
    type="button"
    :aria-label="'Tipo de aviso, ' + callouts[kind][0]"
    aria-haspopup="menu"
    :aria-expanded="expanded"
    title="Cambiar tipo de aviso"
    @click.stop="open"
    @keydown.down.prevent.stop="open"
  >
    <component :is="calloutIcons[kind]" :size="15" aria-hidden="true" />
    {{ callouts[kind][0] }}
    <ChevronDown :size="13" aria-hidden="true" />
  </button>
</template>
<style scoped>
.callout-label {
  display: inline-flex;
  vertical-align: middle;
  align-items: center;
  gap: 6px;
  margin-right: 0.4em;
  padding: 4px 7px;
  color: var(--tone);
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--tone) 24%, transparent);
  background: color-mix(in srgb, var(--bg) 72%, transparent);
  font: 600 13px/1.35 var(--font-sans);
}
.callout-label:is(:hover, :focus-visible, [aria-expanded="true"]) {
  background: var(--bg);
  border-color: var(--tone);
}
.callout-label[aria-expanded="true"] svg:last-child {
  transform: rotate(180deg);
}
@media (prefers-reduced-motion: no-preference) {
  .callout-label {
    transition:
      background-color 0.15s,
      border-color 0.15s;
  }
  .callout-label svg:last-child {
    transition: transform 0.16s;
  }
}
</style>
