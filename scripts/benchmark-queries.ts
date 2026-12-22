// Ejecutar con bun --preload ./src/test/setup.ts scripts/benchmark-queries.ts
import { describe, emptyFilter } from "../src/lib/library";
import { queryCards, queryConfig } from "../src/lib/queries";

for (const size of [100, 1000, 5000]) {
  const cards = Array.from({ length: size }, (_, i) => {
    const id = String(i),
      date = new Date(1700000000000 + i * 1000).toISOString();
    return describe(
      { id, title: "Proyecto " + i, folderId: null, createdAt: date, updatedAt: date },
      {
        id,
        version: 1,
        excerpt: i % 17 === 0 ? "STRAND-AGE-1\ncontenido" : "---\nestado: activo\nrel.proyecto: p\n---\nReunión",
        tags: ["grupo" + (i % 5)],
        linked: true,
        files: [],
        pending: 1,
        done: 0,
        code: false,
        tasks: [[0, "- [ ] Leer @fecha(2026-12-21T12:00,diaria)"]],
      },
    );
  });
  const samples: number[] = [];
  for (let i = 0; i < 50; i++) {
    const q = queryConfig({ ...emptyFilter(), tag: i % 2 ? "grupo" + (i % 5) : "", query: "proyecto", sort: i % 3 ? "Título" : "Actualización" }, "table");
    const start = performance.now();
    const result = queryCards(cards, q, "p");
    samples.push(performance.now() - start);
    if (!result.length || result.some((c) => c.locked)) throw Error("Resultados inesperados");
  }
  samples.sort((a, b) => a - b);
  process.stdout.write(`${size} notas, 50 filtros con índice cargado, p95 ${samples[47].toFixed(2)} ms\n`);
}
