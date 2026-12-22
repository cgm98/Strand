import { createApp } from "vue";
import { createPinia } from "pinia";
import { initSpace } from "./lib/spaces";

import { getCurrentWindow } from "@tauri-apps/api/window";
import "./styles/base.css";
import "./styles/motion.css";

async function start() {
  await initSpace();
  const component =
    "__TAURI_INTERNALS__" in window && getCurrentWindow().label === "capture" ? await import("./components/QuickCapture.vue") : await import("./App.vue");
  createApp(component.default).use(createPinia()).mount("#app");
}
void start().catch((e) => {
  document.getElementById("app")!.textContent = "No se pudo abrir Strand. " + String(e);
});
