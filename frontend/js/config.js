// The API's port: 5000, as on the Pi. On a Mac port 5000 belongs to AirPlay Receiver, so run the backend
// on another port and open the website with ?apiPort=5001 (or switch AirPlay Receiver off).
const apiPort = new URLSearchParams(location.search).get("apiPort") ?? "5000";

export const CONFIG = {
  server: {
    // The backend's API (backend/webserver/API.md), on the same computer that serves this website.
    // If the backend ever serves the website itself, this becomes "/api/v1".
    apiBase: `${location.protocol}//${location.hostname}:${apiPort}/api/v1`,
    // how often Live asks for a new sweep, and checks the server is reachable
    pollMs: 2000,
  },

  limits: {
    // The ESP32 sets the ADF4351 to one of its own four output levels. The amplifier after it is not
    // controlled by the website, so the power is shown as the ADF4351 level.
    mwPowerLevelsDbm: [-4, -1, 2, 5],
    // ADF4351 synthesizer range from the technical report.
    freqMinGHz: 0.035,
    freqMaxGHz: 4.4,
    maxPoints: 20000,
    maxAccumulations: 99,
    maxLabelLength: 40,
  },

  chart: {
    zeroFieldGHz: 2.87,
  },

  history: {
    maxSelected: 3,
  },
};
