import { parseNumericCell } from "../components/editor/formulas";

export interface NumericStats {
  count: number;
  sum: number;
  mean: number;
  median: number;
  std: number;
  min: number;
  max: number;
  q1: number;
  q3: number;
  iqr: number;
}

export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const idx = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function numericSummary(values: number[]): NumericStats | null {
  const clean = values.filter(Number.isFinite);
  if (!clean.length) return null;
  const sorted = [...clean].sort((a, b) => a - b);
  const sum = clean.reduce((a, b) => a + b, 0);
  const mean = sum / clean.length;
  const variance = clean.length > 1 ? clean.reduce((a, x) => a + (x - mean) ** 2, 0) / (clean.length - 1) : 0;
  const q1 = quantile(sorted, 0.25);
  const median = quantile(sorted, 0.5);
  const q3 = quantile(sorted, 0.75);
  return {
    count: clean.length,
    sum,
    mean,
    median,
    std: Math.sqrt(variance),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    q1,
    q3,
    iqr: q3 - q1,
  };
}

export function histogramBins(values: number[], requestedBins?: number): { labels: string[]; counts: number[] } {
  const clean = values.filter(Number.isFinite);
  if (!clean.length) return { labels: [], counts: [] };
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const bins = Math.min(40, Math.max(2, Math.round(requestedBins ?? Math.ceil(Math.log2(clean.length) + 1))));
  if (min === max) return { labels: [formatCompact(min)], counts: [clean.length] };
  const width = (max - min) / bins;
  const counts = Array<number>(bins).fill(0);
  for (const v of clean) {
    const idx = Math.min(bins - 1, Math.floor((v - min) / width));
    counts[idx]++;
  }
  const labels = counts.map((_, i) => `${formatCompact(min + i * width)}–${formatCompact(min + (i + 1) * width)}`);
  return { labels, counts };
}

export function linearRegression(points: [number, number][]): { slope: number; intercept: number; r2: number; equation: string } | null {
  const clean = points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (clean.length < 2) return null;
  const n = clean.length;
  const mx = clean.reduce((a, [x]) => a + x, 0) / n;
  const my = clean.reduce((a, [, y]) => a + y, 0) / n;
  let num = 0,
    den = 0;
  for (const [x, y] of clean) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den;
  const intercept = my - slope * mx;
  let ssRes = 0,
    ssTot = 0;
  for (const [x, y] of clean) {
    const pred = slope * x + intercept;
    ssRes += (y - pred) ** 2;
    ssTot += (y - my) ** 2;
  }
  const r2 = ssTot === 0 ? 1 : Math.max(0, 1 - ssRes / ssTot);
  const sign = intercept >= 0 ? "+" : "−";
  const equation = `y = ${formatCompact(slope)}x ${sign} ${formatCompact(Math.abs(intercept))}`;
  return { slope, intercept, r2, equation };
}

export function formatCompact(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1e6 || (Math.abs(n) > 0 && Math.abs(n) < 1e-3)) return n.toExponential(2);
  return String(Number(n.toFixed(Math.abs(n) >= 100 ? 1 : 2)));
}

export function parseCsv(raw: string): { columns: string[]; rows: string[][] } {
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) return { columns: [], rows: [] };
  const counts = [",", ";", "\t"].map((sep) => ({ sep, n: 0 }));
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted) {
      if (ch === "\n" || ch === "\r") break;
      for (const count of counts) if (count.sep === ch) count.n++;
    }
  }
  const delimiter = counts.sort((a, b) => b.n - a.n)[0].sep;
  const parsed: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) parsed.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) parsed.push(row);
  if (!parsed.length) return { columns: [], rows: [] };
  const columns = parsed[0].map((c, i) => c || `Col ${i + 1}`);
  const rows = parsed.slice(1).map((r) => columns.map((_, i) => r[i] ?? ""));
  return { columns, rows };
}

export interface ColumnProfile {
  name: string;
  kind: "number" | "text";
  count: number;
  nulls: number;
  nullPct: number;
  unique: number;
  stats: NumericStats | null;
  top: [string, number][];
}

