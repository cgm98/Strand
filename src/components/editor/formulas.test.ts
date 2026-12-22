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

test("soporta aritmética entre celdas, referencias encadenadas y ciclos", () => {
  const rows = [
    ["Cant", "Precio", "Total"],
    ["3", "$1,250.50", "=A2*B2"],
    ["2", "(100)", "=A3*B3"],
    ["", "", "=SUMA(C2:C3)"],
    ["=B5", "=A5", ""],
  ];
  expect(calculate("=A2*B2", rows, 1, 2)).toBe("3751.5");
  expect(calculate("=A3*B3", rows, 2, 2)).toBe("-200");
  expect(calculate("=SUMA(C2:C3)", rows, 3, 2)).toBe("3551.5");
  expect(calculate("=PCT((C2-3000)/3000)", rows, 4, 2)).toBe("25.1%");
  expect(calculate("=MONEDA(C2)", rows, 4, 2)).toBe("$3,751.50");
  expect(calculate("=MONEDA(C3)", rows, 4, 2)).toBe("($200.00)");
  expect(calculate("=B5", rows, 4, 0)).toBe("Rango inválido");
});

test("calcula estadística, condicionales y funciones financieras", () => {
  const rows = [
    ["Cat", "X", "Y", "Flujo"],
    ["A", "10", "20", "-1000"],
    ["B", "20", "40", "400"],
    ["A", "30", "60", "500"],
    ["B", "40", "80", "500"],
    ["", "", "", ""],
  ];
  expect(calculate("=MEDIANA(B2:B5)", rows, 5, 1)).toBe("25");
  expect(Number(calculate("=DESVEST(B2:B5)", rows, 5, 1))).toBeCloseTo(12.909944487, 5);
  expect(calculate("=PERCENTIL(B2:B5, 75)", rows, 5, 1)).toBe("32.5");
  expect(Number(calculate("=CORREL(B2:B5, C2:C5)", rows, 5, 1))).toBeCloseTo(1, 8);
  expect(calculate('=SUMAR.SI(A2:A5, "A", B2:B5)', rows, 5, 0)).toBe("40");
  expect(calculate('=CONTAR.SI(B2:B5, ">=20")', rows, 5, 0)).toBe("3");
  expect(calculate('=SI(B5>30, "Alto", "Bajo")', rows, 5, 0)).toBe("Alto");
  expect(Number(calculate("=VAN(0.1, D3:D5) + D2", rows, 5, 3))).toBeCloseTo(152.51690458, 4);
  expect(Number(calculate("=TIR(D2:D5)", rows, 5, 3))).toBeCloseTo(0.18162, 3);
  expect(Number(calculate("=PAGO(0.01, 12, 1000)", rows, 5, 3))).toBeCloseTo(-88.84878868, 4);
});
