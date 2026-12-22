import { previewBlocks } from "../components/editor/liveDocument";
import { decode, type Config } from "./visual";
import { planningData } from "./planning";
import { isProtected } from "./library";

export function sharedBlocks(body: string) {
  const blocks: { id: string; kind: "decision" | "comparador"; config: Config }[] = [];
  if (isProtected(body)) return blocks;
  for (const block of previewBlocks(body)) {
    if (block.kind !== "visual" || !block.code) continue;
    const kind = block.source
      .split("\n", 1)[0]
      .trim()
      .replace(/^[`~]+strand-/, "");
    if (kind !== "decision" && kind !== "comparador") continue;
    try {
      const config = decode(block.code);
      if (typeof config.blockId === "string" && config.blockId && planningData(kind, config)) blocks.push({ id: config.blockId, kind, config });
    } catch {
      continue;
    }
  }
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const b of blocks) {
    if (seen.has(b.id)) duplicates.add(b.id);
    seen.add(b.id);
  }
  return blocks.filter((b) => !duplicates.has(b.id));
}
