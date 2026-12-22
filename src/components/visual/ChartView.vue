<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch, computed } from "vue";
import { init, use, registerMap, type ECharts } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import {
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  LinesChart,
  BoxplotChart,
  HeatmapChart,
  TreemapChart,
  FunnelChart,
  RadarChart,
  MapChart,
} from "echarts/charts";
import { GridComponent, TooltipComponent, DataZoomComponent, GeoComponent, LegendComponent, VisualMapComponent } from "echarts/components";
import {
  splitPacific,
  table,
  visualCards,
  dashboardGroups,
  dashboardTable,
  exportData,
  bound,
  type Config,
  type Visual,
  type DashboardAggregate,
} from "../../lib/visual";
import { histogramBins, linearRegression, numericSummary, formatCompact } from "../../lib/analytics";
import { expression, domain } from "../../lib/equations";
import { errorMessage } from "../../lib/api";

use([
  CanvasRenderer,
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  LinesChart,
  BoxplotChart,
  HeatmapChart,
  TreemapChart,
  FunnelChart,
  RadarChart,
  MapChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  GeoComponent,
  LegendComponent,
  VisualMapComponent,
]);

const props = defineProps<{ kind: Visual; config: Config }>();
const root = ref<HTMLDivElement>();
const error = ref("");
const mode = ref(String(props.config.type ?? "bar"));
const a = ref(bound(props.config.a, -10, 10, 1));
const summaryBadge = ref("");

const simpleModes = ["bar", "line", "pie", "scatter", "waterfall", "funnel", "treemap"];
const specialChartTypes = new Set(["histogram", "boxplot", "heatmap", "radar"]);
const aggLabels: Record<DashboardAggregate, string> = {
  count: "Cantidad",
  sum: "Suma",
  avg: "Promedio",
  min: "Mínimo",
  max: "Máximo",
};

const isDashboardTable = computed(() => props.kind === "dashboard" && props.config.view === "table");
const isMultiSeries = computed(() => props.kind === "chart" && Array.isArray(props.config.series) && !specialChartTypes.has(String(props.config.type ?? "")));
const showModeSelect = computed(
  () =>
    (props.kind === "dashboard" && !isDashboardTable.value) ||
    (props.kind === "chart" && !isMultiSeries.value && !specialChartTypes.has(String(props.config.type ?? "bar"))),
);

const dashboardAggregate = computed<DashboardAggregate>(() => {
  const agg = String(props.config.aggregate ?? (props.config.sum ? "sum" : "count"));
  return agg in aggLabels ? (agg as DashboardAggregate) : "count";
});

const dashboardMeasure = computed(() =>
  typeof props.config.measure === "string" ? props.config.measure : typeof props.config.sum === "string" ? props.config.sum : undefined,
);

const dashboardFilter = computed(() =>
  props.config.filter && typeof props.config.filter === "object" && !Array.isArray(props.config.filter)
    ? (props.config.filter as Record<string, unknown>)
    : undefined,
);

const tableData = computed(() => {
  if (!isDashboardTable.value) return null;
  const cols = Array.isArray(props.config.columns) ? props.config.columns.map(String) : ["titulo", String(props.config.property ?? "estado")];
  return dashboardTable(visualCards.value, cols, dashboardFilter.value, typeof props.config.sort === "string" ? props.config.sort : undefined);
});

const grouped = computed(() =>
  props.kind === "dashboard"
    ? dashboardGroups(visualCards.value, String(props.config.property ?? "estado"), dashboardMeasure.value, {
        aggregate: dashboardAggregate.value,
        filter: dashboardFilter.value,
      })
    : null,
);
const dataSource = computed(() => grouped.value?.rows ?? props.config.data);

let chart: ECharts | undefined;
let observer: ResizeObserver;
let alive = true;

async function world() {
  const [{ feature }, atlas] = await Promise.all([import("topojson-client"), import("world-atlas/countries-110m.json")]);
  const topology = atlas.default as unknown as import("topojson-specification").Topology;
  const geo = feature(topology, topology.objects.countries);
  if (geo.type === "FeatureCollection")
    for (const f of geo.features) {
      const g = f.geometry;
      if (f.properties?.name === "Antarctica") continue;
      if (g.type === "MultiPolygon") g.coordinates = g.coordinates.flatMap(splitPacific);
      else if (g.type === "Polygon") f.geometry = { type: "MultiPolygon", coordinates: splitPacific(g.coordinates) };
    }
  registerMap("strand-world", geo as Parameters<typeof registerMap>[1]);
}

