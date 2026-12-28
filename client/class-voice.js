import { DisconnectReason, Room, RoomEvent, Track } from "livekit-client";
import { connectMedia } from "./connect.js";

// One extra, microphone-only connection during a consented public turn.
// The camera seat, private microphone and class listener are never repurposed.
export function classVoice({
  create = () => new Room(),
  connect = connectMedia,
  acquire = async (deviceId) =>
    (
      await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        },
        video: false,
      })
    ).getAudioTracks()[0],
  lost,
  redraw,
}) {
  let current;
  const own = new Set();
  function stop() {
    const active = current;
    if (!active) return;
    current = undefined;
    active.track?.stop();
    if (active.room) void active.room.disconnect().catch(() => {});
    redraw();
  }
  function check() {
    if (current && !current.permitted()) stop();
  }
  async function start({ url, turn, deviceId, admit, permitted }) {
    if (!turn || current || !permitted()) return;
    const entry = { turn, permitted };
    current = entry;
    const present = () => {
      check();
      return current === entry;
    };
    const dropped = () => {
      if (entry !== current) return;
      stop();
      lost(turn);
    };
    try {
      const { identity, token } = await admit();
      if (!present()) return;
      own.add(identity);
      const channel = (entry.room = create());
      channel.on(RoomEvent.Reconnecting, dropped);
      channel.on(RoomEvent.SignalReconnecting, dropped);
      channel.on(RoomEvent.Disconnected, (reason) => {
        // Moderator removal on the stage can precede the floor's "quiet"
        // attribute. The server is already closing this exact public turn.
        if (entry !== current) return;
        if (reason === DisconnectReason.PARTICIPANT_REMOVED) stop();
        else dropped();
      });
      await connect(channel, url, token);
      if (!present()) return;
      const track = await acquire(deviceId);
      if (!present()) {
        track.stop();
        return;
      }
      entry.track = track;
      track.addEventListener("ended", dropped, { once: true });
      await channel.localParticipant.publishTrack(track, {
        source: Track.Source.Microphone,
      });
      if (!present()) return;
      entry.live = true;
      redraw();
    } catch (error) {
      if (entry !== current) return;
      stop();
      throw error;
    }
  }
  return {
    start,
    stop,
    check,
    live: () => !!current?.live,
    own: (id) => own.has(id),
  };
}
