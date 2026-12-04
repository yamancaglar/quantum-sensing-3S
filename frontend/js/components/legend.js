import { h, svg } from "../utils/dom.js";

// kind: "primary" | "ghost" | "compare" | "compare2" (same names as the chart traces)
export function swatch(kind) {
  return svg(
    "svg",
    { width: 22, height: 8, "aria-hidden": "true" },
    svg("line", { x1: 0, y1: 4, x2: 22, y2: 4, class: `trace trace--${kind}` }),
  );
}

export function legendItem(kind, text) {
  return h("span", { class: "legend__item" }, swatch(kind), text);
}
