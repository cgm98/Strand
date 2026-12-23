import { ref } from "vue";
import { spaceKey } from "./spaces";
export type Extension = { name: string; action: "create" | "append"; text: string; enabled: boolean };
export function parseExtension(raw: string): Extension {
  if (raw.length > 32000) throw Error("El archivo supera 32 000 caracteres.");
  const x = JSON.parse(raw);
  if (
    !x ||
    typeof x.name !== "string" ||
    !x.name.trim() ||
    x.name.length > 60 ||
    !["create", "append"].includes(x.action) ||
    typeof x.text !== "string" ||
    !x.text.trim() ||
    Object.keys(x).some((k) => !["name", "action", "text"].includes(k))
  )
    throw Error("Usa name, action (create o append) y text.");
  return { name: x.name.trim(), action: x.action, text: x.text, enabled: false };
}
const key = () => spaceKey("strand.extensions");
export function readExtensions() {
  try {
    return (JSON.parse(localStorage.getItem(key()) || "[]") as Extension[]).map(({ enabled, ...item }) => ({
      ...parseExtension(JSON.stringify(item)),
      enabled: enabled === true,
    }));
  } catch {
    return [];
  }
}
export const extensions = ref(readExtensions());
export function saveExtensions(items: Extension[]) {
  localStorage.setItem(key(), JSON.stringify(items));
  extensions.value = items;
}
