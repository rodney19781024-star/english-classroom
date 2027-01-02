import { test } from "node:test";
import assert from "node:assert/strict";
import {
  choices,
  changeDevice,
  signalLabel,
  receivePreference,
} from "../client/devices.js";

test("voice priority pauses only incoming teacher video and follows later publications", () => {
  const seen = [];
  const pub = (key, kind, isDesired = true) => ({
    kind,
    isDesired,
    setSubscribed(value) {
      this.isDesired = value;
      seen.push([key, value]);
    },
  });
  const camera = pub("cam", "video"),
    retry = pub("new", "video");
  const tracks = [
    camera,
    pub("mic", "audio"),
    pub("already-off", "video", false),
  ];
  const receive = receivePreference();
  receive.apply(tracks);
  receive.toggle();
  receive.apply(tracks);
  receive.apply([...tracks, retry]);
  receive.toggle();
  receive.apply([...tracks, retry]);
  assert.deepEqual(seen, [
    ["cam", false],
    ["new", false],
    ["cam", true],
    ["new", true],
  ]);
});

test("only shows available local devices, with no blank hidden identifiers or duplicates", () => {
  const devices = [
    { kind: "audioinput", deviceId: "", label: "" },
    { kind: "videoinput", deviceId: "cam", label: "camera" },
    { kind: "audioinput", deviceId: "a", label: "USB" },
    { kind: "audioinput", deviceId: "b", label: "" },
    { kind: "audioinput", deviceId: "a", label: "duplicate" },
  ];
  assert.deepEqual(choices("audioinput", devices), [
    { id: "a", label: "USB" },
    { id: "b", label: "麦克风 2" },
  ]);
  assert.deepEqual(choices("audiooutput", devices), []);
});
test("selecting a microphone only affects the local publishing path and keeps devices off", async () => {
  const events = [];
  const channel = {
    switchActiveDevice: async (kind, id) => {
      events.push([kind, id]);
      return true;
    },
  };
  await changeDevice({ local: channel, receivers: [] }, "audioinput", "a");
  assert.deepEqual(events, [["audioinput", "a"]]);
  await assert.rejects(
    changeDevice(
      { local: { switchActiveDevice: async () => false }, receivers: [] },
      "videoinput",
      "cam",
    ),
  );
  await assert.rejects(
    changeDevice({ local: channel, receivers: [] }, "audioinput", ""),
  );
});
test("restores the previous speaker on both audio paths if either switch fails", async () => {
  const changes = [];
  const make = (label, deny) => ({
    getActiveDevice: () => "headset",
    switchActiveDevice: async (kind, id) => {
      changes.push([label, kind, id]);
      if (deny && id === "loud") throw Error();
      return true;
    },
  });
  const a = make("stage", false),
    b = make("floor", true);
  await assert.rejects(
    changeDevice({ receivers: [a, b] }, "audiooutput", "loud"),
  );
  assert.deepEqual(
    changes
      .filter((e) => e[2] === "headset")
      .map((e) => e[0])
      .sort(),
    ["floor", "stage"],
  );
  changes.length = 0;
  await changeDevice({ receivers: [a, a] }, "audiooutput", "headset");
  assert.equal(changes.length, 1);
});
test("quality is based on the worst measured link, without reporting unknown quality as good", () => {
  assert.equal(
    signalLabel([
      {
        state: "connected",
        localParticipant: { connectionQuality: "unknown" },
      },
    ]),
    "等待网络检测",
  );
  assert.equal(
    signalLabel([
      {
        state: "connected",
        localParticipant: { connectionQuality: "excellent" },
      },
      { state: "connected", localParticipant: { connectionQuality: "poor" } },
    ]),
    "网络较弱",
  );
  assert.equal(
    signalLabel([
      {
        state: "reconnecting",
        localParticipant: { connectionQuality: "good" },
      },
    ]),
    "正在重新连接",
  );
});
