import { expect, test, spyOn } from "bun:test";
import { createPinia } from "pinia";
import { api, type NoteSummary } from "../lib/api";
import { useNotesStore } from "./notes";

test("una carga tardía del espacio anterior no sustituye el árbol nuevo ni deja errores", async () => {
  const store = useNotesStore(createPinia());
  const note = { id: "n", title: "Nueva", folderId: null, createdAt: "", updatedAt: "" };
  let rejectOld!: (error: Error) => void;
  const pending = new Promise<NoteSummary[]>((_, reject) => (rejectOld = reject));
  const folders = spyOn(api, "listFolders").mockResolvedValue([]);
  const tags = spyOn(api, "listTags").mockResolvedValue([]);
  const notes = spyOn(api, "listNotes")
    .mockImplementationOnce(() => pending)
    .mockResolvedValue([note]);
  try {
    const oldLoad = store.loadAll();
    store.noteTags.n = [];
    store.resetSpace();
    await store.loadAll();
    rejectOld(new Error("Espacio anterior"));
    await oldLoad;
    expect(store.summaries).toEqual([note]);
    expect(store.noteTags).toEqual({});
    expect(store.loading).toBe(false);
    expect(store.loadError).toBe("");
  } finally {
    folders.mockRestore();
    tags.mockRestore();
    notes.mockRestore();
  }
});
