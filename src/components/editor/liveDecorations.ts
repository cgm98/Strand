// Portado de cogni-vault. Cambios: saneado con `sanitizeHtml` (admite imágenes
// `attachment://`), widgets inline accesibles por teclado y rutas de import.
import { Facet, StateField, StateEffect, Transaction, type EditorState, type Range } from "@codemirror/state";
import { EditorView, Decoration, WidgetType, type DecorationSet } from "@codemirror/view";
import { isolateHistory } from "@codemirror/commands";
import { syntaxTree } from "@codemirror/language";
import { defineAsyncComponent } from "vue";
import { visualType } from "../../lib/visual";
import LayoutBlock from "./LayoutBlock.vue";
import { footnoteLinks } from "./footnotes";
import MermaidRenderer from "../MermaidRenderer.vue";
import BlockHeader from "./BlockHeader.vue";
import { mountWidget, unmountWidget } from "./mountWidget";
import { useToast } from "../../composables/useToast";
import { renderMarkdown, inlineMathRanges } from "../../lib/markdown";
import { sanitizeHtml } from "../../lib/sanitize";
import { editorBlocks, insideFormula, selectionTouches } from "./liveDocument";
import { TableWidget } from "./tableWidget";
import { ImageWidget } from "./imageWidget";
import { changeFenceLanguage, fenceLanguage } from "./fenceLanguage";
import CalloutPicker from "./CalloutPicker.vue";
import type { CalloutKind } from "./calloutIcons";
import { readCallout } from "../../lib/callouts";
import { parseImage } from "../../lib/images";

export const sourceNote = Facet.define<string, string>({ combine: (ids) => ids[0] ?? "" });
const VisualBlock = defineAsyncComponent(() => import("../visual/VisualBlock.vue"));
export const liveModeEffect = StateEffect.define<boolean>();
export const focusEffect = StateEffect.define<boolean>();
const headerEls = new WeakMap<HTMLElement, HTMLElement>();
export function previewStart(element: HTMLElement) {
  return previewMeta.get(element)?.from;
}
const previewMeta = new WeakMap<HTMLElement, { source: string; from: number; kind: string; inline: boolean }>();

// Mismo criterio que `imageWidget.ts#remove`: si el bloque ocupa líneas completas,
// borrar también el salto de línea de alrededor para no dejar una línea vacía
// huérfana (el pedido explícito de "no hay manera de borrar los bloques en blanco").
function removeBlock(view: EditorView, from: number, length: number) {
  const to = from + length;
  const startLine = view.state.doc.lineAt(from);
  const endLine = view.state.doc.lineAt(to);
  let delFrom = from,
    delTo = to;
  if (startLine.from === from && endLine.to === to) {
    delFrom = startLine.from;
    delTo = endLine.to;
    if (endLine.number < view.state.doc.lines) delTo += 1;
    else if (startLine.number > 1) delFrom -= 1;
  }
  view.dispatch({
    changes: { from: delFrom, to: delTo },
    selection: { anchor: delFrom },
    annotations: [Transaction.userEvent.of("delete.block"), isolateHistory.of("full")],
  });
  view.focus();
  useToast().info("Bloque eliminado. Ctrl+Z lo recupera.");
}

// Inserta el número en el inicio real de cada línea sin aplanar los spans
// de highlight.js. La numeración no forma parte del texto copiado.
function numberCode(code: HTMLElement) {
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  const starts: Array<[globalThis.Text, number]> = [];
  let atStart = true;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? "";
    for (let i = 0; i < text.length; i++) {
      if (atStart) starts.push([node as globalThis.Text, i]);
      atStart = text[i] === "\n";
    }
  }
  code.style.setProperty("--line-digits", String(starts.length).length + "ch");
  for (let i = starts.length - 1; i >= 0; i--) {
    const [node, offset] = starts[i];
    const marker = document.createElement("span");
    marker.className = "code-line-number";
    marker.dataset.line = String(i + 1);
    marker.setAttribute("aria-hidden", "true");
    node.splitText(offset).before(marker);
  }
}

class PreviewWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly from: number,
    readonly kind: string,
    readonly code = "",
    readonly inline = false,
  ) {
    super();
  }
  eq(other: PreviewWidget) {
    return this.source === other.source && this.from === other.from && this.kind === other.kind && this.inline === other.inline;
  }
  toDOM(view: EditorView) {
    const dom = document.createElement(this.inline ? "span" : "div");
    previewMeta.set(dom, { source: this.source, from: this.from, kind: this.kind, inline: this.inline });
    dom.className = this.inline ? "cm-live-inline" : "cm-live-preview markdown-reading";
    const reveal = () => {
      view.dispatch({ selection: { anchor: previewMeta.get(dom)!.from }, scrollIntoView: true });
      view.focus();
    };
    const remove = () => {
      const meta = previewMeta.get(dom);
      if (meta) removeBlock(view, meta.from, meta.source.length);
    };
    if (this.kind === "mermaid") {
      // MermaidRenderer trae su propia cabecera (Ampliar, Copiar, Editar, Eliminar):
      // ningún botón aparte, igual que si fuera un bloque de código normal.
      mountWidget(dom, MermaidRenderer, { code: this.code, onEdit: reveal, onRemove: remove });
      return dom;
    }
    if (this.kind === "visual" || this.kind === "columns" || this.kind === "gallery") {
      dom.className = "cm-live-preview";
      mountWidget(dom, this.kind === "visual" ? VisualBlock : LayoutBlock, {
        kind: this.kind === "visual" ? visualType(this.source.split("\n", 1)[0].replace(/^\s*[`~]+/, "")) : this.kind,
        ...(this.kind === "visual" ? { owner: view.state.facet(sourceNote) } : {}),
        content: this.code,
        onRemove: remove,
        onUpdate: (source: string, preserve = false) => {
          const meta = previewMeta.get(dom);
          if (!meta || meta.source === source) return;
          const to = meta.from + meta.source.length;
          // Mantén la cámara y el historial de la pizarra durante sus propias ediciones.
          if (preserve) meta.source = source;
          view.dispatch({
            changes: { from: meta.from, to, insert: source.split("\n").join(view.state.lineBreak) },
            annotations: isolateHistory.of("full"),
          });
        },
      });
      return dom;
    }
    dom.innerHTML = sanitizeHtml(renderMarkdown(this.source));
    // Un widget inline no puede contener un párrafo de bloque (rompe la línea).
    if (this.inline && dom.firstElementChild?.tagName === "P") dom.replaceChildren(...dom.firstElementChild.childNodes);
    if (this.inline) {
      dom.onclick = reveal;
      dom.title = this.kind === "image" ? "Editar imagen" : "Editar fórmula";
      if (this.kind === "math") dom.classList.add("cm-live-math-inline");
    } else if (this.kind === "code" || this.kind === "math") {
      // Cabecera estilo "bloque de código de chat": etiqueta + copiar/editar/eliminar
      // arriba a la derecha, en vez del botón de ancho completo de antes. La fórmula
      // en bloque usaba un botón suelto bajo el KaTeX; con esto queda consistente
      // con código y mermaid (misma tarjeta, mismas acciones).
      const isCode = this.kind === "code";
      dom.classList.add(isCode ? "cm-code-card" : "cm-math-card");
      const label = isCode ? fenceLanguage(this.source)?.language : "fórmula";
      const header = document.createElement("div");
      mountWidget(header, BlockHeader, {
        label,
        codeBlock: isCode,
        onLanguage: (language: string) => {
          const change = changeFenceLanguage(this.source, language);
          const meta = previewMeta.get(dom);
          if (!change || !meta) return;
          view.dispatch({
            changes: { from: meta.from + change.from, to: meta.from + change.to, insert: change.insert },
            annotations: isolateHistory.of("full"),
          });
        },
        onNumbers: (visible: boolean) => {
          const code = dom.querySelector<HTMLElement>("pre code");
          if (visible && code && !code.querySelector(".code-line-number")) numberCode(code);
          dom.classList.toggle("number-code", visible);
          view.requestMeasure();
        },
        onWrap: (wrap: boolean) => {
          dom.classList.toggle("wrap-code", wrap);
          view.requestMeasure();
        },
        onCollapse: (collapse: boolean) => {
          dom.classList.toggle("collapse-code", collapse);
          view.requestMeasure();
        },
        copyText: this.code,
        editTitle: isCode ? "Editar código" : "Editar fórmula",
        removeTitle: isCode ? "Eliminar código" : "Eliminar fórmula",
        onEdit: reveal,
        onRemove: remove,
      });
      headerEls.set(dom, header);
      dom.prepend(header);
    } else if (this.kind === "rule") {
      // Un separador no tiene contenido que editar: un botón de "Editar separador"
      // aparte era confuso y, con los márgenes de lectura del <hr>, el bloque
      // quedaba altísimo y vacío (parecía un bloque de código en blanco). Igual que
      // las fórmulas/imágenes inline: clic directo sobre la línea para revelar el
      // Markdown fuente.
      dom.classList.add("cm-rule-preview");
      dom.onclick = reveal;
      dom.title = "Editar separador";
    }
    return dom;
  }
  updateDOM(dom: HTMLElement) {
    const previous = previewMeta.get(dom);
    if (!previous || previous.source !== this.source || previous.kind !== this.kind || previous.inline !== this.inline) return false;
    previous.from = this.from;
    return true;
  }
  destroy(dom: HTMLElement) {
    previewMeta.delete(dom);
    unmountWidget(dom);
    const header = headerEls.get(dom);
    if (header) unmountWidget(header);
    headerEls.delete(dom);
  }
  ignoreEvent() {
    return true;
  }
}

class CalloutLabel extends WidgetType {
  constructor(
    readonly kind: string,
    readonly offset: number,
  ) {
    super();
  }
  eq(other: CalloutLabel) {
    return this.kind === other.kind && this.offset === other.offset;
  }
  toDOM(view: EditorView) {
    const host = document.createElement("span");
    mountWidget(host, CalloutPicker, {
      kind: this.kind,
      onChoose: (kind: CalloutKind) => {
        if (!host.isConnected) return;
        const from = view.posAtDOM(host) + this.offset;
        const to = from + this.kind.length;
        if (view.state.sliceDoc(from, to).toLowerCase() !== this.kind) return;
        view.dispatch({ changes: { from, to, insert: kind.toUpperCase() }, annotations: isolateHistory.of("full") });
      },
    });
    return host;
  }
  destroy(dom: HTMLElement) {
    unmountWidget(dom);
  }
  ignoreEvent() {
    return true;
  }
}

class TaskWidget extends WidgetType {
  constructor(
    readonly from: number,
    readonly checked: boolean,
  ) {
    super();
  }
  eq(other: TaskWidget) {
    return other.from === this.from && other.checked === this.checked;
  }
  toDOM(view: EditorView) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = this.checked;
    input.setAttribute("aria-label", this.checked ? "Marcar tarea como pendiente" : "Completar tarea");
    input.onchange = () => view.dispatch({ changes: { from: this.from + 1, to: this.from + 2, insert: input.checked ? "x" : " " } });
    return input;
  }
  ignoreEvent() {
    return true;
  }
}

class FootnoteButton extends WidgetType {
  constructor(
    readonly label: string,
    readonly hint: string,
    readonly target: number,
  ) {
    super();
  }
  eq(other: FootnoteButton) {
    return this.target === other.target && this.label === other.label && this.hint === other.hint;
  }
  toDOM(view: EditorView) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "note-footlink";
    button.title = this.hint;
    button.textContent = this.label;
    button.setAttribute("aria-label", this.hint);
    button.onmousedown = (e) => e.preventDefault();
    button.onclick = () => {
      view.dispatch({ selection: { anchor: this.target }, effects: EditorView.scrollIntoView(this.target, { y: "center" }) });
      view.focus();
    };
    return button;
  }
}

class BulletWidget extends WidgetType {
  toDOM() {
    const bullet = document.createElement("span");
    bullet.className = "cm-list-bullet";
    bullet.textContent = "•";
    return bullet;
  }
  ignoreEvent() {
    return false;
  }
}

export const liveDecorations = StateField.define<{ decorations: DecorationSet; enabled: boolean; focused: boolean }>({
  create(state) {
    return { decorations: build(state, false), enabled: true, focused: false };
  },
  update(value, tr) {
    let { enabled, focused } = value;
    for (const effect of tr.effects) {
      if (effect.is(liveModeEffect)) enabled = effect.value;
      if (effect.is(focusEffect)) focused = effect.value;
    }
    if (!tr.docChanged && !tr.selection && !tr.effects.length && syntaxTree(tr.state) === syntaxTree(tr.startState)) return value;
    return { enabled, focused, decorations: build(tr.state, focused, enabled) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

function build(state: EditorState, focused: boolean, enabled = true): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const cursor = state.selection.main.head;
  if (focused && !state.doc.lineAt(cursor).length && insideFormula(state.doc, cursor)) {
    ranges.push(Decoration.line({ class: "cm-formula-input" }).range(cursor));
  }
  if (!enabled) return Decoration.set(ranges);
  const source = state.doc.toString();
  const blocks = editorBlocks(state.doc);
  const hidden: Array<[number, number]> = [];
  const add = (from: number, to: number, decoration: Decoration) => {
    if (to > from) ranges.push(decoration.range(from, to));
  };
  for (const block of blocks) {
    if (block.kind === "properties") {
      if (!focused || !selectionTouches(state, block.from, block.to)) {
        add(block.from, block.to, Decoration.replace({ block: true }));
        hidden.push([block.from, block.to]);
      }
      continue;
    }
    if (block.kind === "visual" || block.kind === "columns" || block.kind === "gallery") {
      add(block.from, block.to, Decoration.replace({ block: true, widget: new PreviewWidget(block.source, block.from, block.kind, block.code) }));
      hidden.push([block.from, block.to]);
      continue;
    }
    if (block.kind === "table") {
      add(block.from, block.to, Decoration.replace({ widget: new TableWidget(block.source, block.from, block.to), block: true }));
      hidden.push([block.from, block.to]);
      continue;
    }
    const widget = new PreviewWidget(block.source, block.from, block.kind, block.code);
    if (
      focused &&
      selectionTouches(state, block.from, block.to) &&
      (block.kind === "code" || block.kind === "rule" || block.kind === "mermaid" || block.kind === "math")
    ) {
      // En código, mermaid, fórmulas y separadores, mientras se edita se ve el texto
      // fuente tal cual (con aspecto de bloque de código): mostrar además el diagrama o
      // el KaTeX renderizado debajo quedaba descuadrado (el widget de Mermaid trae su
      // propia cabecera y diálogo, pensados para el tamaño final, no para convivir
      // apretado entre líneas del editor) y duplicaba los botones de editar/eliminar que
      // ya tiene la cabecera de la vista renderizada. Las líneas de cerco (```lang / ```
      // o $$ / $$) se marcan aparte para atenuarlas: siguen editables (no se pueden
      // ocultar) pero no deben competir visualmente con el contenido, y el resto imita
      // el recuadro de la versión renderizada (document.css) para que el tamaño/borde no
      // "salten" al entrar o salir del bloque.
      if (block.kind === "code" || block.kind === "mermaid" || block.kind === "math") {
        const first = state.doc.lineAt(block.from).number;
        const last = state.doc.lineAt(block.to).number;
        for (let n = first; n <= last; n++) {
          const classes = ["cm-live-code-line"];
          if (n === first || n === last) classes.push("cm-live-code-fence");
          if (n === first) classes.push("cm-live-code-edge-top");
          if (n === last) classes.push("cm-live-code-edge-bottom");
          ranges.push(Decoration.line({ class: classes.join(" ") }).range(state.doc.line(n).from));
        }
      }
    } else if (focused && selectionTouches(state, block.from, block.to)) {
      // Mientras se edita el bloque, el código queda editable y la vista previa debajo.
      ranges.push(Decoration.widget({ widget, block: true, side: 1 }).range(block.to));
    } else {
      add(block.from, block.to, Decoration.replace({ widget, block: true }));
      hidden.push([block.from, block.to]);
    }
  }
  const isHidden = (from: number, to: number) => hidden.some(([a, b]) => from >= a && to <= b);
  const active = (from: number, to: number) => focused && selectionTouches(state, from, to);
  const code: Array<[number, number]> = [];
  syntaxTree(state).iterate({
    enter(node) {
      const { from, to, name } = node;
      if (isHidden(from, to)) return false;
      if (["FencedCode", "CodeBlock", "InlineCode"].includes(name)) code.push([from, to]);
      if (/^ATXHeading[1-6]$/.test(name) || /^SetextHeading[12]$/.test(name))
        ranges.push(Decoration.line({ class: "cm-live-h" + name.slice(-1) }).range(state.doc.lineAt(from).from));
      if (name === "Paragraph" && node.node.parent?.name === "Document")
        ranges.push(Decoration.line({ class: "cm-note-paragraph" }).range(state.doc.lineAt(from).from));
      if (name === "StrongEmphasis") add(from, to, Decoration.mark({ class: "cm-live-strong" }));
      if (name === "Emphasis") add(from, to, Decoration.mark({ class: "cm-live-em" }));
      if (name === "Strikethrough") add(from, to, Decoration.mark({ class: "cm-live-strike" }));
      if (name === "InlineCode") add(from, to, Decoration.mark({ class: "cm-live-code" }));
      if (name === "Link" || name === "Autolink") {
        const url = node.node.getChild("URL");
        add(from, to, Decoration.mark({ class: "cm-live-link", attributes: url ? { "data-external-link": state.sliceDoc(url.from, url.to) } : {} }));
      }
      // URL "pelada" (GFM Autolink, sin `[]()` ni `<>`): no tiene nodo contenedor,
      // así que el marcado va directo sobre el propio nodo URL.
      if (name === "URL" && !["Link", "Autolink"].includes(node.node.parent?.name ?? ""))
        add(from, to, Decoration.mark({ class: "cm-live-link", attributes: { "data-external-link": state.sliceDoc(from, to) } }));
      if (
        (name === "LinkMark" || name === "URL") &&
        node.node.parent?.name &&
        ["Link", "Autolink"].includes(node.node.parent.name) &&
        !active(node.node.parent.from, node.node.parent.to)
      )
        add(from, to, Decoration.replace({}));
      if (name === "Image") {
        const source = state.sliceDoc(from, to);
        // Contenedor de imagen (ver ImageBlock.vue). Con el cursor en el Markdown,
        // el Markdown queda editable y el contenedor va detrás; si no, lo sustituye.
        // Si el Markdown no se reconoce (sintaxis rara), vista previa simple.
        if (!parseImage(source)) {
          if (!active(from, to)) add(from, to, Decoration.replace({ widget: new PreviewWidget(source, from, "image", "", true) }));
        } else if (active(from, to)) ranges.push(Decoration.widget({ widget: new ImageWidget(source, from, to, true), side: 1 }).range(to));
        else add(from, to, Decoration.replace({ widget: new ImageWidget(source, from, to, false) }));
        return false;
      }
      if (name === "FencedCode" && !blocks.some((block) => block.from === from)) {
        for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++)
          ranges.push(Decoration.line({ class: "cm-live-code-line" }).range(state.doc.line(n).from));
        if (!active(from, to)) {
          const first = state.doc.lineAt(from);
          const last = state.doc.lineAt(to);
          add(first.from, first.to, Decoration.replace({}));
          if (last.from > first.from && /^\s*(`{3,}|~{3,})\s*$/.test(last.text)) add(last.from, last.to, Decoration.replace({}));
        }
      }
      if (name === "Blockquote") {
        const start = state.doc.lineAt(from);
        const end = state.doc.lineAt(to);
        const callout = readCallout(source.slice(from + 1, start.to));
        if (callout && !active(start.from, start.to)) {
          add(from + 1, from + 1 + callout.length, Decoration.replace({ widget: new CalloutLabel(callout.kind, callout.kindOffset) }));
        }
        for (let n = start.number; n <= end.number; n++) {
          const classes = callout ? "note-callout callout-" + callout.kind : "cm-live-quote";
          const edges = (n === start.number ? " quote-start" : "") + (n === end.number ? " quote-end" : "");
          ranges.push(Decoration.line({ class: classes + edges }).range(state.doc.line(n).from));
        }
      }
      if (["HeaderMark", "EmphasisMark", "CodeMark", "StrikethroughMark", "QuoteMark"].includes(name)) {
        const parent = node.node.parent;
        if (parent && !active(parent.from, parent.to) && !["FencedCode", "CodeBlock"].includes(parent.name)) add(from, to, Decoration.replace({}));
      }
      if (name === "TaskMarker" && !active(state.doc.lineAt(from).from, state.doc.lineAt(to).to))
        add(from, to, Decoration.replace({ widget: new TaskWidget(from, source.slice(from, to).toLowerCase() === "[x]") }));
      if (name === "ListMark" && !active(state.doc.lineAt(from).from, state.doc.lineAt(to).to)) {
        const task = /^\s*\[[ xX]\]/.test(source.slice(to, state.doc.lineAt(to).to));
        if (task) add(from, to, Decoration.replace({}));
        else if (/^[-+*]$/.test(source.slice(from, to))) add(from, to, Decoration.replace({ widget: new BulletWidget() }));
      }
    },
  });
  // Sintaxis propia de las notas, fuera de CommonMark; nunca dentro de código.
  const outsideCode = (from: number, to: number) =>
    !isHidden(from, to) && !code.some(([a, b]) => from < b && to > a) && !blocks.some((b) => from >= b.from && to <= b.to);
  if (source.includes("[^"))
    for (const [id, entry] of footnoteLinks(source, outsideCode)) {
      const target = entry.definition;
      if (target === undefined) continue;
      const length = id.length + 3;
      if (entry.refs.length && !active(target, target + length)) {
        add(target, target + length, Decoration.replace({ widget: new FootnoteButton(id, "Volver a la referencia " + id, entry.refs[0]) }));
      }
      for (const [index, pos] of entry.refs.entries()) {
        if (!active(pos, pos + length))
          add(pos, pos + length, Decoration.replace({ widget: new FootnoteButton(id, "Nota " + id + " · " + entry.body, target + length + 1) }));
        const back = entry.refs.length === 1 ? "↩" : "↩" + (index + 1);
        ranges.push(
          Decoration.widget({ widget: new FootnoteButton(back, "Volver a la referencia " + id + " (" + (index + 1) + ")", pos), side: 1 }).range(
            target + length + 1,
          ),
        );
      }
    }
  for (const match of source.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    const from = match.index!;
    const to = from + match[0].length;
    if (!outsideCode(from, to)) continue;
    add(from, to, Decoration.mark({ class: "cm-live-link", attributes: { "data-note-link": match[1].split("|")[0] } }));
    if (!active(from, to)) {
      const alias = match[1].indexOf("|");
      add(from, from + 2 + (alias >= 0 ? alias + 1 : 0), Decoration.replace({}));
      add(to - 2, to, Decoration.replace({}));
    }
  }
  for (const match of inlineMathRanges(source)) {
    if (outsideCode(match.from, match.to) && !active(match.from, match.to))
      add(match.from, match.to, Decoration.replace({ widget: new PreviewWidget(source.slice(match.from, match.to), match.from, "math", "", true) }));
  }
  return Decoration.set(ranges, true);
}
