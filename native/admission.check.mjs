import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { AccessToken, TrackSource } from "livekit-server-sdk";
import {
  configuration,
  verifyJoin,
  verifyLease,
  verifyProbe,
  verifyGroup,
  verifySpeech,
} from "./admission.mjs";

const env = {
  LIVEKIT_URL: "wss://class.example.org",
  LIVEKIT_API_KEY: "unit",
  LIVEKIT_API_SECRET: randomBytes(32).toString("hex"),
  NODE_ENV: "production",
};
const cfg = configuration(env);
const key = () => randomBytes(16).toString("hex");
const opaque = (...args) =>
  createHmac("sha256", cfg.secret)
    .update(JSON.stringify(args))
    .digest("hex")
    .slice(0, 32);
function token(room, identity, grant = {}, ttl = 60) {
  const t = new AccessToken(cfg.key, cfg.secret, { identity, ttl });
  t.addGrant({
    room,
    roomJoin: true,
    canPublish: false,
    canSubscribe: true,
    canPublishData: false,
    canUpdateOwnMetadata: false,
    ...grant,
  });
  return t.toJwt();
}
const camera = {
  canPublish: true,
  canSubscribe: false,
  canPublishSources: [TrackSource.CAMERA],
};
const mic = {
  canPublish: true,
  canSubscribe: false,
  canPublishSources: [TrackSource.MICROPHONE],
};
function lease(room, identity, expires = Date.now() + 35000) {
  return {
    expires,
    seal: opaque("native-seat-v1", room, identity, String(expires)),
  };
}
async function makeSeat(prefix = "s") {
  const room = "lesson-" + key(),
    identity = prefix + "-" + key();
  const body = {
    stage: await token(room + "-stage", identity),
    floor: await token(
      room + "-floor",
      identity,
      prefix === "s" ? camera : { canSubscribe: false },
    ),
    lease: lease(room, identity),
  };
  return { room, identity, body };
}
test("production admissions require a TLS endpoint without embedded credentials", () => {
  for (const value of [
    "ws://127.0.0.1:7880",
    "https://class.example.org",
    "wss://class.example.org/?token=bad",
    "wss://user@class.example.org",
    "wss://class.example.org/#room",
  ]) {
    assert.throws(() => configuration({ ...env, LIVEKIT_URL: value }));
  }
  assert.throws(() => configuration({ ...env, LIVEKIT_API_SECRET: "short" }));
  assert.equal(
    configuration({
      ...env,
      NODE_ENV: "test",
      LIVEKIT_URL: "ws://localhost:7880",
    }).url,
    "ws://localhost:7880/",
  );
});
test("only one lesson and identity may compose a stage and camera seat", async () => {
  const { room, identity, body } = await makeSeat();
  const other = await makeSeat();
  const seat = await verifyJoin(cfg, body);
  assert.equal(seat.student, true);
  for (const override of [
    { floor: other.body.floor },
    { lease: other.body.lease },
    { floor: await token(room + "-floor", other.identity, camera) },
    { floor: await token(room + "-floor", identity, mic) },
    { stage: await token(room + "-stage", identity, { roomAdmin: true }) },
    { stage: await token(room + "-stage", identity, { canPublishData: true }) },
    { stage: await token(room + "-stage", identity, {}, 180) },
  ])
    await assert.rejects(verifyJoin(cfg, { ...body, ...override }));
});
test("read-only parent and trial visitors cannot publish a camera, speech or group track", async () => {
  for (const role of ["parent", "trial"]) {
    const { room, identity, body } = await makeSeat(role);
    const seat = await verifyJoin(cfg, body);
    assert.equal(seat.student, false);
    await assert.rejects(
      verifyJoin(cfg, {
        ...body,
        floor: await token(room + "-floor", identity, camera),
      }),
    );
    const turn = randomUUID();
    await assert.rejects(
      verifySpeech(
        cfg,
        seat,
        turn,
        await token(
          room + "-stage",
          "v-" + opaque("class-voice", room, turn),
          mic,
        ),
      ),
    );
    await assert.rejects(verifyGroup(cfg, seat, {}));
  }
  const teacher = await makeSeat("t");
  await assert.rejects(verifyJoin(cfg, teacher.body));
});
test("a renewal cannot cross seats, survive expiry or extend beyond the allowed lease window", async () => {
  const { room, identity, body } = await makeSeat();
  const seat = await verifyJoin(cfg, body);
  const now = Date.now();
  assert.equal(verifyLease(cfg, seat, body.lease, now), body.lease.expires);
  for (const data of [
    lease(room, identity, now),
    lease(room, identity, now + 45001),
    lease(room, "s-" + key()),
    { ...body.lease, expires: now + 1000 },
  ]) {
    assert.throws(() => verifyLease(cfg, seat, data, now));
  }
});
test("a preflight token cannot be a classroom or a publishing participant", async () => {
  const id = randomUUID(),
    who = "device-" + id;
  await verifyProbe(cfg, await token("probe-" + id, who));
  await assert.rejects(
    verifyProbe(cfg, await token("probe-" + id, who, camera)),
  );
  await assert.rejects(verifyProbe(cfg, (await makeSeat()).body.stage));
});
test("breakout and plenary credentials are constrained to their specific active turn", async () => {
  const { room, identity, body } = await makeSeat();
  const seat = await verifyJoin(cfg, body);
  const id = randomUUID(),
    ticket = randomUUID(),
    team = 2,
    turn = randomUUID();
  const group = opaque("breakout", room, id, String(team)),
    actor = "actor-" + opaque("actor", group, ticket);
  const voice = "v-" + opaque("class-voice", room, turn);
  const speech = await token(room + "-stage", voice, mic);
  const data = {
    id,
    team,
    ticket,
    proof: opaque("native-group-v1", room, identity, id, String(team), ticket),
    token: await token("oral-" + group, actor, { ...mic, canSubscribe: true }),
  };
  assert.equal(await verifyGroup(cfg, seat, data), actor);
  assert.equal(await verifySpeech(cfg, seat, turn, speech), voice);
  for (const change of [
    { team: 1 },
    { ticket: randomUUID() },
    { token: speech },
    { id: randomUUID() },
  ])
    await assert.rejects(verifyGroup(cfg, seat, { ...data, ...change }));
  await assert.rejects(verifySpeech(cfg, seat, randomUUID(), speech));
  await assert.rejects(verifySpeech(cfg, seat, turn, data.token));
});
