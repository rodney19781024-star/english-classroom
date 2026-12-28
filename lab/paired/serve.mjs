import { build } from "esbuild";
import mediaModule from "../../dist/classroom-media/media.js";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { AccessToken, DataPacket_Kind } from "livekit-server-sdk";
import { launchLocal } from "../local-server.mjs";
import { createLesson, apply, snapshot } from "./lesson.mjs";

const root = import.meta.dirname;
const read = (file) => readFile(resolve(root, file));
const address = "127.0.0.1";
const ports = { teacher: 17900, student: 17901 };
const origin = (role) => "http://" + address + ":" + ports[role];
const names = ["teacher", "student"];
const code = () => randomBytes(24).toString("hex");
const sessions = new Map();
let touched = Date.now();
const assets = new Map();
for (const [url, file] of Object.entries({
  "/": "index.html",
  "/base.css": "../prototype/classroom.css",
  "/room.css": "room.css",
  "/ui.js": "../prototype/controls.js",
  "/art.js": "../prototype/landscape.js",
  "/room.js": "room.js",
  "/livekit.js": "../../node_modules/livekit-client/dist/livekit-client.umd.js",
})) {
  assets.set(url, await read(file));
}
const { LessonMedia } = mediaModule;
const client = await build({
  entryPoints: [resolve(root, "../../dist/classroom-rtc/index.js")],
  bundle: true,
  write: false,
  target: "es2022",
  format: "iife",
  globalName: "TeachingRtc",
});
assets.set("/rtc.js", Buffer.from(client.outputFiles[0].contents));
if (process.connected) process.once("disconnect", () => process.exit(0));
const lk = await launchLocal(17910, { relay: true });
const media = new LessonMedia({
  key: lk.key,
  secret: lk.secret,
  url: lk.base.replace("http:", "ws:"),
});
lk.server.stdout.resume();
lk.server.stderr.resume();
lk.server.once("exit", () => process.exit(1));
for (let attempt = 0; attempt < 50; attempt++) {
  if (
    await lk.api.listRooms().then(
      () => true,
      () => false,
    )
  )
    break;
  if (attempt === 49)
    throw Error("本机 LiveKit 未能启动，请检查端口 17910、17912、17913");
  await sleep(150);
}
function expire() {
  for (const [id, s] of sessions)
    if (Date.now() - s.touched > 30 * 60 * 1000) sessions.delete(id);
  if (Date.now() - touched > 30 * 60 * 1000) process.exit(0);
}
setInterval(expire, 30000).unref();

