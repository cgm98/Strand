<script setup lang="ts">
import { wireRenderer } from "./wireRenderer";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { onMounted, onBeforeUnmount, ref } from "vue";
import { model, surface, vectors, pendulum, disposeObject } from "./geometry";
import { bound, exportData, type Config } from "../../lib/visual";
import { errorMessage } from "../../lib/api";
const props = defineProps<{ config: Config; math?: boolean }>();
const host = ref<HTMLDivElement>();
const fallback = ref(false);
const auto = ref(props.config.autorotate === true);
const play = ref(true),
  animated = ref(false),
  wire = ref(false),
  error = ref(""),
  ready = ref(false);
const a = ref(bound(props.config.a, -10, 10, 1));
let dispose: (() => void) | undefined;
let reset = () => {};
let render = () => {};
let alive = true;
let request = 0;
async function start() {
  const seq = ++request;
  dispose?.();
  dispose = undefined;
  ready.value = false;
  error.value = "";
  const c = props.config;
  const el = host.value;
  if (!el) return;
  const canvas = document.createElement("canvas");
  let object: T.Object3D | undefined;
  try {
    const context = canvas.getContext("webgl2", { antialias: true, alpha: true });
    fallback.value = !context;
    if (!context) auto.value = false;
    let simulate: ((dt: number) => void) | undefined;
    if (!props.math) object = await model(c);
    else if (c.type === "pendulum") {
      const sim = pendulum(c);
      simulate = sim.tick;
      object = sim.group;
    } else object = c.type === "vectors" ? vectors(c, a.value) : surface(c, a.value);
    if (!alive || seq !== request) {
      disposeObject(object);
      context?.getExtension("WEBGL_lose_context")?.loseContext();
      return;
    }
    const box = new T.Box3().setFromObject(object);
    const radius = box.getBoundingSphere(new T.Sphere()).radius;
    if (!(radius > 0) || !Number.isFinite(radius)) throw Error("El modelo no contiene geometría visible.");
    const scene = new T.Scene(),
      pivot = new T.Group();
    pivot.add(object);
    pivot.position.copy(box.getCenter(new T.Vector3())).negate().divideScalar(radius);
    pivot.scale.setScalar(1 / radius);
    scene.add(pivot, new T.HemisphereLight(0xffffff, 0xb5b9d9, 1.8));
    const light = new T.DirectionalLight(0xfff1dc, 2.25);
    light.position.set(4, 7, 3);
    scene.add(light);
    const rim = new T.DirectionalLight(0xb7dcff, 1.6);
    rim.position.set(-3, 1, -4);
    scene.add(rim);
    const camera = new T.PerspectiveCamera(40, 1, 0.001, 500);
    camera.position.set(1.65, 1.4, 2.7);
    const renderer = context ? new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true }) : wireRenderer(canvas, el);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    if (c.background === "transparent") el.style.background = "transparent";
    else if (typeof c.background === "string" && /^#[a-f0-9]{6}$/i.test(c.background)) el.style.background = c.background;
    let studio: T.WebGLRenderTarget | undefined;
    if (renderer instanceof T.WebGLRenderer && c.environment !== "none" && (c.model || c.file || c.environment === "studio")) {
      const { RoomEnvironment } = await import("three/addons/environments/RoomEnvironment.js");
      if (!alive || seq !== request) {
        disposeObject(scene);
        renderer.dispose();
        renderer.forceContextLoss();
        return;
      }
      const generator = new T.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      studio = generator.fromScene(room, 0.04);
      scene.environment = studio.texture;
      generator.dispose();
      room.dispose();
    }
    el.replaceChildren(canvas);
    const controls = new OrbitControls(camera, canvas);
    controls.minDistance = 0.05;
    controls.maxDistance = 60;
    controls.autoRotateSpeed = 1.4;
    controls.update();
    controls.saveState();
    const mixer = new T.AnimationMixer(object);
    if (object.animations.length) mixer.clipAction(object.animations[0]).play();
    animated.value = !!simulate || !!object.animations.length;
    const size = new T.Vector2();
    render = () => {
      if (!alive || seq !== request) return;
      scene.traverse((o) => {
        if (o instanceof T.Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.wireframe = wire.value;
      });
      renderer.render(scene, camera);
    };
    reset = () => {
      controls.reset();
      render();
    };
    const resize = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      renderer.getSize(size);
      if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      render();
    });
    resize.observe(el);
    let visible = false,
      frame = 0,
      last = 0;
    function loop(now: number) {
      if (!visible) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      controls.autoRotate = auto.value;
      if (play.value && animated.value) {
        simulate?.(dt);
        mixer.update(dt);
      }
      if (auto.value || (animated.value && play.value)) {
        if (!controls.update(dt)) render();
      }
      frame = requestAnimationFrame(loop);
    }
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible) {
        last = performance.now();
        frame = requestAnimationFrame(loop);
      }
    });
    visibility.observe(el);
    controls.addEventListener("change", render);
    dispose = () => {
      visible = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      controls.dispose();
      mixer.stopAllAction();
      studio?.dispose();
      disposeObject(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
    ready.value = true;
  } catch (e) {
    if (object) disposeObject(object);
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    if (alive && seq === request) error.value = errorMessage(e);
  }
}
onMounted(start);
onBeforeUnmount(() => {
  alive = false;
  dispose?.();
});
async function save() {
  try {
    render();
    await exportData(host.value!.querySelector("canvas")!.toDataURL());
  } catch (e) {
    error.value = errorMessage(e);
  }
}
</script>
<template>
  <div>
    <div v-if="ready" class="visual-tools">
      <small v-if="fallback">Vista de malla · WebGL 2 no disponible</small>
      <button v-if="animated" class="btn" @click="play = !play">{{ play ? "Pausar" : "Reproducir" }}</button>
      <label><input v-model="auto" type="checkbox" />Girar</label>
      <label v-if="!fallback"><input v-model="wire" type="checkbox" @change="render()" />Malla</label>
      <label v-if="math && config.type !== 'pendulum'"
        >a = {{ a }}<input v-model.number="a" type="range" min="-10" max="10" step="0.1" @change="start"
      /></label>
      <button class="btn" @click="reset()">Centrar</button>
      <button class="btn" @click="save">PNG</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-show="!error || ready" ref="host" class="scene"><span>Preparando escena…</span></div>
  </div>
</template>
<style scoped>
.scene {
  height: var(--visual-height, 380px);
  min-height: 200px;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: radial-gradient(ellipse at center, var(--bg), var(--surface));
  border-radius: 8px;
}
.scene :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 0;
  min-width: 0;
  cursor: grab;
}
</style>
