import { test } from "node:test";
import assert from "node:assert/strict";
import {
  watchMobileSession,
  prepareInlineVideo,
} from "../client/mobile-session.js";
const flush = () => new Promise((resolve) => setImmediate(resolve));
test("WeChat bridge, tap retry and foreground verify never request microphone or camera", async () => {
  const doc = Object.assign(new EventTarget(), {
    defaultView: { navigator: { userAgent: "wx MicroMessenger/8" } },
  });
  let ok = true,
    expired = false;
  const log = [];
  const stop = watchMobileSession(doc, {
    stale: () => expired,
    leave: () => log.push("leave"),
    verify: async () => {
      log.push("verify");
      return ok;
    },
    resume: async () => {
      log.push("play");
      if (log.length === 1) throw Error("gesture required");
    },
  });
  const emit = async (name) => {
    doc.dispatchEvent(new Event(name));
    await flush();
  };
  await emit("WeixinJSBridgeReady");
  await emit("pointerup");
  await emit("pointerup");
  doc.hidden = true;
  await emit("visibilitychange");
  await emit("pointerup");
  doc.hidden = false;
  await emit("visibilitychange");
  ok = false;
  await emit("visibilitychange");
  expired = true;
  await emit("visibilitychange");
  stop();
  await emit("visibilitychange");
  await emit("WeixinJSBridgeReady");
  assert.deepEqual(log, ["play", "play", "verify", "play", "verify", "leave"]);
  const attrs = {};
  prepareInlineVideo({
    setAttribute(k, v) {
      attrs[k] = v;
    },
  });
  assert.deepEqual(Object.keys(attrs), [
    "playsinline",
    "webkit-playsinline",
    "x5-playsinline",
  ]);
});
test("late foreground verification cannot restore sound after leaving", async () => {
  const doc = new EventTarget();
  let finish;
  const stop = watchMobileSession(doc, {
    stale: () => false,
    verify: () =>
      new Promise((r) => {
        finish = r;
      }),
    resume: () => assert.fail("no media after leave"),
  });
  doc.dispatchEvent(new Event("visibilitychange"));
  stop();
  finish(true);
  await flush();
});
