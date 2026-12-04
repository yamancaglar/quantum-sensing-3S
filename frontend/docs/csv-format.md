# CSV export

Built in `js/services/csv.js`. The design picture is `UI Design/8_csv_design.png` and a sample file is `UI Design/SAMPLE_nv_run015_2026-10-23_1446.csv`.

- UTF-8, `\n` line endings, comma between values, dot as decimal point.
- One file per run. Lines starting with `#` are notes, read with `pandas.read_csv(file, comment="#")`.
- Notes in this order: header, `file_version`, `run_id`, `label`, `started` (ISO 8601 with offset), `duration_s`, `status`, `sweeps_complete`, the settings used, then the result. A setting the server does not store (for now `duration_s` and `dwell_ms`) is left empty.
- The result: with the backend's fit, `fit_ok` and (when it is `yes`) `magnetic_field_mT`, `f_minus_GHz`, `f_plus_GHz`, `contrast_percent`, `linewidth_MHz`. Without a fit, the website's own `resonance_GHz` and `contrast_percent` (`none` when no resonance was found).
- Then one header row and one row per frequency point:

```
frequency_GHz,luminance,luminance_std,signal_normalized,signal_std
2.800000,2.398242,,1.002366,
```

- `luminance` is the photodiode reading: from the backend, the photodiode voltage in volts. `signal_normalized` is the same divided by its baseline (1.0 = away from the dip).
- The `_std` columns are empty while fewer than two sweeps are complete.
- `file_version` 2 added the two luminance columns. Version 1 files have only `frequency_GHz,signal_normalized,signal_std`.
- File name: `nv_run<id>_<date>_<hhmm>.csv`, with `_partial` added when the run is not complete. Example: `nv_run015_2026-10-23_1446.csv`.

## What an export contains

| Where | Content | `status` |
| --- | --- | --- |
| History | The selected run | `complete` (or `partial` if the run was stopped early) |
| Live, finished run | The run that just finished | as above |
| Live, during a run | The average of the sweeps finished so far. Before the first sweep ends: the points measured so far. | `partial` |

## Not done yet

- The graph image that should sit next to the CSV (same name, `.png`). The plan says the CSV should "include graphs", which a CSV cannot, so the proposal is a PNG beside it. This needs to be confirmed with the client. The server already plans to generate graphs, so it is the natural place to make it.
- Dutch Excel expects semicolons. A comma file opens in one column there (Data > From Text/CSV fixes it).
