import { prepareInlineVideo } from "./mobile-session.js";
import { Room } from "livekit-client";
import { connectMedia } from "./connect.js";

export function deviceCheck({ el, button, request, main, header, close }) {
  let closed = false,
    camera,
    mic,
    meterFrame,
    context,
    probe,
    abort,
    beep,
    probeTimer;
  const panel = el("article", "device-check");
  panel.setAttribute("aria-label", "课前检测");
  header.replaceChildren(
    el("h2", "", "课前设备检测"),
    button("完成检测", close, "primary"),
  );
  const notice = el(
    "p",
    "",
    "检测时不会进入课堂。画面和麦克风音量仅在本机预览，结束后自动释放设备。",
  );
  const preview = el("video", "device-preview");
  prepareInlineVideo(preview);
  preview.autoplay = true;
  preview.muted = true;
  preview.hidden = true;
  const volume = el("meter");
  volume.min = 0;
  volume.max = 100;
  volume.value = 0;
  volume.setAttribute("aria-label", "本机麦克风音量");
  const stop = (s) => s?.getTracks().forEach((t) => t.stop());
  const summary = el("strong", "check-progress");
  summary.setAttribute("role", "status");
  const confirmed = new Set();
  function mark(item, ok) {
    if (closed) return;
    if (ok) confirmed.add(item);
    else confirmed.delete(item);
    const todo = ["摄像头", "麦克风", "扬声器", "课堂网络"].filter(
      (name) => !confirmed.has(name),
    );
    summary.textContent =
      "本次检测已确认 " +
      confirmed.size +
      "/4" +
      (todo.length ? " · 待检查 " + todo.join("、") : " · 可以结束检测");
  }
  mark("", false);
  function row(title, action, run) {
    const wrap = el("div", "device-item");
    const status = el("p", "", "未检测");
    status.setAttribute("role", "status");
    const go = button(action, async () => {
      status.textContent = "检测中…";
      try {
        await run(status, go);
      } catch (e) {
        mark(title, false);
        status.textContent =
          e?.name === "NotAllowedError"
            ? "权限未开启，请在浏览器中允许访问。"
            : e?.name === "NotFoundError"
              ? "没有检测到该设备。"
              : "检测未完成，请检查网络、设备或浏览器权限。";
      }
    });
    wrap.append(el("strong", "", title), go, status);
    panel.append(wrap);
    return wrap;
  }
  function stopMic() {
    cancelAnimationFrame(meterFrame);
    volume.value = 0;
    stop(mic);
    mic = undefined;
  }
  function sound() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    context ??= new Audio();
    return context;
  }
  panel.append(notice, summary);
  const videoRow = row("摄像头", "预览画面", async (status, b) => {
    if (camera) {
      stop(camera);
      camera = undefined;
      preview.srcObject = null;
      preview.hidden = true;
      b.textContent = "预览画面";
      status.textContent = "预览已关闭";
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 360 } },
      audio: false,
    });
    if (closed) {
      stop(stream);
      return;
    }
    camera = stream;
    preview.srcObject = stream;
    preview.hidden = false;
    try {
      await preview.play();
    } catch (e) {
      stop(camera);
      camera = undefined;
      preview.hidden = true;
      throw e;
    }
    b.textContent = "停止预览";
    mark("摄像头", true);
    stream.getVideoTracks()[0]?.addEventListener(
      "ended",
      () => {
        if (closed || stream !== camera) return;
        mark("摄像头", false);
        camera = undefined;
        preview.srcObject = null;
        preview.hidden = true;
        b.textContent = "预览画面";
        status.textContent = "摄像头已断开，请重新检测。";
      },
      { once: true },
    );
    status.textContent = "画面已打开，请确认位置和清晰度。";
  });
  videoRow.append(preview);
  const micRow = row("麦克风", "检测音量", async (status, b) => {
    if (mic) {
      stopMic();
      status.textContent = "检测已关闭";
      b.textContent = "检测音量";
      return;
    }
    const ctx = sound();
    await ctx.resume();
    if (closed) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    if (closed) {
      stop(stream);
      return;
    }
    mic = stream;
    mark("麦克风", false);
    stream.getAudioTracks()[0]?.addEventListener(
      "ended",
      () => {
        if (closed || stream !== mic) return;
        stopMic();
        mark("麦克风", false);
        b.textContent = "检测音量";
        status.textContent = "麦克风已断开，请重新检测。";
      },
      { once: true },
    );
    let analyser;
    try {
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
    } catch (e) {
      stopMic();
      throw e;
    }
    const values = new Uint8Array(analyser.fftSize);
    status.textContent = "请说一句话，观察音量变化。";
    b.textContent = "停止检测";
    function update() {
      if (closed || mic !== stream) return;
      analyser.getByteTimeDomainData(values);
      const peak = values.reduce((p, n) => Math.max(p, Math.abs(n - 128)), 0);
      volume.value = Math.min(100, peak * 2);
      if (peak >= 4 && status.textContent !== "检测到声音") {
        mark("麦克风", true);
        status.textContent = "检测到声音";
      }
      meterFrame = requestAnimationFrame(update);
    }
    update();
  });
  micRow.append(volume);
  const speaker = row("扬声器", "播放提示音", async (status) => {
    mark("扬声器", false);
    const ctx = sound();
    await ctx.resume();
    if (closed) return;
    beep?.stop();
    const osc = (beep = ctx.createOscillator()),
      gain = ctx.createGain();
    gain.gain.value = 0.06;
    osc.frequency.value = 530;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.55);
    status.textContent = "请确认是否听到提示音。";
    yes.disabled = false;
    no.disabled = false;
  });
  const confirm = (ok) => {
    mark("扬声器", ok);
    speaker.querySelector("p").textContent = ok
      ? "已确认听到声音"
      : "请检查静音状态、音量与输出设备，再试一次。";
  };
  const yes = button("听到了", () => confirm(true)),
    no = button("没听到", () => confirm(false));
  yes.disabled = true;
  no.disabled = true;
  speaker.append(yes, no);
  row("课堂网络", "测试连接", async (status) => {
    mark("课堂网络", false);
    const started = performance.now();
    const result = await request({ action: "probe" });
    if (closed) return;
    const room = (probe = new Room());
    try {
      await Promise.race([
        connectMedia(room, result.url, result.token),
        new Promise((_, reject) => {
          abort = reject;
          probeTimer = setTimeout(reject, 12000);
        }),
      ]);
      mark("课堂网络", true);
      status.textContent =
        "媒体服务连接成功，用时 " +
        Math.round(performance.now() - started) +
        " 毫秒。实际通话质量以入课后为准。";
    } finally {
      clearTimeout(probeTimer);
      abort = undefined;
      probe = undefined;
      await room.disconnect().catch(() => {});
    }
  });
  if (!navigator.mediaDevices?.getUserMedia)
    notice.textContent =
      "此浏览器暂时无法访问摄像头或麦克风，请使用支持音视频的浏览器并通过安全连接打开。";
  main.replaceChildren(panel);
  return () => {
    closed = true;
    stop(camera);
    stopMic();
    preview.srcObject = null;
    beep?.stop();
    void context?.close().catch(() => {});
    abort?.();
    clearTimeout(probeTimer);
    void probe?.disconnect().catch(() => {});
  };
}

