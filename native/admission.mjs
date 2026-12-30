import { createHmac, timingSafeEqual } from "node:crypto";
import { TokenVerifier } from "livekit-server-sdk";

export function requireMatch(value) {
  if (!value) throw new Error("Classroom admission denied");
}
export function configuration(env = process.env) {
  const url = new URL(env.LIVEKIT_URL);
  requireMatch(!url.search && !url.hash && !url.username && !url.password);
  requireMatch(
    url.protocol === "wss:" ||
      (url.protocol === "ws:" &&
        ["127.0.0.1", "localhost"].includes(url.hostname) &&
        env.NODE_ENV !== "production" &&
        env.RELEASE_ENVIRONMENT !== "production"),
  );
  const key = env.LIVEKIT_API_KEY,
    secret = env.LIVEKIT_API_SECRET;
  requireMatch(
    key &&
      key.trim() === key &&
      secret?.length >= 32 &&
      secret.trim() === secret,
  );
  return { url: url.href, key, secret };
}
function opaque(config, ...args) {
  return createHmac("sha256", config.secret)
    .update(JSON.stringify(args))
    .digest("hex")
    .slice(0, 32);
}
async function verify(config, token) {
  requireMatch(
    typeof token === "string" && token.length > 0 && token.length <= 4096,
  );
  const {
    sub,
    video: v,
    exp,
    iss,
    nbf,
  } = await new TokenVerifier(config.key, config.secret).verify(token, 0);
  requireMatch(
    iss === config.key &&
      Number.isSafeInteger(exp) &&
      Number.isSafeInteger(nbf) &&
      exp - nbf <= 65,
  );
  requireMatch(
    v?.roomJoin === true &&
      v.canPublishData === false &&
      v.canUpdateOwnMetadata === false,
  );
  requireMatch(
    Object.keys(v).every((k) =>
      [
        "room",
        "roomJoin",
        "canPublish",
        "canSubscribe",
        "canPublishData",
        "canUpdateOwnMetadata",
        "canPublishSources",
      ].includes(k),
    ),
  );
  return { identity: sub, ...v };
}
export function verifyLease(config, seat, lease, now = Date.now()) {
  const { expires, seal } = lease ?? {};
  requireMatch(
    Number.isSafeInteger(expires) && expires > now && expires <= now + 45_000,
  );
  const expected = opaque(
    config,
    "native-seat-v1",
    seat.room,
    seat.identity,
    String(expires),
  );
  requireMatch(
    typeof seal === "string" &&
      /^[a-f0-9]{32}$/.test(seal) &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(seal)),
  );
  return expires;
}
export async function verifyJoin(config, body) {
  const [stage, floor] = await Promise.all([
    verify(config, body.stage),
    verify(config, body.floor),
  ]);
  requireMatch(
    /^lesson-[a-f0-9]{32}-stage$/.test(stage.room) &&
      stage.canSubscribe === true &&
      stage.canPublish === false,
  );
  const room = stage.room.slice(0, -6),
    identity = stage.identity;
  requireMatch(/^(s|parent|trial)-[a-f0-9]{32}$/.test(identity));
  const student = identity.startsWith("s-");
  requireMatch(
    floor.identity === identity &&
      floor.room === room + "-floor" &&
      floor.canSubscribe === false &&
      floor.canPublish === student,
  );
  if (student)
    requireMatch(
      floor.canPublishSources?.length === 1 &&
        floor.canPublishSources[0] === "camera",
    );
  const seat = { identity, room, student };
  return { ...seat, expires: verifyLease(config, seat, body.lease) };
}
export async function verifyProbe(config, token) {
  const info = await verify(config, token);
  requireMatch(
    /^device-[a-f0-9-]{36}$/.test(info.identity) &&
      info.room === "probe-" + info.identity.slice(7),
  );
  requireMatch(info.canSubscribe === true && info.canPublish === false);
}
export async function verifyGroup(
  config,
  seat,
  { id, team, ticket, token, proof },
) {
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
  requireMatch(
    seat.student &&
      typeof id === "string" &&
      uuid.test(id) &&
      typeof ticket === "string" &&
      uuid.test(ticket),
  );
  requireMatch(Number.isInteger(team) && team >= 1 && team <= 24);
  const expected = opaque(
    config,
    "native-group-v1",
    seat.room,
    seat.identity,
    id,
    String(team),
    ticket,
  );
  requireMatch(
    typeof proof === "string" &&
      /^[a-f0-9]{32}$/.test(proof) &&
      timingSafeEqual(Buffer.from(proof), Buffer.from(expected)),
  );
  const grant = await verify(config, token);
  const key = opaque(config, "breakout", seat.room, id, String(team));
  requireMatch(
    grant.room === "oral-" + key &&
      grant.identity === "actor-" + opaque(config, "actor", key, ticket),
  );
  requireMatch(
    grant.canSubscribe === true &&
      grant.canPublish === true &&
      grant.canPublishSources?.length === 1 &&
      grant.canPublishSources[0] === "microphone",
  );
  return grant.identity;
}
export async function verifySpeech(config, seat, turn, token) {
  const grant = await verify(config, token);
  const expected = "v-" + opaque(config, "class-voice", seat.room, turn);
  requireMatch(
    seat.student &&
      grant.room === seat.room + "-stage" &&
      grant.identity === expected,
  );
  requireMatch(
    grant.canSubscribe === false &&
      grant.canPublish === true &&
      grant.canPublishSources?.length === 1 &&
      grant.canPublishSources[0] === "microphone",
  );
  return expected;
}
