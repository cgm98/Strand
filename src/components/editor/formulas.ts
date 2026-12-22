export function columnLabel(index: number): string {
  let name = "";
  for (let i = index + 1; i > 0; i = Math.floor((i - 1) / 26)) name = String.fromCharCode(65 + ((i - 1) % 26)) + name;
  return name;
}

function columnIndex(label: string): number {
  return Array.from(label.toUpperCase()).reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
}

export function parseNumericCell(raw: string | undefined): number | null {
  if (!raw) return null;
  let text = raw.trim();
  if (!text) return null;
  let negative = false;
  if (text.startsWith("(") && text.endsWith(")")) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  text = text.replace(/^[$€£¥]\s*/, "").replace(/\s+/g, "");
  let percent = false;
  if (text.endsWith("%")) {
    percent = true;
    text = text.slice(0, -1);
  }
  if (!text) return null;
  const hasComma = text.includes(",");
  const hasDot = text.includes(".");
  if (hasComma && hasDot) {
    text = text.lastIndexOf(",") > text.lastIndexOf(".") ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  } else if (hasComma) {
    const parts = text.split(",");
    if (parts.length === 2) text = text.replace(",", ".");
    else text = text.replace(/,/g, "");
  }
  const n = Number(text);
  if (!Number.isFinite(n)) return null;
  const signed = negative ? -Math.abs(n) : n;
  return percent ? signed / 100 : signed;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "Error";
  const clean = Math.abs(n) < 1e-12 ? 0 : Number(n.toPrecision(14));
  return String(clean);
}

