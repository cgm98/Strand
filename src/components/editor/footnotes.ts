import type { EditorState } from "@codemirror/state";
export function footnoteChange(state: EditorState) {
  const doc = state.doc.toString();
  let i = 1;
  while (doc.includes("[^" + i + "]")) i++;
  const ref = "[^" + i + "]";
  const pos = state.selection.main.head;
  const tail = "\n\n" + ref + ": ";
  const changes = state.changes([
    { from: pos, insert: ref },
    { from: state.doc.length, insert: tail.replace(/\n/g, state.lineBreak) },
  ]);
  return { changes, selection: { anchor: changes.newLength }, scrollIntoView: true };
}

export function footnoteLinks(source: string, allowed: (from: number, to: number) => boolean) {
  const entries = new Map<string, { definition?: number; body?: string; refs: number[] }>();
  for (const m of source.matchAll(/\[\^([^\s[\]]+)\]/g)) {
    const pos = m.index!;
    if (source[pos - 1] === "\\" || !allowed(pos, pos + m[0].length)) continue;
    const id = m[1];
    const item = entries.get(id) ?? { refs: [] as number[] };
    const end = pos + m[0].length;
    if (source[end] === ":" && /^ {0,3}$/.test(source.slice(source.lastIndexOf("\n", pos - 1) + 1, pos))) {
      item.definition = pos;
      item.body = source
        .slice(end + 1, end + 301)
        .split("\n")[0]
        .trim();
    } else item.refs.push(pos);
    entries.set(id, item);
  }
  return entries;
}
