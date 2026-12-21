// CodeMirror cuenta las posiciones sobre el documento normalizado. Limitar el
// cambio a la primera línea conserva CRLF, atributos y el cuerpo literal.
export function fenceLanguage(source: string) {
  const match = /^([ \t]*(?:`{3,}|~{3,})[ \t]*)([^\s{}]*)/.exec(source);
  if (!match) return null;
  const from = match[1].length;
  const language = match[2];
  return { from, to: from + language.length, language };
}

export function changeFenceLanguage(source: string, language: string) {
  const range = fenceLanguage(source);
  if (!range || range.language === language || /[\s`~{}]/.test(language)) return null;
  const { from, to } = range;
  if (!language && /^[ \t]*[^\s{]/.test(source.slice(to))) language = "plaintext";
  const space = language && source[to] === "{" ? " " : "";
  return { from, to, insert: language + space };
}
