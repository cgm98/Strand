import { test, expect } from "bun:test";
import { calendarKey, dateKey, describe, filterCards, emptyFilter, protectedPrefix } from "./library";
test("combina filtros y excluye el contenido protegido", () => {
  const date = "2026-01-01T00:00:00Z";
  const card = (id: string, excerpt: string) =>
    describe(
      { id, title: id, createdAt: date, updatedAt: date, folderId: null },
      { id, excerpt, tags: ["a"], linked: false, done: 0, pending: 1, code: false, files: [] },
    );
  const a = card("a", "---\nestado: Pendiente\n---\nHola");
  const b = card("b", protectedPrefix + "secreto");
  expect(b.preview).toBe("");
  expect(filterCards([a, b], { ...emptyFilter(), property: "estado", value: "pendiente", tag: "a", query: "hola" }, [], [])).toEqual([a]);
  expect(filterCards([a, b], emptyFilter(), ["b"], [])[0]).toBe(b);
  expect(filterCards([a, b], { ...emptyFilter(), category: "Favoritas" }, [], ["a"])).toEqual([a]);
});

const modified = new Date(2026, 0, 12, 23, 45);
const sample = describe({ id: "1", title: "Ejemplo", folderId: null, createdAt: modified.toISOString(), updatedAt: modified.toISOString() });

test("Con tareas incluye completadas y pendientes, sin notas protegidas ni vacías", () => {
  const done = { ...sample, done: 2, pending: 0 };
  const pending = { ...sample, pending: 1 };
  const cards = [done, pending, sample, { ...done, locked: true }];
  expect(filterCards(cards, { ...emptyFilter(), category: "Con tareas" }, [], [])).toEqual([done, pending]);
});

test("El calendario usa la fecha declarada válida o el día local de modificación", () => {
  expect(dateKey(modified)).toBe("2026-01-12");
  for (const fecha of ["2026-02-29", "texto", ""]) expect(calendarKey({ ...sample, fields: { fecha } })).toBe("2026-01-12");
  expect(calendarKey({ ...sample, fields: { fecha: "2024-02-29T23:59" } })).toBe("2024-02-29");
});

test("Recientes excluye modificaciones futuras y anteriores a la última semana", () => {
  const now = modified.getTime();
  const filter = { ...emptyFilter(), category: "Recientes" };
  expect(filterCards([sample], filter, [], [], now - 1)).toEqual([]);
  expect(filterCards([sample], filter, [], [], now)).toEqual([sample]);
  expect(filterCards([sample], filter, [], [], now + 7 * 86400000)).toEqual([]);
});
