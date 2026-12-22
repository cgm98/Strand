import { api } from "./api";
export type Space = { id: string; name: string };
export let activeSpace: Space = { id: "main", name: "Principal" };
export async function initSpace() {
  if (!("__TAURI_INTERNALS__" in window)) return;
  const [id, list] = await api.spaces();
  const current = list.find((item) => item.id === id);
  if (!current) throw Error("No se pudo identificar el espacio de trabajo.");
  activeSpace = current;
}
export const spaceKey = (key: string) => (activeSpace.id === "main" ? key : key + "." + activeSpace.id);
