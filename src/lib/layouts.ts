export type LayoutKind = "columns" | "gallery";
export function layoutType(info: string): LayoutKind | null {
  return info.trim() === "strand-columns" ? "columns" : info.trim() === "strand-gallery" ? "gallery" : null;
}
export function layoutParts(kind: LayoutKind, content: string) {
  const body = content.replace(/\n$/, "");
  return kind === "columns" ? body.split(/\n[ \t]*:::next[ \t]*\n/) : body.split("\n").filter((line) => line.trim());
}
export function layoutSource(kind: LayoutKind, parts: string[]) {
  const content = parts.join(kind === "columns" ? "\n:::next\n" : "\n");
  let size = 3;
  for (const match of content.matchAll(/`{3,}/g)) size = Math.max(size, match[0].length + 1);
  const fence = "`".repeat(size);
  return fence + "strand-" + kind + "\n" + content + "\n" + fence;
}
