import { expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { history, undo } from "@codemirror/commands";
import { frontmatter, updateProperties } from "../../lib/frontmatter";
import { layoutParts, layoutSource } from "../../lib/layouts";
import { parseImage, serializeImage } from "../../lib/images";
import { renderMarkdown } from "../../lib/markdown";
import { previewBlocks } from "./liveDocument";
import { blockChange, selectedBlocks } from "./blockActions";
import { footnoteChange, footnoteLinks } from "./footnotes";

test("las propiedades conservan comentarios, tipos y listas YAML", () => {
  const raw = "---\r\n# campos\r\ncount: 3\r\ntags: [a, b]\r\n---";
  const { old, insert } = updateProperties(
    raw + "\r\nCuerpo",
    new Map([
      ["count", "6"],
      ["icon", "📚"],
      ["cover", "attachments/a.png"],
    ]),
  );
  expect(old).toBe(raw);
  expect(insert).toContain("# campos\r\n");
  expect(frontmatter(insert)?.doc.toJS()).toEqual({ count: 6, tags: ["a", "b"], icon: "📚", cover: "attachments/a.png" });
  expect(() => updateProperties(raw, new Map([["tags", "b"]]))).toThrow();
  expect(() => updateProperties("---\na: [\n---", new Map([["icon", "X"]]))).toThrow();
  expect(frontmatter("Texto\n---\nkey: val\n---")).toBeNull();
  expect(renderMarkdown(raw + "\n\nHola")).not.toContain("count:");
});

test("los bloques de columnas admiten código con delimitadores anidados", () => {
  const parts = ["**Resumen**", "```ts\nconst a=2\n```"];
  const md = layoutSource("columns", parts);
  const blocks = previewBlocks(md);
  expect(blocks).toHaveLength(1);
  expect(blocks[0].kind).toBe("columns");
  expect(layoutParts("columns", blocks[0].code!)).toEqual(parts);
  expect(renderMarkdown(md)).toContain("<strong>Resumen</strong>");
  expect(renderMarkdown(md)).toContain("language-ts");
});

test("galería y alineación conservan imagen, ancho y título", () => {
  const source = '![Familia|420|right](https://example.org/a.png "Viaje")';
  expect(serializeImage(parseImage(source)!)).toBe(source);
  expect(renderMarkdown(source)).toContain('class="align-right"');
  const gallery = layoutSource("gallery", [source, source]);
  expect(previewBlocks(gallery)[0].kind).toBe("gallery");
  expect(renderMarkdown(gallery).match(/<img /g)).toHaveLength(2);
});

for (const nl of ["\n", "\r\n"]) {
  test("la selección contigua se mueve y deshace en conjunto " + JSON.stringify(nl), () => {
    const sections = ["---\nicon: X\n---", "Uno", "Dos", "Tres", "Cuatro"];
    const text = sections.join("\n\n");
    const state = EditorState.create({
      doc: text.split("\n").join(nl),
      selection: { anchor: text.indexOf("Dos") + 1, head: text.indexOf("Tres") + 2 },
      extensions: [history(), EditorState.lineSeparator.of(nl)],
    });
    const { blocks, index, group } = selectedBlocks(state, state.selection.main.head);
    expect(group).toHaveLength(2);
    expect(index).toBe(1);
    const moved = state.update(blockChange(state, blocks, index, index + 1)!).state;
    expect(moved.doc.toString()).toBe([sections[0], "Uno", "Cuatro", "Dos", "Tres"].join("\n\n"));
    const duplicated = state.update(blockChange(state, blocks, index, "duplicate")!).state;
    expect(duplicated.doc.toString()).toContain("Dos\n\nTres\n\nDos\n\nTres");
    let restored = "";
    undo({
      state: moved,
      dispatch: (tr) => {
        restored = tr.state.sliceDoc();
      },
    });
    expect(restored).toBe(state.sliceDoc());
  });
  test("notas al pie con identificadores únicos y retorno " + JSON.stringify(nl), () => {
    const state = EditorState.create({ doc: "Texto[^1] y otra", selection: { anchor: 16 }, extensions: [EditorState.lineSeparator.of(nl)] });
    const updated = state.update(footnoteChange(state)).state;
    expect(updated.doc.toString()).toBe("Texto[^1] y otra[^2]\n\n[^2]: ");
    const text = updated.doc.toString() + "Fuente";
    const links = footnoteLinks(text, () => true);
    expect(links.get("2")?.body).toBe("Fuente");
    expect(links.get("2")?.refs).toEqual([16]);
    expect(renderMarkdown(text)).toContain('class="footnote-backref"');
  });
}

test("las columnas conservan los espacios y líneas en blanco del contenido", () => {
  const columns = ["\nInicio  \n", "", "Final\n"];
  expect(layoutParts("columns", previewBlocks(layoutSource("columns", columns))[0].code!)).toEqual(columns);
});
