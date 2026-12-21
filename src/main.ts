import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import QuickCapture from "./components/QuickCapture.vue";
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./styles/base.css";
import "./styles/motion.css";

createApp("__TAURI_INTERNALS__" in window && getCurrentWindow().label === "capture" ? QuickCapture : App)
  .use(createPinia())
  .mount("#app");
