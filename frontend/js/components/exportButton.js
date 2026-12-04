import { h } from "../utils/dom.js";
import { icon } from "./icons.js";

export function createExportButton(onClick) {
  const text = h("span", {}, "Export CSV");
  const el = h("button", { class: "btn btn--outline btn--small", type: "button", onclick: onClick }, icon("download"), text);
  return {
    el,
    update({ disabled, label }) {
      el.disabled = disabled;
      if (text.textContent !== label) text.textContent = label;
    },
  };
}
