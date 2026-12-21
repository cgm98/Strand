import { expect, test } from "bun:test";
import { shallowRef } from "vue";
import { useZoomPan } from "./useZoomPan";

function viewer() {
  const viewport = document.createElement("div");
  Object.defineProperties(viewport, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  viewport.getBoundingClientRect = () => new DOMRect(20, 40, 800, 600);
  viewport.setPointerCapture = () => {};
  const zoom = useZoomPan(shallowRef(viewport), { contentSize: () => ({ width: 720, height: 20 }) });
  const pointer = (clientX: number, clientY: number, pointerId = 1) =>
    ({ target: viewport, button: 0, clientX, clientY, pointerId }) as unknown as PointerEvent;
  return { ...zoom, pointer };
}

test("la rueda conserva el punto bajo el cursor incluso tras arrastrar", () => {
  const z = viewer();
  z.onPointerDown(z.pointer(0, 0));
  z.onPointerMove(z.pointer(40, 30));
  z.onPointerUp(z.pointer(40, 30));
  z.onWheel(new window.WheelEvent("wheel", { deltaY: -100, clientX: 260, clientY: 170 }));
  expect(z.state.scale).toBeCloseTo(1.3);
  expect(z.state.x + 200 * z.state.scale).toBeCloseTo(240);
  expect(z.state.y + 100 * z.state.scale).toBeCloseTo(130);
});

test("alejar y acercar desde el centro respeta los límites y se puede restablecer", () => {
  const z = viewer();
  for (let i = 0; i < 20; i++) z.zoomOut();
  expect(z.state.scale).toBe(0.25);
  expect(z.state.x).toBeCloseTo(300);
  for (let i = 0; i < 30; i++) z.zoomIn();
  expect(z.state.scale).toBe(32);
  z.reset();
  expect(z.state).toEqual({ x: 0, y: 0, scale: 1, dragging: false });
});

test("el diagrama estrecho permanece visible y solo responde al puntero inicial", () => {
  const z = viewer();
  z.onPointerDown(z.pointer(0, 0));
  z.onPointerMove(z.pointer(0, 1000, 2));
  expect(z.state.y).toBe(0);
  z.onPointerMove(z.pointer(0, 1000));
  expect(z.state.y).toBe(300);
  z.onPointerMove(z.pointer(0, 990));
  expect(z.state.y).toBe(290);
  z.onPointerUp(z.pointer(0, 990));
  expect(z.state.dragging).toBe(false);
});
