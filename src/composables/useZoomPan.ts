// Ambos visores transforman un lienzo del tamaño de la ventana con origen
// (0, 0). El contenido está centrado en ese lienzo antes de aplicar el zoom.
import { reactive, type Ref } from "vue";

export interface ZoomPanOptions {
  contentSize?: () => { width: number; height: number } | undefined;
  min?: number;
  max?: number;
  step?: number;
}

export function useZoomPan(viewportRef: Ref<HTMLElement | undefined>, options: ZoomPanOptions = {}) {
  const min = options.min ?? 0.25;
  const max = options.max ?? 32;
  const step = options.step ?? 1.3;
  const state = reactive({ scale: 1, x: 0, y: 0, dragging: false });
  let pointerId: number | null = null;
  let start = { x: 0, y: 0 };

  const clamp = (value: number) => Math.min(max, Math.max(min, value));

  function constrainPan() {
    const viewport = viewportRef.value;
    if (!viewport) return;
    // Conserva parte del lienzo visible incluso en diagramas muy estrechos.
    const content = options.contentSize?.();
    function limit(offset: number, size: number, extent = size) {
      const half = (extent * state.scale) / 2;
      const center = (size * state.scale) / 2;
      const inset = Math.min(48, size / 4, half);
      return Math.max(inset - center - half, Math.min(size - inset - center + half, offset));
    }
    state.x = limit(state.x, viewport.clientWidth, content?.width);
    state.y = limit(state.y, viewport.clientHeight, content?.height);
  }

  function elementCenter() {
    const rect = viewportRef.value?.getBoundingClientRect();
    return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: 0, y: 0 };
  }
  // Cambia la escala manteniendo fijo el punto de pantalla `anchor` (el centro
  // del elemento para los botones/teclado, el cursor para la rueda).
  function anchoredZoom(nextScale: number, anchor: { x: number; y: number }) {
    const clamped = clamp(nextScale);
    if (clamped !== state.scale) {
      const rect = viewportRef.value?.getBoundingClientRect();
      if (rect) {
        const ratio = 1 - clamped / state.scale;
        state.x += (anchor.x - rect.left - state.x) * ratio;
        state.y += (anchor.y - rect.top - state.y) * ratio;
      }
      state.scale = clamped;
      constrainPan();
    }
  }
  function zoomIn() {
    anchoredZoom(state.scale * step, elementCenter());
  }
  function zoomOut() {
    anchoredZoom(state.scale / step, elementCenter());
  }
  function reset() {
    pointerId = null;
    state.dragging = false;
    state.scale = 1;
    state.x = 0;
    state.y = 0;
  }
  function onWheel(event: WheelEvent) {
    event.preventDefault();
    if (!event.deltaY || state.dragging) return;
    // El panel táctil entrega muchos deltas pequeños por gesto.
    const pixels = event.deltaY * (event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 100 : 1);
    const ticks = Math.max(-1, Math.min(1, pixels / 100));
    anchoredZoom(state.scale * step ** -ticks, { x: event.clientX, y: event.clientY });
  }
  function onPointerDown(event: PointerEvent) {
    if (pointerId !== null || event.button !== 0) return;
    pointerId = event.pointerId;
    start = { x: event.clientX, y: event.clientY };
    state.dragging = true;
    (event.target as Element).setPointerCapture(pointerId);
  }
  function onPointerMove(event: PointerEvent) {
    if (pointerId === null || event.pointerId !== pointerId) return;
    state.x += event.clientX - start.x;
    state.y += event.clientY - start.y;
    start = { x: event.clientX, y: event.clientY };
    constrainPan();
  }
  function onPointerUp(event: PointerEvent) {
    if (pointerId === null || event.pointerId !== pointerId) return;
    pointerId = null;
    state.dragging = false;
  }
  function onDoubleClick(event: MouseEvent) {
    if (state.scale > 1) reset();
    else anchoredZoom(2, { x: event.clientX, y: event.clientY });
  }
  function onKeydown(event: KeyboardEvent) {
    if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA"].includes(event.target.tagName)) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] };
    if (Object.prototype.hasOwnProperty.call(arrows, event.key)) {
      event.preventDefault();
      const [dx, dy] = arrows[event.key];
      state.x += dx;
      state.y += dy;
      constrainPan();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomIn();
    } else if (event.key === "-") {
      event.preventDefault();
      zoomOut();
    } else if (event.key === "0") {
      event.preventDefault();
      reset();
    }
  }
  function transformStyle() {
    return {
      transform: `translate(${state.x}px, ${state.y}px) scale(${state.scale})`,
      transformOrigin: "0 0",
      cursor: state.dragging ? "grabbing" : "grab",
    };
  }

  return { state, zoomIn, zoomOut, reset, onWheel, onPointerDown, onPointerMove, onPointerUp, onDoubleClick, onKeydown, transformStyle };
}
