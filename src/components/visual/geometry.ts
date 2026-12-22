import * as T from "three";
import { domain, expression } from "../../lib/equations";
import { bound, fileName, type Config } from "../../lib/visual";
import { api } from "../../lib/api";

function material(color = 0x389b9b) {
  return new T.MeshStandardMaterial({ color, metalness: 0.12, roughness: 0.48, side: T.DoubleSide });
}
export async function model(c: Config) {
  if (!c.file && !c.model) {
    const shape = c.shape === "cube" ? new T.BoxGeometry() : c.shape === "sphere" ? new T.SphereGeometry(1, 64, 32) : new T.TorusKnotGeometry(1, 0.29, 220, 32);
    return new T.Mesh(shape, material());
  }
  const name = fileName(c.file ?? "[Modelo](" + c.model + ")");
  const ext = name.split(".").pop()!.toLowerCase();
  const bytes = await api.mediaBytes(name);
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (/^(blob:|data:(image\/(png|jpeg|webp)|application\/(octet-stream|gltf-buffer));base64,)/i.test(url)) return url;
    throw Error("Usa un modelo autónomo, sin archivos externos.");
  });
  if (ext === "glb" || ext === "gltf") {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const asset = await new GLTFLoader(manager).parseAsync(bytes, "");
    asset.scene.animations = asset.animations;
    return asset.scene;
  }
  if (ext === "obj") {
    const { OBJLoader } = await import("three/addons/loaders/OBJLoader.js");
    return new OBJLoader(manager).parse(new TextDecoder().decode(bytes));
  }
  if (ext === "fbx") {
    const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js");
    return new FBXLoader(manager).parse(bytes, "");
  }
  let geometry: T.BufferGeometry;
  if (ext === "ply") {
    const { PLYLoader } = await import("three/addons/loaders/PLYLoader.js");
    geometry = new PLYLoader(manager).parse(bytes);
    if (!geometry.index)
      return new T.Points(
        geometry,
        new T.PointsMaterial({
          color: geometry.hasAttribute("color") ? 0xffffff : 0x378981,
          vertexColors: geometry.hasAttribute("color"),
          size: 2,
          sizeAttenuation: false,
        }),
      );
  } else if (ext === "stl") {
    const { STLLoader } = await import("three/addons/loaders/STLLoader.js");
    geometry = new STLLoader(manager).parse(bytes);
  } else throw Error("Modelo no compatible.");
  if (!geometry.hasAttribute("normal")) geometry.computeVertexNormals();
  const mat = material();
  if (geometry.hasAttribute("color")) {
    mat.color.set(0xffffff);
    mat.vertexColors = true;
  }
  return new T.Mesh(geometry, mat);
}
export function surface(c: Config, a: number) {
  const u = domain(c.x ?? [-10, 10]),
    v = domain(c.y ?? [-10, 10]);
  const param = c.type === "parametric";
  const f = expression(param ? c.zFunction : c.function);
  const fx = expression(param ? c.xFunction : "x"),
    fy = expression(param ? c.yFunction : "y");
  const n = 64,
    points: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const valid: boolean[] = [];
  let min = Infinity,
    max = -Infinity;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = u(i / n),
        y = v(j / n),
        p = [fx(x, y, a), f(x, y, a), -fy(x, y, a)];
      const ok = p.every(Number.isFinite);
      valid.push(ok);
      points.push(...(ok ? p : [0, 0, 0]));
      if (ok) {
        min = Math.min(min, p[1]);
        max = Math.max(max, p[1]);
      }
    }
  for (let k = 0; k < valid.length; k++) {
    const t = (points[k * 3 + 1] - min) / (max - min || 1);
    const color = new T.Color().setHSL(0.63 - 0.57 * t, 0.65, 0.46);
    colors.push(color.r, color.g, color.b);
    if (k % (n + 1) === n || k >= n * (n + 1)) continue;
    const b = k + 1,
      d = k + n + 1,
      e = d + 1;
    if (valid[k] && valid[b] && valid[d]) indices.push(k, b, d);
    if (valid[b] && valid[e] && valid[d]) indices.push(b, e, d);
  }
  if (!indices.length) throw Error("No hay superficie válida en este intervalo.");
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.75 }));
  const group = new T.Group();
  group.add(mesh, new T.AxesHelper(Math.max(Math.abs(u(1)), Math.abs(v(1)), 1) * 0.8));
  return group;
}
export function vectors(c: Config, a: number) {
  const group = new T.Group();
  const matrix = new T.Matrix3();
  if (c.matrix !== undefined) {
    if (!Array.isArray(c.matrix) || c.matrix.length !== 9 || !c.matrix.every(Number.isFinite)) throw Error("La matriz necesita 9 números por filas.");
    matrix.fromArray(c.matrix).transpose();
  }
  const fx = expression(c.dx ?? "-y"),
    fy = expression(c.dy ?? "x"),
    fz = expression(c.dz ?? "a");
  for (let x = -4; x <= 4; x++)
    for (let y = -4; y <= 4; y++) {
      const dir = new T.Vector3(fx(x, y, a), fz(x, y, a), -fy(x, y, a)).applyMatrix3(matrix);
      if (!Number.isFinite(dir.length()) || !dir.length()) continue;
      const col = new T.Color().setHSL(0.6 - Math.min(dir.length() / 12, 0.55), 0.72, 0.5);
      group.add(new T.ArrowHelper(dir.normalize(), new T.Vector3(x, 0, -y), 0.83, col, 0.25, 0.15));
    }
  group.add(new T.AxesHelper(5));
  return group;
}
export function pendulum(c: Config) {
  const group = new T.Group(),
    arm = new T.Group();
  const length = bound(c.length, 0.1, 10, 2);
  const bob = new T.Mesh(new T.SphereGeometry(0.12 * length, 32, 16), material(0xd56534));
  bob.position.y = -length;
  const rod = new T.Mesh(new T.CylinderGeometry(0.012 * length, 0.012 * length, length), material());
  rod.position.y = -length / 2;
  arm.add(rod, bob);
  group.add(arm);
  group.add(new T.GridHelper(length * 2.6, 12, 0x778899, 0x889999));
  group.children[1].position.y = -length * 1.17;
  let angle = (bound(c.angle, -175, 175, 50) * Math.PI) / 180,
    velocity = 0;
  arm.rotation.z = angle;
  const gravity = bound(c.gravity, 0.1, 50, 9.81);
  return {
    group,
    tick(dt: number) {
      const n = Math.ceil(dt * 240);
      for (let i = 0; i < n; i++) {
        velocity -= ((gravity / length) * Math.sin(angle) * dt) / n;
        angle += (velocity * dt) / n;
      }
      arm.rotation.z = angle;
    },
  };
}
export function disposeObject(root: T.Object3D) {
  const textures = new Set<T.Texture>();
  root.traverse((o) => {
    if ("geometry" in o) (o.geometry as T.BufferGeometry)?.dispose();
    if ("material" in o) {
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) {
        for (const value of Object.values(m)) if (value instanceof T.Texture) textures.add(value);
        m.dispose();
      }
    }
  });
  for (const tex of textures) {
    tex.dispose();
    if (typeof ImageBitmap !== "undefined" && tex.image instanceof ImageBitmap) tex.image.close();
  }
}
