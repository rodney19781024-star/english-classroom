// Keep the same LiveKit seats and answer form across a short app switch.
// A backgrounded WebView may suspend timers and media, so check authorization
// on return before attempting playback. Never start capture from these hooks.
export function watchMobileSession(doc, { stale, verify, resume, leave }) {
  let ended = false;
  let revision = 0;
  const wechat = /MicroMessenger/i.test(
    doc.defaultView?.navigator?.userAgent || "",
  );
  let retryOnTap = wechat;
  let checking = false;
  function play() {
    if (ended || checking || doc.hidden) return;
    retryOnTap = false;
    Promise.resolve()
      .then(() => {
        if (!ended && !checking && !doc.hidden) return resume();
      })
      .catch(() => {
        retryOnTap = true;
      });
  }
  function gesture() {
    if (retryOnTap) play();
  }
  async function visible() {
    const key = ++revision;
    if (doc.hidden || ended) return;
    if (stale()) {
      leave();
      return;
    }
    checking = true;
    try {
      const ok = await verify();
      if (key !== revision || ended || doc.hidden) return;
      checking = false;
      if (ok) play();
    } finally {
      if (key === revision) checking = false;
    }
  }
  doc.addEventListener("visibilitychange", visible);
  if (wechat) {
    doc.addEventListener("WeixinJSBridgeReady", play);
    doc.addEventListener("pointerup", gesture, true);
  }
  return () => {
    ended = true;
    doc.removeEventListener("visibilitychange", visible);
    doc.removeEventListener("WeixinJSBridgeReady", play);
    doc.removeEventListener("pointerup", gesture, true);
  };
}
export function prepareInlineVideo(video) {
  video.playsInline = true;
  video.setAttribute?.("playsinline", "");
  video.setAttribute?.("webkit-playsinline", "");
  video.setAttribute?.("x5-playsinline", "");
}
