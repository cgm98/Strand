import { expect, test } from "bun:test";
import { changeFenceLanguage, fenceLanguage } from "./fenceLanguage";
import { readCallout } from "../../lib/callouts";

test("sin lenguaje no toma la primera línea de código", () => {
  expect(fenceLanguage("```\nconst x = 1;\n```")?.language).toBe("");
  expect(changeFenceLanguage("~~~\nfoo\n~~~", "python")).toEqual({ from: 3, to: 3, insert: "python" });
});
test("mantiene los atributos y la indentación", () => {
  const source = "  ~~~~ js {1,4}\r\nlet a\r\n  ~~~~";
  const change = changeFenceLanguage(source, "typescript")!;
  expect(source.slice(0, change.from) + change.insert + source.slice(change.to)).toBe(source.replace("js", "typescript"));
  expect(changeFenceLanguage("texto", "rust")).toBeNull();
  expect(changeFenceLanguage("~~~js", "x\ny")).toBeNull();
});
test("el selector de avisos preserva plegado y título", () => {
  const text = "  [!Tip]- Ejemplo";
  const info = readCallout(text)!;
  expect(text.slice(info.kindOffset, info.kindOffset + info.kind.length)).toBe("Tip");
  expect(info.fold).toBe("-");
});
