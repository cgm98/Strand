import { expect, test } from "bun:test";
import { calculate, columnLabel } from "./formulas";
test("calcula rangos sin interpretar código ni incluir texto", () => {
  const rows = [["Precio"], ["0,1"], ["0.2"], ["—"], [""]];
  expect(columnLabel(26)).toBe("AA");
  expect(calculate("=SUMA(A2:A4)", rows, 4, 0)).toBe("0.3");
  expect(calculate("=AVG(A2:A4)", rows, 4, 0)).toBe("0.15");
  expect(calculate("=COUNT(A2:A4)", rows, 4, 0)).toBe("2");
  expect(calculate("=MAX(A2:A5)", rows, 4, 0)).toBe("Rango inválido");
  expect(calculate("=alert(1)", rows, 4, 0)).toBe("=alert(1)");
});
