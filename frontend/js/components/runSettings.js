import { h, setText } from "../utils/dom.js";
import { signed } from "../utils/format.js";
import { icon } from "./icons.js";

function readOnlyField(label) {
  const value = h("span", { class: "field__input mono" });
  const unit = h("span", { class: "field__unit mono" });
  return {
    el: h("div", { class: "field" }, h("div", { class: "field__label" }, label), h("div", { class: "field__box field__box--locked", style: "padding-top:0" }, value, unit)),
    set(text, unitText) {
      setText(value, text);
      setText(unit, unitText);
    },
  };
}

// The settings a saved run was measured with, read only.
// canReuse: false when new measurements cannot be started from the website, then the button is left out
export function createRunSettings({ onReuse, canReuse = true }) {
  const title = h("span", { class: "cap panel__title" });
  const button = h("button", { class: "btn btn--outline btn--small", type: "button", onclick: onReuse, hidden: !canReuse }, "Use for new measurement", icon("arrow", 12));
  const fields = {
    microwave: readOnlyField("Microwave"),
    range: readOnlyField("Range"),
    step: readOnlyField("Step"),
    dwell: readOnlyField("Dwell"),
    sweeps: readOnlyField("Sweeps"),
  };

  const el = h(
    "section",
    { class: "panel settings-strip" },
    h("div", { class: "panel__head", style: "margin-bottom:10px" }, title, button),
    h("div", { class: "settings-strip__grid" }, Object.values(fields).map((f) => f.el)),
  );

  return {
    el,
    update(run) {
      button.disabled = !run;
      setText(title, run ? `Run #${run.id} · settings used` : "Settings used");
      const p = run?.params;
      fields.microwave.set(p ? signed(p.mwPower) : "—", p ? "dBm" : "");
      fields.range.set(p ? `${p.start.toFixed(2)}–${p.end.toFixed(2)}` : "—", p ? "GHz" : "");
      fields.step.set(p ? String(p.stepMHz) : "—", p ? "MHz" : "");
      fields.dwell.set(p?.dwellMs == null ? "—" : String(p.dwellMs), p?.dwellMs == null ? "" : "ms");
      fields.sweeps.set(p ? String(p.accumulations) : "—", p ? "×" : "");
    },
  };
}
