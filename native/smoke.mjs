import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  Room,
  AudioSource,
  AudioFrame,
  VideoSource,
  VideoFrame,
  LocalAudioTrack,
  LocalVideoTrack,
  TrackPublishOptions,
  TrackSource,
  VideoBufferType,
  dispose,
} from "@livekit/rtc-node";
import { WebSocket } from "ws";
import { Mp3Encoder } from "@breezystack/lamejs";
import { startBridge } from "./bridge.mjs";
import { verifyGroup, verifyJoin, verifyLease } from "./admission.mjs";

async function until(test, label) {
  for (let n = 0; n < 235; n++) {
    const ok = test();
    if (ok) return ok;
    await delay(80);
  }
  throw Error("timeout during " + label);
}
function audible(frame) {
  if (frame[0] !== 1) return false;
  for (let n = 2; n < frame.length; n += 2)
    if (Math.abs(frame.readInt16LE(n)) > 160) return true;
  return false;
}
function picture(frame) {
  return (
    frame[0] === 2 && frame.length > 400 && frame[2] === 255 && frame[3] === 216
  );
}
function socket(url) {
  const ws = new WebSocket(url);
  const got = [],
    output = { camera: false, audio: false };
  const send = (msg) =>
    ws.send(Buffer.isBuffer(msg) ? msg : JSON.stringify(msg));
  ws.on("message", (b, binary) => {
    if (!binary) got.push(JSON.parse(b.toString()));
    else {
      output.camera ||= picture(b);
      output.audio ||= audible(b);
    }
  });
  ws.on("close", (code) => {
    if (code !== 1000) console.log("gateway closed", code);
    got.push({ type: "close", code });
  });
  const wait = (type, f = () => true) =>
    until(
      () => got.find((m) => m.type === type && f(m)),
      "socket " + type + " " + got.map((m) => m.type).join(" "),
    );
  const open = new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.on("error", reject);
  });
  return { ws, got, output, send, wait, open };
}
function samples(pos, count) {
  return Int16Array.from({ length: count }, (_, i) =>
    Math.round(5500 * Math.sin(((pos + i) * 2 * Math.PI * 410) / 16000)),
  );
}
export async function exercise(config, init) {
  const bridge = startBridge(config, { port: 0 });
  const stage = new Room(),
    floor = new Room();
  const handles = [],
    timers = [],
    sockets = [];
  const connect = async (url, msg) => {
    const s = socket(url);
    sockets.push(s.ws);
    await s.open;
    s.send(msg);
    return s;
  };
  try {
    const url = "ws://127.0.0.1:" + (await bridge.listening) + "/native";
    const { probe, teacher, student, joinTeacher, joinStudent, block } =
      await init(url);
    const p = await connect(url, { type: "probe", token: probe.token });
    assert.equal((await p.wait("probe")).ok, true);
    const t = await joinTeacher();
    await Promise.all([
      stage.connect(config.url, t.stage),
      floor.connect(config.url, t.floor),
    ]);
    await teacher("pulse");
    const s = await joinStudent();
    assert.equal(s.native?.url, url);
    const body = {
      type: "join",
      floor: s.floor,
      stage: s.stage,
      lease: s.native,
    };
    const seat = await verifyJoin(config, body);
    assert.throws(() => verifyLease(config, seat, s.native, s.native.expires));
    await assert.rejects(verifyJoin(config, { ...body, floor: t.floor }));
    await assert.rejects(verifyJoin(config, { ...body, stage: t.stage }));
    const invalid = await connect(url, {
      ...body,
      lease: { ...s.native, expires: s.native.expires + 1 },
    });
    assert.equal((await invalid.wait("close")).code, 4003);
    const native = await connect(url, body);
    await native.wait("ready");
    const pulse = await student("pulse");
    assert.ok(pulse.native);
    native.send({ type: "lease", lease: pulse.native });
    console.log(
      "PASS device check, seat verification, short leases and LiveKit connections",
    );
    const up = { audio: false, camera: false };

    // Subscribe as the teacher to the student's private floor.
    const { AudioStream, VideoStream, RoomEvent } = await import(
      "@livekit/rtc-node"
    );
    const streams = [];
    const privateTrack = async (track, pub, peer) => {
      if (peer.identity !== s.identity) return;
      const camera = pub.source === TrackSource.SOURCE_CAMERA;
      const stream = (
        camera ? new VideoStream(track) : new AudioStream(track, 16000, 1)
      ).getReader();
      streams.push(stream);
      try {
        for (;;) {
          const next = await stream.read();
          if (next.done) break;
          if (camera) {
            const f = next.value.frame;
            up.camera ||=
              Math.max(f.width, f.height) >= 120 &&
              Math.min(f.width, f.height) >= 90;
          } else up.audio ||= next.value.data.some((n) => Math.abs(n) > 160);
        }
      } catch {}
    };
    floor.on(RoomEvent.TrackSubscribed, privateTrack);
    handles.push({
      close: () => {
        floor.off(RoomEvent.TrackSubscribed, privateTrack);
        return Promise.allSettled(streams.map((r) => r.cancel()));
      },
    });
    const audio = new AudioSource(16000, 1),
      video = new VideoSource(160, 120);
    const a = LocalAudioTrack.createAudioTrack("test-audio", audio),
      v = LocalVideoTrack.createVideoTrack("test-video", video);
    handles.push(a, v);
    await stage.localParticipant.publishTrack(
      a,
      new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }),
    );
    await stage.localParticipant.publishTrack(
      v,
      new TrackPublishOptions({
        source: TrackSource.SOURCE_CAMERA,
        simulcast: false,
      }),
    );
    let pos = 0;
    timers.push(
      setInterval(() => {
        const data = samples(pos, 320);
        pos += 320;
        void audio
          .captureFrame(new AudioFrame(data, 16000, 1, 320))
          .catch(() => {});
      }, 20),
    );
    timers.push(
      setInterval(
        () =>
          video.captureFrame(
            new VideoFrame(
              new Uint8Array((160 * 120 * 3) / 2).fill(137),
              160,
              120,
              VideoBufferType.I420,
            ),
          ),
        120,
      ),
    );
    await until(() => native.output.audio, "teacher voice");
    await until(() => native.output.camera, "teacher picture");
    console.log("PASS teacher video and microphone reach native receiver");
    native.send({ type: "camera", enabled: true, portrait: true });
    await native.wait("camera", (m) => m.enabled);
    const frame = Buffer.alloc(1 + (160 * 120 * 3) / 2, 130);
    frame[0] = 2;
    const upload = setInterval(() => {
      if (native.ws.readyState === 1) native.send(frame);
    }, 180);
    timers.push(upload);
    await until(() => up.camera, "student video");
    clearInterval(upload);
    native.send({ type: "camera", enabled: false });
    await native.wait("camera", (m) => !m.enabled);
    await student("hand");
    await native.wait("state", (m) => m.hand);
    await teacher("invite", { target: s.identity });
    const { turn } = await native.wait("state", (m) => m.voice === "invited");
    await student("accept", { turn });
    await native.wait("state", (m) => m.voice === "accepted");
    native.send({ type: "speak", turn });
    await native.wait("speaking");
    const encoder = new Mp3Encoder(1, 16000, 48);
    const speaking = setInterval(() => {
      const encoded = encoder.encodeBuffer(samples(pos, 2304));
      if (encoded.length && native.ws.readyState === 1)
        native.send(Buffer.concat([Buffer.from([1]), Buffer.from(encoded)]));
    }, 144);
    timers.push(speaking);
    await until(() => up.audio, "student microphone");
    clearInterval(speaking);
    native.got.length = 0;
    await teacher("mute", { target: s.identity });
    await native.wait("state", (m) => m.voice === "quiet");
    await until(
      () =>
        floor.remoteParticipants.get(s.identity)?.trackPublications.size === 0,
      "mute",
    );
    console.log(
      "PASS native portrait camera, hand, consent, MP3 to teacher, forced microphone removal",
    );
    const keepAlive = async () => {
      await teacher("pulse");
      native.send({ type: "lease", lease: (await student("pulse")).native });
    };
    function publishSynthetic(opcode) {
      const mp3 = new Mp3Encoder(1, 16000, 48);
      const send = setInterval(() => {
        const out = mp3.encodeBuffer(samples(pos, 2304));
        if (out.length && native.ws.readyState === 1)
          native.send(Buffer.concat([Buffer.from([opcode]), Buffer.from(out)]));
      }, 144);
      timers.push(send);
      return send;
    }
    function listenForVoice(room, identity) {
      let heard = false;
      const subscribe = async (track, pub, peer) => {
        if (
          peer.identity !== identity ||
          pub.source !== TrackSource.SOURCE_MICROPHONE
        )
          return;
        const stream = new AudioStream(track, {
          sampleRate: 16000,
          numChannels: 1,
        }).getReader();
        streams.push(stream);
        try {
          while (!heard) {
            const packet = await stream.read();
            if (packet.done) break;
            heard = packet.value.data.some((n) => Math.abs(n) > 160);
          }
        } catch {
        } finally {
          await stream.cancel().catch(() => {});
        }
      };
      room.on(RoomEvent.TrackSubscribed, subscribe);
      handles.push({
        close: () => room.off(RoomEvent.TrackSubscribed, subscribe),
      });
      return () => heard;
    }
    await keepAlive();
    native.got.length = 0;
    await teacher("inviteClass", { target: s.identity });
    const whole = (
      await native.wait("state", (m) => m.voice === "class-invited")
    ).turn;
    const grant = await student("acceptClass", { turn: whole });
    const publicSpeech = listenForVoice(stage, grant.identity);
    await native.wait("state", (m) => m.voice === "class-accepted");
    native.send({ type: "speak", turn: whole, token: grant.token });
    await native.wait("speaking", (m) => m.turn === whole);
    const talking = publishSynthetic(1);
    await until(publicSpeech, "student on stage");
    clearInterval(talking);
    await teacher("muteAll");
    await native.wait("state", (m) => m.voice === "quiet");
    await until(
      () => !stage.remoteParticipants.has(grant.identity),
      "public grant revoked",
    );
    console.log(
      "PASS native public turn, teacher hears authorized microphone, mute-all removes speaker",
    );
    await keepAlive();
    native.got.length = 0;
    const start = await teacher("group", {
      command: {
        type: "start",
        mode: "role",
        minutes: 2,
        seats: [{ target: s.identity, team: 1, role: "guest" }],
      },
    });
    const id = start.activity.id;
    const member = await student("group", { command: { type: "enter", id } });
    const ticket = member.activity.ticket;
    const req = {
      type: "group",
      id,
      ticket,
      team: 1,
      token: member.token,
      proof: member.nativeProof,
    };
    assert.equal(await verifyGroup(config, seat, req), member.identity);
    await assert.rejects(verifyGroup(config, seat, { ...req, team: 2 }));
    await assert.rejects(
      verifyGroup(config, { ...seat, identity: "s-" + "f".repeat(32) }, req),
    );
    await assert.rejects(
      verifyGroup(config, seat, { ...req, token: grant.token }),
    );
    const guide = await teacher("group", {
      command: { type: "enter", id, team: 1 },
    });
    const groupRoom = new Room();
    handles.push({ close: () => groupRoom.disconnect() });
    await groupRoom.connect(config.url, guide.token);
    const studentInTeam = listenForVoice(groupRoom, member.identity);
    native.send(req);
    await native.wait("groupReady");
    await until(
      () => groupRoom.remoteParticipants.has(member.identity),
      "group entry",
    );
    assert.equal(
      groupRoom.remoteParticipants.get(member.identity).trackPublications.size,
      0,
    );
    const groupSource = new AudioSource(16000, 1);
    const guideTrack = LocalAudioTrack.createAudioTrack("guide", groupSource);
    handles.push(guideTrack);
    await groupRoom.localParticipant.publishTrack(
      guideTrack,
      new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }),
    );
    let guideHeard = false;
    native.ws.on("message", (b, binary) => {
      if (binary && b[1] >= 128 && audible(b)) guideHeard = true;
    });
    const guideTalk = setInterval(() => {
      void groupSource
        .captureFrame(new AudioFrame(samples(pos, 320), 16000, 1, 320))
        .catch(() => {});
    }, 20);
    timers.push(guideTalk);
    await until(() => guideHeard, "teacher in group");
    clearInterval(guideTalk);
    native.send({ type: "groupMic", enabled: true, ticket });
    await native.wait("groupSpeaking");
    const inTeam = publishSynthetic(3);
    await until(studentInTeam, "native student in group");
    clearInterval(inTeam);
    assert.equal(
      floor.remoteParticipants.get(s.identity)?.trackPublications.size,
      0,
    );
    native.send({ type: "groupMic", enabled: false, ticket });
    await until(
      () =>
        groupRoom.remoteParticipants.get(member.identity)?.trackPublications
          .size === 0,
      "native group mute",
    );
    await teacher("group", { command: { type: "finish", id } });
    await native.wait("groupClosed", (m) => m.ticket === ticket);
    await keepAlive();
    console.log(
      "PASS native role group, authenticated team, separate mic consent, isolated two-way voice and revocation",
    );
    await block();
    await native.wait("close");
    console.log("PASS teacher removal closes native classroom");
  } finally {
    for (const timer of timers) clearInterval(timer);
    for (const ws of sockets) ws.terminate();
    await Promise.allSettled(handles.map(async (h) => h.close()));
    await Promise.allSettled([
      stage.disconnect(),
      floor.disconnect(),
      bridge.stop(),
    ]);
    await dispose();
  }
}