export function waitingRoom({
  el,
  button,
  header,
  main,
  title,
  request,
  join,
  close,
}) {
  let done = false,
    timer,
    busy = false;
  const status = el("strong", "", "正在核对课次…");
  status.setAttribute("role", "status");
  header.replaceChildren(el("h2", "", title), button("退出候课", close));
  const panel = el("article", "device-check");
  const time = el("p", "");
  const tip = el(
    "p",
    "",
    "老师开课后将自动连接教室。摄像头和麦克风默认关闭，候课不会自动签到。",
  );
  const retry = button("重新检查", check);
  panel.append(status, time, tip, retry);
  main.replaceChildren(panel);
  async function check() {
    if (busy || done) return;
    clearTimeout(timer);
    busy = true;
    try {
      const r = await request({ action: "lobby" });
      if (done) return;
      if (!r.waiting) {
        done = true;
        join();
        return;
      }
      status.textContent = "候课中，等待教师开课";
      time.textContent =
        "计划上课时间 " +
        new Date(r.startsAt).toLocaleString("zh-CN", {
          timeZone: "Asia/Shanghai",
          hour12: false,
        }) +
        "（北京时间）";
      timer = setTimeout(check, 7000);
    } catch (e) {
      if (done) return;
      if ([401, 403, 404, 409, 410].includes(e?.statusCode)) {
        status.textContent = "课次或上课资格已变化，请返回课表重新核对。";
        tip.hidden = true;
        return;
      }
      status.textContent = "暂时无法更新开课状态，正在重试。";
      timer = setTimeout(check, 9000);
    } finally {
      busy = false;
    }
  }
  void check();
  return () => {
    done = true;
    clearTimeout(timer);
  };
}
