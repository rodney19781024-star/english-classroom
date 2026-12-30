import { WebSocket, WebSocketServer } from "ws";
import { Room, RoomEvent, ConnectionQuality } from "@livekit/rtc-node";
import {
  requireMatch,
  verifyLease,
  verifyJoin,
  verifySpeech,
  verifyProbe,
} from "./admission.mjs";
import { createGroup } from "./group.mjs";
import { receiveStage, publishCamera, publishMicrophone } from "./media.mjs";

const options = (autoSubscribe) => ({
  autoSubscribe,
  dynacast: false,
  dataStream: { maxPayloadByteLength: 1024 },
});
const deadline = 10_000;
const quality = {
  [ConnectionQuality.QUALITY_GOOD]: "good",
  [ConnectionQuality.QUALITY_EXCELLENT]: "excellent",
  [ConnectionQuality.QUALITY_POOR]: "poor",
  [ConnectionQuality.QUALITY_LOST]: "lost",
};
// The socket transports only the caller's own tracks and the public stage.
// LiveKit remains responsible for subscriptions and microphone permissions.
function session(ws, config, activeSeats) {
  let stage,
    floor,
    seat,
    camera,
    microphone,
    turn,
    voiceRoom,
    ownVoice,
    stopStage;
  let admitted = false,
    ready = false,
    ended = false,
    probing = false;
  let expires = Date.now() + deadline,
    windowAt = Date.now(),
    packets = 0,
    bytes = 0;
  let pending = Promise.resolve(),
    lastState = "",
    queued = 0;
  let resolve;
  const closed = new Promise((r) => {
    resolve = r;
  });
  const active = () =>
    ready && !ended && Date.now() < expires && ws.readyState === WebSocket.OPEN;
  const send = (bytes) => {
    if (active() && ws.bufferedAmount < 96 * 1024) ws.send(bytes);
  };
  const notify = (data) => {
    if (!ended && ws.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify(data));
  };
  const attributes = () => floor?.localParticipant?.attributes ?? {};
  const speechPermitted = (target) => {
    const a = attributes();
    return (
      active() &&
      seat.student &&
      target?.id === a.turn &&
      a.voice === target?.voice &&
      (a.voice === "accepted" || a.voice === "class-accepted")
    );
  };
  function stopVoice() {
    turn = undefined;
    const mic = microphone,
      room = voiceRoom;
    microphone = undefined;
    voiceRoom = undefined;
    ownVoice = undefined;
    return Promise.allSettled([mic?.close(), room?.disconnect()]);
  }
  function shutdown(code = 1000) {
    if (ended) return closed;
    ended = true;
    ready = false;
    clearInterval(timer);
    if (ws.readyState === WebSocket.OPEN) ws.close(code);
    const force = setTimeout(() => ws.terminate(), 1500);
    force.unref();
    ws.once("close", () => clearTimeout(force));
    stopStage?.();
    void (async () => {
      await Promise.allSettled([group.leave(), stopVoice(), camera?.close()]);
      await Promise.allSettled([stage?.disconnect(), floor?.disconnect()]);
      await pending.catch(() => {});
      if (seat && activeSeats.get(seat.identity) === ws)
        activeSeats.delete(seat.identity);
      resolve();
    })();
    return closed;
  }
  const changed = () => {
    if (!active()) return;
    const a = attributes();
    if (turn && !speechPermitted(turn)) void stopVoice();
    const msg = {
      type: "state",
      voice: a.voice || "quiet",
      turn: a.turn || "",
      hand: a.hand === "yes",
      practice:
        a.practice === "follow" || a.practice === "chorus"
          ? a.practice
          : undefined,
    };
    const state = JSON.stringify(msg);
    if (state !== lastState) {
      lastState = state;
      notify(msg);
    }
  };
  const timer = setInterval(() => {
    if (Date.now() >= expires) {
      void shutdown(4008);
      return;
    }
    if (ready) changed();
  }, 250);
  timer.unref();
  const bind = (room) => {
    room.once(RoomEvent.Disconnected, () => {
      void shutdown(4001);
    });
    room.on(RoomEvent.Reconnecting, () => {
      void shutdown(4001);
    });
    room.on(RoomEvent.ConnectionQualityChanged, (q, p) => {
      if (active() && p.identity === seat.identity)
        notify({ type: "quality", value: quality[q] || "unknown" });
    });
  };
  const connect = async (room, token, subscribe) => {
    await room.connect(config.url, token, options(subscribe));
    if (ended) {
      await room.disconnect();
      throw Error("expired");
    }
  };
  const group = createGroup({
    config,
    connect,
    send,
    active,
    notify,
    canJoin: () => !turn && !microphone && !voiceRoom,
  });
  async function open(body) {
    admitted = true;
    if (body.type === "probe") {
      probing = true;
      await verifyProbe(config, body.token);
      if (ended) return;
      stage = new Room();
      await connect(stage, body.token, false);
      notify({ type: "probe", ok: true });
      void shutdown();
      return;
    }
    requireMatch(body.type === "join");
    seat = await verifyJoin(config, body);
    if (ended) return;
    requireMatch(!activeSeats.has(seat.identity));
    activeSeats.set(seat.identity, ws);
    expires = seat.expires;
    stage = new Room();
    floor = new Room();
    bind(stage);
    bind(floor);
    stopStage = receiveStage(stage, {
      active,
      send,
      notify,
      ownVoice: () => ownVoice,
      skipFrame: () => ws.bufferedAmount > 48 * 1024,
    });
    floor.on(RoomEvent.ParticipantAttributesChanged, changed);
    stage.on(RoomEvent.DataReceived, (_data, _participant, _kind, topic) => {
      if (
        active() &&
        typeof topic === "string" &&
        topic.startsWith("classroom.")
      )
        notify({ type: "refresh", display: topic === "classroom.display.v1" });
    });
    await Promise.all([
      connect(stage, body.stage, true),
      connect(floor, body.floor, false),
    ]);
    if (ended) return;
    ready = true;
    notify({ type: "ready", student: seat.student });
    changed();
  }
  async function command(msg) {
    if (ended) return;
    if (!admitted) return open(msg);
    requireMatch(active() && !probing);
    if (msg.type === "lease") {
      expires = Math.max(expires, verifyLease(config, seat, msg.lease));
      return;
    }
    requireMatch(seat.student);
    if (msg.type === "group") return group.enter(seat, msg);
    if (msg.type === "groupMic") {
      requireMatch(
        typeof msg.enabled === "boolean" && typeof msg.ticket === "string",
      );
      return group.mic(msg);
    }
    if (msg.type === "leaveGroup") return group.leave();
    if (msg.type === "mute") {
      await stopVoice();
      return;
    }
    if (msg.type === "camera") {
      requireMatch(typeof msg.enabled === "boolean");
      const old = camera;
      camera = undefined;
      await old?.close();
      if (msg.enabled && active()) {
        const next = await publishCamera(floor, msg.portrait === true);
        if (!active()) {
          await next.close();
          return;
        }
        camera = next;
      }
      notify({ type: "camera", enabled: !!camera });
      return;
    }
    if (msg.type === "speak") {
      requireMatch(
        !group.open() && typeof msg.turn === "string" && msg.turn.length === 36,
      );
      await stopVoice();
      const wanted = {
        id: msg.turn,
        voice: msg.token ? "class-accepted" : "accepted",
      };
      if (!speechPermitted(wanted)) {
        notify({ type: "voiceClosed" });
        return;
      }
      turn = wanted;
      let out = floor;
      try {
        if (msg.token) {
          const speaker = await verifySpeech(config, seat, msg.turn, msg.token);
          if (turn !== wanted || !speechPermitted(wanted)) return;
          ownVoice = speaker;
          voiceRoom = out = new Room();
          voiceRoom.once(RoomEvent.Disconnected, () => {
            if (turn === wanted) {
              void stopVoice();
              notify({ type: "voiceClosed" });
            }
          });
          await connect(out, msg.token, false);
        }
        if (turn !== wanted || !speechPermitted(wanted)) {
          if (out !== floor) await out.disconnect();
          return;
        }
        const mic = await publishMicrophone(
          out,
          () => turn === wanted && speechPermitted(wanted),
        );
        if (turn !== wanted || !speechPermitted(wanted)) {
          await mic.close();
          return;
        }
        microphone = mic;
        notify({ type: "speaking", turn: msg.turn });
      } catch {
        await stopVoice();
        notify({ type: "voiceClosed" });
      }
      return;
    }
    requireMatch(false);
  }
  function ingest(data, binary) {
    if (ended) return;
    if (Date.now() - windowAt >= 1000) {
      windowAt = Date.now();
      packets = 0;
      bytes = 0;
    }
    bytes += data.length;
    requireMatch(++packets < 70 && bytes < 360_000);
    if (binary) {
      requireMatch(active() && seat.student && data.length > 1);
      if (data[0] === 2) camera?.frame(data.subarray(1));
      else if (data[0] === 1) microphone?.frame(data.subarray(1));
      else if (data[0] === 3) group.ingest(data.subarray(1));
      else requireMatch(false);
    } else {
      requireMatch(data.length <= 12000 && queued < 5);
      const msg = JSON.parse(data.toString("utf8"));
      requireMatch(msg && typeof msg.type === "string");
      queued++;
      pending = pending
        .then(() => command(msg))
        .catch(() => {
          void shutdown(4003);
        })
        .finally(() => {
          queued--;
        });
    }
  }
  ws.on("message", (data, binary) => {
    try {
      ingest(data, binary);
    } catch {
      void shutdown(4003);
    }
  });
  ws.once("error", () => {
    void shutdown(4002);
  });
  ws.once("close", () => {
    void shutdown();
  });
  return { closed, shutdown };
}

export function startBridge(config, { port = 7898, maxClients = 32 } = {}) {
  requireMatch(Number.isInteger(port) && port >= 0 && port <= 65535);
  requireMatch(
    Number.isInteger(maxClients) && maxClients >= 1 && maxClients <= 512,
  );
  const server = new WebSocketServer({
    host: "127.0.0.1",
    port,
    path: "/native",
    maxPayload: 32768,
    perMessageDeflate: false,
  });
  const activeSeats = new Map(),
    sessions = new Set();
  const listening = new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("listening", () => resolve(server.address().port));
  });
  server.on("connection", (ws, request) => {
    if (request.url !== "/native" || sessions.size >= maxClients) {
      ws.close(1013);
      return;
    }
    const s = session(ws, config, activeSeats);
    sessions.add(s);
    void s.closed.then(() => sessions.delete(s));
  });
  async function stop() {
    await Promise.all([
      new Promise((resolve) => server.close(resolve)),
      ...Array.from(sessions, (s) => s.shutdown(1001)),
    ]);
  }
  return { listening, stop };
}
