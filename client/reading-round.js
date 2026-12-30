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
          await command("invite", id, round.mode);
          if (round.mode === "follow") return;
        } catch {
          round.skipped++;
          // A lost acknowledgement may still have opened a turn. Don't
          // invite the next speaker until the teacher explicitly advances.
          if (round.mode === "follow") return;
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
  function start(mode) {
    if (current) return;
    const roster = participants();
    if (!roster.length || roster.some((p) => !quiet(p)))
      throw Error("请先结束已有发言或邀请");
    const round = (current = {
      mode,
      ids: roster.map((p) => p.identity),
      index: 0,
      skipped: 0,
    });
    return run(round, () => invite(round));
  }
  function next() {
    const r = current;
    if (!r || r.mode !== "follow" || r.pending || r.ending) return;
    return run(r, async () => {
      const id = r.ids[r.index];
      if (online(id)) await command("mute", id);
      if (r !== current || r.ending) return;
      r.index++;
      await invite(r);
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
  return { state: () => current, start, next, end, cancel };
}
