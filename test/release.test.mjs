import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { TokenVerifier } from "livekit-server-sdk";
import { openClassroom, connectMedia } from "../dist/classroom-rtc/index.js";
import { paintBoard, showBoard } from "../dist/classroom-rtc/board.js";
const { LessonMedia, mediaConfig } = createRequire(import.meta.url)(
  "../dist/classroom-media",
);
const key = "test-only",
  secret = randomBytes(32).toString("hex");
const media = new LessonMedia({ url: "ws://127.0.0.1", key, secret });
const verify = new TokenVerifier(key, secret);
test("published browser entry points are importable without the API or server SDK", () => {
  for (const f of [openClassroom, connectMedia, paintBoard, showBoard])
    assert.equal(typeof f, "function");
  const contents = readFileSync(
    new URL("../dist/classroom-rtc/index.js", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(contents, /LIVEKIT_API_|livekit-server-sdk|node:crypto/);
});
test("production config requires secure signalling", () => {
  const env = {
    LIVEKIT_URL: "ws://localhost",
    LIVEKIT_API_KEY: key,
    LIVEKIT_API_SECRET: secret,
    NODE_ENV: "production",
  };
  assert.equal(mediaConfig(env), undefined);
  assert.equal(
    mediaConfig({ ...env, LIVEKIT_URL: "wss://rtc.example.test" }).url,
    "wss://rtc.example.test",
  );
});
test("practice requires a fresh private turn and consent before microphone access", async () => {
  const rtc = new LessonMedia({ url: "ws://127.0.0.1", key, secret });
  const pupil = { identity: "s-one", teacher: false };
  const teacher = { identity: "t-one", teacher: true };
  const roster = new Set([pupil.identity]);
  let attrs = {},
    sources;
  rtc.rpc.getParticipant = async () => ({ attributes: attrs });
  rtc.rpc.updateParticipant = async (
    channel,
    id,
    { attributes, permission },
  ) => {
    assert.equal(channel, "lesson-floor");
    assert.equal(id, pupil.identity);
    assert.equal(permission.canSubscribe, false);
    attrs = attributes;
    sources = permission.canPublishSources;
  };
  const visit = async () => "visit";
  const invite = (mode) =>
    rtc.control(
      "lesson",
      teacher,
      "invite",
      roster,
      pupil.identity,
      undefined,
      visit,
      mode,
    );
  const accept = (turn) =>
    rtc.control("lesson", pupil, "accept", roster, undefined, turn, visit);
  assert.ok(await invite("chorus"));
  const first = attrs.turn;
  assert.equal(sources.length, 1);
  assert.equal(await invite("follow"), false);
  assert.ok(await accept(first));
  assert.equal(attrs.practice, "chorus");
  assert.equal(sources.length, 2);
  assert.ok(
    await rtc.control("lesson", teacher, "mute", roster, pupil.identity),
  );
  assert.equal(attrs.practice, "");
  assert.ok(await invite("follow"));
  assert.equal(await accept(first), false);
  assert.equal(sources.length, 1);
  assert.ok(await accept(attrs.turn));
  assert.equal(attrs.practice, "follow");
});
test("separate classroom channels and explicit public speaking grants", async () => {
  const room = media.room("tenant-A", "lesson");
  assert.notEqual(room, media.room("tenant-B", "lesson"));
  for (const teacher of [true, false]) {
    const identity = media.identity(room, teacher, "subject");
    const credentials = await media.join(room, { identity, teacher });
    const floor = await verify.verify(credentials.floor);
    const stage = await verify.verify(credentials.stage);
    assert.equal(floor.video.room, room + "-floor");
    assert.equal(stage.video.room, room + "-stage");
    assert.equal(floor.video.canSubscribe, teacher);
    assert.equal(floor.video.canPublish, !teacher);
    assert.equal(stage.video.canPublish, teacher);
    assert.equal(stage.video.canSubscribe, true);
    if (!teacher) assert.deepEqual(floor.video.canPublishSources, ["camera"]);
  }
  const speaker = await media.classSpeaker(room, "turn");
  const grant = (await verify.verify(speaker.token)).video;
  assert.equal(grant.room, room + "-stage");
  assert.deepEqual(grant.canPublishSources, ["microphone"]);
  assert.equal(grant.canSubscribe, false);
});
