import { test } from "node:test";
import assert from "node:assert/strict";
import {
  reportInterruptions,
  channelRecovery,
} from "../client/interruption.js";

test("one network outage can reconnect the two lesson channels at different times", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const events = [];
  let both = true;
  const recovery = channelRecovery(
    () => both,
    () => events.push("verified"),
  );
  assert.equal(recovery.interrupt(), true);
  recovery.connected();
  t.mock.timers.tick(350);
  assert.equal(recovery.interrupt(), false);
  assert.equal(recovery.pending(), true);
  t.mock.timers.tick(3000);
  assert.deepEqual(events, []);
  both = false;
  recovery.connected();
  t.mock.timers.tick(3000);
  assert.ok(recovery.pending());
  both = true;
  recovery.connected();
  t.mock.timers.tick(3000);
  assert.deepEqual(events, ["verified"]);
  assert.ok(!recovery.pending());
  recovery.connected();
  t.mock.timers.tick(3000);
  assert.equal(events.length, 1);
});

test("a late resume cannot open an extra period after exit or a new interruption", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let both = true;
  const recovery = channelRecovery(
    () => both,
    () => assert.fail("stale verification"),
  );
  recovery.interrupt();
  recovery.connected();
  both = false;
  t.mock.timers.tick(3000);
  assert.ok(recovery.pending());
  both = true;
  recovery.connected();
  recovery.close();
  t.mock.timers.tick(3000);
  assert.ok(!recovery.pending());
});

test("an offline interruption report is retried before any heartbeat resumes the old period", async () => {
  let attempts = 0;
  const connection = reportInterruptions(async () => {
    if (++attempts < 3) throw Error("offline");
  });
  assert.equal(connection.pending(), false);
  connection.mark();
  assert.ok(connection.pending());
  await assert.rejects(connection.confirm(), /offline/);
  assert.equal(attempts, 2);
  assert.ok(connection.pending());
  assert.equal(await connection.confirm(), true);
  assert.equal(connection.pending(), false);
  await connection.confirm();
  assert.equal(attempts, 3);
});
test("receipts stay scoped to the interrupted connection, including another interruption in flight", async () => {
  const first = Promise.withResolvers(),
    second = Promise.withResolvers();
  let calls = 0;
  const connection = reportInterruptions(async () =>
    ++calls === 1 ? first.promise : second.promise,
  );
  connection.mark();
  const earlier = connection.confirm();
  connection.mark();
  first.resolve();
  assert.equal(await earlier, false);
  assert.ok(connection.pending());
  const latest = connection.confirm();
  second.resolve();
  assert.equal(await latest, true);
  assert.equal(connection.pending(), false);
  assert.equal(calls, 2);
});
test("slow recovery offers one in-class retry per outage, never after recovery or exit", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let connected = false;
  const events = [];
  const watch = channelRecovery(
    () => connected,
    () => events.push("verified"),
    () => events.push("delayed"),
  );
  watch.interrupt();
  t.mock.timers.tick(5000);
  watch.interrupt();
  t.mock.timers.tick(2999);
  assert.deepEqual(events, []);
  t.mock.timers.tick(1);
  assert.deepEqual(events, ["delayed"]);
  t.mock.timers.tick(10000);
  assert.deepEqual(events, ["delayed"]);
  connected = true;
  watch.connected();
  t.mock.timers.tick(1200);
  assert.deepEqual(events, ["delayed", "verified"]);
  watch.interrupt();
  watch.connected();
  t.mock.timers.tick(1200);
  connected = false;
  watch.interrupt();
  watch.close();
  t.mock.timers.tick(30000);
  assert.deepEqual(events, ["delayed", "verified", "verified"]);
});
test("two heartbeat requests share one retry and late results cannot revive a released connection", async () => {
  let calls = 0;
  const waiting = Promise.withResolvers();
  const connection = reportInterruptions(async () => {
    if (++calls === 1) throw Error("lost");
    await waiting.promise;
  });
  connection.mark();
  const a = connection.confirm(),
    b = connection.confirm();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 2);
  connection.close();
  waiting.resolve();
  assert.deepEqual(await Promise.all([a, b]), [false, false]);
  connection.mark();
  assert.equal(await connection.confirm(), false);
  assert.equal(calls, 2);
});
