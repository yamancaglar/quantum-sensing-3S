import { backendApi as api } from "./api/backendApi.js";
import { createTopbar } from "./components/topbar.js";
import { createHistoryController } from "./controllers/historyController.js";
import { createLiveController } from "./controllers/liveController.js";
import { store } from "./state/appState.js";
import { createHistoryView } from "./views/historyView.js";
import { createLiveView } from "./views/liveView.js";

const history = createHistoryController({ store, api, onDeleted: (id, renumbered) => live.runDeleted(id, renumbered) });
const live = createLiveController({ store, api, onRunSaved: () => history.refresh() });

const topbar = createTopbar({ onMode: (mode) => store.set({ mode }) });
const liveView = createLiveView({ store, live, caps: api.capabilities });
const historyView = createHistoryView({
  store,
  history,
  caps: api.capabilities,
  // "Use for new measurement": copy a saved run's settings into the Live form
  onReuse: (params) => {
    live.setParams({ ...params, rangeMode: store.get().params.rangeMode });
    store.set({ mode: "live" });
  },
});

const app = document.getElementById("app");
app.append(topbar.el, liveView.el, historyView.el);

function render(state) {
  topbar.update(state);
  liveView.el.hidden = state.mode !== "live";
  historyView.el.hidden = state.mode !== "history";
  // only the visible view is redrawn, a running measurement keeps collecting in the background
  if (state.mode === "live") liveView.render(state);
  else historyView.render(state);
}

store.subscribe(render);
render(store.get());

history.refresh();
api.connect(live.onEvent);
