# API contract (v1)

Base URL: `http://<pi-ip>:5000/api/v1`. All responses are JSON, except `/export` (a ZIP file). Errors: `{"error": "<message>"}` with status 400/404.
The UI must use only these endpoints, never the database. Timestamps are ISO-8601 UTC (e.g. `2026-11-24T12:00:00.000Z`).

| Endpoint | Query params | Returns |
|---|---|---|
| `GET /health` | | `{status, db}` |
| `GET /sweeps` | `limit` (1-1000, default 100), `offset`, `since` | `{sweeps: [{id, started_at, freq_start_hz, freq_stop_hz, freq_step_hz, n_points, power_dbm}]}` |
| `GET /sweeps/<id>` | | `{sweep: {...}, points: [{idx, freq_hz, adc_raw, voltage}]}` (404 if unknown) |
| `GET /measurements` | `from`, `to`, `limit` (1-1000, default 100) | `{measurements: [{timestamp, sweep_id, b_mt, f_minus_hz, f_plus_hz, contrast, linewidth_hz, fit_ok}]}` ordered by time |
| `GET /measurements/latest` | | the newest measurement (same fields), 404 if none |
| `GET /export` | `sweep_id` (repeatable), `from`, `to` | **ZIP file** (not JSON), see below |

`b_mt` and the frequency fields may be `null` when `fit_ok` is 0.

Example: `curl "http://<pi-ip>:5000/api/v1/measurements?from=2026-11-24T12:00:00Z&limit=10"`


## `GET /export`

Downloads `sweeps_export_<YYYYMMDDTHHMMSSZ>.zip` containing:`sweeps.csv` && `points.csv` with filters:

- `from` / `to`: ISO-8601 UTC, **inclusive**, applied to the sweep's `started_at`.
- `sweep_id`: repeat it to pick several sweeps, e.g. `?sweep_id=3&sweep_id=7`.

Errors (JSON): `400` if a `sweep_id` is not an integer. `404` if any requested `sweep_id` does not exist (the whole request is rejected and the message names the unknown ids). `404` if no sweep matches the filters, e.g. an existing id outside `from`/`to`.