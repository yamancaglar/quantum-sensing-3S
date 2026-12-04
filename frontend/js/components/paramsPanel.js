import { CONFIG } from "../config.js";
import { sweepEstimate } from "../services/analysis.js";
import { round6 } from "../services/params.js";
import { h, setText } from "../utils/dom.js";
import { formatDuration, signed, thousands } from "../utils/format.js";
import { icon } from "./icons.js";

// allowEmpty: clearing the box commits null instead of putting the old value back
function numberField({ id, label, unit, onCommit, allowEmpty = false, placeholder }) {
  const input = h("input", { class: "field__input mono", id, type: "number", step: "any", inputmode: "decimal", placeholder });
  const unitEl = h("span", { class: "field__unit mono" }, unit);
  const labelEl = h("label", { class: "field__label", for: id }, label);
  const box = h("div", { class: "field__box" }, input, unitEl);
  const error = h("div", { class: "field__error", hidden: true });
  let shown = "";

  input.addEventListener("change", () => {
    const value = parseFloat(input.value);
    if (Number.isFinite(value)) onCommit(value);
    else if (allowEmpty && input.value.trim() === "") onCommit(null);
    else input.value = shown;
  });

  return {
    el: h("div", { class: "field" }, labelEl, box, error),
    set({ value, locked, invalid, label: nextLabel, unit: nextUnit }) {
      shown = value;
      if (document.activeElement !== input) input.value = value;
      input.disabled = locked;
      box.classList.toggle("field__box--locked", locked);
      box.classList.toggle("field__box--invalid", Boolean(invalid));
      if (nextLabel) setText(labelEl, nextLabel);
      if (nextUnit) setText(unitEl, nextUnit);
      error.hidden = !invalid;
      setText(error, invalid ?? "");
    },
  };
}

