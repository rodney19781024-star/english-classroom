// Freeze the queue by LiveKit connection identity. A replacement device or
// a late arrival must not inherit another participant's invitation.
export function readingRound({ participants, command, redraw }) {
  let current;
  const online = (id) => participants().find((p) => p.identity === id);
  const quiet = (p) =>
    p && (!p.attributes.voice || p.attributes.voice === "quiet");
  function cancel() {
    current = undefined;
    redraw();
  }
  const requestTurn = (mode, id) =>
    mode === "reading"
      ? command("inviteClass", id)
      : command("invite", id, mode);
  async function stopTurn(id) {
    const result = await command("mute", id);
    if (result?.partial || result?.disconnectPending)
      throw Error("本次发言尚未结束，请重试");
  }
  async function invite(round) {
    while (
      round === current &&
      !round.ending &&
      round.index < round.ids.length
    ) {
      const id = round.ids[round.index];
      if (!quiet(online(id))) {
        round.skipped++;
      } else {
        try {
          await requestTurn(round.mode, id);
          if (round.mode !== "chorus") return;
        } catch {
          round.skipped++;
          // A lost acknowledgement may still have opened a turn. Don't
          // invite the next speaker until the teacher explicitly advances.
          if (round.mode !== "chorus") return;
        }
      }
      round.index++;
      redraw();
    }
  }
  function run(round, work) {
    round.pending = true;
    redraw();
    round.task = work().finally(() => {
      round.pending = false;
      redraw();
    });
    return round.task;
  }
  function start(mode, first) {
    if (current) return;
    const roster = participants();
    if (!["follow", "reading", "chorus"].includes(mode))
      throw Error("请选择练习方式");
    if (!roster.length || roster.some((p) => !quiet(p)))
      throw Error("请先结束已有发言或邀请");
    const ids = roster.map((p) => p.identity);
    const at = first ? ids.indexOf(first) : 0;
    if (at < 0) throw Error("起读学生已离开，请重新选择");
    const round = (current = {
      mode,
      ids: [...ids.slice(at), ...ids.slice(0, at)],
      index: 0,
      skipped: 0,
    });
    return run(round, () => invite(round));
  }
  function next() {
    const r = current;
    if (
      !r ||
      r.mode === "chorus" ||
      r.pending ||
      r.ending ||
      r.index >= r.ids.length
    )
      return;
    return run(r, async () => {
      const id = r.ids[r.index];
      if (online(id)) await stopTurn(id);
      if (r !== current || r.ending) return;
      r.index++;
      await invite(r);
    });
  }
  function repeat() {
    const r = current;
    if (
      !r ||
      r.mode === "chorus" ||
      r.pending ||
      r.ending ||
      r.index >= r.ids.length
    )
      return;
    const id = r.ids[r.index];
    return run(r, async () => {
      if (!online(id)) throw Error("学生已离开");
      await stopTurn(id);
      if (r !== current || r.ending) return;
      if (!online(id)) throw Error("学生已离开");
      // The server verifies the same seat is quiet and issues a new turn.
      // The learner must consent again even when the order didn't change.
      await requestTurn(r.mode, id);
    });
  }
  async function end() {
    const r = current;
    if (!r || r.ending) return;
    r.ending = true;
    redraw();
    try {
      await r.task?.catch(() => {});
      if (r !== current) return;
      const reply = await command("muteAll");
      if (reply?.partial || reply?.disconnectPending)
        throw Error("请重试全班静音");
      if (r === current) cancel();
    } finally {
      r.ending = false;
      redraw();
    }
  }
  return { state: () => current, start, next, repeat, end, cancel };
}
