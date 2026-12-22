import { isMap, isScalar, parseDocument } from "yaml";

export function frontmatter(source: string) {
  if (!source.startsWith("---")) return null;
  const match = /^---[ \t]*\r?\n([\s\S]*?)^(?:---|\.\.\.)[ \t]*(?=\r?$)/m.exec(source);
  if (!match || match.index !== 0) return null;
  const doc = parseDocument(match[1], { schema: "core", uniqueKeys: true });
  if (doc.errors.length || !isMap(doc.contents)) return null;
  const fields = doc.contents.items.flatMap(({ key, value }) => {
    if (!isScalar(key) || typeof key.value !== "string") return [];
    const editable = isScalar(value) && !value.anchor && !value.tag && ["string", "boolean", "number"].includes(typeof value.value);
    return [{ name: key.value, text: editable ? String(value.value) : "", editable }];
  });
  return { raw: match[0], doc, fields };
}

export function updateProperties(source: string, values: Map<string, string | null>) {
  const original = frontmatter(source);
  if (!original && /^---[ \t]*\r?\n/.test(source)) throw Error("Revisa la cabecera en modo Markdown antes de añadir propiedades.");
  const doc = original?.doc ?? parseDocument("{}");
  if (!isMap(doc.contents)) throw Error("Cabecera YAML no válida");
  doc.contents.flow = false;
  for (const [key, text] of values) {
    if (!key.trim() || /[\r\n]/.test(key)) throw Error("Escribe un nombre de propiedad válido.");
    const node = doc.get(key, true);
    if (doc.has(key) && !original?.fields.some((f) => f.name === key && f.editable)) throw Error("Edita los campos complejos en modo Markdown.");
    if (text === null) {
      doc.delete(key);
      continue;
    }
    if (isScalar(node) && String(node.value) === text) continue;
    const value =
      isScalar(node) && typeof node.value === "boolean" && /^(true|false)$/.test(text)
        ? text === "true"
        : isScalar(node) && typeof node.value === "number" && text.trim() && Number.isFinite(Number(text))
          ? Number(text)
          : text;
    doc.set(key, value);
  }
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  const header = doc.contents.items.length ? "---\n" + doc.toString({ lineWidth: 0 }) + "---" : "";
  const old = original?.raw ?? "";
  return { old: !header && source.startsWith(old + nl) ? old + nl : old, insert: header.split("\n").join(nl) + (header && !old ? nl : "") };
}
// Portado de cogni-vault: frontmatter YAML mínimo (clave: valor por línea),
// suficiente para sacar el `title` al importar archivos .md sueltos.
export interface ParsedFrontmatter {
  data: Record<string, string>;
  body: string;
}

export function parseFrontmatter(markdown: string): ParsedFrontmatter {
  if (!markdown.startsWith("---")) return { data: {}, body: markdown };
  const end = markdown.indexOf("\n---", 3);
  if (end === -1) return { data: {}, body: markdown };
  const data: Record<string, string> = {};
  for (const line of markdown.slice(3, end).trim().split("\n")) {
    const colon = line.indexOf(":");
    if (colon !== -1)
      data[line.slice(0, colon).trim()] = line
        .slice(colon + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
  }
  return { data, body: markdown.slice(end + 4).trimStart() };
}

// La tabla solo cambia el escalar seleccionado. Mantiene los comentarios, el
// estilo y los saltos de línea del resto del documento, incluso con CRLF.
export function changeStatusField(source: string, status: string) {
  if (!status.trim() || /[\r\n]/.test(status)) throw Error("Escribe un estado en una sola línea.");
  const meta = frontmatter(source);
  const value = JSON.stringify(status);
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  if (!meta) {
    if (/^---[ \t]*\r?\n/.test(source)) throw Error("Revisa la cabecera en la nota de origen.");
    return ["---", "estado: " + value, "---", source].join(nl);
  }
  const start = source.indexOf("\n") + 1;
  const node = meta.doc.get("estado", true);
  let result: string;
  if (!meta.doc.has("estado")) {
    result = source.slice(0, start) + "estado: " + value + nl + source.slice(start);
  } else {
    if (
      !isScalar(node) ||
      !node.range ||
      !meta.fields.some((f) => f.name === "estado" && f.editable) ||
      node.type === "BLOCK_LITERAL" ||
      node.type === "BLOCK_FOLDED"
    )
      throw Error("Edita este estado en la nota de origen.");
    if (String(node.value) === status) return source;
    result = source.slice(0, start + node.range[0]) + value + source.slice(start + node.range[1]);
  }
  if (!frontmatter(result)?.fields.some((f) => f.name === "estado" && f.text === status)) throw Error("Edita este estado en la nota de origen.");
  return result;
}
