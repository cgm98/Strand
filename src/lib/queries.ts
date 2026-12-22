import { shallowRef } from "vue";
import { categories, emptyFilter, filterCards, type Card, type Filter } from "./library";
import type { Task } from "./tasks";
import { numericField, type Config } from "./visual";
import { activeSpace } from "./spaces";

export const portableCategories = categories.filter((c) => !["Fijadas", "Favoritas", "Recientes", "Protegidas"].includes(c));
export const orders = ["Actualización", "Creación", "Título"];
export const folders = shallowRef<{ id: string; name: string }[]>([]);
export const workspace = shallowRef<{
  open: (id: string) => void;
  change: (task: Task) => Promise<void>;
  undo: () => Promise<void>;
  status: (card: Card, value: string) => Promise<void>;
}>();
export const lastChange = shallowRef("");
export const views = { list: "Lista", table: "Tabla", tasks: "Tareas", progress: "Progreso", summary: "Resumen" };
export type View = keyof typeof views;
export function queryConfig(filter: Filter, view: View): Config {
  if (!portableCategories.some((c) => c === filter.category))
    throw Error("Esta colección depende del perfil o contiene notas protegidas. Elige otra colección.");
  const criteria = {
    category: filter.category,
    folder: filter.folder,
    tag: filter.tag,
    property: filter.property,
    value: filter.property ? filter.value : "",
    query: filter.query,
    sort: filter.sort,
  };
  return { version: 1, source: "notes", view, filter: criteria, columns: ["title", "estado", "fecha"], ...(filter.folder ? { space: activeSpace.id } : {}) };
}
export function readFilter(config: Config) {
  if (config.version !== 1 || config.source !== "notes" || typeof config.view !== "string" || !Object.prototype.hasOwnProperty.call(views, config.view))
    throw Error("Formato de consulta desconocido.");
  if (!config.filter || typeof config.filter !== "object" || Array.isArray(config.filter)) throw Error("Revisa el filtro.");
  const filter = emptyFilter();
  for (const [key, value] of Object.entries(config.filter)) {
    if (!Object.prototype.hasOwnProperty.call(filter, key) || key === "layout" || typeof value !== "string") throw Error("Filtro desconocido: " + key);
    Object.assign(filter, { [key]: value });
  }
  if (!portableCategories.some((c) => c === filter.category) || !orders.includes(filter.sort)) throw Error("Colección u orden no disponible.");
  if (filter.value && !filter.property) throw Error("Elige una propiedad para el valor.");
  return filter;
}
export function queryCards(cards: Card[], config: Config, owner: string, available = folders.value) {
  const filter = readFilter(config);
  if (config.space !== undefined && config.space !== activeSpace.id) throw Error("La consulta pertenece a otro espacio.");
  if (filter.folder && !available.some((f) => f.id === filter.folder)) throw Error("Carpeta no disponible. Elige otra en Filtros.");
  if (config.relation !== undefined && typeof config.relation !== "string") throw Error("Relación no válida.");
  const relation = config.relation;
  if (relation && (!owner || !relation.startsWith("rel."))) throw Error("Relación no disponible.");
  const seen = new Set<string>();
  return filterCards(
    cards.filter((c) => {
      if (c.locked || seen.has(c.id) || (relation && c.fields[relation] !== owner)) return false;
      seen.add(c.id);
      return true;
    }),
    filter,
    [],
    [],
  );
}
export function summarize(cards: Card[], measure: string, operation: string) {
  if (operation === "count") return { value: cards.length, missing: 0 };
  if (!measure || !["sum", "avg"].includes(operation)) throw Error("Elige una propiedad numérica.");
  const values = cards.flatMap((c) => {
    const number = numericField(c.fields, measure);
    return number === null ? [] : [number];
  });
  const total = values.reduce((sum, v) => sum + v, 0);
  return { value: values.length ? total / (operation === "avg" ? values.length : 1) : null, missing: cards.length - values.length };
}
