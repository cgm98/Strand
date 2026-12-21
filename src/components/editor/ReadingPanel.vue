<script setup lang="ts">
import { Type, X } from "lucide-vue-next";
import { profiles, readingProfile, type readPreferences } from "./reading";
const settings = defineModel<ReturnType<typeof readPreferences>>({ required: true });
</script>
<template>
  <button class="icon-btn tab-outline" type="button" title="Diseño y escritura" aria-label="Diseño y escritura" popovertarget="strand-reading">
    <Type :size="17" />
  </button>
  <section id="strand-reading" popover="auto" aria-label="Diseño y escritura">
    <header>
      <strong>Diseño y escritura</strong>
      <button type="button" class="icon-btn" aria-label="Cerrar" popovertarget="strand-reading" popovertargetaction="hide"><X :size="16" /></button>
    </header>
    <div class="profiles">
      <button
        v-for="(_, name) in profiles"
        :key="name"
        type="button"
        :aria-pressed="Object.entries(readingProfile(name)).every(([key, value]) => settings[key as keyof typeof settings] === value)"
        @click="Object.assign(settings, readingProfile(name))"
      >
        {{ name }}
      </button>
    </div>
    <label
      >Tipografía
      <select v-model="settings.font">
        <option value="sans">Sistema</option>
        <option value="serif">Serif</option>
        <option value="mono">Monoespaciada</option>
      </select>
    </label>
    <label
      >Tamaño <output>{{ settings.size }} px</output>
      <input v-model.number="settings.size" type="range" min="13" max="24" />
    </label>
    <label
      >Interlineado <output>{{ settings.leading }}</output>
      <input v-model.number="settings.leading" type="range" min="1.3" max="2.2" step=".05" />
    </label>
    <label
      >Espacio entre párrafos <output>{{ settings.spacing }} px</output>
      <input v-model.number="settings.spacing" type="range" min="0" max="20" step="2" />
    </label>
    <label
      >Ancho <output>{{ settings.width }} px</output>
      <input v-model.number="settings.width" type="range" min="560" max="1440" step="20" />
    </label>
    <label>Concentración<input v-model="settings.focus" type="checkbox" /></label>
    <label>Máquina de escribir<input v-model="settings.typewriter" type="checkbox" /></label>
  </section>
</template>
<style scoped>
section {
  position: fixed;
  margin: 0;
  inset: 3.5rem 1rem auto auto;
  width: min(320px, calc(100vw - 2rem));
  max-height: calc(100vh - 5rem);
  overflow: auto;
  padding: 16px;
  background: var(--bg);
  color: var(--fg);
  border: 1px solid var(--border);
  box-shadow: var(--shadow);
  border-radius: 12px;
  font: 13px/1.5 var(--font-sans);
}
header,
label,
.profiles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
label,
.profiles {
  margin-top: 14px;
}
.profiles {
  justify-content: flex-start;
}
.profiles button,
select {
  border-radius: 6px;
  background: var(--surface);
  padding: 5px 9px;
  color: var(--fg);
  border: 1px solid transparent;
}
.profiles button:hover,
select {
  border-color: var(--border);
}
.profiles button[aria-pressed="true"] {
  color: var(--primary);
  background: var(--primary-soft);
  border-color: currentColor;
}
input {
  accent-color: var(--primary);
}
input[type="range"] {
  width: 100%;
}
output {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
@media (prefers-reduced-motion: no-preference) {
  section:popover-open {
    animation: reveal 0.16s ease-out;
  }
  .profiles button {
    transition:
      background-color 0.14s,
      border-color 0.14s;
  }
}
@keyframes reveal {
  from {
    opacity: 0;
    transform: translateY(-5px);
  }
}
</style>
