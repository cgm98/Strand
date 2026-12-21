import { test, expect } from "bun:test";
import { EditorState } from "@codemirror/state";
import { history, undo } from "@codemirror/commands";
import { blockChange, documentBlocks } from "./blockActions";
import { renderMarkdown } from "../../lib/markdown";
import { parseImage, serializeImage } from "../../lib/images";

for (const nl of ["\n", "\r\n"]) {
  test("mueve y duplica bloques completos, incluido código, con " + JSON.stringify(nl), () => {
    const blocks = ["# Nota", "- una\n- dos", "```js\nconst x = 3\n```", "| A |\n| --- |\n| 2 |"].map((b) => b.split("\n").join(nl));
    const gap = nl.repeat(2);
    const doc = blocks.join(gap);
    const state = EditorState.create({ doc, extensions: [EditorState.lineSeparator.of(nl), history()] });
    const ranges = documentBlocks(state);
    expect(ranges).toHaveLength(4);
    const moved = state.update(blockChange(state, ranges, 3, 1)!).state;
    expect(moved.sliceDoc()).toBe([blocks[0], blocks[3], blocks[1], blocks[2]].join(gap));
    expect(moved.doc.lineAt(moved.selection.main.head).text).toBe("| A |");
    let restored = "";
    undo({
      state: moved,
      dispatch: (tr) => {
        restored = tr.state.sliceDoc();
      },
    });
    expect(restored).toBe(doc);
    const copy = state.update(blockChange(state, ranges, 2, "duplicate")!).state;
    expect(copy.sliceDoc()).toBe([...blocks.slice(0, 3), blocks[2], blocks[3]].join(gap));
  });
}

test("no fusiona los párrafos al desplazar un título", () => {
  const state = EditorState.create({ doc: "Uno\n# Título\nDos" });
  const moved = state.update(blockChange(state, documentBlocks(state), 1, 2)!).state;
  expect(moved.sliceDoc()).toBe("Uno\n\nDos\n\n# Título");
});

test("distingue los avisos de las citas comunes y del código", () => {
  expect(renderMarkdown("> [!TIP]+ Ejemplo\n> **Prueba**")).toContain("callout-tip");
  expect(renderMarkdown("> [!otro] Algo")).not.toContain("note-callout");
  expect(renderMarkdown("```\n> [!BUG]\n```")).not.toContain("note-callout");
});

test("conserva ancho, texto alternativo y pie de imagen", () => {
  const source = '![Plano|350](https://example.org/a.png "Sala")';
  const parsed = parseImage(source)!;
  expect(parsed.alt).toBe("Plano");
  expect(serializeImage(parsed)).toBe(source);
  expect(renderMarkdown(source)).toContain('width="350"');
});

test("mueve Mermaid y código como unidades sin separar sus líneas ni modificar las propiedades", () => {
  const meta = "---\ntipo: Proyecto\n---";
  const code = "~~~js\nconst x = 42;\n~~~";
  const diagram = "~~~mermaid\ngraph LR\n A-->B\n~~~";
  const state = EditorState.create({ doc: [meta, "Inicio", code, "Final", diagram].join("\n\n") });
  const blocks = documentBlocks(state);
  expect(blocks).toHaveLength(4);
  const first = state.update(blockChange(state, blocks, 3, 0)!).state;
  expect(first.sliceDoc()).toBe([meta, diagram, "Inicio", code, "Final"].join("\n\n"));
  const last = first.update(blockChange(first, documentBlocks(first), 2, 3)!).state;
  expect(last.sliceDoc()).toBe([meta, diagram, "Inicio", "Final", code].join("\n\n"));
});
