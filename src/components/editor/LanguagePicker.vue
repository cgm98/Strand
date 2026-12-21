<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { Check, ChevronDown, CodeXml, Search } from "lucide-vue-next";
import hljs from "highlight.js/lib/common";
const props = defineProps<{ value: string }>();
const emit = defineEmits<{ choose: [language: string] }>();
const trigger = ref<HTMLButtonElement>(),
  panel = ref<HTMLElement>(),
  search = ref<HTMLInputElement>();
const visible = ref(false),
  query = ref(""),
  active = ref(0),
  position = ref({});
const id = "languages-" + crypto.randomUUID();
const name = (key: string) => (key ? hljs.getLanguage(key)?.name || key : "Texto plano");
const items = computed(() => {
  const keys = hljs.listLanguages().sort((a, b) => name(a).localeCompare(name(b), "es"));
  const current = props.value.toLowerCase();
  const index = keys.findIndex((k) => hljs.getLanguage(k) === hljs.getLanguage(current));
  if (current && index < 0) keys.unshift(props.value);
  else if (index >= 0) keys[index] = props.value;
  const q = query.value.trim().toLowerCase();
  const matches = ["", ...keys].filter((k) => [name(k), k, ...(hljs.getLanguage(k)?.aliases ?? [])].some((s) => s.toLowerCase().includes(q)));
  const exact = hljs.getLanguage(q);
  return exact ? matches.sort((a, b) => Number(hljs.getLanguage(b) === exact) - Number(hljs.getLanguage(a) === exact)) : matches;
});
function highlight(i: number) {
  active.value = i;
  void nextTick(() => panel.value?.querySelectorAll("[role=option]")[i]?.scrollIntoView({ block: "nearest" }));
}
watch(query, () => highlight(0));
function close(restore = false) {
  visible.value = false;
  document.removeEventListener("pointerdown", outside, true);
  document.removeEventListener("focusin", outside, true);
  window.removeEventListener("resize", place);
  document.removeEventListener("scroll", scroll, true);
  if (restore) trigger.value?.focus({ preventScroll: true });
}
onBeforeUnmount(() => close());
function outside(e: Event) {
  if (!panel.value?.contains(e.target as Node) && !trigger.value?.contains(e.target as Node)) close();
}
function scroll(e: Event) {
  if (!panel.value?.contains(e.target as Node)) place();
}
function place() {
  const r = trigger.value?.getBoundingClientRect();
  if (!r || r.bottom < 0 || r.top > innerHeight) return close();
  const below = innerHeight - r.bottom,
    above = below < 330 && r.top > below;
  position.value = {
    left: Math.max(8, Math.min(r.left, innerWidth - 276)) + "px",
    maxHeight: Math.min(330, (above ? r.top : below) - 14) + "px",
    ...(above ? { bottom: innerHeight - r.top + 5 + "px" } : { top: r.bottom + 5 + "px" }),
  };
}
async function open() {
  if (visible.value) return close(true);
  query.value = "";
  visible.value = true;
  place();
  await nextTick();
  if (!visible.value) return;
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("focusin", outside, true);
  document.addEventListener("scroll", scroll, true);
  window.addEventListener("resize", place);
  search.value?.focus({ preventScroll: true });
  highlight(Math.max(0, items.value.indexOf(props.value)));
}
function choose(key?: string) {
  if (key === undefined) return;
  close(true);
  if (key !== props.value) emit("choose", key);
}
function move(step: number) {
  const n = items.value.length;
  if (n) highlight((active.value + step + n) % n);
}
</script>
<template>
  <button
    ref="trigger"
    class="language-trigger"
    type="button"
    aria-label="Lenguaje del código"
    aria-haspopup="listbox"
    :aria-expanded="visible"
    :title="name(value)"
    @click.stop="open"
    @keydown.down.prevent.stop="open"
  >
    <CodeXml :size="15" /><span>{{ name(value) }}</span
    ><ChevronDown :size="13" />
  </button>
  <Teleport to="body">
    <div v-if="visible" ref="panel" class="language-panel" :style="position" @keydown.stop @keydown.esc.prevent="close(true)">
      <div class="lookup">
        <Search :size="15" /><input
          ref="search"
          v-model="query"
          role="combobox"
          aria-label="Buscar lenguaje"
          aria-expanded="true"
          :aria-controls="id"
          :aria-activedescendant="items.length ? id + active : undefined"
          placeholder="Buscar lenguaje…"
          spellcheck="false"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter.prevent="choose(items[active])"
          @keydown.tab="close(true)"
        />
      </div>
      <div :id="id" role="listbox" aria-label="Lenguajes">
        <div
          v-for="(key, i) in items"
          :id="id + i"
          :key="key"
          role="option"
          :aria-selected="value === key"
          :class="{ highlight: i === active }"
          @mousemove="active = i"
          @mousedown.prevent
          @click="choose(key)"
        >
          <span>{{ name(key) }}</span><small v-if="key && key.toLowerCase() !== name(key).toLowerCase()">{{ key }}</small
          ><Check v-if="value === key" :size="15" />
        </div>
      </div>
      <p v-if="!items.length" role="status">Sin coincidencias</p>
    </div>
  </Teleport>
</template>
<style scoped>
button.language-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 15em;
  height: 27px;
  padding: 0 7px;
  border-radius: 7px;
  font: 550 12px var(--font-sans);
  color: var(--fg);
  background: var(--bg);
  border: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
}
.language-trigger svg {
  flex: none;
  color: var(--muted);
}
.language-trigger svg:first-child {
  color: var(--primary);
}
.language-trigger:is(:hover, [aria-expanded="true"]) {
  border-color: var(--primary);
  background: var(--primary-soft);
}
.language-trigger[aria-expanded="true"] svg:last-child {
  transform: rotate(180deg);
}
span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.language-panel {
  position: fixed;
  z-index: 1500;
  display: flex;
  flex-direction: column;
  width: min(268px, calc(100vw - 16px));
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow);
  color: var(--fg);
  font: 13px/1.4 var(--font-sans);
  overflow: hidden;
}
.lookup,
[role="option"] {
  display: flex;
  gap: 9px;
  align-items: center;
}
.lookup {
  padding: 11px 13px;
  border-bottom: 1px solid var(--border);
  color: var(--muted);
}
.lookup input {
  flex: 1;
  min-width: 0;
  outline: none;
  background: none;
  border: 0;
  color: var(--fg);
}
.lookup:focus-within {
  color: var(--primary);
}
[role="listbox"] {
  overflow: auto;
  overscroll-behavior: contain;
  padding: 5px;
  scroll-padding: 5px;
}
[role="option"] {
  cursor: pointer;
  padding: 7px 9px;
  border-radius: 7px;
}
[role="option"] span {
  margin-right: auto;
}
[role="option"].highlight {
  background: var(--surface);
}
[role="option"][aria-selected="true"] {
  color: var(--primary);
  font-weight: 600;
}
[role="option"][aria-selected="true"].highlight {
  background: var(--primary-soft);
}
small,
p {
  color: var(--muted);
}
p {
  text-align: center;
  margin: 12px;
}
small {
  font: 11px var(--font-mono);
}
@media (prefers-reduced-motion: no-preference) {
  .language-trigger svg {
    transition: transform 0.16s;
  }
  .language-panel {
    animation: reveal 0.14s ease-out;
  }
  @keyframes reveal {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }
}
</style>