function draw() {
  if (!chart || !root.value || isDashboardTable.value) return;
  const c = props.config;
  const style = getComputedStyle(root.value);
  const fg = style.getPropertyValue("--fg").trim(),
    muted = style.getPropertyValue("--muted").trim(),
    border = style.getPropertyValue("--border").trim(),
    accent = style.getPropertyValue("--primary").trim(),
    surface2 = style.getPropertyValue("--surface-2").trim(),
    primarySoft = style.getPropertyValue("--primary-soft").trim(),
    success = style.getPropertyValue("--success").trim() || "#137738",
    danger = style.getPropertyValue("--danger").trim() || "#b4144e";

  const palette = [accent, "#378981", "#7484c6", "#d29d36", "#ad7299", "#5c9ead"];
  const base = {
    animationDuration: 350,
    color: palette,
    textStyle: { color: fg },
    tooltip: { renderMode: "richText", confine: true },
    grid: { top: 32, left: 56, right: 26, bottom: 52 },
  };
  const axis = {
    axisLabel: { color: muted, hideOverlap: true },
    axisLine: { lineStyle: { color: border } },
    splitLine: { lineStyle: { color: border, opacity: 0.5 } },
  };

  try {
    error.value = "";
    summaryBadge.value = "";

    if (props.kind === "map") {
      if (Array.isArray(c.values) && c.values.length) {
        const regionRows = table(c.values, 2).map(([name, value]) => {
          if (!Number.isFinite(Number(value))) throw Error("Usa pares de país (en inglés) y valor numérico en values.");
          return { name: String(name), value: Number(value) };
        });
        const nums = regionRows.map((r) => r.value);
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        chart.setOption(
          {
            ...base,
            tooltip: { trigger: "item", renderMode: "richText", confine: true },
            visualMap: {
              min,
              max: max === min ? min + 1 : max,
              left: 12,
              bottom: 12,
              textStyle: { color: muted },
              inRange: { color: [surface2, primarySoft, accent] },
              calculable: true,
            },
            series: [
              {
                name: String(c.title ?? "Valor"),
                type: "map",
                map: "strand-world",
                roam: true,
                scaleLimit: { min: 1, max: 30 },
                itemStyle: { areaColor: surface2, borderColor: border },
                emphasis: { itemStyle: { areaColor: accent }, label: { color: fg } },
                data: regionRows,
              },
            ],
          },
          true,
        );
        return;
      }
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
            itemStyle: { areaColor: surface2, borderColor: border },
            emphasis: { itemStyle: { areaColor: primarySoft }, label: { color: fg } },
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

    if (props.kind === "plot") {
      const x = domain(c.x ?? [-10, 10]),
        f = expression(c.function);
      const rows = Array.from({ length: 601 }, (_, i) => {
        const t = x(i / 600),
          n = f(t, 0, a.value);
        return [t, Number.isFinite(n) ? n : null];
      });
      if (!rows.some((row) => row[1] !== null)) throw Error("La función no tiene puntos visibles en este intervalo.");
      chart.setOption(
        {
          ...base,
          xAxis: { ...axis, type: "value" },
          yAxis: { ...axis, type: "value" },
          dataZoom: [
            { type: "inside", zoomOnMouseWheel: "ctrl", moveOnMouseMove: "shift" },
            { type: "slider", height: 12, bottom: 5, showDetail: false },
          ],
          series: [{ type: "line", data: rows, showSymbol: false }],
        },
        true,
      );
      return;
    }

    const declaredType = String(c.type ?? mode.value);

    // Histogram
    if (props.kind === "chart" && declaredType === "histogram") {
      const rawVals = Array.isArray(c.values)
        ? c.values.map(Number).filter(Number.isFinite)
        : Array.isArray(c.data)
          ? c.data.map((v) => (Array.isArray(v) ? Number(v[v.length - 1]) : Number(v))).filter(Number.isFinite)
          : [];
      if (!rawVals.length) throw Error("Usa values: [12, 15, ...] para el histograma.");
      const bins = histogramBins(rawVals, typeof c.bins === "number" ? c.bins : undefined);
      const st = numericSummary(rawVals);
      if (st) summaryBadge.value = `n=${st.count} · μ=${formatCompact(st.mean)} · Me=${formatCompact(st.median)} · σ=${formatCompact(st.std)}`;
      chart.setOption(
        {
          ...base,
          tooltip: { trigger: "axis", renderMode: "richText", confine: true },
          xAxis: { ...axis, type: "category", data: bins.labels },
          yAxis: { ...axis, type: "value" },
          series: [{ type: "bar", data: bins.counts, barCategoryGap: "6%", itemStyle: { borderRadius: [4, 4, 0, 0] } }],
        },
        true,
      );
      return;
    }

    // Boxplot
    if (props.kind === "chart" && declaredType === "boxplot") {
      const categories: string[] = [];
      const boxData: number[][] = [];
      if (c.groups && typeof c.groups === "object" && !Array.isArray(c.groups)) {
        for (const [label, vals] of Object.entries(c.groups as Record<string, unknown>)) {
          if (!Array.isArray(vals)) continue;
          const st = numericSummary(vals.map(Number));
          if (st) {
            categories.push(label);
            boxData.push([st.min, st.q1, st.median, st.q3, st.max]);
          }
        }
      } else if (Array.isArray(c.data)) {
        for (const row of c.data) {
          if (!Array.isArray(row) || row.length < 2) continue;
          const st = numericSummary(row.slice(1).map(Number));
          if (st) {
            categories.push(String(row[0]));
            boxData.push([st.min, st.q1, st.median, st.q3, st.max]);
          }
        }
      }
      if (!boxData.length) throw Error("Usa groups: { A: [1,2,3], B: [4,5,6] } para diagrama de caja.");
      chart.setOption(
        {
          ...base,
          tooltip: { trigger: "item", renderMode: "richText", confine: true },
          xAxis: { ...axis, type: "category", data: categories },
          yAxis: { ...axis, type: "value" },
          series: [{ type: "boxplot", data: boxData, itemStyle: { color: primarySoft, borderColor: accent, borderWidth: 1.5 } }],
        },
        true,
      );
      return;
    }

    // Heatmap (correlations, attention, grids)
    if (props.kind === "chart" && declaredType === "heatmap") {
      let xLabels: string[] = Array.isArray(c.x) ? c.x.map(String) : [];
      let yLabels: string[] = Array.isArray(c.y) ? c.y.map(String) : [];
      const cells: [number, number, number][] = [];
      if (Array.isArray(c.matrix)) {
        const mat = c.matrix as unknown[][];
        if (!yLabels.length) yLabels = mat.map((_, i) => `F${i + 1}`);
        if (!xLabels.length) xLabels = (Array.isArray(mat[0]) ? mat[0] : []).map((_, j) => `C${j + 1}`);
        mat.forEach((row, yi) => {
          if (!Array.isArray(row)) return;
          row.forEach((val, xi) => {
            const n = Number(val);
            if (Number.isFinite(n)) cells.push([xi, yi, Number(n.toFixed(3))]);
          });
        });
      } else if (Array.isArray(c.data)) {
        for (const row of c.data) {
          if (!Array.isArray(row) || row.length < 3) continue;
          const xi = Number(row[0]),
            yi = Number(row[1]),
            v = Number(row[2]);
          if (Number.isFinite(xi) && Number.isFinite(yi) && Number.isFinite(v)) cells.push([xi, yi, v]);
        }
      }
      if (!cells.length) throw Error("Usa x, y y matrix (o data con [xi, yi, valor]) para el mapa de calor.");
      const vals = cells.map((p) => p[2]);
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      chart.setOption(
        {
          ...base,
          grid: { top: 20, left: 76, right: 24, bottom: 56 },
          tooltip: { position: "top", renderMode: "richText", confine: true },
          xAxis: { ...axis, type: "category", data: xLabels, splitArea: { show: true } },
          yAxis: { ...axis, type: "category", data: yLabels, splitArea: { show: true } },
          visualMap: {
            min,
            max: max === min ? min + 1 : max,
            calculable: true,
            orient: "horizontal",
            left: "center",
            bottom: 4,
            textStyle: { color: muted },
            inRange: { color: [surface2, primarySoft, accent] },
          },
          series: [{ type: "heatmap", data: cells, label: { show: cells.length <= 64, color: fg } }],
        },
        true,
      );
      return;
    }

    // Radar
    if (props.kind === "chart" && declaredType === "radar") {
      const indicators = Array.isArray(c.indicators)
        ? c.indicators
            .map((item) =>
              Array.isArray(item)
                ? { name: String(item[0]), max: Number(item[1]) || 100 }
                : typeof item === "object" && item
                  ? { name: String((item as Record<string, unknown>).name ?? ""), max: Number((item as Record<string, unknown>).max) || 100 }
                  : { name: String(item), max: 100 },
            )
            .filter((i) => i.name)
        : [];
      const seriesData = Array.isArray(c.series)
        ? c.series
            .map((s) =>
              typeof s === "object" && s
                ? {
                    name: String((s as Record<string, unknown>).name ?? "Serie"),
                    value: Array.isArray((s as Record<string, unknown>).value) ? ((s as Record<string, unknown>).value as unknown[]).map(Number) : [],
                  }
                : null,
            )
            .filter(Boolean)
        : [];
      if (!indicators.length || !seriesData.length) throw Error("Usa indicators y series para el gráfico radar.");
      chart.setOption(
        {
          ...base,
          legend: { bottom: 4, textStyle: { color: muted } },
          radar: {
            indicator: indicators,
            axisName: { color: muted },
            splitLine: { lineStyle: { color: border } },
            axisLine: { lineStyle: { color: border } },
          },
          series: [{ type: "radar", data: seriesData }],
        },
        true,
      );
      return;
    }

    // Multi-series (grouped/stacked bar, multi-line, combo bar+line)
    if (isMultiSeries.value) {
      const categories = Array.isArray(c.categories) ? c.categories.map(String) : [];
      const rawSeries = c.series as Record<string, unknown>[];
      const stacked = Boolean(c.stacked);
      const echartsSeries = rawSeries.map((s, idx) => {
        const sType = s.type === "line" ? "line" : declaredType === "line" ? "line" : "bar";
        const values = Array.isArray(s.data) ? s.data.map((v) => (v === null || v === "" ? null : Number(v))) : [];
        return {
          name: String(s.name ?? `Serie ${idx + 1}`),
          type: sType,
          data: values,
          stack: stacked && sType === "bar" ? "total" : undefined,
          barMaxWidth: 40,
          itemStyle: { borderRadius: sType === "bar" && !stacked ? [5, 5, 0, 0] : 0 },
        };
      });
      const inferredCats = categories.length ? categories : (echartsSeries[0]?.data.map((_, i) => String(i + 1)) ?? []);
      chart.setOption(
        {
          ...base,
          tooltip: { trigger: "axis", renderMode: "richText", confine: true },
          legend: { top: 0, textStyle: { color: muted } },
          xAxis: { ...axis, type: "category", data: inferredCats },
          yAxis: { ...axis, type: "value" },
          dataZoom: [
            { type: "inside", zoomOnMouseWheel: "ctrl", moveOnMouseMove: "shift" },
            { type: "slider", height: 12, bottom: 5, showDetail: false },
          ],
          series: echartsSeries,
        },
        true,
      );
      return;
    }

    // Standard single-series & BI charts (bar, line, pie, scatter, waterfall, funnel, treemap)
    if (props.kind === "dashboard" && !(dataSource.value as unknown[]).length) throw Error("No hay notas con datos disponibles.");
    const type = mode.value;

    if (type === "waterfall") {
      if (!Array.isArray(dataSource.value) || !dataSource.value.length) throw Error("Usa pares [concepto, monto] para cascada.");
      const labels: string[] = [];
      const offsets: number[] = [];
      const bars: { value: number; itemStyle: { color: string; borderRadius: number[] } }[] = [];
      let running = 0;
      for (const row of dataSource.value as unknown[][]) {
        if (!Array.isArray(row) || row.length < 2) continue;
        labels.push(String(row[0]));
        if (String(row[1]).toLowerCase() === "total") {
          offsets.push(0);
          bars.push({ value: running, itemStyle: { color: accent, borderRadius: [4, 4, 0, 0] } });
        } else {
          const delta = Number(row[1]);
          if (!Number.isFinite(delta)) throw Error("Cada fila de cascada debe tener un número o 'total'.");
          const baseVal = delta >= 0 ? running : running + delta;
          offsets.push(baseVal);
          bars.push({ value: Math.abs(delta), itemStyle: { color: delta >= 0 ? success : danger, borderRadius: [4, 4, 4, 4] } });
          running += delta;
        }
      }
      chart.setOption(
        {
          ...base,
          tooltip: { trigger: "axis", renderMode: "richText", confine: true },
          xAxis: { ...axis, type: "category", data: labels },
          yAxis: { ...axis, type: "value" },
          series: [
            { type: "bar", stack: "wf", silent: true, itemStyle: { color: "transparent" }, data: offsets },
            { type: "bar", stack: "wf", barMaxWidth: 44, data: bars },
          ],
        },
        true,
      );
      return;
    }

    const rows = table(dataSource.value, 2);
    if (!simpleModes.includes(type) || rows.some((row) => !Number.isFinite(row[1])))
      throw Error("Usa bar, line, pie, scatter, waterfall, funnel o treemap con pares de etiqueta y número.");

    if (type === "funnel") {
      chart.setOption(
        {
          ...base,
          tooltip: { trigger: "item", renderMode: "richText", confine: true },
          series: [
            {
              type: "funnel",
              left: "10%",
              width: "80%",
              top: 16,
              bottom: 16,
              label: { color: fg, formatter: "{b}: {c}" },
              data: rows.map(([name, value]) => ({ name: String(name), value: Number(value) })),
            },
          ],
        },
        true,
      );
      return;
    }

    if (type === "treemap") {
      chart.setOption(
        {
          ...base,
          tooltip: { trigger: "item", renderMode: "richText", confine: true },
          series: [
            {
              type: "treemap",
              roam: false,
              breadcrumb: { show: false },
              label: { color: "#fff" },
              data: rows.map(([name, value]) => ({ name: String(name), value: Number(value) })),
            },
          ],
        },
        true,
      );
      return;
    }

    const numeric = type === "scatter" && rows.every((row) => Number.isFinite(row[0]));
    const pie = type === "pie";
    const seriesList: Record<string, unknown>[] = [
      {
        type,
        data: pie ? rows.map(([label, value]) => ({ name: String(label), value })) : numeric ? rows : rows.map((row) => row[1]),
        radius: ["42%", "72%"],
        showSymbol: rows.length < 60,
        barMaxWidth: 48,
        itemStyle: { borderRadius: type === "bar" ? [5, 5, 0, 0] : 0 },
        label: { color: fg },
      },
    ];

    if (numeric && (c.trendline === true || c.trendline === "linear")) {
      const pts = rows.map(([x, y]) => [Number(x), Number(y)] as [number, number]);
      const reg = linearRegression(pts);
      if (reg) {
        const xs = pts.map(([x]) => x);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        summaryBadge.value = `${reg.equation} · R² = ${reg.r2.toFixed(3)}`;
        seriesList.push({
          type: "line",
          name: "Tendencia",
          showSymbol: false,
          lineStyle: { type: "dashed", width: 2, color: muted },
          data: [
            [minX, reg.slope * minX + reg.intercept],
            [maxX, reg.slope * maxX + reg.intercept],
          ],
        });
      }
    }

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
        series: seriesList,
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
    if (isDashboardTable.value) return;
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

watch(
  () => props.config,
  (next) => {
    mode.value = String(next.type ?? "bar");
    draw();
  },
);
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
    <div v-if="!isDashboardTable" class="visual-tools">
      <select v-if="showModeSelect" v-model="mode" class="field" aria-label="Representación">
        <option value="bar">Barras</option>
        <option value="line">Líneas</option>
        <option value="pie">Anillo</option>
        <option value="scatter">Dispersión</option>
        <option value="waterfall">Cascada</option>
        <option value="funnel">Embudo</option>
        <option value="treemap">Mapa de árbol</option>
      </select>
      <label v-if="kind === 'plot'">a = {{ a }} <input v-model.number="a" type="range" min="-10" max="10" step="0.1" /></label>
      <span v-if="kind === 'dashboard'">
        {{ config.property }} ·
        {{ dashboardMeasure && dashboardAggregate !== "count" ? `${aggLabels[dashboardAggregate]} de ${dashboardMeasure}` : "Cantidad de notas" }}
      </span>
      <span v-if="grouped?.missing">{{ grouped.missing }} sin valor numérico</span>
      <span v-if="summaryBadge" class="chart-badge">{{ summaryBadge }}</span>
      <button class="btn" @click="draw">Restablecer</button><button class="btn" @click="save">PNG</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-if="isDashboardTable && tableData" class="dash-table-wrap">
      <p v-if="!tableData.rows.length" role="alert">No hay notas que coincidan con el filtro.</p>
      <table v-else class="dash-table">
        <thead>
          <tr>
            <th v-for="col in tableData.columns" :key="col">{{ col }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in tableData.rows" :key="i">
            <td v-for="(cell, j) in row" :key="j">{{ cell || "—" }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-else ref="root" class="plot-area" role="img" :aria-label="String(config.title ?? config.function ?? kind)" />
  </div>
</template>
<style scoped>
.plot-area {
  height: var(--visual-height);
  min-height: 200px;
  width: 100%;
}
.chart-badge {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--fg);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 2px 7px;
  font-variant-numeric: tabular-nums;
}
.dash-table-wrap {
  max-height: var(--visual-height);
  overflow: auto;
}
.dash-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.dash-table th,
.dash-table td {
  text-align: left;
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
}
.dash-table th {
  color: var(--muted);
  font-weight: 600;
  background: var(--surface);
  position: sticky;
  top: 0;
}
</style>
