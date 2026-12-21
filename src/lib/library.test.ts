import { test, expect } from "bun:test";
import { describe, filterCards, emptyFilter, protectedPrefix } from "./library";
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
