// What Live and History show about a run: the result tiles and the dip markers on the chart.
// With the backend's fit (two dips and the field between them) that is used; otherwise the website's own
// single-dip analysis.
import { analyse, shiftMHz } from "../services/analysis.js";
import { fixed } from "../utils/format.js";

const signed = (value, digits) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(digits)}`;

function nearestIndex(freqs, f) {
  let best = 0;
  for (let i = 1; i < freqs.length; i++) if (Math.abs(freqs[i] - f) < Math.abs(freqs[best] - f)) best = i;
  return best;
}

// Three tiles. `compare` is a second selected run, or null.
export function resultTiles(run, compare = null) {
  const fit = run?.fit;
  if (fit && !fit.ok) {
    return [
      { label: "Magnetic field", value: "fit failed", unit: "" },
      { label: "Contrast", value: null, unit: "%" },
      { label: "Dip gap", value: null, unit: "MHz" },
    ];
  }
  if (fit) {
    const other = compare?.fit?.ok ? compare.fit : null;
    return [
      { label: "Magnetic field", value: fixed(fit.fieldMT, 3), unit: "mT" },
      { label: "Contrast", value: fixed(fit.contrastPercent, 1), unit: "%" },
      other
        ? { label: `Field vs #${compare.id}`, value: signed(fit.fieldMT - other.fieldMT, 3), unit: "mT" }
        : { label: "Dip gap", value: fixed((fit.fPlusGHz - fit.fMinusGHz) * 1000, 1), unit: "MHz" },
    ];
  }
  const own = run ? analyse(run.freqs, run.signal) : null;
  const ownCompare = compare ? analyse(compare.freqs, compare.signal) : null;
  const noDip = own && own.resonanceGHz == null;
  const shift = own?.resonanceGHz != null && ownCompare?.resonanceGHz != null ? shiftMHz(own.resonanceGHz, ownCompare.resonanceGHz) : null;
  return [
    { label: "Resonance", value: noDip ? "none found" : own ? fixed(own.resonanceGHz, 3) : null, unit: noDip ? "" : "GHz" },
    { label: "Contrast", value: own ? fixed(own.contrastPercent, 1) : null, unit: "%" },
    { label: compare ? `Shift vs #${compare.id}` : "Shift", value: shift == null ? null : signed(shift, 1), unit: "MHz" },
  ];
}

// Markers for the chart, placed on the curve the chart shows (`values`, luminance or normalized).
export function dipMarkers(run, values) {
  if (!run || !values?.length) return [];
  const mark = (f) => ({ freq: f, value: values[nearestIndex(run.freqs, f)], label: `${fixed(f, 3)} GHz` });
  const fit = run.fit;
  if (fit?.ok && fit.fMinusGHz != null && fit.fPlusGHz != null) return [mark(fit.fMinusGHz), mark(fit.fPlusGHz)];
  if (fit) return [];
  const own = analyse(run.freqs, run.signal);
  return own?.resonanceGHz != null ? [mark(own.resonanceGHz)] : [];
}
