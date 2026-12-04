# Frontend: NV-Center Sensor website

Web interface for the NV-center magnetometer. Plain HTML, CSS and JavaScript (ES modules), no build step and no dependencies. It gets all its data from the backend's API (`../backend/webserver`, see its `API.md`).

Two modes, switched in the top bar:

- **Live**: follows the newest sweep in the database. Every few seconds it asks the API for a new sweep and shows it with the backend's fit: the two dips, the magnetic field and the contrast.
- **History**: browse all sweeps, compare up to three, switch the graph between the measured luminance (photodiode voltage) and the normalized signal, and export a CSV.

The design this follows is in `../UI Design/` (pictures `1` to `3` for the web app, `8` for the CSV).

## Run it

1. Start the backend API (see `../backend/webserver/README.md`). It listens on port 5000.
2. Serve this folder:

   ```bash
   python3 serve.py
   ```

3. Open http://localhost:8000.

The website calls the API on port 5000 of the same computer that serves it (`server.apiBase` in `js/config.js`), so it works the same on a laptop and on the Pi. **On a Mac**, port 5000 is taken by AirPlay Receiver: start the backend with `--port 5001` and open the website as http://localhost:8000/?apiPort=5001 (or switch AirPlay Receiver off). Nothing needs changing in the code. A web server is needed because browsers do not run ES modules from `file://`; `serve.py` only serves the files and turns caching off.

## What the backend does not do yet

The API is read-only for now, so `js/api/backendApi.js` reports `capabilities: { control: false, edit: false }` and the website switches these off:

| Website feature | Switched off until the API can |
| --- | --- |
| Run / Stop, the measurement settings, "Use for new measurement" | start and stop a measurement with settings |
| Rename a run, delete a run | change and delete sweeps |
| Watching a sweep build up point by point | send points while a sweep runs (Live shows whole sweeps) |
| Black box status in the top bar | report whether the black box is online (the top bar shows whether the server is reachable) |

When the API gains one of these, add it to `backendApi.js` and turn its capability on: the controls are already built.

How the API's records become the website's runs:

| Website | API |
| --- | --- |
| a run, `#300` | a sweep, `id` 300 (one sweep, so "Sweeps 1") |
| frequency of each point | `points[].freq_hz` |
| luminance of each point | `points[].voltage` (volts) |
| microwave power | `power_dbm` |
| magnetic field, dips, contrast, linewidth | `/measurements`: `b_mt`, `f_minus_hz`, `f_plus_hz`, `contrast`, `linewidth_hz` |
| dwell time, duration | not stored by the backend, shown as "—" |

## Using the chart

| Action | Mouse | Touch screen |
| --- | --- | --- |
| Zoom in or out | Scroll wheel, centred on the pointer | Pinch with two fingers |
| Move | Drag | Drag with one finger |
| Zoom frequency only | Shift + scroll | |
| Zoom signal only | Alt + scroll | |
| Show everything again | Double-click, or the corner button | Corner button |

Moving the mouse over the chart shows dotted lines to the nearest measured point, with its frequency on the x-axis and its value on the y-axis; when runs are compared, a small box lists each run's value. With the backend's fit, both dips are marked.

The **Luminance / Normalized** switch picks the vertical axis: the photodiode reading as measured, or the same divided by its baseline (1.0 = away from the dip).

## Folders

```
index.html            page shell, loads css/main.css and js/main.js
serve.py              serves this folder for development
css/
  tokens.css          colours, fonts, sizes (change the look here)
  base.css            reset, typography
  layout.css          top bar, view grid, side rail
  components/         one file per component (button, field, tile, chart, ...)
js/
  main.js             starts everything, draws the visible view
  config.js           API address, how often Live asks for new sweeps, limits
  api/backendApi.js   the only place that talks to the backend's API
  state/              store.js (tiny observable store), appState.js (what the app remembers)
  controllers/        what happens on events and clicks (liveController, historyController)
  services/           logic without any DOM: analysis, parameter checks, CSV
  components/         small UI pieces, each one a createX() function
  views/              liveView.js, historyView.js put the components together; runFacts.js the tiles and dip markers
  utils/              dom.js (h() helper), format.js
docs/
  csv-format.md       the exported CSV file
```

Data flows one way: `backendApi.js` sends events, a controller updates the store, the visible view redraws from the store.

## Placeholders to replace

| Where | What | Needs |
| --- | --- | --- |
| `js/services/analysis.js` | the website's own dip finding, used only when a run has no backend fit | decision of the research side |

## Green light

The green light in the black box is always on and its brightness cannot be changed, so the website has no setting for it.

## Not built yet

- The graph PNG next to the CSV (see `docs/csv-format.md`).
- The LCD screens. Those are a separate piece of firmware or software, the designs are in `../UI Design/`.
- Fonts are loaded from Google Fonts. For a Raspberry Pi without internet, put the IBM Plex font files in a `fonts/` folder, add `@font-face` rules to `css/base.css` and remove the Google link from `index.html`. Until then the UI falls back to system fonts.
