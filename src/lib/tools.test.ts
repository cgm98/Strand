import { expect, test } from "bun:test";
import { parseExtension } from "./extensions";
import { tasksFrom, schedule, updateTask, toggleTask } from "./tasks";
import type { Card } from "./library";
const card = { id: "a", title: "Casa", tasks: [[1, "  - [ ] Leer @fecha(2026-12-31T12:00,diaria)"]] } as Card;
test("La recurrencia conserva hora, sangría y saltos de línea", () => {
  const t = tasksFrom([card])[0];
  expect(t.label).toEqual("Leer");
  expect(updateTask("Lista\r\n" + t.raw + "\r\n", t, toggleTask(t))).toEqual(
    "Lista\r\n  - [x] Leer @fecha(2026-12-31T12:00)\r\n  - [ ] Leer @fecha(2027-01-01T12:00,diaria)\r\n",
  );
});
test("No se cambian líneas desplazadas ni se muestran tareas de notas bloqueadas", () => {
  const t = tasksFrom([card])[0];
  expect(() => updateTask("Otro texto", t, "")).toThrow();
  expect(tasksFrom([{ ...card, locked: true }])).toEqual([]);
  expect(schedule(t.raw, "", "")).toEqual("  - [ ] Leer");
});
test("Las extensiones se instalan apagadas y solo admiten acciones de texto", () => {
  const item = { name: "Bitácora", action: "append", text: "## {{fecha}}" };
  expect(parseExtension(JSON.stringify(item)).enabled).toBe(false);
  for (const invalid of [{ action: "script" }, { enabled: true }, { text: "" }, { command: "shell" }]) {
    expect(() => parseExtension(JSON.stringify({ ...item, ...invalid }))).toThrow();
  }
});
