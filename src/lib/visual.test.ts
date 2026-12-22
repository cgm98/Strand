import { test, expect } from "bun:test";
import { previewBlocks } from "../components/editor/liveDocument";
import { attachmentBlock, decode, fileName, groups, presets, visualSource, visualType, type Visual } from "./visual";
import { expression, domain } from "./equations";
import { wavClip } from "./wav";
import { surface, pendulum, vectors, disposeObject } from "../components/visual/geometry";

test("Los bloques visuales reconocen YAML y respetan offsets y cierres Markdown", () => {
  for (const kind of Object.keys(presets) as Visual[]) {
    const raw = visualSource(kind, presets[kind]).replace(/\n/g, "\r\n");
    const [item] = previewBlocks("Hola\r\n" + raw);
    expect(item.kind).toBe("visual");
    expect(item.from).toBe(6);
    expect(decode(item.code!)).toEqual(presets[kind]);
    expect(previewBlocks(raw.slice(0, -2))).toHaveLength(0);
  }
  expect(visualType("strand-constructor")).toBeNull();
  expect(visualType("strand-graph")).toBeNull();
  expect(previewBlocks("```js\nx\n```")[0].kind).toBe("code");
});
test("Los adjuntos siguen usando enlaces locales", () => {
  for (const name of ["casa.glb", "obra.obj", "video.mp4", "voz.ogg", "texto.pdf"]) {
    const source = attachmentBlock(name);
    expect(fileName(decode(previewBlocks(source)[0].code!).file)).toBe(name);
  }
  for (const name of ["[abc](https://example.com/f.obj)", "[abc](attachments/../privado)", "[abc](attachments/a..b)"]) expect(() => fileName(name)).toThrow();
});
test("Los paneles agregan propiedades y omiten las notas protegidas", () => {
  const cards = [
    { locked: false, fields: { estado: "Listo", n: "7" } },
    { locked: false, fields: { estado: "Listo", n: "3" } },
    { locked: true, fields: { estado: "Listo", n: "10" } },
  ];
  expect(groups(cards, "estado")).toEqual([["Listo", 2]]);
  expect(groups(cards, "estado", "n")).toEqual([["Listo", 10]]);
});
test("Las funciones son matemáticas sin ejecución de JavaScript", () => {
  expect(expression("a*sin(PI/2)+x^2")(3, 0, 2)).toBeCloseTo(11);
  expect(expression("sqrt(x^2+y^2)")(3, 4, 1)).toBe(5);
  for (const invalid of ["window.alert(1)", "x=1", "x;y", "constructor()", "x[0]", "random()"]) expect(() => expression(invalid)).toThrow();
  expect(() => domain([4, 3])).toThrow();
  expect(() => decode("x: &ref [3]\ny: *ref")).toThrow();
});
test("Geometría y simulación con límites y puntos válidos", () => {
  const mesh = surface(presets.plot, 1);
  expect(mesh.children.length).toBeGreaterThan(0);
  expect(() => surface({ function: "sqrt(-1)" }, 1)).toThrow();
  disposeObject(mesh);
  const field = vectors({}, 1);
  expect(field.children.length).toBe(82);
  disposeObject(field);
  const { group, tick } = pendulum({ angle: 45 });
  tick(0.05);
  expect(group.children[0].rotation.z).toBeLessThan(Math.PI / 4);
  disposeObject(group);
});
test("WAV usa solo las muestras del intervalo pedido", () => {
  const audio = { sampleRate: 4, length: 4, numberOfChannels: 1, getChannelData: () => new Float32Array([0, 1, -1, 0]) } as unknown as AudioBuffer;
  const bytes = wavClip(audio, 0.25, 0.75);
  const view = new DataView(bytes.buffer);
  expect(bytes.length).toBe(48);
  expect(view.getInt16(44, true)).toBe(32767);
  expect(view.getInt16(46, true)).toBe(-32767);
  expect(() => wavClip(audio, 1, 0.5)).toThrow();
});

test("El mapa no dibuja segmentos de Fiyi y Siberia a través del mundo", async () => {
  const [{ feature }, atlas, { splitPacific }] = await Promise.all([import("topojson-client"), import("world-atlas/countries-110m.json"), import("./visual")]);
  const topology = atlas.default as unknown as import("topojson-specification").Topology;
  const world = feature(topology, topology.objects.countries);
  if (world.type !== "FeatureCollection") throw Error("Atlas no válido");
  for (const f of world.features) {
    if (f.properties?.name === "Antarctica") continue;
    const g = f.geometry;
    const polygons = g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : [];
    for (const polygon of polygons.flatMap(splitPacific))
      for (const ring of polygon) expect(ring.some(([x], i) => i > 0 && Math.abs(x - ring[i - 1][0]) > 180)).toBe(false);
  }
});