export function profileColumns(columns: string[], rows: string[][]): ColumnProfile[] {
  const total = rows.length;
  return columns.map((name, colIdx) => {
    let nulls = 0;
    const freq = new Map<string, number>();
    const nums: number[] = [];
    for (const r of rows) {
      const val = (r[colIdx] ?? "").trim();
      if (!val || val === "—" || val.toLowerCase() === "null" || val.toLowerCase() === "na") {
        nulls++;
        continue;
      }
      freq.set(val, (freq.get(val) ?? 0) + 1);
      const n = parseNumericCell(val);
      if (n !== null) nums.push(n);
    }
    const nonNull = total - nulls;
    const isNumber = nonNull > 0 && nums.length / nonNull >= 0.8;
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    return {
      name,
      kind: isNumber ? "number" : "text",
      count: nonNull,
      nulls,
      nullPct: total ? (nulls / total) * 100 : 0,
      unique: freq.size,
      stats: isNumber ? numericSummary(nums) : null,
      top,
    };
  });
}

export type PivotAgg = "count" | "sum" | "avg" | "min" | "max";

export interface PivotResult {
  rowKey: string;
  colLabels: string[];
  rows: { label: string; cells: (number | null)[]; total: number | null }[];
  grandTotal: number | null;
}

function reduceAgg(values: number[], agg: PivotAgg): number | null {
  if (agg === "count") return values.length;
  if (!values.length) return null;
  if (agg === "sum") return values.reduce((a, b) => a + b, 0);
  if (agg === "avg") return values.reduce((a, b) => a + b, 0) / values.length;
  if (agg === "min") return Math.min(...values);
  return Math.max(...values);
}

export function pivotRows(
  columns: string[],
  rows: string[][],
  rowKey: string,
  valueKey: string | undefined,
  agg: PivotAgg = "sum",
  colKey?: string,
): PivotResult {
  const rowIdx = columns.indexOf(rowKey);
  const valIdx = valueKey ? columns.indexOf(valueKey) : -1;
  const colIdx = colKey ? columns.indexOf(colKey) : -1;
  if (rowIdx < 0) return { rowKey, colLabels: [], rows: [], grandTotal: null };

  const colSet = new Set<string>();
  const buckets = new Map<string, Map<string, number[]>>();
  const allValues: number[] = [];

  for (const r of rows) {
    const rLabel = (r[rowIdx] ?? "").trim() || "Sin valor";
    const cLabel = colIdx >= 0 ? (r[colIdx] ?? "").trim() || "Sin valor" : "Valor";
    colSet.add(cLabel);
    let num = 1;
    if (agg !== "count") {
      const parsed = valIdx >= 0 ? parseNumericCell(r[valIdx]) : null;
      if (parsed === null) continue;
      num = parsed;
    }
    allValues.push(num);
    let colMap = buckets.get(rLabel);
    if (!colMap) {
      colMap = new Map();
      buckets.set(rLabel, colMap);
    }
    const list = colMap.get(cLabel) ?? [];
    list.push(num);
    colMap.set(cLabel, list);
  }

  const colLabels = [...colSet].sort((a, b) => a.localeCompare(b));
  const outRows = [...buckets.entries()]
    .map(([label, colMap]) => {
      const rowValues: number[] = [];
      const cells = colLabels.map((c) => {
        const list = colMap.get(c) ?? [];
        rowValues.push(...list);
        return reduceAgg(list, agg);
      });
      return { label, cells, total: reduceAgg(rowValues, agg) };
    })
    .sort((a, b) => (b.total ?? -Infinity) - (a.total ?? -Infinity));

  return {
    rowKey,
    colLabels,
    rows: outRows,
    grandTotal: reduceAgg(allValues, agg),
  };
}

export interface LedgerEntry {
  date: string;
  account: string;
  concept: string;
  debit: number;
  credit: number;
}

export interface LedgerSummary {
  entries: LedgerEntry[];
  totalDebit: number;
  totalCredit: number;
  difference: number;
  balanced: boolean;
}

function ledgerAmount(value: unknown, row: number, column: string): number {
  if (value == null || (typeof value === "string" && !value.trim())) return 0;
  const amount = typeof value === "number" ? value : typeof value === "string" ? parseNumericCell(value) : null;
  if (amount === null || !Number.isFinite(amount)) throw Error(`Fila ${row}, ${column}: importe no válido.`);
  return amount;
}

