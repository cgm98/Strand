import { type EditorState, type TransactionSpec } from "@codemirror/state";
import { parseMarkdown } from "../../lib/markdown";

type Block = { from: number; to: number };

export function documentBlocks(state: EditorState) {
  const blocks: Block[] = [];
  for (const token of parseMarkdown(state.doc.toString())) {
    if (token.type === "strand_properties") continue;
    if (token.level !== 0 || !token.map || token.nesting < 0) continue;
    const [start, end] = token.map;
    if (start >= end || end > state.doc.lines) continue;
    let last = end;
    while (last > start + 1 && !state.doc.line(last).text.trim()) last--;
    blocks.push({ from: state.doc.line(start + 1).from, to: state.doc.line(last).to });
  }
  return blocks.sort((a, b) => a.from - b.from);
}

// Los huecos entre bloques pueden contener definiciones de referencias invisibles.
// Se conservan intactos y solo se sustituyen los rangos de los bloques.
export function blockChange(state: EditorState, blocks: Block[], index: number, destination: number | "duplicate"): TransactionSpec | null {
  const source = blocks[index];
  if (!source) return null;
  const text = (block: Block) => state.doc.sliceString(block.from, block.to, state.lineBreak);
  const separator = state.lineBreak.repeat(2);
  if (destination === "duplicate") {
    return {
      changes: { from: source.to, insert: separator + text(source) },
      selection: { anchor: source.to + 2 },
      scrollIntoView: true,
    };
  }
  if (!blocks[destination] || index === destination) return null;
  const start = Math.min(index, destination);
  const stop = Math.max(index, destination);
  const ordered = blocks.slice(start, stop + 1);
  ordered.splice(index - start, 1);
  ordered.splice(destination - start, 0, source);
  const changes = ordered.map((block, offset) => {
    const i = start + offset;
    const range = blocks[i];
    const adjacent = i > 0 && blocks[i - 1].to + 1 === range.from;
    const trailing = i === stop && blocks[i + 1]?.from === range.to + 1;
    const prefix = adjacent ? state.lineBreak : "";
    return { ...range, insert: prefix + text(block) + (trailing ? state.lineBreak : "") };
  });
  const changeSet = state.changes(changes);
  const pos = blocks[destination].from;
  const anchor = changeSet.mapPos(pos, -1) + Number(destination > 0 && blocks[destination - 1].to + 1 === pos);
  return { changes: changeSet, selection: { anchor }, scrollIntoView: true };
}

export function selectedBlocks(state: EditorState, pos: number) {
  const blocks = documentBlocks(state);
  const { from, to, empty } = state.selection.main;
  const group = empty ? [] : blocks.filter((b) => b.from < to && b.to > from);
  if (group.length > 1 && pos >= Math.min(from, group[0].from) && pos <= Math.max(to, group[group.length - 1].to)) {
    const index = blocks.indexOf(group[0]);
    blocks.splice(index, group.length, { from: group[0].from, to: group[group.length - 1].to });
    return { blocks, index, group };
  }
  return { blocks, index: blocks.findIndex((b) => b.from <= pos && b.to >= pos), group: [] };
}
