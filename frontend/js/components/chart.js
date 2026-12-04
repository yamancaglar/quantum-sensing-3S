import { CONFIG } from "../config.js";
import { h } from "../utils/dom.js";
import { icon } from "./icons.js";

const MARGIN = { left: 58, right: 18, top: 22, bottom: 46 };
const DEFAULT_Y = [0.92, 1.02];
const FIT_STEPS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2];
const TICK_STEPS = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];
const MIN_SPAN = 0.002; // smallest visible range on either axis
const MAX_ZOOM_OUT = 3; // times the full range
const BUTTON_ZOOM = 0.6;

let chartCount = 0;

const round = (v) => Math.round(v * 1e6) / 1e6;
const escapeText = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const decimals = (step) => Math.min(5, Math.max(2, Math.ceil(-Math.log10(step) - 1e-9)));

// Index of the frequency nearest to f in the first n entries of an ascending list.
function nearestIndex(freqs, n, f) {
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (freqs[mid] < f) lo = mid;
    else hi = mid;
  }
  return Math.abs(freqs[hi] - f) < Math.abs(freqs[lo] - f) ? hi : lo;
}

function niceStep(span, candidates, maxTicks) {
  return candidates.find((step) => span / step <= maxTicks) ?? candidates.at(-1);
}

// 1, 2 or 5 times a power of ten, the smallest that gives at most maxTicks steps over span (any size of number)
function niceAnyStep(span, maxTicks) {
  const raw = span / maxTicks;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * power).find((step) => step >= raw);
}

function ticks(min, max, step) {
  const out = [];
  for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + 1e-9; v += step) out.push(round(v));
  return out;
}

// Keep a zoomed range sensible: not tinier than MIN_SPAN, not wider than MAX_ZOOM_OUT x the full range,
// and its centre stays inside the full range so the data can never be moved out of sight.
function constrain([a, b], [baseA, baseB]) {
  const span = Math.min(Math.max(b - a, MIN_SPAN), (baseB - baseA) * MAX_ZOOM_OUT);
  const centre = Math.min(Math.max((a + b) / 2, baseA), baseB);
  return [centre - span / 2, centre + span / 2];
}

