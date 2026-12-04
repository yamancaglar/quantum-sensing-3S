import { DEFAULT_PARAMS } from "../services/params.js";
import { createStore } from "./store.js";

export const store = createStore({
  mode: "live", // "live" | "history"

  device: { connected: false, battery: null, kind: "server" },

  // Settings the operator is editing. Locked while a measurement runs.
  params: { ...DEFAULT_PARAMS },

  live: {
    status: "idle", // "idle" | "measuring"
    runId: null,
    startedAt: null,
    params: null, // settings of the run in progress
    freqs: [],
    sweep: 0,
    sweepsTotal: 0,
    current: [], // values of the sweep being measured
    average: null, // average of completed sweeps
    std: null,
    sweepsComplete: 0,
    progress: 0, // 0..1 over the whole run
    elapsedS: 0,
    etaS: 0,
    result: null, // finished run, shown until the next one starts
    stopped: false, // the last measurement was stopped and nothing was saved
    error: null,
  },

  history: {
    runs: [],
    query: "",
    sort: "newest", // "newest" | "oldest"
    sinceDays: null, // days back to show, null = all
    selectedIds: [], // first = main run, others are comparisons
    cache: {}, // id -> full run
    error: null,
  },
});
