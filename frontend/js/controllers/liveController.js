import { buildFrequencies, withFrequencies } from "../services/analysis.js";
import { validate } from "../services/params.js";

export function createLiveController({ store, api, onRunSaved }) {
  const patchLive = (patch) => store.set((s) => ({ live: { ...s.live, ...patch } }));

  function onEvent(event) {
    const live = store.get().live;
    switch (event.type) {
      case "device":
        store.set({ device: { connected: event.connected, battery: event.battery, kind: event.kind ?? "box" } });
        break;

      case "started":
        patchLive({
          status: "measuring",
          runId: event.runId,
          startedAt: event.startedAt,
          params: event.params,
          freqs: buildFrequencies(event.params.start, event.params.end, event.params.stepMHz),
          sweep: 1,
          sweepsTotal: event.sweepsTotal,
          current: [],
          average: null,
          std: null,
          sweepsComplete: 0,
          progress: 0,
          elapsedS: 0,
          etaS: event.estimatedS,
          result: null,
          stopped: false,
          error: null,
        });
        break;

      case "points": {
        if (event.runId !== live.runId) break;
        const current = event.startIndex === 0 ? event.values : live.current.concat(event.values);
        patchLive({ current, sweep: event.sweep });
        break;
      }

      case "sweepComplete":
        if (event.runId !== live.runId) break;
        patchLive({ average: event.average, std: event.std, sweepsComplete: event.sweep });
        break;

      case "progress":
        if (event.runId !== live.runId) break;
        patchLive({ sweep: event.sweep, progress: event.progress, elapsedS: event.elapsedS, etaS: event.etaS });
        break;

      case "finished":
        if (event.runId !== live.runId) break;
        patchLive({ status: "idle", current: [], stopped: !event.saved });
        if (event.saved) loadResult(event.savedRunId ?? event.runId);
        else patchLive({ average: null, std: null, sweepsComplete: 0, progress: 0 });
        break;

      case "error":
        patchLive({ error: event.message });
        break;
    }
  }

  async function loadResult(id) {
    try {
      const run = withFrequencies(await api.getRun(id));
      patchLive({ result: run });
      onRunSaved?.();
    } catch (error) {
      patchLive({ error: error.message });
    }
  }

  async function start(label = "") {
    const { params, device } = store.get();
    if (!device.connected) return patchLive({ error: "The black box is not connected." });
    const errors = validate(params);
    if (Object.keys(errors).length) return patchLive({ error: Object.values(errors)[0] });
    patchLive({ error: null });
    try {
      await api.startMeasurement(params, label);
    } catch (error) {
      patchLive({ error: error.message });
    }
  }

  async function stop() {
    try {
      await api.stopMeasurement();
    } catch (error) {
      patchLive({ error: error.message });
    }
  }

  const setParams = (patch) => store.set((s) => ({ params: { ...s.params, ...patch } }));

  // a saved run was deleted in History: stop showing it as the finished run, or show its new number
  const runDeleted = (id, renumbered) => {
    const result = store.get().live.result;
    if (!result) return;
    if (result.id === id) patchLive({ result: null });
    else if (renumbered[result.id]) patchLive({ result: { ...result, id: renumbered[result.id] } });
  };

  return { onEvent, start, stop, setParams, runDeleted };
}
