import { CONFIG } from "../config.js";
import { h, svg } from "../utils/dom.js";
import { fixed, formatWhen } from "../utils/format.js";
import { icon } from "./icons.js";

const SPARK = { width: 64, height: 24, min: 0.935, max: 1.005 };

function sparkline(values) {
  const { width, height, min, max } = SPARK;
  const d = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = Math.min(height, Math.max(0, ((max - v) / (max - min)) * height));
      return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join("");
  return svg("svg", { class: "run-row__spark", width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" }, svg("path", { d }));
}

function selectChip(label, options, onChange) {
  const select = h("select", { "aria-label": label }, options.map(([value, text]) => h("option", { value }, text)));
  select.addEventListener("change", () => onChange(select.value));
  return { select, el: h("span", { class: "select-chip" }, select, icon("chevron", 11)) };
}

// onDelete: null when runs cannot be deleted, then the bin icons are left out
// canLabel: false when runs cannot be named, then "no label" is not shown either
export function createRunList({ onToggle, onDelete, onQuery, onSinceDays, onSort, canLabel = true }) {
  let typing;
  const search = h("input", { type: "search", placeholder: "Search label or run number", "aria-label": "Search runs" });
  search.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(() => onQuery(search.value), 200);
  });

  const since = selectChip("Time range", [["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["all", "All time"]], (v) => onSinceDays(v === "all" ? null : Number(v)));
  const sort = selectChip("Sort order", [["newest", "Newest first"], ["oldest", "Oldest first"]], onSort);

  const selectedCount = h("span", { class: "cap" });
  const rows = h("div", { class: "run-list__rows", role: "list" });
  const foot = h("div", { class: "run-list__foot cap" });
  let renderedKey = "";

  const el = h(
    "aside",
    { class: "rail", "aria-label": "Saved runs", style: "overflow:hidden" },
    h(
      "section",
      { class: "panel run-list" },
      h(
        "div",
        { class: "run-list__head" },
        h("div", { class: "panel__head", style: "margin-bottom:10px" }, h("span", { class: "cap panel__title" }, "Runs"), selectedCount),
        h("div", { class: "search" }, icon("search"), search),
        h("div", { class: "run-list__filters" }, since.el, sort.el),
      ),
      rows,
      foot,
    ),
  );

  function row(run, position) {
    const cls = position === 0 ? "run-item--primary" : position > 0 ? "run-item--compare" : "";
    const name = run.label ? `#${run.id} ${run.label}` : `#${run.id}`;
    return h(
      "div",
      { class: `run-item ${cls}`, role: "listitem" },
      h(
        "button",
        { class: "run-row", type: "button", "aria-pressed": String(position >= 0), onclick: () => onToggle(run.id) },
        h("span", { class: "run-row__check" }, position >= 0 ? icon("check", 11) : null),
        h(
          "span",
          { class: "run-row__text" },
          h("span", { class: "run-row__title" }, h("span", { class: "run-row__id" }, `#${run.id}`), run.label || canLabel ? h("span", { class: `run-row__label${run.label ? "" : " run-row__label--none"}` }, run.label || "no label") : null),
          h("div", { class: "run-row__when cap" }, formatWhen(run.startedAt)),
        ),
        // a small preview of the curve, or the measured field when the list has no curve
        run.spark ? sparkline(run.spark) : h("span", { class: "run-row__value mono" }, run.fieldMT == null ? "" : `${fixed(run.fieldMT, 3)} mT`),
      ),
      onDelete ? h("button", { class: "run-row__delete", type: "button", "aria-label": `Delete run ${name}`, title: "Delete this run", onclick: () => onDelete(run) }, icon("trash", 14)) : null,
    );
  }

  return {
    el,
    // update({ runs, selectedIds, sort, sinceDays, query })
    update(state) {
      selectedCount.textContent = `${state.selectedIds.length} selected · max ${CONFIG.history.maxSelected}`;
      since.select.value = state.sinceDays ? String(state.sinceDays) : "all";
      sort.select.value = state.sort;
      if (document.activeElement !== search) search.value = state.query;

      const key = [state.sort, state.selectedIds.join(","), state.runs.map((r) => `${r.id}:${r.label}`).join(",")].join("|");
      if (key === renderedKey) return;
      renderedKey = key;

      const sorted = [...state.runs].sort((a, b) => (state.sort === "newest" ? (a.startedAt < b.startedAt ? 1 : -1) : a.startedAt < b.startedAt ? -1 : 1));
      rows.replaceChildren(
        ...(sorted.length
          ? sorted.map((run) => row(run, state.selectedIds.indexOf(run.id)))
          : [h("div", { class: "run-list__empty" }, "No runs match. Change the time range or the search.")]),
      );
      foot.textContent = `${state.runs.length} runs`;
    },
  };
}
