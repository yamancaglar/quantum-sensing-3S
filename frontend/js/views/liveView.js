import { createChart } from "../components/chart.js";
import { createExportButton } from "../components/exportButton.js";
import { legendItem } from "../components/legend.js";
import { createParamsPanel } from "../components/paramsPanel.js";
import { createProgress } from "../components/progress.js";
import { createRunDialog } from "../components/runDialog.js";
import { createTiles } from "../components/tiles.js";
import { analyse, baseline, sweepEstimate } from "../services/analysis.js";
import { downloadCsv } from "../services/csv.js";
import { validate } from "../services/params.js";
import { h } from "../utils/dom.js";
import { fixed, formatDuration, formatWhen, thousands } from "../utils/format.js";
import { dipMarkers, resultTiles } from "./runFacts.js";

// Live data arrives as raw luminance. Dividing by its baseline gives the normalized signal (1.0 = no dip).
function liveLuminance(L) {
  return L.average ?? L.current;
}

function liveBase(L) {
  const values = liveLuminance(L);
  return values.length ? baseline(values) : 1;
}

// What an export contains right now: the finished run, or what the machine has delivered so far.
function exportableRun(state) {
  const L = state.live;
  if (L.status === "measuring") {
    const luminance = liveLuminance(L);
    const base = liveBase(L);
    const luminanceStd = L.average ? L.std : null;
    return {
      id: L.runId,
      label: "",
      startedAt: L.startedAt,
      durationS: L.elapsedS,
      status: "partial",
      sweepsComplete: L.sweepsComplete,
      params: L.params,
      freqs: L.freqs,
      luminance,
      luminanceStd,
      signal: luminance.map((x) => x / base),
      std: luminanceStd ? luminanceStd.map((x) => x / base) : null,
    };
  }
  return L.result;
}

// The chart shows either the luminance as measured or the normalized signal.
const Y_VIEWS = {
  luminance: { title: "LUMINANCE (PHOTODIODE)", sub: "Luminance vs microwave frequency", free: true },
  normalized: { title: "NORMALIZED SIGNAL", sub: "Normalized signal vs microwave frequency", free: false },
};

function buildTraces(L, view) {
  const traces = [];
  if (L.status === "measuring") {
    const scale = view === "normalized" ? 1 / liveBase(L) : 1;
    const shown = (values) => (scale === 1 ? values : values.map((x) => x * scale));
    if (L.average) traces.push({ kind: "ghost", freqs: L.freqs, values: shown(L.average), label: "Average" });
    traces.push({ kind: "primary", freqs: L.freqs, values: shown(L.current), label: "This sweep" });
  } else if (L.result) {
    const values = view === "luminance" ? L.result.luminance : L.result.signal;
    traces.push({ kind: "primary", freqs: L.result.freqs, values, label: `#${L.result.id}` });
  }
  return traces;
}

function liveTiles(L, caps) {
  const measuring = L.status === "measuring";
  if (!measuring) {
    const first = { label: caps.control ? "Finished run" : "Latest sweep", value: L.result ? `#${L.result.id}` : null, unit: "" };
    return [first, ...resultTiles(L.result).slice(0, 2)];
  }
  // resonance and contrast do not depend on the scale, so raw luminance works here
  const analysis = analyse(L.freqs, liveLuminance(L));
  const noDip = analysis && analysis.resonanceGHz == null;
  return [
    { label: "Scanning at", value: L.current.length ? fixed(L.freqs[L.current.length - 1], 3) : null, unit: "GHz" },
    { label: "Resonance · so far", value: noDip ? "none found" : analysis ? fixed(analysis.resonanceGHz, 3) : null, unit: noDip ? "" : "GHz" },
    { label: "Contrast · so far", value: analysis ? fixed(analysis.contrastPercent, 1) : null, unit: "%" },
  ];
}

function progressState(state, caps) {
  const L = state.live;
  // the server cannot start measurements: Live just follows the newest sweep in the database
  if (!caps.control) {
    return L.result
      ? { left: `Latest sweep #${L.result.id} · ${formatWhen(L.result.startedAt)}`, right: "updates automatically", fraction: 1, error: L.error }
      : { left: "Waiting for the first sweep from the server", right: "", fraction: 0, error: L.error };
  }
  if (L.status === "measuring") {
    return {
      left: `Measuring · sweep ${L.sweep} of ${L.sweepsTotal}`,
      right: `${Math.round(L.progress * 100)} % · ≈ ${formatDuration(L.etaS)} left`,
      fraction: L.progress,
      error: L.error,
    };
  }
  if (L.result) {
    return { left: `Done · run ${L.result.id} saved`, right: "100 %", fraction: 1, error: L.error };
  }
  if (L.stopped) {
    return { left: "Stopped · nothing was saved", right: "", fraction: 0, error: L.error };
  }
  const { points, seconds } = sweepEstimate(state.params);
  if (state.params.accumulations == null) {
    return { left: `Ready · ${thousands(points)} points · choose the number of sweeps`, right: "", fraction: 0, error: L.error };
  }
  return {
    left: `Ready · ${thousands(points)} points × ${state.params.accumulations} sweeps`,
    right: `≈ ${formatDuration(seconds)}`,
    fraction: 0,
    error: L.error,
  };
}

