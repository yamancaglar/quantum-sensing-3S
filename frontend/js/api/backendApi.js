// Talks to the backend's read-only API (backend/webserver/API.md, v1).
// One backend sweep is one run on the website. The API cannot start, stop, rename or delete yet,
// so `capabilities` tells the views to switch those controls off. Live shows each new sweep as it
// lands in the database, by asking the API every few seconds.
import { CONFIG } from "../config.js";
import { baseline, downsample } from "../services/analysis.js";

const MAX_LIMIT = 1000; // the most the API returns per request

async function get(path) {
  let response;
  try {
    response = await fetch(CONFIG.server.apiBase + path);
  } catch {
    throw new Error("The server cannot be reached.");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `Server error ${response.status}`);
  return body;
}

// ---- translating the API's records into the website's runs

const runIdOf = (sweepId) => String(sweepId);

function toParams(sweep) {
  return {
    mwPower: sweep.power_dbm,
    start: sweep.freq_start_hz / 1e9,
    end: sweep.freq_stop_hz / 1e9,
    stepMHz: sweep.freq_step_hz / 1e6,
    dwellMs: null, // not stored by the backend
    accumulations: 1,
  };
}

// the backend's fit of one sweep: two dips, the field between them, contrast and linewidth
function toFit(m) {
  if (!m) return null;
  return {
    ok: m.fit_ok === 1,
    fieldMT: m.b_mt,
    fMinusGHz: m.f_minus_hz == null ? null : m.f_minus_hz / 1e9,
    fPlusGHz: m.f_plus_hz == null ? null : m.f_plus_hz / 1e9,
    contrastPercent: m.contrast == null ? null : m.contrast * 100,
    linewidthMHz: m.linewidth_hz == null ? null : m.linewidth_hz / 1e6,
  };
}

function toSummary(sweep, fit) {
  return {
    id: runIdOf(sweep.id),
    label: "",
    startedAt: sweep.started_at,
    contrastPercent: fit?.contrastPercent ?? null,
    fieldMT: fit?.ok ? fit.fieldMT : null,
    spark: null, // the list does not load every sweep's points; the row shows the field instead
  };
}

function toRun(sweep, points, fit) {
  const luminance = points.map((p) => p.voltage);
  const base = luminance.length ? baseline(luminance) : 1;
  const signal = luminance.map((v) => v / base);
  return {
    id: runIdOf(sweep.id),
    label: "",
    startedAt: sweep.started_at,
    durationS: null,
    status: "complete",
    sweepsComplete: 1,
    params: toParams(sweep),
    frequenciesGHz: points.map((p) => p.freq_hz / 1e9),
    luminance,
    luminanceStd: null,
    signal,
    std: null,
    spark: downsample(signal, 64),
    fit,
  };
}

// ---- what the website has fetched so far; later calls only ask for what is new

const sweeps = new Map(); // sweep id -> sweep record
const fits = new Map(); // sweep id -> fit
const runs = new Map(); // run id -> full run, kept once loaded
let lastSweepTime = null;
let lastFitTime = null;

async function fetchNewSweeps() {
  for (let offset = 0; ; offset += MAX_LIMIT) {
    const since = lastSweepTime ? `&since=${encodeURIComponent(lastSweepTime)}` : "";
    const { sweeps: page } = await get(`/sweeps?limit=${MAX_LIMIT}&offset=${offset}${since}`);
    page.forEach((s) => sweeps.set(s.id, s));
    if (page.length < MAX_LIMIT) break;
  }
  for (const s of sweeps.values()) if (!lastSweepTime || s.started_at > lastSweepTime) lastSweepTime = s.started_at;
}

// /measurements has no offset: page forward from the newest timestamp seen (it is inclusive, so repeats are skipped)
async function fetchNewFits() {
  for (;;) {
    const from = lastFitTime ? `&from=${encodeURIComponent(lastFitTime)}` : "";
    const { measurements } = await get(`/measurements?limit=${MAX_LIMIT}${from}`);
    let added = 0;
    for (const m of measurements) {
      if (!fits.has(m.sweep_id)) added++;
      fits.set(m.sweep_id, toFit(m));
      if (!lastFitTime || m.timestamp > lastFitTime) lastFitTime = m.timestamp;
    }
    if (measurements.length < MAX_LIMIT || !added) break;
  }
}

async function loadRun(id) {
  if (runs.has(id)) return runs.get(id);
  const { sweep, points } = await get(`/sweeps/${encodeURIComponent(id)}`);
  sweeps.set(sweep.id, sweep);
  const run = toRun(sweep, points, fits.get(sweep.id) ?? null);
  runs.set(id, run);
  return run;
}

// ---- Live: watch for new sweeps

let timers = [];
let shownSweepId = null;

async function checkHealth(onEvent) {
  let connected = false;
  try {
    connected = (await get("/health")).status === "ok";
  } catch {
    connected = false;
  }
  onEvent({ type: "device", connected, battery: null, kind: "server" });
  return connected;
}

// The newest sweep is shown in Live as a finished one-sweep run.
async function showNewestSweep(onEvent) {
  await Promise.all([fetchNewSweeps(), fetchNewFits()]);
  let newest = null;
  for (const s of sweeps.values()) if (!newest || s.started_at > newest.started_at) newest = s;
  if (!newest || newest.id === shownSweepId) return;
  shownSweepId = newest.id;
  const run = await loadRun(runIdOf(newest.id));
  const id = run.id;
  onEvent({ type: "started", runId: id, startedAt: run.startedAt, params: run.params, sweepsTotal: 1, pointsTotal: run.luminance.length, estimatedS: 0 });
  onEvent({ type: "points", runId: id, sweep: 1, startIndex: 0, values: run.luminance });
  onEvent({ type: "sweepComplete", runId: id, sweep: 1, average: run.luminance, std: null });
  onEvent({ type: "finished", runId: id, status: "complete", saved: true, savedRunId: id });
}

export const backendApi = {
  // what the backend can do; views switch off the controls it cannot
  capabilities: { control: false, edit: false },

  connect(onEvent) {
    const tick = async () => {
      if (!(await checkHealth(onEvent))) return;
      try {
        await showNewestSweep(onEvent);
      } catch (error) {
        onEvent({ type: "error", message: error.message });
      }
    };
    tick();
    timers = [setInterval(tick, CONFIG.server.pollMs)];
    return () => timers.forEach(clearInterval);
  },

  async startMeasurement() {
    throw new Error("The server cannot start measurements yet.");
  },

  async stopMeasurement() {
    throw new Error("The server cannot stop measurements yet.");
  },

  async listRuns({ query = "", sinceDays = null } = {}) {
    await Promise.all([fetchNewSweeps(), fetchNewFits()]);
    const q = query.trim().toLowerCase().replace(/^#/, "");
    const since = sinceDays ? new Date(Date.now() - sinceDays * 864e5).toISOString() : "";
    return [...sweeps.values()]
      .filter((s) => !since || s.started_at >= since)
      .filter((s) => !q || runIdOf(s.id).includes(q))
      .map((s) => toSummary(s, fits.get(s.id)))
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  },

  getRun: loadRun,

  async deleteRun() {
    throw new Error("The server cannot delete runs yet.");
  },

  async updateRunLabel() {
    throw new Error("The server cannot rename runs yet.");
  },
};
