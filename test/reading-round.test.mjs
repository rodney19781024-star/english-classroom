import assert from "node:assert/strict";
import { test } from "node:test";
import { readingRound } from "../client/reading-round.js";

function setup(send = () => ({})) {
  const people = ["a", "b", "c"].map((identity) => ({
    identity,
    attributes: {},
  }));
  const calls = [];
  const round = readingRound({
    participants: () => people,
    redraw() {},
    command(...args) {
      calls.push(args);
      return send(...args);
    },
  });
  return { round, people, calls };
}
test("public reading rotates from the chosen pupil, renews consent on repeat and stops on partial mute", async () => {
  let pending = false;
  const { round, calls, people } = setup((op) =>
    op === "mute" ? { disconnectPending: pending } : {},
  );
  await round.start("reading", "b");
  expectOrder();
  function expectOrder() {
    assert.deepEqual(round.state().ids, ["b", "c", "a"]);
  }
  assert.deepEqual(calls[0], ["inviteClass", "b"]);
  pending = true;
  await assert.rejects(round.next());
  assert.equal(round.state().index, 0);
  assert.equal(calls.length, 2);
  pending = false;
  await round.repeat();
  assert.deepEqual(calls.slice(-2), [
    ["mute", "b"],
    ["inviteClass", "b"],
  ]);
  assert.equal(round.state().index, 0);
  people.splice(2, 1);
  await round.next();
  assert.deepEqual(calls.at(-1), ["inviteClass", "a"]);
  assert.equal(round.state().skipped, 1);
  await round.end();
  assert.equal(round.state(), undefined);
});
test("repeat private follow-up does not invite a replacement and rejects an obsolete starting identity", async () => {
  const { round, calls, people } = setup();
  assert.throws(() => round.start("reading", "missing"));
  await round.start("follow");
  await round.repeat();
  assert.deepEqual(calls.slice(-2), [
    ["mute", "a"],
    ["invite", "a", "follow"],
  ]);
  people[0] = { identity: "replacement", attributes: {} };
  await assert.rejects(round.repeat());
  assert.equal(calls.length, 3);
});
test("chorus stops queued invitations and waits for in-flight invitation before mute", async () => {
  const gate = Promise.withResolvers();
  const { round, calls } = setup((op) => (op === "invite" ? gate.promise : {}));
  const start = round.start("chorus");
  const end = round.end();
  await round.end();
  assert.deepEqual(calls, [["invite", "a", "chorus"]]);
  gate.resolve({});
  await Promise.all([start, end]);
  assert.deepEqual(calls, [["invite", "a", "chorus"], ["muteAll"]]);
  assert.equal(round.state(), undefined);
});
test("follow waits for mute, skips departures and ignores replacements", async () => {
  const gate = Promise.withResolvers();
  const { round, calls, people } = setup((op) =>
    op === "mute" ? gate.promise : {},
  );
  await round.start("follow");
  const work = round.next();
  await round.next();
  people[1] = { identity: "new", attributes: {} };
  assert.deepEqual(calls, [
    ["invite", "a", "follow"],
    ["mute", "a"],
  ]);
  gate.resolve({});
  await work;
  assert.deepEqual(calls[2], ["invite", "c", "follow"]);
  assert.equal(round.state().skipped, 1);
});
test("an existing turn blocks practice and a partial mute remains retryable", async () => {
  let partial = true;
  const { round, calls, people } = setup(() => ({ partial }));
  people[1].attributes.voice = "accepted";
  assert.throws(() => round.start("chorus"));
  people[1].attributes.voice = "quiet";
  await round.start("chorus");
  assert.deepEqual(
    calls,
    people.map((p) => ["invite", p.identity, "chorus"]),
  );
  await assert.rejects(round.end(), /重试/);
  partial = false;
  await round.end();
  assert.equal(round.state(), undefined);
});
test("failed mute never advances and leaving cancels an in-flight queue", async () => {
  const { round, calls } = setup((op) => {
    if (op === "mute") throw Error("offline");
  });
  await round.start("follow");
  await assert.rejects(round.next(), /offline/);
  assert.equal(round.state().index, 0);
  round.cancel();
  const work = round.start("chorus");
  round.cancel();
  await work;
  assert.equal(calls.length, 3);
});
