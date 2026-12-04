import { h } from "../utils/dom.js";

// Three result tiles. update([{ label, value, unit }]) where value null shows a dash.
export function createTiles() {
  const cells = [0, 1, 2].map(() => {
    const label = h("div", { class: "cap" });
    const value = h("div", { class: "tile__value" });
    return { el: h("div", { class: "panel tile" }, label, value), label, value, key: "" };
  });
  const el = h("div", { class: "tiles" }, cells.map((c) => c.el));

  return {
    el,
    update(items) {
      items.forEach((item, i) => {
        const cell = cells[i];
        const key = `${item.label}|${item.value}|${item.unit}`;
        if (key === cell.key) return;
        cell.key = key;
        cell.label.textContent = item.label;
        cell.value.classList.toggle("tile__value--empty", item.value == null);
        cell.value.replaceChildren(item.value ?? "—", item.unit ? h("span", { class: "tile__unit" }, ` ${item.unit}`) : "");
      });
    },
  };
}
