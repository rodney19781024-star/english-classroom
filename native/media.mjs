import {
  AudioFrame,
  AudioSource,
  AudioStream,
  LocalAudioTrack,
  LocalVideoTrack,
  RoomEvent,
  TrackPublishOptions,
  TrackSource,
  VideoBufferType,
  VideoFrame,
  VideoSource,
  VideoStream,
} from "@livekit/rtc-node";
import { MPEGDecoder } from "mpg123-decoder";
import jpeg from "jpeg-js";
import { requireMatch } from "./admission.mjs";

const camera = TrackSource.SOURCE_CAMERA;
const microphone = TrackSource.SOURCE_MICROPHONE;
const publicAudio = TrackSource.SOURCE_SCREENSHARE_AUDIO;
const pcmRate = 16_000;
export const portrait = [120, 160],
  landscape = [160, 120];
const isTeacher = (id) => /^t-[a-f0-9]{32}$/.test(id);
const isSpeaking = (id) => /^v-[a-f0-9]{32}$/.test(id);

// A full-size frame never leaves this process. Keep the JPEG small enough for
// the native Image component and drop old frames instead of playing a backlog.
export function thumbnail(frame) {
  requireMatch(
    frame.width > 0 &&
      frame.height > 0 &&
      frame.width * frame.height <= 3840 * 2160,
  );
  const { width: w, height: h, data } = frame.convert(VideoBufferType.RGBA);
  const ratio = Math.max(1, w / 320, h / 240);
  const width = Math.max(1, Math.round(w / ratio)),
    height = Math.max(1, Math.round(h / ratio));
  const scaled = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * h) / height) * w;
    for (let x = 0; x < width; x++) {
      const a = (row + Math.floor((x * w) / width)) * 4,
        b = (y * width + x) * 4;
      scaled[b] = data[a];
      scaled[b + 1] = data[a + 1];
      scaled[b + 2] = data[a + 2];
      scaled[b + 3] = 255;
    }
  }
  return jpeg.encode({ data: scaled, width, height }, 55).data;
}
export function receiveStage(
  stage,
  { send, notify, active, skipFrame, ownVoice, group = false },
) {
  const readers = new Map();
  let serial = 0;
  const stop = (track) => {
    const stream = readers.get(track);
    if (stream) {
      readers.delete(track);
      stream.cancel().catch(() => {});
    }
  };
  const allow = (publication, peer) => {
    if (group)
      return (
        /^(actor|guide)-[a-f0-9]{32}$/.test(peer.identity) &&
        publication.source === microphone
      );
    if (isTeacher(peer.identity))
      return [camera, microphone, publicAudio].includes(publication.source);
    return (
      isSpeaking(peer.identity) &&
      peer.identity !== ownVoice() &&
      publication.source === microphone
    );
  };
  const forward = async (track, pub, peer) => {
    if (!allow(pub, peer) || readers.has(track)) return;
    const video = pub.source === camera;
    const stream = video
      ? new VideoStream(track)
      : new AudioStream(track, {
          sampleRate: pcmRate,
          numChannels: 1,
          frameSizeMs: 40,
        });
    const reader = stream.getReader();
    readers.set(track, reader);
    const channel = (serial++ % 127) + (group ? 128 : 1);
    let last = 0;
    try {
      while (readers.has(track)) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!active() || !readers.has(track) || pub.muted || !allow(pub, peer))
          continue;
        if (video) {
          const now = Date.now();
          if (now - last < 195 || skipFrame()) continue;
          last = now;
          send(
            Buffer.concat([Buffer.from([2, channel]), thumbnail(value.frame)]),
          );
        } else {
          const data = value.data;
          send(
            Buffer.concat([
              Buffer.from([1, channel]),
              Buffer.from(data.buffer, data.byteOffset, data.byteLength),
            ]),
          );
        }
      }
    } finally {
      stop(track);
      if (video && active()) notify({ type: "videoEnd", channel });
    }
  };
  const start = (...args) =>
    void forward(...args).catch(() =>
      notify({ type: "mediaError", device: "playback" }),
    );
  stage.on(RoomEvent.TrackSubscribed, start);
  stage.on(RoomEvent.TrackUnsubscribed, stop);
  return () => {
    stage.off(RoomEvent.TrackSubscribed, start);
    stage.off(RoomEvent.TrackUnsubscribed, stop);
    for (const track of readers.keys()) stop(track);
  };
}

async function publish(room, source, track, kind) {
  const me = room.localParticipant;
  let sid;
  let ended = false;
  async function close() {
    if (ended) return;
    ended = true;
    if (sid && me?.trackPublications.has(sid))
      await me.unpublishTrack(sid, false).catch(() => {});
    await track.close(false).catch(() => {});
    await source.close().catch(() => {});
  }
  try {
    const pub = await me.publishTrack(
      track,
      new TrackPublishOptions({ source: kind, simulcast: false }),
    );
    sid = pub.sid;
    return close;
  } catch (e) {
    await close();
    throw e;
  }
}
export async function publishCamera(room, vertical) {
  const [w, h] = vertical ? portrait : landscape;
  const source = new VideoSource(w, h);
  const close = await publish(
    room,
    source,
    LocalVideoTrack.createVideoTrack("student-camera", source),
    camera,
  );
  let last = 0;
  return {
    close,
    frame(buffer) {
      requireMatch(buffer.length === (w * h * 3) / 2);
      const now = Date.now();
      if (now - last < 145) return;
      last = now;
      source.captureFrame(
        new VideoFrame(new Uint8Array(buffer), w, h, VideoBufferType.I420),
      );
    },
  };
}
export async function publishMicrophone(room, permitted) {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  const source = new AudioSource(pcmRate, 1, 240);
  let close;
  try {
    close = await publish(
      room,
      source,
      LocalAudioTrack.createAudioTrack("student-microphone", source),
      microphone,
    );
  } catch (e) {
    decoder.free();
    throw e;
  }
  let stopped = false;
  let queue = Promise.resolve(),
    queued = 0;
  return {
    async close() {
      if (stopped) return;
      stopped = true;
      decoder.free();
      source.clearQueue();
      await queue;
      await close();
    },
    frame(mp3) {
      requireMatch(mp3.length > 0 && mp3.length <= 4096);
      if (stopped || !permitted()) return;
      const { channelData, samplesDecoded, sampleRate } = decoder.decode(
        new Uint8Array(mp3),
      );
      if (!samplesDecoded) return;
      requireMatch(
        sampleRate === pcmRate &&
          [1, 2].includes(channelData.length) &&
          samplesDecoded <= pcmRate * 2,
      );
      // Limit decoded speech in flight so a slow connection cannot make a
      // student audible long after a teacher has closed this turn.
      if (queued > pcmRate * 0.6) return;
      // mpg123 can give us duplicate left/right channels for a mono MP3.
      const samples = Int16Array.from(channelData[0], (left, i) => {
        const mono =
          channelData.length === 2 ? (left + channelData[1][i]) / 2 : left;
        return Math.round(Math.max(-1, Math.min(1, mono)) * 32767);
      });
      queued += samples.length;
      queue = queue
        .then(async () => {
          try {
            for (
              let i = 0;
              i < samples.length && !stopped && permitted();
              i += 320
            ) {
              const slice = samples.slice(i, i + 320);
              await source.captureFrame(
                new AudioFrame(slice, pcmRate, 1, slice.length),
              );
            }
          } finally {
            queued -= samples.length;
          }
        })
        .catch(() => {});
    },
  };
}
