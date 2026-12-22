import * as T from "three";

// Proyección por CPU para equipos sin WebGL 2. Limita el trabajo por cuadro
// y dibuja también nubes de puntos y los ejes de las superficies.
export function wireRenderer(canvas: HTMLCanvasElement, element: HTMLElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("No hay contexto gráfico disponible.");
  const size = new T.Vector2(),
    matrix = new T.Matrix4(),
    v = new T.Vector3();
  let density = 1;
  const stroke = getComputedStyle(element).getPropertyValue("--primary").trim() || "#b74506";
  return {
    setPixelRatio(ratio: number) {
      density = ratio;
    },
    getSize(target: T.Vector2) {
      return target.copy(size);
    },
    setSize(w: number, h: number) {
      size.set(w, h);
      canvas.width = w * density;
      canvas.height = h * density;
    },
    render(scene: T.Scene, camera: T.PerspectiveCamera) {
      const w = size.x,
        h = size.y;
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = stroke;
      ctx.fillStyle = stroke;
      camera.updateMatrixWorld();
      scene.updateMatrixWorld();
      const projection = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      let remaining = 9000;
      scene.traverseVisible((obj) => {
        if (!(obj instanceof T.Mesh || obj instanceof T.Line || obj instanceof T.Points) || remaining <= 0) return;
        const { index, attributes } = obj.geometry;
        const pos = attributes.position;
        if (!pos) return;
        matrix.multiplyMatrices(projection, obj.matrixWorld);
        const n = index?.count ?? pos.count;
        const width = obj instanceof T.Points ? 1 : obj instanceof T.Mesh ? 3 : 2;
        const step = width * Math.max(1, Math.ceil(n / width / remaining));
        ctx.beginPath();
        for (let i = 0; i + width <= n; i += step) {
          remaining--;
          let clipped = false;
          for (let j = 0; j < width; j++) {
            const k = index ? index.getX(i + j) : i + j;
            v.fromBufferAttribute(pos, k).applyMatrix4(matrix);
            if (Math.abs(v.z) > 1) {
              clipped = true;
              break;
            }
            const x = ((1 + v.x) * w) / 2,
              y = ((1 - v.y) * h) / 2;
            if (width === 1) ctx.fillRect(x, y, 2, 2);
            else if (j === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          if (!clipped && width === 3) ctx.closePath();
        }
        ctx.stroke();
      });
    },
    dispose() {
      canvas.width = 0;
      canvas.height = 0;
    },
    forceContextLoss() {
      /* El contexto 2D no reserva recursos WebGL. */
    },
  };
}
