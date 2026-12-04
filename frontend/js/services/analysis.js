// Contrast below this (in %) is reported as "no resonance found".
// The threshold and the method below are placeholders until the research team agrees on them.
export const NO_DIP_CONTRAST = 1;

export function buildFrequencies(startGHz, endGHz, stepMHz) {
  const step = stepMHz / 1000;
  const count = Math.floor((endGHz - startGHz) / step + 1e-9) + 1;
  return Array.from({ length: Math.max(count, 0) }, (_, i) => startGHz + i * step);
}

// A saved run carries the frequency of every point (frequenciesGHz). Older runs do not, then it is derived from their settings.
export const withFrequencies = (run) => ({
  ...run,
  freqs: run.frequenciesGHz ?? buildFrequencies(run.params.start, run.params.end, run.params.stepMHz),
});

export function sweepEstimate(params) {
  const points = Math.max(buildFrequencies(params.start, params.end, params.stepMHz).length, 0);
  const seconds = points * (params.dwellMs / 1000) * params.accumulations;
  return { points, seconds };
}

function movingAverage(values, window = 9) {
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    const from = Math.max(0, i - half);
    const to = Math.min(values.length, i + half + 1);
    let sum = 0;
    for (let j = from; j < to; j++) sum += values[j];
    return sum / (to - from);
  });
}

// The signal level away from the dip (80th percentile): luminance divided by it gives the normalized signal (1.0 = baseline).
export const baseline = (values) => percentile(values, 0.8);

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

// Finds the dip in a normalized spectrum. Returns null when there is not enough data.
// resonanceGHz is null when the dip is too shallow to count as a resonance.
export function analyse(freqs, signal) {
  if (signal.length < 10) return null;
  const smooth = movingAverage(signal);
  let minIndex = 0;
  for (let i = 1; i < smooth.length; i++) if (smooth[i] < smooth[minIndex]) minIndex = i;
  const baseline = percentile(signal, 0.8);
  const contrastPercent = (100 * (baseline - smooth[minIndex])) / baseline;
  const found = contrastPercent >= NO_DIP_CONTRAST;
  return {
    resonanceGHz: found ? freqs[minIndex] : null,
    contrastPercent,
    minValue: smooth[minIndex],
  };
}

export const shiftMHz = (aGHz, bGHz) => (aGHz - bGHz) * 1000;

// count values spread evenly over the list, for small previews
export function downsample(values, count) {
  if (values.length <= count) return [...values];
  return Array.from({ length: count }, (_, i) => values[Math.round((i / (count - 1)) * (values.length - 1))]);
}
