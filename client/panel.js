// Only the expanded call takes over keyboard navigation. Once collapsed the
// instructor must be able to return to the courseware without closing media.
export function roomPanel(host, root, shell, title, float = () => {}) {
  const doc = host.ownerDocument;
  const compact = () => host.classList.contains("compact");
  const docked = () => host.classList.contains("docked");
  let binding;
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
      docked() ||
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
    host.classList.remove("compact", "tools", "left", "docked");
    float();
    shell.setAttribute("role", "dialog");
    shell.setAttribute("aria-modal", "true");
  }
  function collapse() {
    shell.setAttribute("role", "region");
    shell.removeAttribute("aria-modal");
    if (binding?.slot.isConnected) {
      releaseOverlay();
      host.classList.remove("compact", "left");
      host.classList.add("docked");
      const slot = binding.slot;
      if (slot.moveBefore && host.isConnected) slot.moveBefore(host, null);
      else slot.append(host);
      return;
    }
    host.classList.remove("docked");
    host.classList.add("compact");
    float();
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
  function dock(slot) {
    const owner = { slot };
    binding = owner;
    host.classList.remove("tools");
    collapse();
    return () => {
      if (binding !== owner) return;
      binding = undefined;
      // The lesson page may be retained but hidden, or already unmounted.
      // Keep the existing media connection, without floating student images.
      host.classList.add("tools");
      collapse();
    };
  }
  shell.setAttribute("aria-label", title);
  expand();
  doc.addEventListener("keydown", contain, true);
  return {
    expand,
    collapse,
    compact,
    dock,
    docked,
    forgetDock: () => {
      binding = undefined;
    },
    hasDock: () => Boolean(binding?.slot.isConnected),
    switchSide: () => host.classList.toggle("left"),
    tools: () => host.classList.contains("tools"),
    toggleTools: () => {
      if (compact() || docked()) host.classList.toggle("tools");
    },
    destroy: () => {
      binding = undefined;
      releaseOverlay();
      doc.removeEventListener("keydown", contain, true);
    },
  };
}
