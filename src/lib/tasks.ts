import type { Card } from "./library";
export function tasksFrom(cards: Card[]) {
  return cards
    .flatMap((c) =>
      (c.locked ? [] : (c.tasks ?? [])).map(([index, raw]) => {
        const date = raw.match(/ @fecha\((\d{4}-\d\d-\d\dT\d\d:\d\d)(?:,(diaria|semanal))?\)$/);
        return {
          id: c.id,
          version: c.version,
          title: c.title,
          index,
          raw,
          done: /^\s*[-*+]\s*\[[xX]\]/.test(raw),
          label: raw.slice(0, date?.index).replace(/^\s*[-*+]\s*\[.\]\s*/, ""),
          date: date?.[1] ?? "",
          repeat: date?.[2] ?? "",
        };
      }),
    )
    .sort((a, b) => (a.date || "z").localeCompare(b.date || "z"));
}
export type Task = ReturnType<typeof tasksFrom>[number];
export function schedule(raw: string, date: string, repeat: string) {
  return (
    raw.replace(/ @fecha\(\d{4}-\d\d-\d\dT\d\d:\d\d(?:,(?:diaria|semanal))?\)$/, "") + (date ? " @fecha(" + date + (repeat ? "," + repeat : "") + ")" : "")
  );
}
export function toggleTask(t: Task) {
  const checked = t.raw.replace(/^([\s]*[-*+]\s*)\[.\]/, t.done ? "$1[ ]" : "$1[x]");
  if (!t.done && t.date && t.repeat) {
    const next = new Date(t.date);
    if (!Number.isFinite(next.getTime())) return checked;
    next.setDate(next.getDate() + (t.repeat === "diaria" ? 1 : 7));
    const date = new Date(next.getTime() - next.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    return schedule(checked, t.date, "") + "\n" + schedule(t.raw, date, t.repeat);
  }
  return checked;
}
export function updateTask(body: string, t: Task, replacement: string) {
  const lines = body.split("\n");
  if (lines[t.index]?.replace(/\r$/, "") !== t.raw) throw Error("La tarea cambió. Vuelve a abrir la lista.");
  const cr = lines[t.index].endsWith("\r");
  lines[t.index] = cr ? replacement.replace(/\n/g, "\r\n") + "\r" : replacement;
  return lines.join("\n");
}