export function evaluateLedger(rawEntries: unknown): LedgerSummary {
  if (!Array.isArray(rawEntries) || !rawEntries.length) {
    return { entries: [], totalDebit: 0, totalCredit: 0, difference: 0, balanced: true };
  }
  const entries: LedgerEntry[] = [];
  for (const [index, item] of rawEntries.entries()) {
    if (Array.isArray(item)) {
      const account = String(item[0] ?? "").trim();
      const hasConcept = item.length >= 4;
      const concept = hasConcept ? String(item[1] ?? "").trim() : "";
      const debit = ledgerAmount(item[hasConcept ? 2 : 1], index + 1, "Debe");
      const credit = ledgerAmount(item[hasConcept ? 3 : 2], index + 1, "Haber");
      const date = item.length >= 5 ? String(item[4] ?? "").trim() : "";
      if (account || debit || credit) entries.push({ date, account: account || "Sin cuenta", concept, debit, credit });
    } else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const account = String(rec.account ?? rec.cuenta ?? "").trim();
      const concept = String(rec.concept ?? rec.concepto ?? rec.detail ?? "").trim();
      const date = String(rec.date ?? rec.fecha ?? "").trim();
      const debit = ledgerAmount(rec.debit ?? rec.debe ?? rec.ingreso, index + 1, "Debe");
      const credit = ledgerAmount(rec.credit ?? rec.haber ?? rec.egreso, index + 1, "Haber");
      if (account || debit || credit) entries.push({ date, account: account || "Sin cuenta", concept, debit, credit });
    } else throw Error(`Fila ${index + 1}: movimiento no válido.`);
  }
  const totalDebit = entries.reduce((a, e) => a + e.debit, 0);
  const totalCredit = entries.reduce((a, e) => a + e.credit, 0);
  const difference = Number((totalDebit - totalCredit).toFixed(6));
  return {
    entries,
    totalDebit,
    totalCredit,
    difference,
    balanced: Math.abs(difference) < 0.005,
  };
}

export interface ClassMetrics {
  label: string;
  tp: number;
  fp: number;
  fn: number;
  support: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface ConfusionSummary {
  labels: string[];
  matrix: number[][];
  total: number;
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  mcc: number | null;
  perClass: ClassMetrics[];
}

export function evaluateConfusionMatrix(labels: string[], matrix: number[][]): ConfusionSummary {
  const k = labels.length;
  if (!k || matrix.length !== k || labels.some((label) => !label.trim()) || new Set(labels).size !== k)
    throw Error("Indica una etiqueta distinta por cada fila de la matriz.");
  for (const [index, row] of matrix.entries()) {
    if (!Array.isArray(row) || row.length !== k) throw Error(`Fila ${index + 1}: la matriz debe tener ${k} columnas.`);
    const invalid = row.findIndex((n) => !Number.isSafeInteger(n) || n < 0);
    if (invalid !== -1) throw Error(`Fila ${index + 1}, columna ${invalid + 1}: usa un entero no negativo.`);
  }
  let total = 0;
  let correct = 0;
  const rowSums = Array<number>(k).fill(0);
  const colSums = Array<number>(k).fill(0);
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      const v = matrix[i][j];
      rowSums[i] += v;
      colSums[j] += v;
      total += v;
      if (i === j) correct += v;
    }
  }
  const perClass: ClassMetrics[] = labels.map((label, i) => {
    const tp = matrix[i][i];
    const fn = rowSums[i] - tp;
    const fp = colSums[i] - tp;
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return { label, tp, fp, fn, support: rowSums[i], precision, recall, f1 };
  });
  const accuracy = total > 0 ? correct / total : 0;
  const macroPrecision = k > 0 ? perClass.reduce((a, c) => a + c.precision, 0) / k : 0;
  const macroRecall = k > 0 ? perClass.reduce((a, c) => a + c.recall, 0) / k : 0;
  const macroF1 = k > 0 ? perClass.reduce((a, c) => a + c.f1, 0) / k : 0;
  let mcc: number | null = null;
  if (total > 0) {
    let sumPkTk = 0,
      sumPk2 = 0,
      sumTk2 = 0;
    for (let i = 0; i < k; i++) {
      sumPkTk += colSums[i] * rowSums[i];
      sumPk2 += colSums[i] ** 2;
      sumTk2 += rowSums[i] ** 2;
    }
    const denom = Math.sqrt((total ** 2 - sumPk2) * (total ** 2 - sumTk2));
    mcc = denom > 0 ? (correct * total - sumPkTk) / denom : 0;
  }
  return { labels, matrix, total, accuracy, macroPrecision, macroRecall, macroF1, mcc, perClass };
}

export function confusionFromPairs(pairs: [string, string][]): { labels: string[]; matrix: number[][] } {
  const labelSet = new Set<string>();
  for (const [actual, predicted] of pairs) {
    labelSet.add(actual);
    labelSet.add(predicted);
  }
  const labels = [...labelSet];
  const idx = new Map(labels.map((l, i) => [l, i]));
  const matrix = labels.map(() => Array<number>(labels.length).fill(0));
  for (const [actual, predicted] of pairs) {
    const r = idx.get(actual)!;
    const c = idx.get(predicted)!;
    matrix[r][c]++;
  }
  return { labels, matrix };
}

