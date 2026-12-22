import { expect, test } from "bun:test";
import {
  analyzeText,
  chunkSettings,
  confusionFromPairs,
  evaluateConfusionMatrix,
  evaluateLedger,
  histogramBins,
  linearRegression,
  numericSummary,
  parseCsv,
  pivotRows,
  profileColumns,
} from "./analytics";

test("resume estadística descriptiva, histograma y regresión lineal", () => {
  const stats = numericSummary([10, 20, 30, 40]);
  expect(stats).not.toBeNull();
  expect(stats!.mean).toBe(25);
  expect(stats!.median).toBe(25);
  expect(stats!.q1).toBe(17.5);
  expect(stats!.q3).toBe(32.5);

  const hist = histogramBins([1, 2, 2, 3, 4, 8, 9, 10], 4);
  expect(hist.labels).toHaveLength(4);
  expect(hist.counts.reduce((a, b) => a + b, 0)).toBe(8);

  const reg = linearRegression([
    [1, 3],
    [2, 5],
    [3, 7],
    [4, 9],
  ]);
  expect(reg).not.toBeNull();
  expect(reg!.slope).toBeCloseTo(2, 6);
  expect(reg!.intercept).toBeCloseTo(1, 6);
  expect(reg!.r2).toBeCloseTo(1, 6);
});

test("parsea CSV con delimitador automático, perfila columnas y genera tabla Pivot", () => {
  const csv = 'Region;Cat;Ventas\nNorte;"Software, Pro";100\nSur;Servicios;50\nNorte;Servicios;150\nSur;;';
  const parsed = parseCsv(csv);
  expect(parsed.columns).toEqual(["Region", "Cat", "Ventas"]);
  expect(parsed.rows).toHaveLength(4);
  expect(parsed.rows[0][1]).toBe("Software, Pro");

  const prof = profileColumns(parsed.columns, parsed.rows);
  expect(prof[0].kind).toBe("text");
  expect(prof[2].kind).toBe("number");
  expect(prof[2].nulls).toBe(1);
  expect(prof[2].stats!.sum).toBe(300);

  const piv = pivotRows(parsed.columns, parsed.rows, "Region", "Ventas", "sum");
  expect(piv.grandTotal).toBe(300);
  expect(piv.rows[0]).toEqual({ label: "Norte", cells: [250], total: 250 });
  expect(piv.rows[1]).toEqual({ label: "Sur", cells: [50], total: 50 });
});

test("valida asientos contables equilibrados y descuadrados", () => {
  const ok = evaluateLedger([
    { cuenta: "Caja", debe: 500, haber: 0 },
    { cuenta: "Ventas", debe: 0, haber: 500 },
  ]);
  expect(ok.balanced).toBe(true);
  expect(ok.totalDebit).toBe(500);
  expect(ok.difference).toBe(0);

  const bad = evaluateLedger([
    ["Caja", "Cobro", 500, 0],
    ["Ventas", "Factura", 0, 420],
  ]);
  expect(bad.balanced).toBe(false);
  expect(bad.difference).toBe(80);
});

test("calcula métricas de matriz de confusión desde matriz y desde pares", () => {
  const m = evaluateConfusionMatrix(
    ["Pos", "Neg"],
    [
      [46, 4],
      [6, 44],
    ],
  );
  expect(m.total).toBe(100);
  expect(m.accuracy).toBeCloseTo(0.9, 6);
  expect(m.macroF1).toBeCloseTo(0.89996, 4);
  expect(m.mcc!).toBeCloseTo(0.80064, 4);

  const fromPairs = confusionFromPairs([
    ["A", "A"],
    ["A", "B"],
    ["B", "B"],
  ]);
  expect(fromPairs.labels).toEqual(["A", "B"]);
  expect(fromPairs.matrix).toEqual([
    [1, 1],
    [0, 1],
  ]);
});

test("analiza métricas de escritura, tokens aproximados y chunks RAG", () => {
  const sample = "Transformers procesan secuencias con atención. Atención permite contexto largo y modelos versátiles.";
  const res = analyzeText(sample, 20, 5);
  expect(res.words).toBe(12);
  expect(res.sentences).toBe(2);
  expect(res.estimatedTokens).toBeGreaterThan(10);
  expect(res.topWords[0][0]).toBe("atención");
  expect(res.topWords[0][1]).toBe(2);
  expect(res.chunks.length).toBeGreaterThanOrEqual(1);
});

test("el asiento rechaza importes inválidos e identifica fila y columna", () => {
  expect(() => evaluateLedger([{ cuenta: "Banco", debe: "abc" }])).toThrow("Fila 1, Debe");
  expect(() =>
    evaluateLedger([
      ["Banco", 0, 0],
      ["Ventas", "Pago", 0, Infinity],
    ]),
  ).toThrow("Fila 2, Haber");
  expect(evaluateLedger([["Banco", "", 0]]).totalDebit).toBe(0);
});

test("la matriz rechaza dimensiones, etiquetas y recuentos inválidos", () => {
  for (const matrix of [
    [[1], [0, 2, 7]],
    [[1, 2]],
    [
      [1, 2],
      [0, -1],
    ],
    [
      [1, 0],
      [1.5, 0],
    ],
    [
      [1, 0],
      [0, NaN],
    ],
  ])
    expect(() => evaluateConfusionMatrix(["A", "B"], matrix)).toThrow();
  expect(() =>
    evaluateConfusionMatrix(
      ["A", "A"],
      [
        [1, 2],
        [0, 2],
      ],
    ),
  ).toThrow();
});

test("CSV detecta el delimitador fuera de cabeceras entrecomilladas", () => {
  expect(parseCsv('"Nombre, tipo, dato";Precio\nA;5')).toEqual({ columns: ["Nombre, tipo, dato", "Precio"], rows: [["A", "5"]] });
  expect(parseCsv('"Tipo; ""A"";\nB"\tTotal\r\nC\t8').columns).toEqual(['Tipo; "A";\nB', "Total"]);
});

test("el solapamiento visible coincide con el aplicado", () => {
  expect(chunkSettings(40, 30)).toEqual({ size: 40, maxOverlap: 24, overlap: 24 });
  expect(chunkSettings(4000, 2000).overlap).toBe(1000);
  expect(chunkSettings(20, -5).overlap).toBe(0);
  const text = "uno dos tres cuatro ".repeat(70);
  expect(analyzeText(text, 40, 30).chunks).toEqual(analyzeText(text, 40, 24).chunks);
});
