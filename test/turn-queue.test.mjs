import { test } from "node:test";
import assert from "node:assert/strict";
import { raisedHands, rollCall } from "../client/turn-queue.js";
import { createRequire } from "node:module";
const { LessonMedia } = createRequire(import.meta.url)(
  "../dist/classroom-media/media.js",
);
const person = (identity, at, voice = "quiet") => ({
  identity,
  attributes: { voice, hand: at ? "yes" : "", handAt: at ? String(at) : "" },
});

test("hand order survives roster redraw, withdrawal and a later raise; busy pupils are not queued", () => {
  const late = person("s-a", 45),
    first = person("s-b", 12),
    busy = person("s-c", 1, "invited");
  const current = [late, first, busy, person("s-d")];
  assert.deepEqual(raisedHands(current), [first, late]);
  assert.deepEqual(raisedHands([...current].reverse()), [first, late]);
  first.attributes.hand = "";
  assert.deepEqual(raisedHands(current), [late]);
  assert.deepEqual(
    raisedHands([...current, person("s-b", 59)]).map((p) => p.identity),
    ["s-a", "s-b"],
  );
});
test("random roll call favors volunteers and cycles through eligible pupils before repetition", () => {
  const a = person("s-a"),
    b = person("s-b"),
    c = person("s-c"),
    d = person("s-d", 1, "accepted");
  const choose = rollCall(() => 0);
  assert.equal(choose.pick([a, b, c, d]), a);
  choose.called(a.identity);
  assert.equal(choose.pick([a, b, c, d]), b);
  choose.called(b.identity);
  assert.equal(choose.pick([a, b, c, d]), c);
  choose.called(c.identity);
  assert.equal(choose.pick([c, b, a, d]), b);
  b.attributes.hand = "yes";
  assert.equal(choose.pick([a, b, c, d]), b);
  assert.equal(choose.pick([d]), undefined);
});
test("the media server stamps a hand once, rejects stale queue invitations and never auto-enables a mic", async () => {
  const media = new LessonMedia({
    url: "ws://127.0.0.1:7880",
    key: "local-test",
    secret: "0".repeat(48),
  });
  const teacher = { identity: "t-1", teacher: true },
    pupil = { identity: "s-1", teacher: false };
  const allowed = new Set(["s-1"]);
  const state = { attributes: { voice: "quiet" } };
  media.rpc.getParticipant = async () => state;
  media.rpc.updateParticipant = async (room, id, update) => {
    Object.assign(state.attributes, update.attributes);
    state.permission = update.permission;
  };
  const send = (cmd) => media.control("lab", pupil, cmd, allowed);
  const invite = (ticket) =>
    media.control(
      "lab",
      teacher,
      "invite",
      allowed,
      "s-1",
      undefined,
      async () => "visit",
      undefined,
      ticket,
    );
  assert.ok(await send("hand"));
  const { handAt, handTicket } = state.attributes;
  assert.ok(Number(handAt) > 0 && handTicket);
  await send("hand");
  assert.equal(state.attributes.handTicket, handTicket);
  assert.equal(state.attributes.handAt, handAt);
  await send("lower");
  assert.equal(state.attributes.handAt, "");
  await send("hand");
  assert.equal(await invite(handTicket), false);
  assert.equal(state.attributes.voice, "quiet");
  assert.ok(await invite(state.attributes.handTicket));
  assert.equal(state.attributes.voice, "invited");
  assert.equal(state.attributes.handTicket, "");
  assert.equal(state.permission.canPublishSources.length, 1);
  assert.equal(await send("hand"), false);
});
