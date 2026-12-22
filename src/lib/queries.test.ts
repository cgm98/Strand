import { changeStatusField } from "./frontmatter";
import { expect, test } from "bun:test";
import { describe, emptyFilter, filterCards, protectedPrefix } from "./library";
import { queryCards, queryConfig, summarize } from "./queries";
import { sharedBlocks } from "./references";
import { dashboardGroups, presets, visualSource, decode, yaml } from "./visual";
import { tasksFrom, updateTask, toggleTask } from "./tasks";

function fixture(i: number) {
  const id = String(i);
  const date = new Date(1700000000000 + i * 1000).toISOString();
  return describe(
    { id, title: "Nota " + id, folderId: i % 2 ? "a" : null, createdAt: date, updatedAt: date },
    {
      id,
      version: 1,
      excerpt:
        i === 7
          ? protectedPrefix + "secreto"
          : `---\nestado: ${i % 2 ? "abierto" : "cerrado"}\nrel.proyecto: p\nimporte: ${i === 2 ? "''" : i * 20}\n---\nTexto`,
      tags: i % 3 ? ["a"] : [],
      files: [],
      linked: false,
      code: false,
      done: 0,
      pending: 1,
      tasks: [[0, "- [ ] Leer"]],
    },
  );
}
const cards = Array.from({ length: 12 }, (_, i) => fixture(i));
const folders = [{ id: "a", name: "A" }];
test("la vista insertada conserva filtros y orden de biblioteca en 24 combinaciones", () => {
  for (const sort of ["Título", "Actualización", "Creación"])
    for (const tag of ["", "a"])
      for (const folder of ["", "a"])
        for (const property of ["", "estado"]) {
          const f = { ...emptyFilter(), sort, tag, folder, property, value: property ? "abierto" : "", query: "nota" };
          const cfg = decode(yaml(queryConfig(f, "table")));
          expect(queryCards(cards, cfg, "p", folders)).toEqual(
            filterCards(
              cards.filter((c) => !c.locked),
              f,
              [],
              [],
            ),
          );
        }
});
test("no se amplían consultas inválidas o ajenas", () => {
  const base = queryConfig(emptyFilter(), "list");
  for (const patch of [
    { space: "otro" },
    { filter: { folder: "ausente" } },
    { filter: { category: "Favoritas" } },
    { filter: { unknown: true } },
    { version: 2 },
    { relation: "x" },
  ])
    expect(() => queryCards(cards, { ...base, ...patch }, "p")).toThrow();
  expect(() => queryConfig({ ...emptyFilter(), category: "Recientes" }, "table")).toThrow();
});
test("relación directa, valores ausentes, cero, protegidas y duplicados", () => {
  const q = { ...queryConfig(emptyFilter(), "summary"), relation: "rel.proyecto" };
  const rows = queryCards([...cards.slice(0, 3), cards[0], cards[7]], q, "p");
  expect(rows).toHaveLength(3);
  expect(queryCards(cards, q, "otro")).toHaveLength(0);
  expect(summarize(rows, "importe", "avg")).toEqual({ value: 10, missing: 1 });
  expect(summarize(rows, "importe", "sum").value).toBe(20);
  expect(summarize(rows, "", "count").value).toBe(3);
  expect(summarize([], "importe", "avg").value).toBeNull();
});
test("100 cambios comparten la versión y la casilla correcta con Mis tareas", () => {
  let body = "- [ ] Leer\n- [ ] Leer";
  for (let i = 0; i < 100; i++) {
    const card = { ...cards[0], version: i + 1, tasks: [[1, body.split("\n")[1]]] as [number, string][] };
    const [task] = tasksFrom(queryCards([card, cards[7]], queryConfig(emptyFilter(), "tasks"), "p"));
    expect(task.version).toBe(i + 1);
    body = updateTask(body, task, toggleTask(task));
    expect(body).toBe("- [ ] Leer\n- [" + (i % 2 ? " " : "x") + "] Leer");
  }
});
test("referencias solo a bloques autorizados, sin ambigüedad ni encadenamiento", () => {
  const decision = visualSource("decision", { ...presets.decision, blockId: "a" });
  const comparison = visualSource("comparador", { ...presets.comparador, blockId: "b" });
  const ref = visualSource("referencia", { blockId: "c", block: "a" });
  const body = [decision, comparison, ref, visualSource("decision", presets.decision)].join("\r\n\r\n");
  expect(sharedBlocks(body).map((b) => b.id)).toEqual(["a", "b"]);
  expect(sharedBlocks(body + "\n\n" + decision).map((b) => b.id)).toEqual(["b"]);
  expect(sharedBlocks(protectedPrefix + body)).toEqual([]);
});

test("editar estado conserva comentarios, formato, texto y saltos de línea", () => {
  const body = "---\r\nfecha: 2026-12-12\r\nestado: anterior # mantener\r\nlista: [a, b]\r\n---\r\nHola";
  expect(changeStatusField(body, "En curso")).toBe(body.replace("anterior", '"En curso"'));
  expect(changeStatusField("Hola", "Activo")).toBe('---\nestado: "Activo"\n---\nHola');
  expect(() => changeStatusField("---\nestado: [a, b]\n---\nHola", "Activo")).toThrow();
  expect(() => changeStatusField("---\ntexto mal formado", "Activo")).toThrow();
});

test("panel y consulta omiten vacíos sin perder ceros", () => {
  for (const amounts of [
    ["20", ""],
    ["20", " ", "0", "abc"],
  ]) {
    const rows = amounts.map((importe) => ({ ...cards[0], fields: { estado: "A", importe } }));
    const grouped = dashboardGroups(rows, "estado", "importe", { aggregate: "avg" });
    const query = summarize(rows, "importe", "avg");
    expect(grouped.rows).toEqual([["A", amounts.length === 2 ? 20 : 10]]);
    expect(query.value).toBe(grouped.rows[0][1]);
    expect(grouped.missing).toBe(query.missing);
  }
});
