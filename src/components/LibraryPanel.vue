<script setup lang="ts">
import { computed, ref, reactive, watch } from "vue";
import {
  List,
  LayoutGrid,
  Table2,
  Columns3,
  CalendarDays,
  Pin,
  Star,
  SlidersHorizontal,
  LockKeyhole,
  Plus,
  Trash2,
  Expand,
  Shrink,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-vue-next";
import { library, layouts, categories, emptyFilter, filterCards, dateKey, calendarKey, mark, type Card, type Filter } from "../lib/library";
import { imageUrl } from "../lib/images";
import { folders, portableCategories } from "../lib/queries";
const viewIcons = { Lista: List, Galería: LayoutGrid, Tabla: Table2, Tablero: Columns3, Calendario: CalendarDays };
const props = defineProps<{ cards: Card[]; active: string | null; wide: boolean; compact: boolean }>();
const emit = defineEmits<{ insert: [filter: Filter]; open: [id: string]; expand: []; create: []; close: [] }>();

const filter = reactive({ ...emptyFilter(), layout: library.layout });
const insertHint = computed(() => {
  if (!props.active) return "Abre una nota sin protección para insertar la vista.";
  if (!portableCategories.some((c) => c === filter.category)) return "Esta colección depende del perfil o contiene notas protegidas.";
  return "";
});
const more = ref(false),
  name = ref(""),
  selected = ref("");
const month = ref(new Date());
const results = computed(() => filterCards(props.cards, filter, library.pins, library.stars));
const properties = computed(() => Array.from(new Set(props.cards.flatMap((c) => Object.keys(c.fields)))).filter((k) => !k.startsWith("rel.")));
const tags = computed(() => Array.from(new Set(props.cards.flatMap((c) => c.tags ?? []))).sort());
const groupBy = (item: Card) => {
  if (filter.layout === "Tablero") return item.fields.estado || "Sin estado";
  if (library.pins.includes(item.id)) return "Fijadas";
  if (filter.sort === "Título") return item.title.slice(0, 1).toUpperCase();
  const date = filter.sort === "Creación" ? new Date(item.createdAt) : item.date;
  const today = new Date(),
    yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  return dateKey(date) === dateKey(today)
    ? "Hoy"
    : dateKey(date) === dateKey(yesterday)
      ? "Ayer"
      : date.toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
};
const groups = computed(() => {
  const map = new Map<string, Card[]>();
  for (const item of results.value) {
    const key = groupBy(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(item);
  }
  return [...map];
});
const days = computed(() => {
  const year = month.value.getFullYear(),
    m = month.value.getMonth();
  const offset = (new Date(year, m, 1).getDay() + 6) % 7;
  const byDate = new Map<string, Card[]>();
  for (const item of results.value) {
    const key = calendarKey(item);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key)!.push(item);
  }
  return Array.from({ length: new Date(year, m + 1, 0).getDate() }, (_, i) => ({
    day: i + 1,
    col: i === 0 ? offset + 1 : undefined,
    items: byDate.get(dateKey(new Date(year, m, i + 1))) ?? [],
  }));
});
function changeMonth(step: number) {
  month.value = new Date(month.value.getFullYear(), month.value.getMonth() + step, 1);
}
function save() {
  if (!name.value.trim()) return;
  const value = { name: name.value.trim(), filter: { ...filter } };
  const index = library.filters.findIndex((v) => v.name === value.name);
  if (index < 0) library.filters.push(value);
  else library.filters[index] = value;
  selected.value = value.name;
  name.value = "";
  more.value = false;
}
function choose() {
  const view = library.filters.find((v) => v.name === selected.value);
  Object.assign(filter, view?.filter ?? emptyFilter());
}
function remove() {
  library.filters = library.filters.filter((v) => v.name !== selected.value);
  selected.value = "";
  choose();
}
watch(
  () => filter.layout,
  (layout) => (library.layout = layout),
);
</script>
<template>
  <aside class="library-panel" :class="{ wide }" :style="{ width: wide ? '100%' : library.width + 'px' }" aria-label="Biblioteca">
    <header>
      <strong>Biblioteca</strong><small>{{ results.length }}</small>
      <button title="Crear con plantilla" @click="emit('create')"><Plus /></button>
      <button title="Filtros y vistas" :aria-expanded="more" @click="more = !more"><SlidersHorizontal /></button>
      <button v-if="!compact" :title="wide ? 'Mostrar editor' : 'Ampliar biblioteca'" @click="emit('expand')">
        <component :is="wide ? Shrink : Expand" />
      </button>
      <button title="Cerrar biblioteca" @click="emit('close')"><X /></button>
    </header>
    <div class="controls">
      <input v-model="filter.query" type="search" placeholder="Filtrar por título, extracto o etiqueta" aria-label="Filtrar biblioteca" />
      <select v-model="filter.category" class="full" aria-label="Colección">
        <option v-for="c in categories" :key="c">{{ c }}</option>
      </select>
      <div class="view-switch full" role="group" aria-label="Vista">
        <button v-for="l in layouts" :key="l" :title="l" :aria-label="l" :aria-pressed="filter.layout === l" @click="filter.layout = l">
          <component :is="viewIcons[l]" /><span v-if="wide">{{ l }}</span>
        </button>
      </div>
      <select v-if="library.filters.length" v-model="selected" class="full" aria-label="Vistas guardadas" @change="choose">
        <option value="">Vistas guardadas</option>
        <option v-for="v in library.filters" :key="v.name">{{ v.name }}</option>
      </select>
      <button class="btn full" :disabled="!!insertHint" :title="insertHint || 'Añadir al final de la nota activa'" @click="emit('insert', filter)">
        Insertar como {{ filter.layout === "Lista" ? "lista" : "tabla" }} en la nota
      </button>
      <small v-if="insertHint" class="full">{{ insertHint }}</small>
      <template v-if="more">
        <select v-model="filter.folder" aria-label="Carpeta">
          <option value="">Carpetas</option>
          <option v-for="f in folders" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select>
        <select v-model="filter.tag" aria-label="Etiqueta">
          <option value="">Etiquetas</option>
          <option v-for="tag in tags" :key="tag">{{ tag }}</option>
        </select>
        <select v-model="filter.property" aria-label="Propiedad" @change="filter.value = ''">
          <option value="">Propiedad</option>
          <option v-for="p in properties" :key="p">{{ p }}</option>
        </select>
        <input v-model="filter.value" :disabled="!filter.property" aria-label="Valor de la propiedad" placeholder="Valor exacto" />
        <label for="library-order">Ordenar por</label>
        <select id="library-order" v-model="filter.sort" aria-label="Orden">
          <option>Actualización</option>
          <option>Creación</option>
          <option>Título</option>
        </select>
        <input v-model="name" aria-label="Nombre de vista" placeholder="Nombre de vista" /><button class="btn" :disabled="!name.trim()" @click="save">
          Guardar vista
        </button>
        <button v-if="selected" @click="remove"><Trash2 />Quitar vista</button
        ><button
          @click="
            selected = '';
            choose();
          "
        >
          Restablecer
        </button>
      </template>
    </div>
    <div class="scroll">
      <div v-if="filter.layout === 'Calendario'" class="calendar">
        <header>
          <button title="Mes anterior" @click="changeMonth(-1)"><ChevronLeft /></button>{{ month.toLocaleDateString("es", { month: "long", year: "numeric" })
          }}<button title="Mes siguiente" @click="changeMonth(1)"><ChevronRight /></button>
        </header>
        <small>Por fecha de la nota o última modificación</small>
        <div class="days">
          <b v-for="d in ['L', 'M', 'X', 'J', 'V', 'S', 'D']" :key="d">{{ d }}</b>
          <div v-for="d in days" :key="d.day" :style="{ gridColumnStart: d.col }">
            {{ d.day }}<button v-for="item in d.items" :key="item.id" :title="item.title" @click="emit('open', item.id)">{{ item.title }}</button>
          </div>
        </div>
      </div>
      <p v-else-if="!results.length">No hay notas en esta vista. Cambia los filtros o crea una nota.</p>
      <div v-else :class="{ board: filter.layout === 'Tablero' }">
        <section v-for="[label, items] in groups" :key="label">
          <h3>
            {{ label }} <small>{{ items.length }}</small>
          </h3>
          <div class="cards" :class="{ tiles: ['Galería', 'Tablero'].includes(filter.layout), sheet: filter.layout === 'Tabla' }">
            <article v-for="item in items" :key="item.id" :class="{ active: item.id === active }">
              <button class="body" @click="emit('open', item.id)">
                <img v-if="item.cover && imageUrl(item.cover)" :src="imageUrl(item.cover)!" loading="lazy" alt="" />
                <span class="copy"
                  ><strong><LockKeyhole v-if="item.locked" />{{ item.fields.icon }} {{ item.title }}</strong>
                  <small
                    >{{ item.date.toLocaleDateString("es", { day: "numeric", month: "short" }) }} · {{ item.fields.tipo || "Nota" }}
                    {{ item.fields.estado }}</small
                  >
                  <span v-if="item.preview" class="excerpt">{{ item.preview }}</span>
                  <small v-if="item.tags?.length" class="tags">{{ item.tags.map((t) => "#" + t).join(" ") }}</small>
                  <progress
                    v-if="item.done || item.pending"
                    :value="item.done"
                    :max="(item.done || 0) + (item.pending || 0)"
                    aria-label="Tareas terminadas"
                  ></progress>
                </span>
              </button>
              <div class="marks">
                <button
                  :title="library.pins.includes(item.id) ? 'Desfijar' : 'Fijar'"
                  :aria-pressed="library.pins.includes(item.id)"
                  @click="mark(library.pins, item.id)"
                >
                  <Pin />
                </button>
                <button title="Favorita" :aria-pressed="library.stars.includes(item.id)" @click="mark(library.stars, item.id)"><Star /></button>
              </div>
            </article>
          </div>
        </section>
      </div>
    </div>
  </aside>
</template>
<style scoped>
.library-panel {
  flex: none;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--bg);
  border-right: 1px solid var(--border);
  font: 13px/1.45 var(--font-sans);
  max-width: 100%;
}
header,
.marks,
button {
  display: flex;
  align-items: center;
  gap: 5px;
}
header {
  padding: 10px 12px;
  font-size: 15px;
}
header small {
  margin-right: auto;
}
button {
  padding: 5px;
  border-radius: 6px;
  justify-content: center;
}
button:hover,
article:hover {
  background: var(--surface);
}
svg {
  width: 15px;
  height: 15px;
  flex: none;
}
small,
.marks,
h3 {
  color: var(--muted);
}
.controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  align-items: center;
  padding: 0 12px 10px;
  border-bottom: 1px solid var(--border);
  overflow: auto;
  max-height: 60%;
}
input,
select {
  min-width: 0;
  padding: 7px;
  background: var(--surface);
  border-radius: 6px;
  color: var(--fg);
  border: 1px solid transparent;
}
input[type="search"],
.full {
  grid-column: 1/-1;
}
.wide .controls {
  display: flex;
  flex-wrap: wrap;
}
.wide .controls input[type="search"] {
  flex: 1;
  min-width: 200px;
}
.scroll {
  flex: 1;
  overflow: auto;
  padding: 0 10px 15px;
  scrollbar-width: thin;
}
h3 {
  font-size: 12px;
  font-weight: 600;
  margin: 14px 5px 7px;
}
article {
  position: relative;
  display: flex;
  align-items: flex-start;
  min-width: 0;
  border-bottom: 1px solid color-mix(in srgb, var(--border) 50%, transparent);
  border-radius: 8px;
}
article.active {
  background: var(--primary-soft);
  box-shadow: inset 3px 0 var(--primary);
}
.body {
  padding: 11px;
  gap: 9px;
  flex: 1;
  justify-content: flex-start;
  text-align: left;
  min-width: 0;
  background: transparent;
}
.body img {
  width: 46px;
  height: 54px;
  object-fit: cover;
  border-radius: 6px;
}
.copy {
  display: grid;
  min-width: 0;
  gap: 3px;
  width: 100%;
}
.copy > * {
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}
.copy .excerpt {
  color: var(--muted);
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.tags,
[aria-pressed="true"] {
  color: var(--primary);
}
[aria-pressed="true"] svg {
  fill: currentColor;
}
.marks {
  gap: 0;
  padding-top: 6px;
  flex-direction: column;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 205px), 1fr));
  gap: 10px;
}
.tiles article {
  border: 1px solid var(--border);
  overflow: hidden;
  flex-direction: column;
}
.tiles .body {
  width: 100%;
  display: block;
  padding: 0;
}
.tiles img {
  width: 100%;
  height: 105px;
  border-radius: 0;
}
.tiles .copy {
  padding: 12px;
}
.tiles .marks {
  flex-direction: row;
  align-self: flex-end;
  padding: 0 6px 5px;
}
.sheet .copy {
  grid-template-columns: 2fr 1fr 1fr;
  align-items: center;
}
.sheet .copy .excerpt,
.sheet img {
  display: none;
}
.sheet .marks {
  flex-direction: row;
}
.board {
  display: flex;
  gap: 12px;
}
.board section {
  min-width: 220px;
  flex: 1;
}
.calendar header {
  justify-content: space-between;
}
.days {
  min-width: 510px;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  margin-top: 12px;
  text-align: center;
}
.days div {
  min-height: 84px;
  border: 1px solid var(--surface-2);
  padding: 3px;
  text-align: left;
  min-width: 0;
}
.days button {
  display: block;
  text-align: left;
  font-size: 12px;
  padding: 3px;
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: var(--primary-soft);
  margin-top: 3px;
}
progress {
  width: 100%;
  height: 5px;
  accent-color: var(--primary);
}
@media (prefers-reduced-motion: no-preference) {
  article,
  button {
    transition:
      background-color 0.15s,
      color 0.15s;
  }
  .library-panel {
    animation: slide 0.2s ease-out;
  }
  @keyframes slide {
    from {
      opacity: 0;
      transform: translateX(-6px);
    }
  }
}

.view-switch {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: var(--surface);
  flex-wrap: wrap;
}
.view-switch button {
  flex: 1;
  min-height: 28px;
  color: var(--muted);
  padding-inline: 8px;
}
.view-switch button:hover {
  background: var(--surface-2);
  color: var(--fg);
}
.view-switch button[aria-pressed="true"] {
  background: var(--bg);
  color: var(--primary);
  box-shadow: 0 1px 3px #0002;
  font-weight: 600;
}
.controls input[type="search"]:focus {
  border-color: var(--focus);
  background: var(--bg);
}
@media (prefers-reduced-motion: no-preference) {
  .view-switch button {
    transition:
      background 0.16s,
      color 0.16s,
      box-shadow 0.16s;
  }
}
</style>
