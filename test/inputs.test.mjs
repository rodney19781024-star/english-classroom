import assert from "node:assert/strict";
import { test } from "node:test";
import { inputTracks } from "../client/input-tracks.js";

function setup(teacher = true) {
  const calls = [];
  let active = true;
  const publications = new Map();
  const localParticipant = {
    attributes: { voice: "accepted" },
    getTrackPublication: (source) => publications.get(source),
    createTracks: async (settings) => {
      const source = settings.video ? "camera" : "microphone";
      calls.push("request:" + source);
      return [{ source, stop: () => calls.push("stop:" + source) }];
    },
    async publishTrack(track, { source }) {
      calls.push("publish:" + source);
      publications.set(source, { track });
    },
    async unpublishTrack(track) {
      calls.push("remove:" + track.source);
      publications.delete(track.source);
    },
  };
  const local = {
    localParticipant,
    switchActiveDevice: async (kind, id) => {
      calls.push("switch:" + id);
      return true;
    },
    getActiveDevice: () => "previous",
  };
  const inputs = inputTracks({
    local,
    teacher,
    active: () => active,
    changed: () => {},
  });
  return {
    inputs,
    calls,
    localParticipant,
    disconnect: () => {
      active = false;
    },
  };
}
test("camera transfer removes the original publication and sends a fresh one without touching audio", async () => {
  const { inputs, calls } = setup();
  await inputs.set("mic", true);
  await inputs.set("camera", true);
  calls.length = 0;
  await inputs.choose("videoinput", "second");
  assert.deepEqual(calls, [
    "stop:camera",
    "remove:camera",
    "switch:second",
    "request:camera",
    "publish:camera",
  ]);
});
test("a stopped publication left behind after reconnect is replaced only on fresh consent", async () => {
  const { inputs, calls, localParticipant: me } = setup(false);
  await inputs.set("mic", true);
  const old = me.getTrackPublication("microphone").track;
  old.mediaStreamTrack = { readyState: "ended" };
  calls.length = 0;
  me.attributes = { voice: "quiet" };
  await inputs.set("mic", true);
  assert.deepEqual(calls, []);
  me.attributes = { voice: "accepted", turn: "second" };
  await inputs.set("mic", true);
  assert.deepEqual(calls, [
    "stop:microphone",
    "remove:microphone",
    "request:microphone",
    "publish:microphone",
  ]);
  assert.notEqual(me.getTrackPublication("microphone").track, old);
});
test("withdrawal while removing an old microphone prevents reacquisition", async () => {
  const { inputs, calls, localParticipant: me } = setup(false);
  me.attributes = { voice: "accepted", turn: "one" };
  await inputs.set("mic", true);
  me.getTrackPublication("microphone").track.mediaStreamTrack = {
    readyState: "ended",
  };
  calls.length = 0;
  const starting = inputs.set("mic", true);
  me.attributes = { voice: "invited", turn: "two" };
  await starting;
  assert.deepEqual(calls, ["stop:microphone", "remove:microphone"]);
});
test("switching an idle input leaves capture off and an unsuccessful permission request publishes nothing", async () => {
  const { inputs, calls, localParticipant } = setup();
  await inputs.choose("audioinput", "mic2");
  localParticipant.createTracks = async () => {
    throw Error("denied");
  };
  await assert.rejects(inputs.set("mic", true));
  assert.deepEqual(calls, ["switch:mic2"]);
});
for (const event of ["mute", "leave"]) {
  test(
    "a pending student permission never starts a microphone after " + event,
    async () => {
      const { inputs, calls, localParticipant, disconnect } = setup(false);
      const pending = Promise.withResolvers();
      localParticipant.createTracks = () => pending.promise;
      const enable = inputs.set("mic", true);
      if (event === "mute") localParticipant.attributes.voice = "quiet";
      else disconnect();
      pending.resolve([
        { source: "microphone", stop: () => calls.push("stopped") },
      ]);
      await enable;
      assert.deepEqual(calls, ["stopped"]);
    },
  );
}
test("a late microphone grant cannot survive an interrupted call that recovers with the same attributes", async () => {
  const { inputs, calls, localParticipant } = setup(false);
  const permission = Promise.withResolvers();
  localParticipant.createTracks = () => permission.promise;
  const acquiring = inputs.set("mic", true);
  await inputs.set("mic", false);
  permission.resolve([
    { source: "microphone", stop: () => calls.push("stopped") },
  ]);
  await acquiring;
  assert.deepEqual(calls, ["stopped"]);
});
test("changing the microphone cannot carry consent into another invitation", async () => {
  const { inputs, calls, localParticipant } = setup(false);
  localParticipant.attributes.turn = "original";
  await inputs.set("mic", true);
  calls.length = 0;
  const switching = inputs.choose("audioinput", "replacement");
  localParticipant.attributes.turn = "new";
  await switching;
  assert.deepEqual(calls, [
    "stop:microphone",
    "remove:microphone",
    "switch:replacement",
  ]);
});
