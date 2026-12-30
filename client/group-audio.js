import { DisconnectReason, Room, RoomEvent, Track } from "livekit-client";
import { connectMedia } from "./connect.js";

// A separate room receives only team audio. Capturing and listening have
// distinct consent. Permission prompts never transfer to a new group.
export function groupAudio({
  create = () => new Room(),
  connect = connectMedia,
  acquire = async (id) =>
    (
      await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          ...(id ? { deviceId: { exact: id } } : {}),
        },
      })
    ).getAudioTracks()[0],
  changed,
  lost,
  removed = () => {},
  root,
}) {
  let active;
  function detach(entry, track) {
    const node = entry.nodes.get(track);
    if (!node) return;
    track.detach(node);
    node.remove();
    entry.nodes.delete(track);
  }
  function stop() {
    const old = active;
    if (!old) return;
    active = undefined;
    old.track?.stop();
    for (const track of old.nodes.keys()) detach(old, track);
    void old.room.disconnect().catch(() => {});
    changed();
  }
  async function enter({ token, url, ticket, output }) {
    if (active || !ticket) throw Error("请先退出之前的小组");
    const room = create();
    const entry = (active = {
      room,
      ticket,
      nodes: new Map(),
      pending: false,
      mutations: 0,
    });
    const valid = () => active === entry;
    const dropped = () => {
      if (valid()) {
        stop();
        lost(ticket);
      }
    };
    for (const event of [RoomEvent.Reconnecting, RoomEvent.SignalReconnecting])
      room.on(event, dropped);
    room.on(RoomEvent.Disconnected, (reason) => {
      if (reason !== DisconnectReason.PARTICIPANT_REMOVED) return dropped();
      if (valid()) {
        stop();
        removed();
      }
    });
    for (const event of [
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.ActiveSpeakersChanged,
      RoomEvent.AudioPlaybackStatusChanged,
    ])
      room.on(event, () => {
        if (valid()) changed();
      });
    room.on(RoomEvent.TrackSubscribed, (track, pub, person) => {
      if (
        !valid() ||
        track.kind !== Track.Kind.Audio ||
        track.source !== Track.Source.Microphone ||
        entry.nodes.has(track)
      )
        return;
      const node = track.attach();
      node.dataset.groupAudio = person.identity.startsWith("guide-")
        ? "guide"
        : "member";
      entry.nodes.set(track, node);
      root.append(node);
      void node.play().catch(() => {
        if (valid()) changed();
      });
      changed();
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      detach(entry, track);
      if (valid()) changed();
    });
    try {
      await connect(room, url, token);
      if (!valid()) {
        await room.disconnect();
        return;
      }
      if (output && output !== "default")
        await room.switchActiveDevice("audiooutput", output);
      if (!valid()) return;
      entry.connected = true;
      changed();
    } catch (e) {
      if (valid()) stop();
      throw e;
    }
  }
  async function microphone(on, id) {
    const entry = active;
    if (!entry?.connected) return;
    const { room } = entry;
    if (!on) {
      entry.mutations++;
      const track = entry.track;
      entry.track = undefined;
      entry.pending = false;
      if (track) {
        track.stop();
        await room.localParticipant.unpublishTrack(track);
      }
      changed();
      return;
    }
    if (entry.track || entry.pending) return;
    entry.pending = true;
    changed();
    const at = ++entry.mutations;
    const valid = () => entry === active && at === entry.mutations;
    try {
      const track = await acquire(id);
      if (!valid()) {
        track.stop();
        return;
      }
      entry.track = track;
      track.addEventListener(
        "ended",
        () => {
          if (valid()) void microphone(false).catch(stop);
        },
        { once: true },
      );
      await room.localParticipant.publishTrack(track, {
        source: Track.Source.Microphone,
      });
      if (!valid()) track.stop();
    } catch (e) {
      if (valid()) {
        entry.track?.stop();
        entry.track = undefined;
        throw e;
      }
    } finally {
      if (valid()) {
        entry.pending = false;
        changed();
      }
    }
  }
  return {
    enter,
    stop,
    microphone,
    live: () => !!active?.track && !active.pending,
    ticket: () => active?.ticket,
    connected: () => !!active?.connected,
    pending: () => !!active?.pending,
    blocked: () => active?.room.canPlaybackAudio === false,
    play: () => active?.room.startAudio(),
    peers: () =>
      [...(active?.room.remoteParticipants.values() ?? [])].map((p) => ({
        role: p.identity.startsWith("guide-") ? "指导老师" : p.name || "组员",
        speaking: p.isSpeaking,
        guide: p.identity.startsWith("guide-"),
      })),
  };
}
