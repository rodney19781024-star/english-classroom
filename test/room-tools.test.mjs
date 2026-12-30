import assert from "node:assert/strict";
import { test } from "node:test";
import { clockText, linkQuality } from "../client/room-tools.js";
test("timer does not end before server deadline or show a negative clock", () => {
  assert.equal(clockText(59001), "01:00");
  assert.equal(clockText(-200), "00:00");
  assert.equal(clockText(3600000), "60:00");
});
test("status never labels a missing link healthy", () => {
  const quality = (...items) =>
    linkQuality(
      items.map((connectionQuality) => ({
        localParticipant: { connectionQuality },
      })),
    );
  assert.equal(quality("poor", "excellent"), "poor");
  assert.equal(quality("unknown", "good"), "unknown");
  assert.equal(quality(), "unknown");
  assert.equal(quality("good", "lost"), "lost");
});
