import { test } from "node:test";
import assert from "node:assert/strict";
import { roomPanel } from "../client/panel.js";

function example() {
  const classes = new Set(),
    attributes = new Map(),
    events = new Map();
  const host = {
    classList: {
      contains: (v) => classes.has(v),
      add: (...v) => v.forEach((k) => classes.add(k)),
      remove: (...v) => v.forEach((k) => classes.delete(k)),
      toggle: (v, on = !classes.has(v)) =>
        on ? classes.add(v) : classes.delete(v),
    },
    ownerDocument: {
      addEventListener: (n, f) => events.set(n, f),
      removeEventListener: (n) => events.delete(n),
    },
  };
  const controls = ["first", "hidden", "last"].map((n, i) => ({
    name: n,
    getClientRects: () => (i === 1 ? [] : [{}]),
    tabIndex: 0,
    focus: () => {
      root.activeElement = controls[i];
    },
  }));
  const root = {
    querySelector: () => root.dialog,
    querySelectorAll: () => controls,
  };
  const shell = {
    setAttribute: (k, v) => attributes.set(k, v),
    removeAttribute: (k) => attributes.delete(k),
    querySelectorAll: () => controls,
  };
  const mode = roomPanel(host, root, shell, "英语");
  const tab = (shiftKey = false) => {
    let handled = false;
    events.get("keydown")?.({
      key: "Tab",
      shiftKey,
      preventDefault: () => (handled = true),
      stopPropagation() {},
    });
    return handled;
  };
  return { mode, classes, attributes, root, events, tab, controls, host };
}
test("the expanded panel contains keyboard focus except in the native settings dialog", () => {
  const { mode, attributes, root, events, tab } = example();
  assert.equal(attributes.get("role"), "dialog");
  assert.equal(attributes.get("aria-modal"), "true");
  assert.equal(attributes.get("aria-label"), "英语");
  assert.ok(tab());
  assert.equal(root.activeElement.name, "first");
  assert.ok(tab(true));
  assert.equal(root.activeElement.name, "last");
  assert.ok(tab());
  assert.equal(root.activeElement.name, "first");
  assert.equal(tab(), false);
  root.dialog = {};
  assert.equal(tab(true), false);
  mode.destroy();
  assert.equal(events.size, 0);
});
test("slimming, changing side and expanding do not leave a hidden view or modal trap", () => {
  const { mode, attributes, classes, tab } = example();
  mode.collapse();
  assert.ok(classes.has("compact"));
  assert.equal(attributes.has("aria-modal"), false);
  assert.equal(tab(), false);
  mode.toggleTools();
  mode.switchSide();
  assert.ok(classes.has("tools") && classes.has("left"));
  mode.expand();
  assert.deepEqual([...classes], []);
  assert.equal(attributes.get("role"), "dialog");
  mode.collapse();
  assert.ok(!classes.has("tools"));
});
test("only the current lesson slot can detach a teacher panel; expanding keeps the return path", () => {
  const { mode, host, attributes, tab, classes } = example();
  const slot = {
    isConnected: true,
    append(node) {
      this.child = node;
    },
  };
  const old = mode.dock(slot);
  assert.equal(slot.child, host);
  assert.equal(attributes.get("role"), "region");
  assert.equal(tab(), false);
  mode.toggleTools();
  assert.ok(mode.tools());
  mode.expand();
  assert.ok(mode.hasDock() && !mode.docked());
  assert.equal(attributes.get("aria-modal"), "true");
  mode.collapse();
  assert.ok(mode.docked() && !mode.tools());
  const leave = mode.dock({ ...slot });
  old();
  assert.ok(mode.docked());
  leave();
  assert.ok(mode.compact() && mode.tools());
  assert.equal(classes.has("docked"), false);
  assert.equal(mode.hasDock(), false);
  const stale = mode.dock(slot);
  mode.forgetDock();
  mode.expand();
  stale();
  assert.equal(attributes.get("role"), "dialog");
});
