import { Parser } from "expr-eval-fork";
import { bound } from "./visual";
const parser = new Parser({
  allowMemberAccess: false,
  operators: { assignment: false, fndef: false, logical: false, conditional: false, concatenate: false, factorial: false, random: false },
});
const symbols = new Set("x y t a u v PI E sin cos tan tanh asin acos atan sqrt abs log ln exp floor ceil round min max".split(" "));
export function expression(raw: unknown) {
  if (typeof raw !== "string" || raw.length > 240 || !/^[0-9a-zA-Z+*%\-^/().,\s]+$/.test(raw) || raw.match(/[A-Za-z]+/g)?.some((word) => !symbols.has(word)))
    throw Error("Expresión no válida. Usa números, variables y funciones matemáticas.");
  const formula = parser.parse(raw);
  return (x: number, y: number, a: number) => {
    const n = formula.evaluate({ x, y, a, t: x, u: x, v: y });
    return Number.isFinite(n) && Math.abs(n) < 1e7 ? Number(n) : NaN;
  };
}
export function domain(range: unknown) {
  if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite) || range[0] >= range[1] || range[0] < -1e5 || range[1] > 1e5)
    throw Error("El intervalo debe tener dos límites crecientes.");
  return (f: number) => range[0] + (range[1] - range[0]) * bound(f, 0, 1, 0);
}
