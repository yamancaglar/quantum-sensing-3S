import { CONFIG } from "../config.js";
import { withFrequencies } from "../services/analysis.js";

export function createHistoryController({ store, api, onDeleted }) {
  const patch = (next) => store.set((s) => ({ history: { ...s.history, ...next } }));

  async function loadRun(id) {
    if (store.get().history.cache[id]) return;
    try {
      const run = withFrequencies(await api.getRun(id));
      store.set((s) => ({ history: { ...s.history, cache: { ...s.history.cache, [id]: run } } }));
    } catch (error) {
      patch({ error: error.message });
    }
  }

  async function refresh() {
    const { query, sinceDays } = store.get().history;
    try {
      const runs = await api.listRuns({ query, sinceDays });
      patch({ runs, error: null });
      const { selectedIds } = store.get().history;
      if (!selectedIds.length && runs.length) await select([runs[0].id]);
    } catch (error) {
      patch({ error: error.message });
    }
  }

  async function select(ids) {
    patch({ selectedIds: ids });
    await Promise.all(ids.map(loadRun));
  }

  async function toggle(id) {
    const { selectedIds } = store.get().history;
    if (selectedIds.includes(id)) {
      await select(selectedIds.filter((x) => x !== id));
    } else if (selectedIds.length < CONFIG.history.maxSelected) {
      await select([...selectedIds, id]);
    }
  }

  async function setFilter(next) {
    patch(next);
    await refresh();
  }

  const setSort = (sort) => patch({ sort });

  async function rename(id, label) {
    const clean = label.replace(/\s+/g, " ").trim().slice(0, CONFIG.limits.maxLabelLength);
    try {
      await api.updateRunLabel(id, clean);
      store.set((s) => ({
        history: { ...s.history, cache: { ...s.history.cache, [id]: { ...s.history.cache[id], label: clean } } },
      }));
      await refresh();
    } catch (error) {
      patch({ error: error.message });
    }
  }

  async function remove(id) {
    try {
      const { renumbered = {} } = (await api.deleteRun(id)) ?? {};
      // later runs moved down a number: keep the same runs selected under their new numbers, reload them
      store.set((s) => ({
        history: {
          ...s.history,
          cache: {},
          selectedIds: s.history.selectedIds.filter((x) => x !== id).map((x) => renumbered[x] ?? x),
        },
      }));
      onDeleted?.(id, renumbered);
      await refresh();
      await select(store.get().history.selectedIds);
    } catch (error) {
      patch({ error: error.message });
    }
  }

  return { refresh, toggle, select, setFilter, setSort, rename, remove };
}
