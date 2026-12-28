// A moving local preview is not evidence that the sender is producing video.
// Keep only an in-memory frame count. Do not report device ids, RTC stats,
// or source addresses to the business API.
export function cameraWatch(changed) {
  let current,
    previous,
    since,
    warning = false,
    sequence = 0;
  const show = (next) => {
    if (next === warning) return;
    warning = next;
    changed(next);
  };
  return async function sample(track, now = performance.now()) {
    const run = ++sequence;
    if (current !== track) {
      current = track;
      previous = undefined;
      since = now;
      show(false);
    }
    if (!track) return;
    let report;
    try {
      report = await track.getRTCStatsReport?.();
    } catch {
      report = undefined;
    }
    if (run !== sequence) return;
    const layers = report
      ? [...report.values()].filter(
          (v) =>
            v.type === "outbound-rtp" &&
            v.kind === "video" &&
            Number.isFinite(v.framesSent),
        )
      : [];
    const total = layers.reduce((n, v) => n + v.framesSent, 0);
    if (!layers.some((v) => v.active !== false) || total !== previous) {
      since = now;
      previous = total;
      show(false);
    } else if (now - since >= 6000) show(true);
  };
}
