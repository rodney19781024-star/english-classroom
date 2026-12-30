import { Room, RoomEvent } from "@livekit/rtc-node";
import { requireMatch, verifyGroup } from "./admission.mjs";
import { publishMicrophone, receiveStage } from "./media.mjs";

// Joining a team subscribes only. A second explicit consent starts a mic.
// Group and plenary uploads use different opcodes so that buffered speech
// cannot leak into a later plenary turn.
export function createGroup({
  config,
  connect,
  send,
  active,
  notify,
  canJoin,
}) {
  let current;
  async function stopMic() {
    const mic = current?.mic;
    if (!mic) return;
    current.mic = undefined;
    await mic.close();
  }
  async function leave() {
    const old = current;
    if (!old) return;
    current = undefined;
    old.stop?.();
    await Promise.allSettled([old.mic?.close(), old.room.disconnect()]);
  }
  async function enter(seat, msg) {
    requireMatch(!current && canJoin());
    await verifyGroup(config, seat, msg);
    if (!active() || !canJoin()) return;
    const room = new Room();
    const ticket = msg.ticket;
    const entry = (current = { room, ticket, ready: false });
    const valid = () => current === entry && active();
    const lost = () => {
      if (!valid()) return;
      void leave();
      notify({ type: "groupClosed", ticket });
    };
    room.once(RoomEvent.Reconnecting, lost);
    room.once(RoomEvent.Disconnected, lost);
    entry.stop = receiveStage(room, {
      active: valid,
      send,
      notify,
      group: true,
    });
    try {
      await connect(room, msg.token, true);
      if (!valid()) {
        await room.disconnect();
        return;
      }
      entry.ready = true;
      notify({ type: "groupReady", ticket });
    } catch {
      lost();
    }
  }
  async function mic(msg) {
    const entry = current;
    const valid = () =>
      !!entry &&
      entry === current &&
      entry.ready &&
      active() &&
      entry.ticket === msg.ticket;
    if (!valid()) {
      notify({ type: "groupClosed", ticket: msg.ticket });
      return;
    }
    if (!msg.enabled) {
      await stopMic();
      return;
    }
    if (entry.mic) return;
    try {
      const track = await publishMicrophone(entry.room, valid);
      if (!valid()) {
        await track.close();
        return;
      }
      entry.mic = track;
      notify({ type: "groupSpeaking", ticket: entry.ticket });
    } catch {
      if (valid()) notify({ type: "groupMuted", ticket: entry.ticket });
    }
  }
  return {
    enter,
    leave,
    mic,
    open: () => !!current,
    ingest: (frame) => current?.mic?.frame(frame),
  };
}