// caps: what the server can do ({ control, edit }); without control the settings and Run are switched off
export function createLiveView({ store, live, caps }) {
  const chart = createChart({ label: "ODMR spectrum, live measurement", yMode: "grow" });
  const exportButton = createExportButton(() => {
    const run = exportableRun(store.get());
    if (run) downloadCsv(run);
  });
  const progress = createProgress();
  const tiles = createTiles();
  const runDialog = createRunDialog();
  const params = createParamsPanel({
    onChange: live.setParams,
    onRun: async () => {
      const label = await runDialog.ask();
      if (label !== null) live.start(label);
    },
    onStop: live.stop,
  });

  const legend = h("div", { class: "legend" });
  let legendKey = "";

  let yView = "luminance";
  const yButton = (view, text) =>
    h("button", {
      class: "segmented__item", type: "button", role: "tab", style: "padding:7px 12px",
      onclick: () => {
        yView = view;
        chart.resetScale();
        chart.resetView();
        render(store.get());
      },
    }, text);
  const luminanceTab = yButton("luminance", "Luminance");
  const normalizedTab = yButton("normalized", "Normalized");
  const subtitle = h("div", { class: "cap chart-head__sub" });

  const el = h(
    "section",
    { class: "view", id: "view-live" },
    h(
      "div",
      { class: "col" },
      h(
        "div",
        { class: "panel panel--chart" },
        h(
          "div",
          { class: "chart-head" },
          h("div", {}, h("div", { class: "chart-head__title" }, "ODMR SPECTRUM"), subtitle),
          h("div", { class: "chart-head__tools" }, h("div", { class: "segmented", role: "tablist", "aria-label": "Vertical axis" }, luminanceTab, normalizedTab), exportButton.el),
        ),
        h("div", { class: "chart-legend" }, legend),
        chart.el,
      ),
      progress.el,
      tiles.el,
    ),
    params.el,
    runDialog.el,
  );

  let lastRunId = null;

  function render(state) {
    const L = state.live;
    const measuring = L.status === "measuring";

    if (L.runId !== lastRunId) {
      lastRunId = L.runId;
      chart.resetScale();
      chart.resetView();
    }

    // a run saved without luminance can only be shown normalized
    const hasLuminance = measuring || !L.result || Boolean(L.result.luminance);
    const view = yView === "luminance" && hasLuminance ? "luminance" : "normalized";
    luminanceTab.disabled = !hasLuminance;
    luminanceTab.setAttribute("aria-selected", String(view === "luminance"));
    normalizedTab.setAttribute("aria-selected", String(view === "normalized"));
    subtitle.textContent = Y_VIEWS[view].sub;

    const traces = buildTraces(L, view);
    const shownResult = !measuring && L.result ? (view === "luminance" ? L.result.luminance : L.result.signal) : null;
    const freqRef = measuring ? L.freqs : L.result?.freqs;
    const xRange = freqRef?.length ? [freqRef[0], freqRef.at(-1)] : [state.params.start, state.params.end];
    const lastValue = L.current.at(-1);
    const cursorValue = view === "normalized" && measuring ? lastValue / liveBase(L) : lastValue;
    const cursor = measuring && L.current.length ? { freq: L.freqs[L.current.length - 1], value: cursorValue } : null;
    const empty = !measuring && !L.result;
    chart.render({
      traces, xRange, cursor,
      markers: shownResult ? dipMarkers(L.result, shownResult) : [],
      yTitle: Y_VIEWS[view].title, yFree: Y_VIEWS[view].free,
      note: empty ? (L.stopped ? "Measurement stopped, nothing was saved" : caps.control ? "No data yet — set the parameters, then press Run" : "No sweeps yet — waiting for the server") : null,
    });

    const legendItems = [];
    if (measuring) {
      legendItems.push(["primary", "Current sweep"]);
      if (L.average) legendItems.push(["ghost", "Average of completed sweeps"]);
    } else if (L.result) {
      legendItems.push(["primary", `Run #${L.result.id}`]);
    }
    const nextLegendKey = JSON.stringify(legendItems);
    if (nextLegendKey !== legendKey) {
      legendKey = nextLegendKey;
      legend.replaceChildren(...legendItems.map(([kind, text]) => legendItem(kind, text)));
    }

    const hasExport = measuring || Boolean(L.result);
    exportButton.update({ disabled: !hasExport, label: measuring ? "Export CSV · so far" : "Export CSV" });

    progress.update(progressState(state, caps));
    tiles.update(liveTiles(L, caps));

    const errors = validate(state.params);
    const why = !caps.control
      ? "The server cannot start measurements from the website yet. Live shows each new sweep as it arrives."
      : !state.device.connected ? "The black box is not connected."
      : state.params.accumulations == null ? "Enter the number of sweeps first." : null;
    params.update({
      params: state.params,
      locked: measuring || !caps.control,
      lockLabel: caps.control ? null : "Not available yet",
      measuring,
      errors: caps.control ? errors : {},
      canRun: caps.control && state.device.connected && Object.keys(errors).length === 0,
      message: measuring ? null : why,
    });
  }

  return { el, render };
}
