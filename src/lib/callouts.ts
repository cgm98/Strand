export const callouts = {
  note: ["Nota", "ⓘ"],
  tip: ["Consejo", "✧"],
  warning: ["Advertencia", "⚠"],
  danger: ["Peligro", "⛔︎"],
  success: ["Éxito", "✓"],
  question: ["Pregunta", "?"],
  bug: ["Error", "×"],
  example: ["Ejemplo", "≡"],
} as const;

export function readCallout(text: string) {
  const match = /^[ \t]*\[!([a-z]+)\]([+-]?)(?=\s|$)/i.exec(text);
  const kind = match?.[1].toLowerCase();
  if (!match || !kind || !Object.prototype.hasOwnProperty.call(callouts, kind)) return null;
  const [label, icon] = callouts[kind as keyof typeof callouts];
  return { kind, label, icon, length: match[0].length, kindOffset: match[0].indexOf("!") + 1, fold: match[2] };
}
