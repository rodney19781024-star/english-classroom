import { test } from "node:test";
import assert from "node:assert/strict";
import { RoomEvent } from "livekit-client";
import { groupAudio } from "../client/group-audio.js";
function session(acquire) {
  const listeners = new Map(),
    events = [];
  const channel = {
    remoteParticipants: new Map(),
    on(name, fn) {
      listeners.set(name, fn);
      return this;
    },
    disconnect: async () => events.push("disconnect"),
    localParticipant: {
      publishTrack: async () => events.push("send"),
      unpublishTrack: async () => events.push("remove"),
    },
  };
  const audio = groupAudio({
    create: () => channel,
    connect: async () => events.push("connect"),
    acquire,
    changed: () => {},
    lost: () => events.push("lost"),
  });
  return { events, listeners, audio };
}
test("joining a group never starts the mic and a late grant after changing groups is discarded", async () => {
  const { promise, resolve } = Promise.withResolvers();
  const { audio, events } = session(() => promise);
  await audio.enter({ url: "url", token: "token", ticket: "one" });
  assert.deepEqual(events, ["connect"]);
  const task = audio.microphone(true);
  audio.stop();
  await audio.enter({ url: "url", token: "two", ticket: "two" });
  resolve({ stop: () => events.push("stop") });
  await task;
  assert.deepEqual(events, ["connect", "disconnect", "connect", "stop"]);
  assert.equal(audio.live(), false);
  audio.stop();
});
test("interruption immediately closes the microphone and never resumes without another press", async () => {
  const track = Object.assign(new EventTarget(), {
    stop() {
      track.stopped = true;
    },
  });
  const { audio, listeners, events } = session(async () => track);
  await audio.enter({ url: "url", token: "token", ticket: "one" });
  await audio.microphone(true);
  assert.equal(audio.live(), true);
  listeners.get(RoomEvent.Reconnecting)();
  assert.ok(track.stopped);
  assert.deepEqual(events, ["connect", "send", "disconnect", "lost"]);
  assert.equal(audio.ticket(), undefined);
});
