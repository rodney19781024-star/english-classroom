import assert from "node:assert/strict";
import { test } from "node:test";
import { cameraWatch } from "../client/video-watch.js";

test("warns on a frozen camera sender and clears when a different layer advances", async () => {
  const seen = [];
  const monitor = cameraWatch((warning) => seen.push(warning));
  const low = {
    type: "outbound-rtp",
    kind: "video",
    active: true,
    framesSent: 8,
  };
  const high = { ...low, framesSent: 1 };
  const audio = { ...low, kind: "audio" };
  const track = { getRTCStatsReport: async () => [low, high, audio] };
  await monitor(track, 0);
  await monitor(track, 2000);
  audio.framesSent++;
  await monitor(track, 6500);
  assert.deepEqual(seen, [true]);
  high.framesSent++;
  await monitor(track, 8500);
  assert.deepEqual(seen, [true, false]);
  low.active = false;
  high.active = false;
  await monitor(track, 16000);
  assert.deepEqual(seen, [true, false]);
});
test("does not report a previous camera after an interruption or a late statistics read", async () => {
  const pending = Promise.withResolvers();
  let delay = false;
  const result = [
    { type: "outbound-rtp", kind: "video", active: true, framesSent: 0 },
  ];
  const sender = {
    getRTCStatsReport: async () => (delay ? pending.promise : result),
  };
  const states = [];
  const monitor = cameraWatch((w) => states.push(w));
  await monitor(sender, 0);
  delay = true;
  const reading = monitor(sender, 9000);
  await monitor(undefined, 9100);
  pending.resolve(result);
  await reading;
  assert.deepEqual(states, []);
});
test("unknown or unsupported counters are not treated as a stall", async () => {
  const seen = [];
  const monitor = cameraWatch((w) => seen.push(w));
  const sender = {
    getRTCStatsReport: async () => [
      { type: "outbound-rtp", kind: "video", active: true },
    ],
  };
  await monitor(sender, 0);
  await monitor(sender, 18000);
  await monitor({}, 30000);
  assert.deepEqual(seen, []);
});
