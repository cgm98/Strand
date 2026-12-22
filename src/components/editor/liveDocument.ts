import { visualType } from "../../lib/visual";
import { layoutType } from "../../lib/layouts";
import { inlineMathRanges, parseMarkdown } from "../../lib/markdown";
import { EditorState, type Text } from "@codemirror/state";

export interface PreviewBlock {
  from: number;
  to: number;
  source: string;
  kind: "visual" | "mermaid" | "table" | "math" | "code" | "rule" | "properties" | "columns" | "gallery";
  code?: string;
}
// Positions always refer to the original text, never a reserialized document.
export function previewBlocks(source: string): PreviewBlock[] {
  // markdown-it normalizes CRLF and lone CR before producing token line maps.
  const lines = source.split(/\r\n|\r|\n/);
  const offsets = [0];
  for (const match of source.matchAll(/\r\n|\r|\n/g)) offsets.push(match.index! + match[0].length);
  const result: PreviewBlock[] = [];
  for (const token of parseMarkdown(source)) {
    if (!token.map) continue;
    const [start, end] = token.map;
    const kind: PreviewBlock["kind"] | null =
      token.level === 0 && token.type === "fence" && visualType(token.info)
        ? "visual"
        : token.type === "strand_properties"
          ? "properties"
          : token.type === "fence" && layoutType(token.info)
            ? layoutType(token.info)
            : token.type === "table_open"
              ? "table"
              : token.type === "note_math_block"
                ? "math"
                : token.type === "hr"
                  ? "rule"
                  : token.type === "code_block"
                    ? "code"
                    : token.type === "fence"
                      ? token.info.trim().split(/\s+/)[0].toLowerCase() === "mermaid"
                        ? "mermaid"
                        : ["math", "latex", "tex"].includes(token.info.trim().split(/\s+/)[0].toLowerCase())
                          ? "math"
                          : "code"
                      : null;
    if (!kind) continue;
    // `code`/`rule` anidados (en listas o citas) ya quedan resaltados por el árbol de
    // sintaxis de CodeMirror (ver liveDecorations). Tabla/math/mermaid no tienen ese
    // respaldo: sin esto, una tabla dentro de una lista se quedaba en texto plano.
    if (token.level !== 0 && (kind === "code" || kind === "rule")) continue;
    // Do not replace an unfinished fence while the user is typing.
    if (token.type === "fence") {
      const closing = (lines[end - 1] || "").trim();
      if (end - start < 2 || !new RegExp("^" + token.markup[0] + "{" + token.markup.length + ",}\\s*$").test(closing)) continue;
    }
    const from = offsets[start],
      to = Math.min(source.length, offsets[end - 1] + lines[end - 1].length);
    result.push({ from, to, source: source.slice(from, to), kind, code: token.content });
  }
  return result.sort((a, b) => a.from - b.from);
}
// La vista previa y los comandos deben usar las mismas posiciones de CodeMirror.
const cache = new WeakMap<Text, { blocks: PreviewBlock[]; openMath?: number }>();
function contextFor(doc: Text) {
  const cached = cache.get(doc);
  if (cached) return cached;
  const source = doc.toString();
  const blocks = previewBlocks(source);
  // Markdown-it deja como texto los delimitadores todavía sin cerrar.
  let openMath: number | undefined;
  let index = 0;
  for (const match of source.matchAll(/^ {0,3}(?:\$\$|\\\[)[ \t]*$/gm)) {
    const from = match.index!;
    while (index < blocks.length && blocks[index].to < from) index++;
    if (!blocks[index] || blocks[index].from > from) {
      openMath = from;
      break;
    }
  }
  const context = { blocks, openMath };
  cache.set(doc, context);
  return context;
}
export function editorBlocks(doc: Text) {
  return contextFor(doc).blocks;
}
export function insideFormula(doc: Text, pos: number) {
  const { blocks, openMath } = contextFor(doc);
  const block = blocks.find((b) => b.from <= pos && pos <= b.to);
  if (block) return block.kind === "math";
  if (openMath !== undefined && pos >= openMath) return true;
  const line = doc.lineAt(pos);
  return inlineMathRanges(line.text).some((r) => line.from + r.from < pos && pos < line.from + r.to);
}
export function selectionTouches(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}
export function wrapSelection(state: EditorState, delimiter: string) {
  const { from, to } = state.selection.main;
  const selected = state.sliceDoc(from, to);
  if (from >= delimiter.length && state.sliceDoc(from - delimiter.length, from) === delimiter && state.sliceDoc(to, to + delimiter.length) === delimiter) {
    return {
      changes: [
        { from: from - delimiter.length, to: from, insert: "" },
        { from: to, to: to + delimiter.length, insert: "" },
      ],
      selection: { anchor: from - delimiter.length, head: to - delimiter.length },
    };
  }
  return { changes: { from, to, insert: delimiter + selected + delimiter }, selection: { anchor: from + delimiter.length, head: to + delimiter.length } };
}
