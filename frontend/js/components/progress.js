import { h, setText } from "../utils/dom.js";

export function createProgress() {
  const left = h("span", { class: "cap" });
  const right = h("span", { class: "cap" });
  const fill = h("div", { class: "progress__fill" });
  const message = h("div", { class: "progress__message", role: "alert", hidden: true });
  const el = h(
    "div",
    { class: "panel progress" },
    h("div", { class: "progress__row" }, left, right),
    h("div", { class: "progress__track" }, fill),
    message,
  );

  return {
    el,
    // update({ left, right, fraction, error })
    update(state) {
      setText(left, state.left);
      setText(right, state.right);
      fill.style.width = `${Math.round(state.fraction * 1000) / 10}%`;
      message.hidden = !state.error;
      setText(message, state.error ?? "");
    },
  };
}
