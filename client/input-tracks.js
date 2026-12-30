import { Track } from "livekit-client";

// Acquire before publishing. Denied and cancelled permission requests must
// leave neither a media reservation nor an enabled track on a retired seat.
export function inputTracks({ local, teacher, active, changed }) {
  const me = local.localParticipant;
  const pending = new Set();
  const generation = { camera: 0, mic: 0 };
  const source = (kind) =>
    kind === "mic" ? Track.Source.Microphone : Track.Source.Camera;
  const enabled = (kind) => !!me.getTrackPublication(source(kind))?.track;
  const permitted = (kind) =>
    active() &&
    (teacher || kind !== "mic" || me.attributes.voice === "accepted");
  const config = (kind) =>
    kind === "mic"
      ? { audio: { echoCancellation: true, noiseSuppression: true } }
      : {
          video: {
            resolution: teacher
              ? { width: 960, height: 540, frameRate: 20 }
              : { width: 320, height: 180, frameRate: 10 },
          },
        };
  async function stop(kind) {
    const track = me.getTrackPublication(source(kind))?.track;
    if (!track) return;
    // Stop the physical device before waiting for any network operation.
    track.stop();
    await me.unpublishTrack(track, false);
  }
  // Capture the turn and cancellation generation before any device dialog,
  // switch or unpublish. A completed reconnect may have restored active().
  function authorization(kind) {
    const at = generation[kind];
    const turn = me.attributes.turn;
    return () =>
      at === generation[kind] &&
      permitted(kind) &&
      (teacher || kind !== "mic" || turn === me.attributes.turn);
  }
  async function start(kind, permittedNow = authorization(kind)) {
    if (!permittedNow()) return;
    // Reconnecting while unpublishing can leave a dead browser track in
    // the SDK's publication map. Never reuse it or carry old voice consent.
    const previous = me.getTrackPublication(source(kind))?.track;
    if (previous) {
      if (previous.mediaStreamTrack?.readyState !== "ended") return;
      await stop(kind);
      if (!permittedNow()) return;
      if (enabled(kind)) throw Error("上次设备未释放，请重新进入本课");
    }
    const [track] = await me.createTracks(config(kind));
    if (!permittedNow()) {
      track.stop();
      return;
    }
    try {
      await me.publishTrack(track, {
        source: source(kind),
        stopMicTrackOnMute: true,
      });
      if (!permittedNow()) {
        track.stop();
        await me.unpublishTrack(track, false);
      }
    } catch (error) {
      track.stop();
      throw error;
    }
  }
  async function run(kind, task) {
    if (pending.has(kind)) return;
    pending.add(kind);
    changed();
    try {
      await task();
    } finally {
      pending.delete(kind);
      changed();
    }
  }
  function choose(type, id) {
    const kind = type === "audioinput" ? "mic" : "camera";
    if (pending.has(kind)) throw Error("设备正在切换");
    return run(kind, async () => {
      const previousConsent = authorization(kind);
      const wasOn = enabled(kind);
      const previous = local.getActiveDevice(type);
      // Retire the old capture and publication before acquiring a new input.
      if (wasOn) await stop(kind);
      if (!active()) return;
      try {
        if (!(await local.switchActiveDevice(type, id)))
          throw Error("输入设备切换失败");
        if (wasOn) await start(kind, previousConsent);
      } catch (error) {
        if (previous && active())
          await local.switchActiveDevice(type, previous).catch(() => {});
        throw error;
      }
    });
  }
  return {
    set(kind, on) {
      if (!on) {
        generation[kind]++;
        // An uncancellable browser prompt may still be in progress. Invalidate
        // that request and stop any already acquired track synchronously.
        if (pending.has(kind)) {
          me.getTrackPublication(source(kind))?.track?.stop();
          return Promise.resolve();
        }
      }
      return run(kind, () => (on ? start(kind) : stop(kind)));
    },
    retryCamera: () =>
      run("camera", async () => {
        if (!active() || !enabled("camera") || !me.isCameraEnabled) return;
        const previousConsent = authorization("camera");
        await stop("camera");
        await start("camera", previousConsent);
      }),
    choose,
    pending: (kind) => pending.has(kind),
  };
}
