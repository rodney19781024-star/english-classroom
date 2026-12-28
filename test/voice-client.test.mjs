import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { DisconnectReason } from "livekit-client";
import { classVoice } from "../client/class-voice.js";

function trial() {
  let allowed = true;
  const room = new EventEmitter();
  const track = new EventEmitter();
  const calls = [];
  const approval = Promise.withResolvers();
  const permission = Promise.withResolvers();
  const voice = classVoice({
    create: () => room,
    connect: async () => calls.push("connect"),
    acquire: async () => {
      calls.push("request");
      return permission.promise;
    },
    lost: (turn) => calls.push("lost:" + turn),
    redraw: () => {},
  });
  room.localParticipant = { publishTrack: async () => calls.push("published") };
  room.disconnect = async () => calls.push("disconnected");
  track.addEventListener = track.on;
  track.stop = () => calls.push("stopped");
  const start = () =>
    voice.start({
      url: "unused",
      turn: "a",
      admit: () => approval.promise,
      permitted: () => allowed,
    });
  const approve = () =>
    approval.resolve({ identity: "v-example", token: "test" });
  return {
    calls,
    voice,
    start,
    track,
    room,
    approve,
    permit: () => permission.resolve(track),
    revoke: () => {
      allowed = false;
      voice.check();
    },
  };
}
test("closing while admission is pending never asks the device for sound", async () => {
  const t = trial();
  const waiting = t.start();
  t.voice.stop();
  t.approve();
  await waiting;
  assert.deepEqual(t.calls, []);
});
test("a permission dialog cannot start late playback after a teacher mute", async () => {
  const t = trial();
  const waiting = t.start();
  t.approve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(t.calls, ["connect", "request"]);
  t.revoke();
  t.permit();
  await waiting;
  assert.equal(t.calls.includes("published"), false);
  assert.ok(t.calls.includes("stopped"));
  assert.ok(t.calls.includes("disconnected"));
});
test("an interrupted speaker stops its capture immediately, ignores its own voice and never resumes automatically", async () => {
  const t = trial();
  const waiting = t.start();
  t.approve();
  t.permit();
  await waiting;
  assert.equal(t.voice.own("v-example"), true);
  assert.equal(t.voice.own("v-other"), false);
  assert.equal(t.voice.live(), true);
  t.room.emit("reconnecting");
  t.room.emit("disconnected");
  assert.equal(t.voice.live(), false);
  assert.deepEqual(t.calls, [
    "connect",
    "request",
    "published",
    "stopped",
    "disconnected",
    "lost:a",
  ]);
});

test("a moderator removal before the floor update releases the microphone without a second refusal", async () => {
  const t = trial();
  const waiting = t.start();
  t.approve();
  t.permit();
  await waiting;
  t.room.emit("disconnected", DisconnectReason.PARTICIPANT_REMOVED);
  t.track.emit("ended");
  t.revoke();
  assert.equal(t.voice.live(), false);
  assert.deepEqual(t.calls, [
    "connect",
    "request",
    "published",
    "stopped",
    "disconnected",
  ]);
});
test("unexpected media loss still ends the matching public turn", async () => {
  const t = trial();
  const waiting = t.start();
  t.approve();
  t.permit();
  await waiting;
  t.room.emit("disconnected", DisconnectReason.MEDIA_FAILURE);
  t.room.emit("disconnected", DisconnectReason.PARTICIPANT_REMOVED);
  assert.deepEqual(t.calls.slice(-3), ["stopped", "disconnected", "lost:a"]);
});