export interface TextChunk {
  index: number;
  tokens: number;
  words: number;
  text: string;
}

export interface TextAnalysis {
  chars: number;
  charsNoSpaces: number;
  words: number;
  sentences: number;
  paragraphs: number;
  readingMinutes: number;
  avgWordsPerSentence: number;
  estimatedTokens: number;
  topWords: [string, number][];
  chunks: TextChunk[];
}

const STOPWORDS = new Set([
  "de",
  "la",
  "que",
  "el",
  "en",
  "y",
  "a",
  "los",
  "del",
  "se",
  "las",
  "por",
  "un",
  "para",
  "con",
  "no",
  "una",
  "su",
  "al",
  "lo",
  "como",
  "más",
  "pero",
  "sus",
  "le",
  "ya",
  "o",
  "este",
  "sí",
  "porque",
  "esta",
  "son",
  "entre",
  "cuando",
  "muy",
  "sin",
  "sobre",
  "ser",
  "es",
  "the",
  "and",
  "of",
  "to",
  "in",
  "is",
  "for",
  "that",
  "on",
  "with",
  "as",
  "it",
  "this",
  "be",
  "are",
  "by",
  "an",
  "or",
  "at",
  "from",
]);

export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const segments = trimmed.match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];
  let tokens = 0;
  for (const seg of segments) {
    if (seg.length <= 4) tokens += 1;
    else tokens += Math.ceil(seg.length / 4);
  }
  return tokens;
}

export function chunkSettings(chunk: unknown, overlap: unknown) {
  const size = typeof chunk === "number" && Number.isFinite(chunk) ? Math.max(20, Math.min(4000, Math.round(chunk))) : 120;
  const maxOverlap = Math.min(1000, Math.floor(size * 0.6));
  const requested = typeof overlap === "number" && Number.isFinite(overlap) ? Math.round(overlap) : 20;
  return { size, maxOverlap, overlap: Math.max(0, Math.min(maxOverlap, requested)) };
}

export function analyzeText(raw: string, chunkTokens = 120, overlapTokens = 20): TextAnalysis {
  const text = raw.trim();
  if (!text) {
    return {
      chars: 0,
      charsNoSpaces: 0,
      words: 0,
      sentences: 0,
      paragraphs: 0,
      readingMinutes: 0,
      avgWordsPerSentence: 0,
      estimatedTokens: 0,
      topWords: [],
      chunks: [],
    };
  }
  const wordTokens = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? [];
  const sentences = text.split(/[.!?…]+(?:\s+|$)/).filter((s) => s.trim().length > 0).length || 1;
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length || 1;
  const freq = new Map<string, number>();
  for (const w of wordTokens) {
    const lower = w.toLowerCase();
    if (lower.length < 3 || STOPWORDS.has(lower)) continue;
    freq.set(lower, (freq.get(lower) ?? 0) + 1);
  }
  const topWords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const rawWords = text.split(/\s+/).filter(Boolean);
  const { size: safeChunk, overlap: safeOverlap } = chunkSettings(chunkTokens, overlapTokens);
  const wordsPerToken = wordTokens.length > 0 ? wordTokens.length / Math.max(1, estimateTokens(text)) : 0.75;
  const chunkWords = Math.max(10, Math.round(safeChunk * wordsPerToken));
  const stepWords = Math.max(1, chunkWords - Math.round(safeOverlap * wordsPerToken));
  const chunks: TextChunk[] = [];
  for (let i = 0; i < rawWords.length && chunks.length < 100; i += stepWords) {
    const slice = rawWords.slice(i, i + chunkWords).join(" ");
    chunks.push({
      index: chunks.length + 1,
      tokens: estimateTokens(slice),
      words: Math.min(chunkWords, rawWords.length - i),
      text: slice,
    });
    if (i + chunkWords >= rawWords.length) break;
  }
  return {
    chars: text.length,
    charsNoSpaces: text.replace(/\s+/g, "").length,
    words: wordTokens.length,
    sentences,
    paragraphs,
    readingMinutes: Math.max(0.1, Number((wordTokens.length / 220).toFixed(1))),
    avgWordsPerSentence: Number((wordTokens.length / sentences).toFixed(1)),
    estimatedTokens: estimateTokens(text),
    topWords,
    chunks,
  };
}
