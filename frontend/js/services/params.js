import { CONFIG } from "../config.js";
import { sweepEstimate } from "./analysis.js";
import { signed } from "../utils/format.js";

export const DEFAULT_PARAMS = {
  mwPower: 5, // the ADF4351 output level in dBm, one of CONFIG.limits.mwPowerLevelsDbm
  rangeMode: "startEnd", // display only: "startEnd" or "centerSpan"
  start: 2.7, // GHz
  end: 3.0, // GHz
  stepMHz: 0.3,
  dwellMs: 30,
  accumulations: null, // the user types it in: no measurement starts until they do
};

// Returns { field: message } for everything that stops a measurement from starting.
export function validate(params) {
  const L = CONFIG.limits;
  const errors = {};
  if (!L.mwPowerLevelsDbm.includes(params.mwPower)) {
    errors.mwPower = `Microwave power must be one of ${L.mwPowerLevelsDbm.map(signed).join(", ")} dBm. Pick one of the buttons.`;
  }
  if (params.start < L.freqMinGHz || params.end > L.freqMaxGHz) {
    errors.range = `Frequency must stay between ${L.freqMinGHz} and ${L.freqMaxGHz} GHz.`;
  } else if (params.end <= params.start) {
    errors.range = "End frequency must be above the start frequency.";
  }
  if (!(params.stepMHz > 0)) errors.stepMHz = "Step must be above 0 MHz.";
  if (!(params.dwellMs >= 1)) errors.dwellMs = "Dwell must be at least 1 ms.";
  if (params.accumulations == null) {
    errors.accumulations = "Enter the number of sweeps.";
  } else if (!Number.isInteger(params.accumulations) || params.accumulations < 1 || params.accumulations > L.maxAccumulations) {
    errors.accumulations = `Number of sweeps must be a whole number from 1 to ${L.maxAccumulations}.`;
  }
  if (!errors.range && !errors.stepMHz && sweepEstimate(params).points > L.maxPoints) {
    errors.stepMHz = `That is more than ${L.maxPoints.toLocaleString("en-US")} points. Use a larger step.`;
  }
  return errors;
}

export const round6 = (n) => Math.round(n * 1e6) / 1e6;
