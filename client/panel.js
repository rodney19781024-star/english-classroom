// Only the expanded call takes over keyboard navigation. Once collapsed the
// instructor must be able to return to the courseware without closing media.
export function roomPanel(host, root, shell, title) {
  const doc = host.ownerDocument;
  const compact = () => host.classList.contains("compact");
  // The institution workspace isolates each page's stacking context, so even
  // a low floating z-index can cover its dialogs. Suspend only the controls.
  // Keep every audio/video element and the call in place while a modal is open.
  const win = doc.defaultView;
  let frame;
  function updateOverlay() {
    frame = undefined;
    if (!compact()) return;
    const dialogs = doc.querySelectorAll(
      'dialog[open], [aria-modal="true"][role="dialog"], [role="alertdialog"]',
    );
    const covered = [...dialogs].some(
      (node) =>
        !node.contains(host) &&
        !node.closest('[hidden], [inert], [aria-hidden="true"]') &&
        node.getClientRects().length > 0 &&
        win.getComputedStyle(node).visibility === "visible",
    );
    host.toggleAttribute("inert", covered);
  }
  const watch =
    win?.MutationObserver &&
    new win.MutationObserver(() => {
      if (frame === undefined) frame = win.requestAnimationFrame(updateOverlay);
    });
  function releaseOverlay() {
    watch?.disconnect();
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
    host.removeAttribute?.("inert");
  }
  function contain(event) {
    if (
      event.key !== "Tab" ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      compact() ||
      root.querySelector("dialog[open]")
    )
      return;
    const controls = [
      ...shell.querySelectorAll(
        "button:enabled,input:enabled,select:enabled,a[href],[tabindex]",
      ),
    ].filter(
      (n) => n.tabIndex >= 0 && !n.disabled && n.getClientRects().length,
    );
    const index = controls.indexOf(root.activeElement);
    if (index !== -1 && index !== (event.shiftKey ? 0 : controls.length - 1))
      return;
    event.preventDefault();
    event.stopPropagation();
    controls[event.shiftKey ? controls.length - 1 : 0]?.focus();
  }
  function expand() {
    releaseOverlay();
    host.classList.remove("compact", "tools", "left");
    shell.setAttribute("role", "dialog");
    shell.setAttribute("aria-modal", "true");
  }
  function collapse() {
    host.classList.add("compact");
    shell.setAttribute("role", "region");
    shell.removeAttribute("aria-modal");
    if (watch) {
      watch.observe(doc.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: [
          "open",
          "hidden",
          "aria-hidden",
          "aria-modal",
          "class",
          "style",
        ],
      });
      updateOverlay();
    }
  }
  shell.setAttribute("aria-label", title);
  expand();
  doc.addEventListener("keydown", contain, true);
  return {
    expand,
    collapse,
    compact,
    switchSide: () => host.classList.toggle("left"),
    tools: () => host.classList.contains("tools"),
    toggleTools: () => {
      if (compact()) host.classList.toggle("tools");
    },
    destroy: () => {
      releaseOverlay();
      doc.removeEventListener("keydown", contain, true);
    },
  };
}