type Token =
  | { type: "num"; value: number }
  | { type: "str"; value: string }
  | { type: "ident"; value: string }
  | { type: "op"; value: string }
  | { type: "punct"; value: string };

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = "";
      i++;
      while (i < input.length && input[i] !== quote) {
        if (input[i] === "\\" && i + 1 < input.length) i++;
        str += input[i++];
      }
      if (input[i] !== quote) return null;
      i++;
      tokens.push({ type: "str", value: str });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(input[i + 1] ?? ""))) {
      let raw = "";
      while (i < input.length && /[0-9.]/.test(input[i])) raw += input[i++];
      if (input[i] === "%") {
        i++;
        const n = Number(raw);
        if (!Number.isFinite(n)) return null;
        tokens.push({ type: "num", value: n / 100 });
      } else {
        const n = Number(raw);
        if (!Number.isFinite(n)) return null;
        tokens.push({ type: "num", value: n });
      }
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let id = "";
      while (i < input.length && /[A-Za-z0-9_.]/.test(input[i])) id += input[i++];
      tokens.push({ type: "ident", value: id });
      continue;
    }
    const two = input.slice(i, i + 2);
    if (["<=", ">=", "<>", "!="].includes(two)) {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }
    if (["+", "-", "*", "/", "^", "=", "<", ">"].includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (["(", ")", ",", ";", ":"].includes(ch)) {
      tokens.push({ type: "punct", value: ch });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

class FormulaError extends Error {
  constructor(message: string) {
    super(message);
  }
}

class UnknownFormulaError extends Error {}

type CellCoord = { row: number; col: number };
type RangeRef = { kind: "range"; start: CellCoord; end: CellCoord };
type EvalValue = number | string | boolean | RangeRef;

const CELL_RE = /^([A-Z]+)(\d+)$/i;

function parseCellRef(name: string): CellCoord | null {
  const m = CELL_RE.exec(name);
  if (!m) return null;
  const row = Number(m[2]) - 1;
  const col = columnIndex(m[1]);
  if (row < 0 || col < 0) return null;
  return { row, col };
}

function isRange(v: EvalValue): v is RangeRef {
  return typeof v === "object" && v !== null && v.kind === "range";
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function percentile(values: number[], p: number): number {
  const ratio = p > 1 && p <= 100 ? p / 100 : p;
  if (ratio < 0 || ratio > 1) throw new FormulaError("Percentil inválido");
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * ratio;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function variance(values: number[], sample: boolean): number {
  const denom = sample ? values.length - 1 : values.length;
  if (denom <= 0) throw new FormulaError("Sin datos");
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return values.reduce((acc, x) => acc + (x - avg) ** 2, 0) / denom;
}

function correlation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) throw new FormulaError("Sin datos");
  let sx = 0,
    sy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let num = 0,
    dx = 0,
    dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  if (denom === 0) throw new FormulaError("Sin datos");
  return num / denom;
}

function irr(flows: number[]): number {
  if (flows.length < 2 || !flows.some((x) => x > 0) || !flows.some((x) => x < 0)) throw new FormulaError("Sin datos");
  const npvAt = (r: number) => flows.reduce((acc, cf, t) => acc + cf / (1 + r) ** t, 0);
  let rate = 0.1;
  for (let iter = 0; iter < 100; iter++) {
    let f = 0,
      df = 0;
    for (let t = 0; t < flows.length; t++) {
      const denom = (1 + rate) ** t;
      f += flows[t] / denom;
      if (t > 0) df -= (t * flows[t]) / (denom * (1 + rate));
    }
    if (Math.abs(f) < 1e-9) return rate;
    if (Math.abs(df) < 1e-12) break;
    const next = rate - f / df;
    if (!Number.isFinite(next) || next <= -0.999) break;
    rate = next;
  }
  let lo = -0.95,
    hi = 5;
  let fLo = npvAt(lo);
  const fHi = npvAt(hi);
  if (fLo * fHi > 0) throw new FormulaError("Sin datos");
  for (let iter = 0; iter < 100; iter++) {
    const mid = (lo + hi) / 2;
    const fMid = npvAt(mid);
    if (Math.abs(fMid) < 1e-9) return mid;
    if (fLo * fMid <= 0) hi = mid;
    else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

function matchesCriterion(raw: string, num: number | null, criterion: EvalValue): boolean {
  if (typeof criterion === "number") return num !== null && Math.abs(num - criterion) < 1e-12;
  const text = String(criterion).trim();
  const cmp = /^(<=|>=|<>|!=|=|<|>)\s*(.+)$/.exec(text);
  if (cmp) {
    const [, op, rhsRaw] = cmp;
    const rhsNum = parseNumericCell(rhsRaw);
    if (num !== null && rhsNum !== null) {
      if (op === "=") return Math.abs(num - rhsNum) < 1e-12;
      if (op === "<>" || op === "!=") return Math.abs(num - rhsNum) >= 1e-12;
      if (op === "<") return num < rhsNum;
      if (op === "<=") return num <= rhsNum;
      if (op === ">") return num > rhsNum;
      if (op === ">=") return num >= rhsNum;
    }
    const lhs = raw.trim().toLowerCase();
    const rhs = rhsRaw.trim().toLowerCase();
    if (op === "=") return lhs === rhs;
    if (op === "<>" || op === "!=") return lhs !== rhs;
    return false;
  }
  return raw.trim().toLowerCase() === text.toLowerCase();
}

const KNOWN_FUNCTIONS = new Set([
  "SUM",
  "SUMA",
  "AVG",
  "PROMEDIO",
  "MEAN",
  "MEDIA",
  "MIN",
  "MAX",
  "COUNT",
  "CONTAR",
  "MEDIAN",
  "MEDIANA",
  "STDEV",
  "STDEV.S",
  "DESVEST",
  "STDEVP",
  "STDEV.P",
  "DESVESTP",
  "VAR",
  "VAR.S",
  "VARP",
  "VAR.P",
  "PERCENTILE",
  "PERCENTIL",
  "CORR",
  "CORREL",
  "SUMIF",
  "SUMAR.SI",
  "COUNTIF",
  "CONTAR.SI",
  "IF",
  "SI",
  "ROUND",
  "REDONDEAR",
  "ABS",
  "SQRT",
  "RAIZ",
  "LN",
  "LOG",
  "EXP",
  "NPV",
  "VAN",
  "IRR",
  "TIR",
  "PMT",
  "PAGO",
  "PCT",
  "MONEDA",
]);

function evaluateExpression(tokens: Token[], rows: string[][], visited: Set<string>): EvalValue {
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];

  function cellText(r: number, c: number): string {
    if (r < 0 || r >= rows.length || c < 0 || c >= (rows[0]?.length ?? 0)) throw new FormulaError("Rango inválido");
    const key = `${r}:${c}`;
    if (visited.has(key)) throw new FormulaError("Rango inválido");
    const raw = rows[r]?.[c] ?? "";
    if (raw.trim().startsWith("=")) {
      const next = new Set(visited);
      next.add(key);
      return evaluateCell(raw, rows, next);
    }
    return raw;
  }

  function cellNumeric(r: number, c: number): number | null {
    return parseNumericCell(cellText(r, c));
  }

  function expandCells(ref: RangeRef): { row: number; col: number; raw: string; num: number | null }[] {
    const r0 = Math.min(ref.start.row, ref.end.row);
    const r1 = Math.max(ref.start.row, ref.end.row);
    const c0 = Math.min(ref.start.col, ref.end.col);
    const c1 = Math.max(ref.start.col, ref.end.col);
    if (r0 < 0 || r1 >= rows.length || c0 < 0 || c1 >= (rows[0]?.length ?? 0)) throw new FormulaError("Rango inválido");
    const out: { row: number; col: number; raw: string; num: number | null }[] = [];
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const raw = cellText(r, c);
        out.push({ row: r, col: c, raw, num: parseNumericCell(raw) });
      }
    }
    return out;
  }

  function collectNumbers(args: EvalValue[]): number[] {
    const nums: number[] = [];
    for (const arg of args) {
      if (isRange(arg)) {
        for (const item of expandCells(arg)) if (item.num !== null) nums.push(item.num);
      } else if (typeof arg === "number") {
        nums.push(arg);
      } else if (typeof arg === "string") {
        const n = parseNumericCell(arg);
        if (n !== null) nums.push(n);
      }
    }
    return nums;
  }

  function toNumber(v: EvalValue): number {
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string") {
      const n = parseNumericCell(v);
      if (n !== null) return n;
    }
    throw new FormulaError("Valor inválido");
  }

  function callFunction(rawName: string, args: EvalValue[]): EvalValue {
    const fn = rawName.toUpperCase();
    if (!KNOWN_FUNCTIONS.has(fn)) throw new UnknownFormulaError();
    if (fn === "SUM" || fn === "SUMA") return collectNumbers(args).reduce((a, b) => a + b, 0);
    if (fn === "COUNT" || fn === "CONTAR") return collectNumbers(args).length;
    if (fn === "AVG" || fn === "PROMEDIO" || fn === "MEAN" || fn === "MEDIA") {
      const nums = collectNumbers(args);
      if (!nums.length) throw new FormulaError("Sin datos");
      return nums.reduce((a, b) => a + b, 0) / nums.length;
    }
    if (fn === "MIN") {
      const nums = collectNumbers(args);
      if (!nums.length) throw new FormulaError("Sin datos");
      return Math.min(...nums);
    }
    if (fn === "MAX") {
      const nums = collectNumbers(args);
      if (!nums.length) throw new FormulaError("Sin datos");
      return Math.max(...nums);
    }
    if (fn === "MEDIAN" || fn === "MEDIANA") {
      const nums = collectNumbers(args);
      if (!nums.length) throw new FormulaError("Sin datos");
      return median(nums);
    }
    if (fn === "VAR" || fn === "VAR.S") return variance(collectNumbers(args), true);
    if (fn === "VARP" || fn === "VAR.P") return variance(collectNumbers(args), false);
    if (fn === "STDEV" || fn === "STDEV.S" || fn === "DESVEST") return Math.sqrt(variance(collectNumbers(args), true));
    if (fn === "STDEVP" || fn === "STDEV.P" || fn === "DESVESTP") return Math.sqrt(variance(collectNumbers(args), false));
    if (fn === "PERCENTILE" || fn === "PERCENTIL") {
      if (args.length !== 2) throw new FormulaError("Argumentos inválidos");
      const nums = collectNumbers([args[0]]);
      if (!nums.length) throw new FormulaError("Sin datos");
      return percentile(nums, toNumber(args[1]));
    }
    if (fn === "CORR" || fn === "CORREL") {
      if (args.length !== 2 || !isRange(args[0]) || !isRange(args[1])) throw new FormulaError("Argumentos inválidos");
      const left = expandCells(args[0]);
      const right = expandCells(args[1]);
      const xs: number[] = [];
      const ys: number[] = [];
      const n = Math.min(left.length, right.length);
      for (let i = 0; i < n; i++) {
        if (left[i].num !== null && right[i].num !== null) {
          xs.push(left[i].num!);
          ys.push(right[i].num!);
        }
      }
      return correlation(xs, ys);
    }
    if (fn === "COUNTIF" || fn === "CONTAR.SI") {
      if (args.length !== 2 || !isRange(args[0])) throw new FormulaError("Argumentos inválidos");
      return expandCells(args[0]).filter((item) => matchesCriterion(item.raw, item.num, args[1])).length;
    }
    if (fn === "SUMIF" || fn === "SUMAR.SI") {
      if ((args.length !== 2 && args.length !== 3) || !isRange(args[0])) throw new FormulaError("Argumentos inválidos");
      const criteriaCells = expandCells(args[0]);
      const sumCells = args.length === 3 && isRange(args[2]) ? expandCells(args[2]) : criteriaCells;
      let total = 0;
      for (let i = 0; i < Math.min(criteriaCells.length, sumCells.length); i++) {
        if (matchesCriterion(criteriaCells[i].raw, criteriaCells[i].num, args[1]) && sumCells[i].num !== null) total += sumCells[i].num!;
      }
      return total;
    }
    if (fn === "IF" || fn === "SI") {
      if (args.length < 2 || args.length > 3) throw new FormulaError("Argumentos inválidos");
      const truthy = typeof args[0] === "boolean" ? args[0] : typeof args[0] === "number" ? args[0] !== 0 : Boolean(args[0]);
      return truthy ? args[1] : (args[2] ?? "");
    }
    if (fn === "ROUND" || fn === "REDONDEAR") {
      const value = toNumber(args[0]);
      const dec = args.length > 1 ? Math.max(0, Math.min(10, Math.round(toNumber(args[1])))) : 0;
      const factor = 10 ** dec;
      return Math.round(value * factor) / factor;
    }
    if (fn === "ABS") return Math.abs(toNumber(args[0]));
    if (fn === "SQRT" || fn === "RAIZ") {
      const v = toNumber(args[0]);
      if (v < 0) throw new FormulaError("Error");
      return Math.sqrt(v);
    }
    if (fn === "LN") {
      const v = toNumber(args[0]);
      if (v <= 0) throw new FormulaError("Error");
      return Math.log(v);
    }
    if (fn === "LOG") {
      const v = toNumber(args[0]);
      if (v <= 0) throw new FormulaError("Error");
      return Math.log10(v);
    }
    if (fn === "EXP") return Math.exp(toNumber(args[0]));
    if (fn === "NPV" || fn === "VAN") {
      if (args.length < 2) throw new FormulaError("Argumentos inválidos");
      const rate = toNumber(args[0]);
      const flows = collectNumbers(args.slice(1));
      if (!flows.length) throw new FormulaError("Sin datos");
      return flows.reduce((acc, cf, idx) => acc + cf / (1 + rate) ** (idx + 1), 0);
    }
    if (fn === "IRR" || fn === "TIR") return irr(collectNumbers(args));
    if (fn === "PMT" || fn === "PAGO") {
      if (args.length !== 3) throw new FormulaError("Argumentos inválidos");
      const rate = toNumber(args[0]);
      const nper = toNumber(args[1]);
      const pv = toNumber(args[2]);
      if (nper <= 0) throw new FormulaError("Argumentos inválidos");
      if (Math.abs(rate) < 1e-12) return -pv / nper;
      const factor = (1 + rate) ** nper;
      return (-pv * rate * factor) / (factor - 1);
    }
    if (fn === "PCT") {
      const v = toNumber(args[0]) * 100;
      const dec = args.length > 1 ? Math.max(0, Math.min(6, Math.round(toNumber(args[1])))) : 1;
      return `${Number(v.toFixed(dec))}%`;
    }
    if (fn === "MONEDA") {
      const v = toNumber(args[0]);
      const symbol = typeof args[1] === "string" ? args[1] : "$";
      const formatted = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return v < 0 ? `(${symbol}${formatted})` : `${symbol}${formatted}`;
    }
    throw new UnknownFormulaError();
  }

  function parseComparison(): EvalValue {
    let left = parseAddSub();
    while (peek()?.type === "op" && ["=", "<>", "!=", "<", "<=", ">", ">="].includes(peek()!.value as string)) {
      const op = take()!.value as string;
      const right = parseAddSub();
      if (typeof left === "string" || typeof right === "string") {
        const l = String(left).trim().toLowerCase();
        const r = String(right).trim().toLowerCase();
        if (op === "=") left = l === r;
        else if (op === "<>" || op === "!=") left = l !== r;
        else if (op === "<") left = l < r;
        else if (op === "<=") left = l <= r;
        else if (op === ">") left = l > r;
        else left = l >= r;
      } else {
        const l = toNumber(left);
        const r = toNumber(right);
        if (op === "=") left = Math.abs(l - r) < 1e-12;
        else if (op === "<>" || op === "!=") left = Math.abs(l - r) >= 1e-12;
        else if (op === "<") left = l < r;
        else if (op === "<=") left = l <= r;
        else if (op === ">") left = l > r;
        else left = l >= r;
      }
    }
    return left;
  }

  function parseAddSub(): EvalValue {
    let left = parseMulDiv();
    while (peek()?.type === "op" && (peek()!.value === "+" || peek()!.value === "-")) {
      const op = take()!.value;
      const right = parseMulDiv();
      left = op === "+" ? toNumber(left) + toNumber(right) : toNumber(left) - toNumber(right);
    }
    return left;
  }

  function parseMulDiv(): EvalValue {
    let left = parsePow();
    while (peek()?.type === "op" && (peek()!.value === "*" || peek()!.value === "/")) {
      const op = take()!.value;
      const right = parsePow();
      if (op === "*") left = toNumber(left) * toNumber(right);
      else {
        const denom = toNumber(right);
        if (denom === 0) throw new FormulaError("División por cero");
        left = toNumber(left) / denom;
      }
    }
    return left;
  }

  function parsePow(): EvalValue {
    const base = parseUnary();
    if (peek()?.type === "op" && peek()!.value === "^") {
      take();
      const exp = parsePow();
      return toNumber(base) ** toNumber(exp);
    }
    return base;
  }

  function parseUnary(): EvalValue {
    if (peek()?.type === "op" && (peek()!.value === "+" || peek()!.value === "-")) {
      const op = take()!.value;
      const v = toNumber(parseUnary());
      return op === "-" ? -v : v;
    }
    return parsePrimary();
  }

  function parsePrimary(): EvalValue {
    const tok = peek();
    if (!tok) throw new UnknownFormulaError();
    if (tok.type === "num" || tok.type === "str") {
      take();
      return tok.value;
    }
    if (tok.type === "punct" && tok.value === "(") {
      take();
      const val = parseComparison();
      if (peek()?.type !== "punct" || peek()!.value !== ")") throw new UnknownFormulaError();
      take();
      return val;
    }
    if (tok.type === "ident") {
      take();
      if (peek()?.type === "punct" && peek()!.value === "(") {
        take();
        const args: EvalValue[] = [];
        if (!(peek()?.type === "punct" && peek()!.value === ")")) {
          args.push(parseComparison());
          while (peek()?.type === "punct" && (peek()!.value === "," || peek()!.value === ";")) {
            take();
            args.push(parseComparison());
          }
        }
        if (peek()?.type !== "punct" || peek()!.value !== ")") throw new UnknownFormulaError();
        take();
        return callFunction(tok.value, args);
      }
      const start = parseCellRef(tok.value);
      if (start) {
        if (peek()?.type === "punct" && peek()!.value === ":") {
          take();
          const next = take();
          if (!next || next.type !== "ident") throw new UnknownFormulaError();
          const end = parseCellRef(next.value);
          if (!end) throw new UnknownFormulaError();
          return { kind: "range", start, end };
        }
        const n = cellNumeric(start.row, start.col);
        return n !== null ? n : cellText(start.row, start.col);
      }
      const upper = tok.value.toUpperCase();
      if (upper === "PI") return Math.PI;
      if (upper === "TRUE" || upper === "VERDADERO") return true;
      if (upper === "FALSE" || upper === "FALSO") return false;
      throw new UnknownFormulaError();
    }
    throw new UnknownFormulaError();
  }

  const result = parseComparison();
  if (pos !== tokens.length) throw new UnknownFormulaError();
  return result;
}

function evaluateCell(cell: string, rows: string[][], visited: Set<string>): string {
  const trimmed = cell.trim();
  if (!trimmed.startsWith("=")) return cell;
  const body = trimmed.slice(1).trim();
  if (!body || body.length > 300) return cell;
  const tokens = tokenize(body);
  if (!tokens || !tokens.length) return cell;
  try {
    const val = evaluateExpression(tokens, rows, visited);
    if (isRange(val)) return cell;
    if (typeof val === "number") return formatNumber(val);
    if (typeof val === "boolean") return val ? "Verdadero" : "Falso";
    return String(val);
  } catch (e) {
    if (e instanceof FormulaError) return e.message;
    return cell;
  }
}

export function calculate(cell: string, rows: string[][], row: number, column: number): string {
  const visited = new Set<string>([`${row}:${column}`]);
  return evaluateCell(cell, rows, visited);
}