async function request(req, res, role) {
  const reply = (status, data = {}, type = "application/json") => {
    res.writeHead(status, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy":
        'camera=(self "http://127.0.0.1:17901"), microphone=(self "http://127.0.0.1:17901"), display-capture=()',
      "Content-Security-Policy":
        "default-src 'self'; img-src 'self' data:; frame-ancestors " +
        (role === "teacher" ? "'none'" : origin("teacher")) +
        "; frame-src " +
        origin("student") +
        "; connect-src 'self' " +
        lk.base +
        " " +
        lk.base.replace("http:", "ws:") +
        "; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; object-src 'none'; base-uri 'none'",
    });
    res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
  };
  if (req.headers.host !== address + ":" + ports[role]) return reply(403);
  if (req.method === "GET" && assets.has(req.url)) {
    return reply(
      200,
      assets.get(req.url),
      req.url === "/"
        ? "text/html; charset=utf-8"
        : req.url.endsWith(".js")
          ? "text/javascript; charset=utf-8"
          : "text/css; charset=utf-8",
    );
  }
  if (
    req.method !== "POST" ||
    req.headers.origin !== origin(role) ||
    req.headers["content-type"] !== "application/json"
  )
    return reply(403);
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1024) return reply(413);
  }
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return reply(400);
  }
  if (!input || typeof input !== "object") return reply(400);
  if (req.url === "/create" && role === "teacher") {
    if (sessions.size >= 32) return reply(429);
    const session = {
      teacher: code(),
      student: code(),
      room: "paired-" + code(),
      lesson: createLesson(),
      touched: Date.now(),
    };
    sessions.set(session.teacher, session);
    return reply(200, { access: session.teacher });
  }
  const s = [...sessions.values()].find(
    (s) => s[role] === req.headers["x-lab-access"],
  );
  if (!s) return reply(401);
  s.touched = touched = Date.now();
  const current = () => snapshot(s.lesson, role);
  if (req.url === "/state") return reply(200, current());
  if (s.lesson.ended) return reply(410, current());
  if (req.url === "/call") {
    const teacher = role === "teacher";
    const seat = { teacher, identity: media.identity(s.room, teacher, role) };
    const student = media.identity(s.room, false, "student");
    const roster = teacher ? [{ id: student, name: "体验学生" }] : undefined;
    s.connections ??= {};
    if (input.action === "join") {
      const connection = code();
      s.connections[role] = connection;
      return reply(200, {
        ...(await media.join(s.room, seat)),
        connection,
        roster,
      });
    }
    if (!input.connection || input.connection !== s.connections[role])
      return reply(403);
    if (input.action === "pulse") return reply(200, { roster });
    if (input.action === "interrupted") {
      // A private pair has only one eligible microphone. Either connection
      // breaking ends its invitation, even if the SDK recovers the same seat.
      await media.control(
        s.room,
        { teacher: true, identity: media.identity(s.room, true, "teacher") },
        "muteAll",
        new Set([student]),
      );
      return reply(200);
    }
    if (input.action === "leave") {
      delete s.connections[role];
      return reply(200);
    }
    return reply(
      (await media.control(
        s.room,
        seat,
        input.action,
        new Set([student]),
        input.target,
        input.turn,
        async (id, pupil) =>
          s.connections.teacher &&
          s.connections.student &&
          pupil === student &&
          id === media.identity(s.room, true, "teacher")
            ? media.opaque(
                "pair-visit",
                s.connections.teacher,
                s.connections.student,
              )
            : undefined,
      ))
        ? 200
        : 403,
    );
  }
  if (req.url === "/join") {
    const token = new AccessToken(lk.key, lk.secret, {
      identity: role,
      ttl: 120,
    });
    token.addGrant({
      roomJoin: true,
      room: s.room,
      canSubscribe: true,
      canPublish: false,
      canPublishData: false,
    });
    return reply(200, {
      ticket: await token.toJwt(),
      url: lk.base.replace("http:", "ws:"),
      student:
        role === "teacher" ? origin("student") + "/#" + s.student : undefined,
    });
  }
  if (req.url === "/audio") {
    if (input.revision !== s.lesson.revision) return reply(409);
    return reply(
      200,
      await read("../../.data/livekit-lab/words/" + current().word + ".wav"),
      "audio/wav",
    );
  }
  if (req.url !== "/action") return reply(404);
  if (!apply(s.lesson, role, input.action, input.revision))
    return reply(409, current());
  // Commit once in memory. Failed delivery is recoverable via a fresh snapshot.
  const deliveries = await Promise.allSettled(
    names.map((to) =>
      lk.api.sendData(
        s.room,
        Buffer.from(JSON.stringify(snapshot(s.lesson, to))),
        DataPacket_Kind.RELIABLE,
        { topic: "lesson", destinationIdentities: [to] },
      ),
    ),
  );
  if (s.lesson.ended)
    for (const suffix of ["-floor", "-stage"])
      void lk.api.deleteRoom(s.room + suffix).catch(() => {});
  if (s.lesson.ended)
    setTimeout(() => lk.api.deleteRoom(s.room).catch(() => {}), 1000);
  return reply(200, {
    state: current(),
    sent: deliveries.every((d) => d.status === "fulfilled"),
  });
}
for (const role of names) {
  const host = createServer((req, res) =>
    request(req, res, role).catch(() => {
      res.writeHead(500);
      res.end();
    }),
  );
  await new Promise((ok, fail) =>
    host.once("error", fail).listen(ports[role], address, ok),
  );
}
console.log("READY " + origin("teacher") + "/");

if (process.connected) process.send("ready");
