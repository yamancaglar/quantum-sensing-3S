import { CONFIG } from "../config.js";
import { h } from "../utils/dom.js";

// "Name this run" pop-up shown when the operator presses Run.
// ask() resolves with the typed name, "" when the operator skips, or null when they cancel.
export function createRunDialog() {
  let resolveAsk = null;

  // Answer once, then close. Buttons call this directly, so the answer never depends on the dialog's close event.
  function finish(result) {
    const resolve = resolveAsk;
    resolveAsk = null;
    if (dialog.open) dialog.close();
    resolve?.(result);
  }

  const input = h("input", {
    class: "field__input",
    id: "run-name",
    type: "text",
    maxlength: CONFIG.limits.maxLabelLength,
    placeholder: "e.g. baseline, magnet near",
    autocomplete: "off",
  });
  const skip = h("button", { class: "btn btn--outline", type: "button", onclick: () => finish("") }, "Skip");
  const cancel = h("button", { class: "dialog__cancel", type: "button", onclick: () => finish(null) }, "Cancel");
  const start = h("button", { class: "btn btn--primary", type: "submit" }, "Start measurement");

  const form = h(
    "form",
    { class: "dialog__form" },
    h("h2", { class: "dialog__title", id: "run-dialog-title" }, "Name this run"),
    h("p", { class: "dialog__text" }, "A name makes the run easy to find in History. You can also skip this and name it later."),
    h("div", { class: "field" }, h("label", { class: "field__label", for: "run-name" }, "Run name (optional)"), h("div", { class: "field__box" }, input)),
    h("div", { class: "dialog__actions" }, cancel, h("span", { class: "dialog__spacer" }), skip, start),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    finish(input.value.replace(/\s+/g, " ").trim());
  });

  const dialog = h("dialog", { class: "dialog", "aria-labelledby": "run-dialog-title" }, form);
  // Escape (or anything else that closes the dialog) counts as cancel
  dialog.addEventListener("close", () => finish(null));

  return {
    el: dialog,
    ask() {
      if (dialog.open) return Promise.resolve(null);
      resolveAsk?.(null);
      input.value = "";
      dialog.showModal();
      input.focus();
      return new Promise((resolve) => {
        resolveAsk = resolve;
      });
    },
  };
}