// Live-mode settings rail. update() redraws values without recreating inputs, so typing is not interrupted.
export function createParamsPanel({ onChange, onRun, onStop }) {
  let last = null;
  let runState;

  const lockText = h("span", {});
  const lockChip = h("span", { class: "cap", hidden: true, style: "display:flex;align-items:center;gap:6px" }, icon("lock", 12), lockText);

  const powerButtons = CONFIG.limits.mwPowerLevelsDbm.map((level) =>
    h("button", { class: "segmented__item", type: "button", role: "radio", "aria-checked": "false", onclick: () => onChange({ mwPower: level }) }, signed(level)),
  );
  const powerError = h("div", { class: "field__error", hidden: true });
  const microwave = h(
    "div",
    { class: "field" },
    h("div", { class: "field__label", id: "mw-power-label" }, "Microwave power"),
    h("div", { class: "segmented", role: "radiogroup", "aria-labelledby": "mw-power-label" }, powerButtons),
    powerError,
  );

  const rangeButton = (mode, text) => h("button", { class: "segmented__item", type: "button", role: "tab", onclick: () => onChange({ rangeMode: mode }) }, text);
  const startEndTab = rangeButton("startEnd", "Start / End");
  const centerSpanTab = rangeButton("centerSpan", "Center / Span");
  const fieldA = numberField({
    id: "range-a",
    label: "Start",
    unit: "GHz",
    onCommit: (v) => {
      if (last.rangeMode === "startEnd") return onChange({ start: round6(v) });
      const half = (last.end - last.start) / 2;
      onChange({ start: round6(v - half), end: round6(v + half) });
    },
  });
  const fieldB = numberField({
    id: "range-b",
    label: "End",
    unit: "GHz",
    onCommit: (v) => {
      if (last.rangeMode === "startEnd") return onChange({ end: round6(v) });
      const center = (last.start + last.end) / 2;
      onChange({ start: round6(center - v / 2), end: round6(center + v / 2) });
    },
  });

  const step = numberField({ id: "step", label: "Step", unit: "MHz", onCommit: (v) => onChange({ stepMHz: v }) });
  const dwell = numberField({ id: "dwell", label: "Dwell", unit: "ms", onCommit: (v) => onChange({ dwellMs: v }) });
  const accumulations = numberField({
    id: "accumulations",
    label: "Number of sweeps (averaged)",
    unit: "×",
    allowEmpty: true,
    placeholder: "e.g. 3",
    onCommit: (v) => onChange({ accumulations: v == null ? null : Math.round(v) }),
  });
  const estimate = h("span", { class: "estimate__value" });

  const runButton = h("button", { class: "btn btn--primary", type: "button" });
  runButton.addEventListener("click", () => (last.measuring ? onStop() : onRun()));
  const runError = h("div", { class: "field__error", role: "alert", hidden: true });

  const el = h(
    "aside",
    { class: "rail", "aria-label": "Measurement parameters" },
    h(
      "section",
      { class: "panel" },
      h("div", { class: "panel__head" }, h("span", { class: "cap panel__title" }, "Parameters"), lockChip),
      h(
        "div",
        { class: "panel__stack" },
        h("div", {}, microwave, h("div", { class: "field__hint" }, "in dBm · the ADF4351's output level, before the amplifier")),
      ),
    ),
    h(
      "section",
      { class: "panel" },
      h("div", { class: "panel__head" }, h("span", { class: "cap panel__title" }, "Frequency range")),
      h("div", { class: "segmented", role: "tablist", "aria-label": "Range type", style: "margin-bottom:12px" }, startEndTab, centerSpanTab),
      h("div", { class: "panel__pair" }, fieldA.el, fieldB.el),
    ),
    h(
      "section",
      { class: "panel" },
      h("div", { class: "panel__head" }, h("span", { class: "cap panel__title" }, "Sweep")),
      h("div", { class: "panel__pair" }, step.el, dwell.el),
      h("div", { style: "margin-top:12px" }, accumulations.el),
      h("div", { class: "estimate" }, h("span", { class: "cap" }, "Estimate"), estimate),
    ),
    h("div", { class: "panel__stack", style: "margin-top:2px" }, runButton, runError),
  );

  return {
    el,
    // update({ params, locked, lockLabel, measuring, errors, canRun })
    update(state) {
      const { params, locked, measuring, errors } = state;
      last = { ...params, measuring };

      lockChip.hidden = !locked;
      setText(lockText, state.lockLabel ?? "Locked while measuring");
      CONFIG.limits.mwPowerLevelsDbm.forEach((level, i) => {
        // aria-selected drives the segmented control's highlight, aria-checked is for screen readers
        powerButtons[i].setAttribute("aria-selected", String(params.mwPower === level));
        powerButtons[i].setAttribute("aria-checked", String(params.mwPower === level));
        powerButtons[i].disabled = locked;
      });
      powerError.hidden = !errors.mwPower;
      setText(powerError, errors.mwPower ?? "");

      startEndTab.setAttribute("aria-selected", String(params.rangeMode === "startEnd"));
      centerSpanTab.setAttribute("aria-selected", String(params.rangeMode === "centerSpan"));
      startEndTab.disabled = locked;
      centerSpanTab.disabled = locked;
      if (params.rangeMode === "startEnd") {
        fieldA.set({ value: params.start.toFixed(3), locked, invalid: errors.range, label: "Start", unit: "GHz" });
        fieldB.set({ value: params.end.toFixed(3), locked, invalid: null, label: "End", unit: "GHz" });
      } else {
        fieldA.set({ value: ((params.start + params.end) / 2).toFixed(3), locked, invalid: errors.range, label: "Center", unit: "GHz" });
        fieldB.set({ value: (params.end - params.start).toFixed(3), locked, invalid: null, label: "Span", unit: "GHz" });
      }

      step.set({ value: String(params.stepMHz), locked, invalid: errors.stepMHz });
      dwell.set({ value: String(params.dwellMs), locked, invalid: errors.dwellMs });
      // an empty box is not an error yet, the Run button says what is missing
      const noSweeps = params.accumulations == null;
      accumulations.set({ value: noSweeps ? "" : String(params.accumulations), locked, invalid: noSweeps ? null : errors.accumulations });

      const { points, seconds } = sweepEstimate({ ...params, accumulations: params.accumulations ?? 1 });
      const time = noSweeps ? `≈ ${formatDuration(seconds)} per sweep` : `≈ ${formatDuration(seconds)}`;
      setText(estimate, points > 0 ? `${thousands(points)} points · ${time}` : "—");

      if (runState !== measuring) {
        runState = measuring;
        runButton.className = `btn ${measuring ? "btn--dark" : "btn--primary"}`;
        runButton.replaceChildren(icon(measuring ? "stop" : "play", 12), measuring ? "Stop measurement" : "Run measurement");
      }
      runButton.disabled = !measuring && !state.canRun;
      runError.hidden = !state.message;
      setText(runError, state.message ?? "");
    },
  };
}
