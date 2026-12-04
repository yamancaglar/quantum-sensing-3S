import { h } from "../utils/dom.js";

// Yes/no pop-up for actions that cannot be undone. ask() resolves true only when the operator confirms.
// Cancel has the focus when it opens, so Enter never confirms by accident.
export function createConfirmDialog() {
  let resolveAsk = null;

  function finish(result) {
    const resolve = resolveAsk;
    resolveAsk = null;
    if (dialog.open) dialog.close();
    resolve?.(result);
  }

  const title = h("h2", { class: "dialog__title", id: "confirm-title" });
  const text = h("p", { class: "dialog__text" });
  const cancel = h("button", { class: "btn btn--outline", type: "button", onclick: () => finish(false) }, "Cancel");
  const confirm = h("button", { class: "btn btn--danger", type: "button", onclick: () => finish(true) });

  const dialog = h(
    "dialog",
    { class: "dialog", "aria-labelledby": "confirm-title" },
    h("div", { class: "dialog__form" }, title, text, h("div", { class: "dialog__actions" }, h("span", { class: "dialog__spacer" }), cancel, confirm)),
  );
  // Escape counts as cancel
  dialog.addEventListener("close", () => finish(false));

  return {
    el: dialog,
    ask({ title: heading, text: body, confirmLabel }) {
      if (dialog.open) return Promise.resolve(false);
      resolveAsk?.(false);
      title.textContent = heading;
      text.textContent = body;
      confirm.textContent = confirmLabel;
      dialog.showModal();
      cancel.focus();
      return new Promise((resolve) => {
        resolveAsk = resolve;
      });
    },
  };
}
