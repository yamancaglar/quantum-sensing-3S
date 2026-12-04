// CSV layout: see docs/csv-format.md. One file per run, "#" lines are notes, then one row per frequency.
import { analyse } from "./analysis.js";
import { fileStamp, fixed, isoWithOffset } from "../utils/format.js";

export function buildCsv(run) {
  const p = run.params;
  const partial = run.status !== "complete";
  const result = analyse(run.freqs, run.signal);
  // a setting the server does not store is written as an empty value
  const note = (key, value) => `# ${key}: ${value ?? ""}`;

  const lines = [
    "# NV-CENTER SENSOR · MEASUREMENT EXPORT",
    note("file_version", 2),
    note("run_id", run.id),
    note("label", String(run.label ?? "").replace(/\s+/g, " ")),
    note("started", isoWithOffset(new Date(run.startedAt))),
    note("duration_s", run.durationS == null ? null : Math.round(run.durationS)),
    note("status", partial ? "partial" : "complete"),
    note("sweeps_complete", run.sweepsComplete),
    note("adf4351_level_dBm", p.mwPower),
    note("frequency_start_GHz", fixed(p.start, 3)),
    note("frequency_end_GHz", fixed(p.end, 3)),
    note("step_MHz", p.stepMHz),
    note("dwell_ms", p.dwellMs),
    note("accumulations", p.accumulations),
  ];
  if (run.fit) {
    // the backend's fit: two dips and the field between them
    const f = run.fit;
    lines.push(note("fit_ok", f.ok ? "yes" : "no"));
    if (f.ok) {
      lines.push(note("magnetic_field_mT", fixed(f.fieldMT, 4)));
      lines.push(note("f_minus_GHz", fixed(f.fMinusGHz, 6)));
      lines.push(note("f_plus_GHz", fixed(f.fPlusGHz, 6)));
      lines.push(note("contrast_percent", fixed(f.contrastPercent, 2)));
      lines.push(note("linewidth_MHz", fixed(f.linewidthMHz, 2)));
    }
  } else if (result) {
    lines.push(note("resonance_GHz", result.resonanceGHz == null ? "none" : fixed(result.resonanceGHz, 3)));
    lines.push(note("contrast_percent", fixed(result.contrastPercent, 1)));
  }

  // luminance is the photodiode reading as the black box sent it, empty when it is not known (a live export)
  const cell = (values, i, digits) => (values?.[i] == null ? "" : values[i].toFixed(digits));
  lines.push("frequency_GHz,luminance,luminance_std,signal_normalized,signal_std");
  for (let i = 0; i < run.signal.length; i++) {
    lines.push([run.freqs[i].toFixed(6), cell(run.luminance, i, 6), cell(run.luminanceStd, i, 6), run.signal[i].toFixed(6), cell(run.std, i, 6)].join(","));
  }
  return lines.join("\n") + "\n";
}

export function csvFileName(run) {
  const suffix = run.status === "complete" ? "" : "_partial";
  return `nv_run${run.id}_${fileStamp(new Date(run.startedAt))}${suffix}.csv`;
}

export function downloadCsv(run) {
  const blob = new Blob([buildCsv(run)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = csvFileName(run);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