// props: { traces: [{ kind, freqs, values, label? }], xRange: [GHz, GHz], cursor?: { freq, value },
//          markers?: [{ freq, value, label }], note?: string,
//          yTitle?: string, yFree?: boolean }
// yFree: the values are not normalized (e.g. raw luminance), so the vertical scale is fitted to whatever size they have.
// yMode "grow": the automatic vertical scale only ever expands, so a live trace does not jump around.
// yMode "fit": the automatic vertical scale follows the data.
// The user can zoom (wheel, pinch, buttons) and move (drag) both axes. resetView() goes back to automatic.
// Hovering with a mouse shows dotted lines to the nearest measured point, its frequency on the x-axis and its value
// on the y-axis; with more than one trace a small box lists each trace's value at that frequency.
export function createChart({ label, yMode }) {
  const clipId = `plot-clip-${++chartCount}`;
  const plotHost = h("div", { class: "chart__plot", role: "img", "aria-label": label });

  const zoomLabel = h("span", { class: "chart__zoom mono", hidden: true });
  const zoomIn = h("button", { class: "chart__btn", type: "button", "aria-label": "Zoom in", title: "Zoom in", onclick: () => zoomAround(0.5, 0.5, BUTTON_ZOOM, BUTTON_ZOOM) }, icon("plus", 14));
  const zoomOut = h("button", { class: "chart__btn", type: "button", "aria-label": "Zoom out", title: "Zoom out", onclick: () => zoomAround(0.5, 0.5, 1 / BUTTON_ZOOM, 1 / BUTTON_ZOOM) }, icon("minus", 14));
  const fit = h("button", { class: "chart__btn", type: "button", "aria-label": "Show everything", title: "Show everything (double-click the chart)", onclick: () => resetView() }, icon("fit", 14));
  const tools = h("div", { class: "chart__tools", title: "Scroll to zoom, drag to move. Shift + scroll zooms frequency only, Alt + scroll zooms signal only." }, zoomLabel, zoomOut, zoomIn, fit);
  const el = h("div", { class: "chart" }, plotHost, tools);

  let props = { traces: [], xRange: [2.7, 3.0] };
  let size = { width: 0, height: 0 };
  let grown = [...DEFAULT_Y];
  let grownFree = null; // the same for unnormalized values, whose size is unknown until data arrives
  let view = null; // { x: [a, b], y: [a, b] } while zoomed or moved
  let base = { x: [2.7, 3.0], y: DEFAULT_Y }; // the automatic view, updated by draw()
  let current = base; // what is on screen right now
  let hover = null; // { x, y } of the mouse over the plot, null while away or dragging
  let hoverFrame = 0;

  const plotBox = () => ({
    left: MARGIN.left,
    top: MARGIN.top,
    width: size.width - MARGIN.left - MARGIN.right,
    height: size.height - MARGIN.top - MARGIN.bottom,
  });

  new ResizeObserver((entries) => {
    const rect = entries[0].contentRect;
    size = { width: Math.floor(rect.width), height: Math.floor(rect.height) };
    draw();
  }).observe(el);

  function autoYDomain(traces) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const trace of traces) {
      for (const v of trace.values) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (props.yFree) {
      if (lo === Infinity) return [0, 1];
      const span = Math.max(hi - lo, Math.abs(hi) * 0.01, 1e-9);
      const step = niceAnyStep(span * 1.3, 6);
      const fitted = [Math.floor((lo - span * 0.05) / step) * step, Math.ceil((hi + span * 0.05) / step) * step];
      if (yMode !== "grow") return fitted;
      grownFree = grownFree ? [Math.min(grownFree[0], fitted[0]), Math.max(grownFree[1], fitted[1])] : fitted;
      return grownFree;
    }
    if (lo === Infinity) return yMode === "grow" ? grown : DEFAULT_Y;
    const step = niceStep(Math.max(hi - lo, 0.02) * 1.4, FIT_STEPS, 6);
    const min = round(Math.floor((lo - 0.002) / step) * step);
    const max = round(Math.ceil((hi + 0.002) / step) * step);
    if (yMode === "grow") {
      grown = [Math.min(grown[0], min), Math.max(grown[1], max)];
      return grown;
    }
    return [Math.min(min, DEFAULT_Y[0]), Math.max(max, DEFAULT_Y[1])];
  }

  function draw() {
    const { width, height } = size;
    if (width < 160 || height < 160) return;
    const { left, top, width: plotW, height: plotH } = plotBox();

    base = { x: props.xRange, y: autoYDomain(props.traces) };
    current = view ?? base;
    const [x0, x1] = current.x;
    const [y0, y1] = current.y;
    const X = (f) => left + ((f - x0) / (x1 - x0)) * plotW;
    const Y = (v) => top + ((y1 - v) / (y1 - y0)) * plotH;

    const out = [`<defs><clipPath id="${clipId}"><rect x="${left}" y="${top}" width="${plotW}" height="${plotH}"/></clipPath></defs>`];

    const yStep = props.yFree ? niceAnyStep(y1 - y0, 6) : niceStep(y1 - y0, TICK_STEPS, 6);
    const yDigits = props.yFree ? Math.max(0, Math.ceil(-Math.log10(yStep) - 1e-9)) : decimals(yStep);
    for (const v of ticks(y0, y1, yStep)) {
      out.push(`<line class="chart__grid" x1="${left}" y1="${Y(v).toFixed(1)}" x2="${left + plotW}" y2="${Y(v).toFixed(1)}"/>`);
      out.push(`<text class="chart__tick" x="${left - 10}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${v.toFixed(yDigits)}</text>`);
    }
    const xStep = niceStep(x1 - x0, TICK_STEPS, 8);
    for (const f of ticks(x0, x1, xStep)) {
      out.push(`<line class="chart__axis" x1="${X(f).toFixed(1)}" y1="${top + plotH}" x2="${X(f).toFixed(1)}" y2="${top + plotH + 5}"/>`);
      out.push(`<text class="chart__tick" x="${X(f).toFixed(1)}" y="${top + plotH + 20}" text-anchor="middle">${f.toFixed(decimals(xStep))}</text>`);
    }
    out.push(`<line class="chart__axis" x1="${left}" y1="${top}" x2="${left}" y2="${top + plotH}"/>`);
    out.push(`<line class="chart__axis" x1="${left}" y1="${top + plotH}" x2="${left + plotW}" y2="${top + plotH}"/>`);
    out.push(`<text class="chart__title" x="${left + plotW / 2}" y="${height - 6}" text-anchor="middle">MICROWAVE FREQUENCY (GHz)</text>`);
    out.push(`<text class="chart__title" x="14" y="${top + plotH / 2}" text-anchor="middle" transform="rotate(-90 14 ${top + plotH / 2})">${escapeText(props.yTitle ?? "NORMALIZED SIGNAL")}</text>`);

    // everything that lives inside the plot is clipped to it, so zoomed data never spills into the axes
    out.push(`<g clip-path="url(#${clipId})">`);
    const zero = CONFIG.chart.zeroFieldGHz;
    if (zero > x0 && zero < x1) {
      out.push(`<line class="chart__guide" x1="${X(zero).toFixed(1)}" y1="${top}" x2="${X(zero).toFixed(1)}" y2="${top + plotH}"/>`);
    }
    for (const trace of props.traces) {
      const n = Math.min(trace.values.length, trace.freqs.length);
      if (!n) continue;
      let d = "";
      for (let i = 0; i < n; i++) d += `${i ? "L" : "M"}${X(trace.freqs[i]).toFixed(1)},${Y(trace.values[i]).toFixed(1)}`;
      out.push(`<path class="trace trace--${trace.kind}" d="${d}"/>`);
    }
    if (props.cursor) {
      const cx = X(props.cursor.freq).toFixed(1);
      out.push(`<line class="chart__cursor-line" x1="${cx}" y1="${top}" x2="${cx}" y2="${top + plotH}"/>`);
      out.push(`<circle class="chart__cursor-dot" cx="${cx}" cy="${Y(props.cursor.value).toFixed(1)}" r="4.5"/>`);
    }
    for (const marker of props.markers ?? []) {
      const mx = X(marker.freq);
      const my = Y(marker.value);
      out.push(`<circle class="chart__marker-dot" cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="5"/>`);
      out.push(`<text class="chart__marker-label" x="${(mx + 12).toFixed(1)}" y="${(my + 4).toFixed(1)}">${escapeText(marker.label)}</text>`);
    }
    const readout = hover ? hoverReadout(X, Y, yDigits) : null;
    if (readout) out.push(readout.inside);
    out.push("</g>");
    if (readout) out.push(readout.outside);

    if (zero > x0 && zero < x1) {
      out.push(`<text class="chart__guide-label" x="${X(zero).toFixed(1)}" y="${top - 6}" text-anchor="middle">${zero.toFixed(2)} GHz</text>`);
    }
    if (props.note) {
      out.push(`<text class="chart__note" x="${left + plotW * 0.6}" y="${top + plotH * 0.82}" text-anchor="middle">${escapeText(props.note)}</text>`);
    }

    plotHost.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${out.join("")}</svg>`;
    updateTools();
  }

  // The dotted lines and labels for the point under the mouse. Snaps to the nearest measured point of the main trace.
  function hoverReadout(X, Y, yDigits) {
    const { left, top, width: plotW, height: plotH } = plotBox();
    const [x0, x1] = current.x;
    const f = x0 + ((hover.x - left) / plotW) * (x1 - x0);
    const points = [];
    for (const trace of props.traces) {
      const n = Math.min(trace.values.length, trace.freqs.length);
      if (!n) continue;
      const halfStep = n > 1 ? (trace.freqs[n - 1] - trace.freqs[0]) / (n - 1) / 2 : 0;
      if (f < trace.freqs[0] - halfStep || f > trace.freqs[n - 1] + halfStep) continue; // not measured there (yet)
      const i = nearestIndex(trace.freqs, n, f);
      points.push({ trace, freq: trace.freqs[i], value: trace.values[i] });
    }
    const ref = points.find((p) => p.trace.kind === "primary") ?? points[0];
    if (!ref) return null;

    const fx = X(ref.freq);
    const fy = Y(ref.value);
    const yText = ref.value.toFixed(props.yFree ? yDigits + 1 : 4);
    const xText = `${ref.freq.toFixed(4)} GHz`;
    const badgeW = (text) => text.length * 7 + 12;

    let inside = `<line class="chart__hover-line" x1="${fx.toFixed(1)}" y1="${top}" x2="${fx.toFixed(1)}" y2="${top + plotH}"/>`;
    inside += `<line class="chart__hover-line" x1="${left}" y1="${fy.toFixed(1)}" x2="${left + plotW}" y2="${fy.toFixed(1)}"/>`;
    for (const p of points) {
      inside += `<circle class="chart__hover-dot chart__hover-dot--${p.trace.kind}" cx="${X(p.freq).toFixed(1)}" cy="${Y(p.value).toFixed(1)}" r="4"/>`;
    }

    // frequency label on the x-axis, value label on the y-axis
    const xw = badgeW(xText);
    const xb = Math.min(Math.max(fx - xw / 2, left), left + plotW - xw);
    let outside = `<rect class="chart__badge" x="${xb.toFixed(1)}" y="${top + plotH + 4}" width="${xw}" height="18" rx="3"/>`;
    outside += `<text class="chart__badge-text" x="${(xb + xw / 2).toFixed(1)}" y="${top + plotH + 17}" text-anchor="middle">${xText}</text>`;
    const yw = Math.max(badgeW(yText), left - 6);
    if (fy >= top && fy <= top + plotH) {
      outside += `<rect class="chart__badge" x="${left - yw - 2}" y="${(fy - 9).toFixed(1)}" width="${yw}" height="18" rx="3"/>`;
      outside += `<text class="chart__badge-text" x="${left - 2 - yw / 2}" y="${(fy + 4).toFixed(1)}" text-anchor="middle">${yText}</text>`;
    }

    // with compared runs, every trace's value at this frequency
    if (points.length > 1) {
      const lines = points.map((p) => `${p.trace.label ?? p.trace.kind}  ${p.value.toFixed(props.yFree ? yDigits + 1 : 4)}`);
      const bw = Math.max(...lines.map((l) => l.length)) * 7 + 20;
      const bh = lines.length * 16 + 10;
      const bx = hover.x + 16 + bw > left + plotW ? hover.x - 16 - bw : hover.x + 16;
      const by = Math.min(Math.max(hover.y - bh - 12, top), top + plotH - bh);
      inside += `<rect class="chart__hover-box" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw}" height="${bh}" rx="3"/>`;
      lines.forEach((line, k) => {
        inside += `<text class="chart__hover-text" x="${(bx + 10).toFixed(1)}" y="${(by + 18 + k * 16).toFixed(1)}">${escapeText(line)}</text>`;
      });
    }
    return { inside, outside };
  }

  function redrawSoon() {
    if (!hoverFrame) hoverFrame = requestAnimationFrame(() => ((hoverFrame = 0), draw()));
  }

  function updateTools() {
    const zoom = view ? (base.x[1] - base.x[0]) / (view.x[1] - view.x[0]) : 1;
    zoomLabel.hidden = !view;
    zoomLabel.textContent = `×${zoom >= 10 ? Math.round(zoom) : zoom.toFixed(1)}`;
    fit.disabled = !view;
    zoomIn.disabled = (current.x[1] - current.x[0]) <= MIN_SPAN * 1.001 && (current.y[1] - current.y[0]) <= MIN_SPAN * 1.001;
    zoomOut.disabled = Boolean(view) && (current.x[1] - current.x[0]) >= (base.x[1] - base.x[0]) * MAX_ZOOM_OUT * 0.999;
  }

  function setView(x, y) {
    view = { x: constrain(x, base.x), y: constrain(y, base.y) };
    draw();
  }

  function resetView() {
    view = null;
    draw();
  }

  // Zoom keeping the data point under (fx, fy) in place. fx, fy are fractions of the plot (0 = left/top).
  // factor below 1 zooms in, above 1 zooms out.
  function zoomAround(fx, fy, factorX, factorY) {
    const [x0, x1] = current.x;
    const [y0, y1] = current.y;
    const ax = x0 + fx * (x1 - x0);
    const ay = y1 - fy * (y1 - y0);
    setView(
      [ax + (x0 - ax) * factorX, ax + (x1 - ax) * factorX],
      [ay + (y0 - ay) * factorY, ay + (y1 - ay) * factorY],
    );
  }

  // ---- mouse wheel ----
  const position = (event) => {
    const rect = el.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const insidePlot = (p) => {
    const box = plotBox();
    return p.x >= box.left && p.x <= box.left + box.width && p.y >= box.top && p.y <= box.top + box.height;
  };

  el.addEventListener(
    "wheel",
    (event) => {
      const p = position(event);
      if (!insidePlot(p)) return;
      event.preventDefault();
      const box = plotBox();
      const raw = (event.deltaY || event.deltaX) * (event.deltaMode === 1 ? 16 : 1);
      const factor = Math.exp(raw * (event.ctrlKey ? 0.01 : 0.0015)); // above 1 = zoom out
      zoomAround((p.x - box.left) / box.width, (p.y - box.top) / box.height, event.altKey ? 1 : factor, event.shiftKey ? 1 : factor);
    },
    { passive: false },
  );

  el.addEventListener("dblclick", (event) => {
    if (insidePlot(position(event)) && !event.target.closest(".chart__tools")) resetView();
  });

  // ---- drag to move, two fingers to pinch ----
  const pointers = new Map();
  let gesture = null;

  function beginGesture() {
    const points = [...pointers.values()];
    const start = { x: [...current.x], y: [...current.y] };
    if (points.length === 1) {
      gesture = { type: "pan", from: points[0], ...start };
    } else {
      const [a, b] = points;
      gesture = { type: "pinch", distance: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1), centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ...start };
    }
    el.classList.add("chart--dragging");
  }

  el.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".chart__tools")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const p = position(event);
    if (!insidePlot(p)) return;
    hover = null;
    el.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, p);
    beginGesture();
  });

  // hover readout: mouse only, and not while dragging
  el.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || gesture) return;
    const p = position(event);
    const next = insidePlot(p) && !event.target.closest(".chart__tools") ? p : null;
    if (!next && !hover) return;
    hover = next;
    redrawSoon();
  });
  el.addEventListener("pointerleave", () => {
    if (!hover) return;
    hover = null;
    redrawSoon();
  });

  el.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId) || !gesture) return;
    const p = position(event);
    pointers.set(event.pointerId, p);
    const box = plotBox();
    const spanX = gesture.x[1] - gesture.x[0];
    const spanY = gesture.y[1] - gesture.y[0];

    if (gesture.type === "pan" && pointers.size === 1) {
      const dx = ((p.x - gesture.from.x) / box.width) * spanX;
      const dy = ((p.y - gesture.from.y) / box.height) * spanY;
      setView([gesture.x[0] - dx, gesture.x[1] - dx], [gesture.y[0] + dy, gesture.y[1] + dy]);
    } else if (gesture.type === "pinch" && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const factor = gesture.distance / Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1);
      const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // data point under the fingers when the pinch began, kept under the fingers as they move
      const ax = gesture.x[0] + ((gesture.centre.x - box.left) / box.width) * spanX;
      const ay = gesture.y[1] - ((gesture.centre.y - box.top) / box.height) * spanY;
      const newSpanX = spanX * factor;
      const newSpanY = spanY * factor;
      const left = ax - ((centre.x - box.left) / box.width) * newSpanX;
      const topValue = ay + ((centre.y - box.top) / box.height) * newSpanY;
      setView([left, left + newSpanX], [topValue - newSpanY, topValue]);
    }
  });

  const endPointer = (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size) beginGesture();
    else {
      gesture = null;
      el.classList.remove("chart--dragging");
    }
  };
  el.addEventListener("pointerup", endPointer);
  el.addEventListener("pointercancel", endPointer);

  return {
    el,
    render(next) {
      props = next;
      draw();
    },
    // forget the automatic vertical scale (a new run starts)
    resetScale() {
      grown = [...DEFAULT_Y];
      grownFree = null;
    },
    // go back to showing everything
    resetView,
  };
}
