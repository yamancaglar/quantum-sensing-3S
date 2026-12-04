import { createChart } from "../components/chart.js";
import { createConfirmDialog } from "../components/confirmDialog.js";
import { createExportButton } from "../components/exportButton.js";
import { icon } from "../components/icons.js";
import { swatch } from "../components/legend.js";
import { createRunList } from "../components/runList.js";
import { createRunSettings } from "../components/runSettings.js";
import { createTiles } from "../components/tiles.js";
import { downloadCsv } from "../services/csv.js";
import { CONFIG } from "../config.js";
import { h } from "../utils/dom.js";
import { formatWhen } from "../utils/format.js";
import { dipMarkers, resultTiles } from "./runFacts.js";

const KINDS = ["primary", "compare", "compare2"];

// The chart shows either the luminance the photodiode measured or the same divided by its baseline (1.0 = no dip).
const Y_VIEWS = {
  luminance: { title: "LUMINANCE (PHOTODIODE)", values: (run) => run.luminance, free: true },
  normalized: { title: "NORMALIZED SIGNAL", values: (run) => run.signal, free: false },
};

// caps: what the server can do ({ control, edit }); controls it cannot do are hidden
export function createHistoryView({ store, history, onReuse, caps }) {
  const chart = createChart({ label: "ODMR spectrum of the selected runs", yMode: "fit" });
  const titleText = h("span", { style: "text-transform:uppercase" });
  const noLabel = h("span", { class: "chart-head__nolabel" }, "no label");
  const editButton = h("button", { class: "icon-btn", type: "button", "aria-label": "Edit label", title: "Edit label", onclick: () => startEdit() }, icon("pencil", 13));
  const title = h("div", { class: "chart-head__title chart-head__title--row" }, titleText, noLabel, editButton);
  let editing = false;
  const sub = h("div", { class: "cap chart-head__sub" });
  const chips = h("div", { class: "legend" });
  let chipsKey = "";

  let yView = "luminance";
  const yButton = (view, text) =>
    h("button", { class: "segmented__item", type: "button", role: "tab", style: "padding:7px 12px", onclick: () => ((yView = view), chart.resetView(), render(store.get())) }, text);
  const luminanceTab = yButton("luminance", "Luminance");
  const normalizedTab = yButton("normalized", "Normalized");
  const yTabs = h("div", { class: "segmented", role: "tablist", "aria-label": "Vertical axis" }, luminanceTab, normalizedTab);

  const exportButton = createExportButton(() => {
    const { selectedIds, cache } = store.get().history;
    const run = cache[selectedIds[0]];
    if (run) downloadCsv(run);
  });
  const confirmDialog = createConfirmDialog();
  async function confirmDelete(run) {
    const name = run.label ? `#${run.id} · ${run.label}` : `#${run.id}`;
    const confirmed = await confirmDialog.ask({
      title: `Delete run ${name}?`,
      text: "The run and its measurement data are removed from History. This cannot be undone. Export a CSV first if you may need it.",
      confirmLabel: "Delete run",
    });
    if (confirmed) history.remove(run.id);
  }
  const errorText = h("span", { class: "field__error", role: "alert", hidden: true });
  const tiles = createTiles();
  const settings = createRunSettings({
    canReuse: caps.control,
    onReuse: () => {
      const { selectedIds, cache } = store.get().history;
      const run = cache[selectedIds[0]];
      if (run) onReuse(run.params);
    },
  });
  const list = createRunList({
    onToggle: history.toggle,
    onDelete: caps.edit ? confirmDelete : null,
    canLabel: caps.edit,
    onQuery: (query) => history.setFilter({ query }),
    onSinceDays: (sinceDays) => history.setFilter({ sinceDays }),
    onSort: history.setSort,
  });

  const el = h(
    "section",
    { class: "view", id: "view-history", hidden: true },
    h(
      "div",
      { class: "col" },
      h(
        "div",
        { class: "panel panel--chart" },
        h("div", { class: "chart-head" }, h("div", {}, title, sub), h("div", { class: "chart-head__tools" }, yTabs, exportButton.el)),
        h("div", { class: "chart-legend" }, chips, errorText),
        chart.el,
      ),
      tiles.el,
      settings.el,
    ),
    list.el,
    confirmDialog.el,
  );

  let lastSelection = "";

  function primaryRun() {
    const { selectedIds, cache } = store.get().history;
    return cache[selectedIds[0]];
  }

  function showTitle() {
    editing = false;
    title.replaceChildren(titleText, noLabel, editButton);
    render(store.get());
  }

  // Turn the title into a text field. Enter or clicking away saves, Escape cancels.
  function startEdit() {
    const run = primaryRun();
    if (!run || editing) return;
    editing = true;
    const input = h("input", {
      class: "label-input",
      type: "text",
      value: run.label,
      maxlength: CONFIG.limits.maxLabelLength,
      placeholder: "Label this run",
      "aria-label": `Label of run ${run.id}`,
    });
    let finished = false;
    const finish = (save) => {
      if (finished) return;
      finished = true;
      if (save && input.value.trim() !== run.label) history.rename(run.id, input.value);
      showTitle();
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") finish(true);
      if (event.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
    title.replaceChildren(h("span", { class: "mono" }, `RUN #${run.id} ·`), input);
    input.focus();
    input.select();
  }

  function render(state) {
    const H = state.history;
    list.update(H);

    const runs = H.selectedIds.map((id) => H.cache[id]).filter(Boolean);
    const primary = runs[0];
    const others = runs.slice(1);

    const selection = runs.map((r) => r.id).join(",");
    if (selection !== lastSelection) {
      lastSelection = selection;
      chart.resetScale();
    }

    if (!editing) {
      titleText.textContent = primary ? `Run #${primary.id}${primary.label ? ` · ${primary.label}` : ""}` : "No run selected";
      noLabel.hidden = !primary || Boolean(primary.label) || !caps.edit;
      editButton.hidden = !primary || !caps.edit;
    }
    sub.textContent = primary ? `${formatWhen(primary.startedAt)}${others.length ? ` · compared with ${others.map((r) => `#${r.id}`).join(", ")}` : ""}` : "Pick a run from the list";

    const chipsNext = runs.map((r) => `${r.id}:${r.label}`).join("|");
    if (chipsNext !== chipsKey) {
      chipsKey = chipsNext;
      chips.replaceChildren(
        ...runs.map((run, i) =>
          h(
            "div",
            { class: "chip" },
            swatch(KINDS[i]),
            `#${run.id}${run.label ? ` ${run.label}` : ""}`,
            h("button", { class: "chip__remove", type: "button", "aria-label": `Remove run ${run.id} from the chart`, onclick: () => history.toggle(run.id) }, icon("close", 10)),
          ),
        ),
      );
    }

    // runs saved before luminance was stored can only be shown normalized
    const hasLuminance = runs.length > 0 && runs.every((run) => run.luminance);
    const shown = Y_VIEWS[yView === "luminance" && hasLuminance ? "luminance" : "normalized"];
    luminanceTab.disabled = !hasLuminance;
    luminanceTab.title = hasLuminance ? "" : "Older runs have no luminance saved";
    luminanceTab.setAttribute("aria-selected", String(shown === Y_VIEWS.luminance));
    normalizedTab.setAttribute("aria-selected", String(shown === Y_VIEWS.normalized));

    chart.render({
      traces: [...runs].reverse().map((run, i, all) => ({ kind: KINDS[all.length - 1 - i], freqs: run.freqs, values: shown.values(run), label: `#${run.id}` })),
      xRange: primary ? [primary.freqs[0], primary.freqs.at(-1)] : [2.7, 3.0],
      markers: primary ? dipMarkers(primary, shown.values(primary)) : [],
      note: primary ? null : "Select a run in the list",
      yTitle: shown.title,
      yFree: shown.free,
    });

    tiles.update(resultTiles(primary, others[0] ?? null));

    settings.update(primary ?? null);
    exportButton.update({ disabled: !primary, label: "Export CSV" });
    errorText.hidden = !H.error;
    errorText.textContent = H.error ?? "";
  }

  return { el, render };
}
