import { h, setText } from "../utils/dom.js";
import { batteryIcon } from "./icons.js";

export function createTopbar({ onMode }) {
  const subtitle = h("span", { class: "cap" });

  const tab = (mode, text, withDot) =>
    h(
      "button",
      { class: "segmented__item", type: "button", role: "tab", onclick: () => onMode(mode) },
      withDot ? h("span", { class: "segmented__dot" }) : null,
      text,
    );
  const liveTab = tab("live", "Live", true);
  const historyTab = tab("history", "History", false);

  const deviceDot = h("span", { class: "dot" });
  const deviceText = h("span", { class: "cap" });
  const batterySlot = h("span", { class: "icon" });
  const batteryText = h("span", { class: "cap" });
  // hidden when the box has no battery reading (an ESP32 on USB power has none)
  const batteryItem = h("span", { class: "topbar__item" }, batterySlot, batteryText);
  let shownBattery;

  const el = h(
    "header",
    { class: "topbar" },
    h("div", { class: "topbar__brand" }, h("span", { class: "topbar__name" }, "NV-CENTER SENSOR"), subtitle),
    h("div", { class: "segmented segmented--mode", role: "tablist", "aria-label": "Mode" }, liveTab, historyTab),
    h(
      "div",
      { class: "topbar__status" },
      h("span", { class: "topbar__item", role: "status" }, deviceDot, deviceText),
      batteryItem,
    ),
  );

  return {
    el,
    update({ mode, device }) {
      setText(subtitle, mode === "live" ? "// LIVE MEASUREMENT" : "// HISTORY");
      liveTab.setAttribute("aria-selected", String(mode === "live"));
      historyTab.setAttribute("aria-selected", String(mode === "history"));

      deviceDot.className = `dot ${device.connected ? "dot--ok" : "dot--bad"}`;
      // the backend reports whether the server is reachable, not the black box itself
      const what = device.kind === "server" ? "SERVER" : "BLACK BOX";
      setText(deviceText, `${what} ${device.connected ? (device.kind === "server" ? "ONLINE" : "CONNECTED") : "OFFLINE"}`);

      if (shownBattery !== device.battery) {
        shownBattery = device.battery;
        batterySlot.replaceChildren(batteryIcon(device.battery));
      }
      batteryItem.hidden = !Number.isFinite(device.battery);
      setText(batteryText, Number.isFinite(device.battery) ? `${device.battery} %` : "—");
    },
  };
}
