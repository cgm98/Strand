<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch, computed } from "vue";
import { init, use, registerMap, type ECharts } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { BarChart, LineChart, PieChart, ScatterChart, LinesChart } from "echarts/charts";
import { GridComponent, TooltipComponent, DataZoomComponent, GeoComponent } from "echarts/components";
import { splitPacific, table, visualCards, groups, exportData, bound, type Config, type Visual } from "../../lib/visual";
import { expression, domain } from "../../lib/equations";
import { errorMessage } from "../../lib/api";
use([CanvasRenderer, BarChart, LineChart, PieChart, ScatterChart, LinesChart, GridComponent, TooltipComponent, DataZoomComponent, GeoComponent]);
const props = defineProps<{ kind: Visual; config: Config }>();
const root = ref<HTMLDivElement>();
const error = ref("");
const mode = ref(String(props.config.type ?? "bar"));
const a = ref(bound(props.config.a, -10, 10, 1));
const chartModes = ["bar", "line", "pie", "scatter"];
const dataSource = computed(() =>
  props.kind === "dashboard"
    ? groups(visualCards.value, String(props.config.property ?? "estado"), typeof props.config.sum === "string" ? props.config.sum : undefined)
    : props.config.data,
);
let chart: ECharts | undefined;
let observer: ResizeObserver;
let alive = true;
async function world() {
  const [{ feature }, atlas] = await Promise.all([import("topojson-client"), import("world-atlas/countries-110m.json")]);
  const topology = atlas.default as unknown as import("topojson-specification").Topology;
  const geo = feature(topology, topology.objects.countries);
  if (geo.type === "FeatureCollection")
    for (const feature of geo.features) {
      const g = feature.geometry;
      if (feature.properties?.name === "Antarctica") continue;
      if (g.type === "MultiPolygon") g.coordinates = g.coordinates.flatMap(splitPacific);
      else if (g.type === "Polygon") feature.geometry = { type: "MultiPolygon", coordinates: splitPacific(g.coordinates) };
    }
  registerMap("strand-world", geo as Parameters<typeof registerMap>[1]);
}
function draw() {
  if (!chart || !root.value) return;
  const c = props.config;
  const style = getComputedStyle(root.value);
  const fg = style.getPropertyValue("--fg").trim(),
    muted = style.getPropertyValue("--muted").trim(),
    border = style.getPropertyValue("--border").trim(),
    accent = style.getPropertyValue("--primary").trim();
  const base = {
    animationDuration: 350,
    color: [accent, "#378981", "#7484c6", "#d29d36", "#ad7299"],
    textStyle: { color: fg },
    tooltip: { renderMode: "richText", confine: true },
    grid: { top: 24, left: 54, right: 26, bottom: 50 },
  };
  try {
    error.value = "";
    if (props.kind === "map") {
      const points = table(c.points, 3).map(([name, x, y]) => {
        if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(+x) > 180 || Math.abs(+y) > 90)
          throw Error("Usa nombre, longitud y latitud para cada lugar.");
        return { name: String(name), value: [+x, +y] };
      });
      chart.setOption(
        {
          ...base,
          geo: {
            map: "strand-world",
            roam: true,
            scaleLimit: { min: 1, max: 120 },
            itemStyle: { areaColor: style.getPropertyValue("--surface-2").trim(), borderColor: border },
            emphasis: { itemStyle: { areaColor: style.getPropertyValue("--primary-soft").trim() }, label: { color: fg } },
          },
          series: [
            {
              type: "scatter",
              coordinateSystem: "geo",
              data: points,
              symbolSize: 11,
              label: { show: points.length < 20, formatter: "{b}", position: "right", color: fg },
              labelLayout: { hideOverlap: true },
              z: 4,
            },
            ...(c.route && points.length > 1
              ? [
                  {
                    type: "lines",
                    coordinateSystem: "geo",
                    polyline: true,
                    data: [{ coords: points.map((p) => p.value) }],
                    lineStyle: { width: 2, color: accent, opacity: 0.75 },
                  },
                ]
              : []),
          ],
        },
        true,
      );
      return;
    }
    let rows: (number | string | null)[][];
    let type = mode.value;
    let numeric = false;
    if (props.kind === "plot") {
      const x = domain(c.x ?? [-10, 10]),
        f = expression(c.function);
      numeric = true;
      type = "line";
      rows = Array.from({ length: 601 }, (_, i) => {
        const t = x(i / 600),
          n = f(t, 0, a.value);
        return [t, Number.isFinite(n) ? n : null];
      });
      if (!rows.some((row) => row[1] !== null)) throw Error("La función no tiene puntos visibles en este intervalo.");
    } else {
      if (props.kind === "dashboard" && !(dataSource.value as unknown[]).length) throw Error("No hay notas con datos disponibles.");
      rows = table(dataSource.value, 2);
      if (!chartModes.includes(type) || rows.some((row) => !Number.isFinite(row[1])))
        throw Error("Usa bar, line, pie o scatter con pares de etiqueta y número.");
      numeric = type === "scatter" && rows.every((row) => Number.isFinite(row[0]));
    }
    const pie = type === "pie";
    const axis = {
      axisLabel: { color: muted, hideOverlap: true },
      axisLine: { lineStyle: { color: border } },
      splitLine: { lineStyle: { color: border, opacity: 0.5 } },
    };
    chart.setOption(
      {
        ...base,
        ...(pie
          ? {}
          : {
              xAxis: { ...axis, type: numeric ? "value" : "category", data: numeric ? undefined : rows.map((row) => String(row[0])) },
              yAxis: { ...axis, type: "value" },
              dataZoom: [
                { type: "inside", zoomOnMouseWheel: "ctrl", moveOnMouseMove: "shift" },
                { type: "slider", height: 12, bottom: 5, showDetail: false },
              ],
            }),
        series: [
          {
            type,
            data: pie ? rows.map(([label, value]) => ({ name: String(label), value })) : numeric ? rows : rows.map((row) => row[1]),
            radius: ["42%", "72%"],
            showSymbol: rows.length < 60,
            barMaxWidth: 48,
            itemStyle: { borderRadius: type === "bar" ? [5, 5, 0, 0] : 0 },
            label: { color: fg },
          },
        ],
      },
      true,
    );
  } catch (e) {
    chart.clear();
    error.value = errorMessage(e);
  }
}
onMounted(async () => {
  try {
    if (props.kind === "map") await world();
    if (!alive || !root.value) return;
    chart = init(root.value, undefined, { devicePixelRatio: Math.min(devicePixelRatio, 2) });
    observer = new ResizeObserver(() => chart?.resize());
    observer.observe(root.value);
    draw();
  } catch (e) {
    error.value = errorMessage(e);
  }
});
watch([dataSource, mode, a], draw);
onBeforeUnmount(() => {
  alive = false;
  observer?.disconnect();
  chart?.dispose();
  chart = undefined;
});
async function save() {
  try {
    if (chart && root.value)
      await exportData(chart.getDataURL({ pixelRatio: 2, backgroundColor: getComputedStyle(root.value).getPropertyValue("--bg").trim() }));
  } catch (e) {
    error.value = errorMessage(e);
  }
}
</script>
<template>
  <div class="chart">
    <div class="visual-tools">
      <select v-if="kind === 'chart' || kind === 'dashboard'" v-model="mode" class="field" aria-label="Representación">
        <option value="bar">Barras</option>
        <option value="line">Líneas</option>
        <option value="pie">Anillo</option>
        <option value="scatter">Dispersión</option>
      </select>
      <label v-if="kind === 'plot'">a = {{ a }} <input v-model.number="a" type="range" min="-10" max="10" step="0.1" /></label>
      <span v-if="kind === 'dashboard'">{{ config.property }} · {{ config.sum ? "Suma de " + config.sum : "Cantidad de notas" }}</span>
      <button class="btn" @click="draw">Restablecer</button><button class="btn" @click="save">PNG</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div ref="root" class="plot-area" role="img" :aria-label="String(config.title ?? config.function ?? kind)" />
  </div>
</template>
<style scoped>
.plot-area {
  height: var(--visual-height);
  min-height: 200px;
  width: 100%;
}
</style>
