export function columnLabel(index: number): string {
  let name = "";
  for (let i = index + 1; i > 0; i = Math.floor((i - 1) / 26)) name = String.fromCharCode(65 + ((i - 1) % 26)) + name;
  return name;
}
export function calculate(cell: string, rows: string[][], row: number, column: number) {
  const match = /^=(SUMA?|AVG|PROMEDIO|MIN|MAX|COUNT|CONTAR)\(([A-Z]+)(\d+):\2(\d+)\)$/i.exec(cell.trim());
  if (!match) return cell;
  const [, fn, label, start, end] = match;
  const c = Array.from(label.toUpperCase()).reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const a = Number(start) - 1,
    b = Number(end) - 1;
  if (a < 0 || b < a || b >= rows.length || c >= (rows[0]?.length ?? 0) || (c === column && row >= a && row <= b)) return "Rango inválido";
  const numbers = rows
    .slice(a, b + 1)
    .map((r) => r[c]?.trim().replace(",", "."))
    .filter((v) => v && Number.isFinite(Number(v)))
    .map(Number);
  if (/^(COUNT|CONTAR)$/i.test(fn)) return String(numbers.length);
  const sum = numbers.reduce((x, y) => x + y, 0);
  if (/^SUM/i.test(fn)) return String(Number(sum.toPrecision(14)));
  if (!numbers.length) return "Sin datos";
  if (/^MIN$/i.test(fn)) return String(numbers.reduce((x, y) => Math.min(x, y)));
  if (/^MAX$/i.test(fn)) return String(numbers.reduce((x, y) => Math.max(x, y)));
  return String(Number((sum / numbers.length).toPrecision(14)));
}
