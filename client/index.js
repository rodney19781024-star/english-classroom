import { channelRecovery, reportInterruptions } from "./interruption.js";
import { roomPanel } from "./panel.js";
import { raisedHands, rollCall } from "./turn-queue.js";
import { encouragement, paceButtons } from "./encouragement.js";
import { readingPanel } from "./reading-panel.js";
import { cameraWatch } from "./video-watch.js";
import { inputTracks } from "./input-tracks.js";
import { devicePanel, signalLabel, receivePreference } from "./devices.js";
import { classVoice } from "./class-voice.js";
import { practicePanel } from "./practice-panel.js";
import { deviceCheck, waitingRoom } from "./preflight.js";
import { roomTools, linkQuality, clockText } from "./room-tools.js";
import { connectMedia } from "./connect.js";
export { connectMedia };
import { Room, RoomEvent, Track } from "livekit-client";
import { studentBoard } from "./student-board.js";
import { lessonFigure } from "./figure.js";
import { answerBox } from "./quiz.js";
import { css } from "./style.js";
import { followStudentViewport } from "./student-viewport.js";
import { watchMobileSession, prepareInlineVideo } from "./mobile-session.js";
import { readingRound } from "./reading-round.js";

const events = [
  "ConnectionQualityChanged",
  "ActiveDeviceChanged",
  "ParticipantConnected",
  "ParticipantDisconnected",
  "ParticipantAttributesChanged",
  "ParticipantPermissionsChanged",
  "TrackSubscribed",
  "TrackPublished",
  "TrackUnsubscribed",
  "TrackMuted",
  "TrackUnmuted",
  "LocalTrackPublished",
  "LocalTrackUnpublished",
  "AudioPlaybackStatusChanged",
  "ConnectionStateChanged",
];
function el(tag, cls = "", text = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

// An update for a different participant can arrive mid-tap. Keep the
// original nodes in the document, including playing video elements.
function placeChildren(parent, items) {
  const keep = new Set(items);
  for (const node of [...parent.children]) if (!keep.has(node)) node.remove();
  items.forEach((node, i) => {
    const at = parent.children[i];
    if (at !== node) parent.insertBefore(node, at ?? null);
  });
}

// Only use for static labels and controls within the same participant and
// invitation. Media nodes are always compared by their actual track identity.
function keepControl(previous, next) {
  return previous?.isEqualNode(next) ? previous : next;
}

// Mount outside page scroll containers, and keep the media elements alive while
// the teacher collapses the panel to operate courseware.
export function openClassroom({
  preflight = false,
  waitForStart = false,
  managementOnly = false,
  request,
  title = "在线教室",
  onClosed,
  onTeacher,
}) {
  if (document.querySelector("english-live-room"))
    throw Error("请先退出已连接的教室");
  const host = el("english-live-room");
  const root = host.attachShadow({ mode: "open" });
  const style = el("style", "", "" + css),
    shell = el("section"),
    header = el("header"),
    main = el("main"),
    footer = el("footer");
  const stalled = el("div", "status notice alert");
  stalled.setAttribute("role", "status");
  const banner = el("div", "status notice"),
    audio = el("div");
  banner.setAttribute("role", "status");
  root.append(style, shell, audio);
  shell.append(header, banner, stalled, main, footer);
  const view = roomPanel(host, root, shell, title, position);
  let stopViewport, stopMobile;
  function position() {
    if (host.classList.contains("docked")) return;
    const screen = document.fullscreenElement;
    const parent = screen?.matches(".lc-screen") ? screen : document.body;
    if (parent === host.parentElement) return;
    if (parent.moveBefore && host.isConnected) parent.moveBefore(host, null);
    else parent.append(host);
  }
  document.addEventListener("fullscreenchange", position);
  const previous = document.activeElement;
  // A dismissed call retires its SDK engines. Each new admission starts
  // with fresh transports, distinct identities and fresh ICE credentials.
  let stage,
    floor,
    devices,
    inputs,
    channels = [];
  const nodes = new Map();
  const receive = receivePreference();
  let layout;
  let info,
    local,
    remote,
    ready = false,
    closed = false,
    busy = false,
    scheduled = false,
    refreshing = false,
    timer;
  const picks = rollCall();
  let monitorTimer;
  const watch = cameraWatch((warning) => {
    const hint = warning
      ? "暂未发出新画面，请检查网络或在设备中更换摄像头。"
      : "";
    stalled.replaceChildren();
    if (warning) {
      reportIncident("video_stalled");
      stalled.append(
        el("span", "", hint),
        button(
          "恢复画面",
          async () => {
            if (!ready || paused || !inputs) return;
            await inputs.retryCamera();
            monitor();
          },
          "primary",
        ),
      );
    }
    devices?.cameraMessage(hint);
  });
  function monitor() {
    if (!info || !ready || closed) return;
    const camera = local.localParticipant.getTrackPublication(
      Track.Source.Camera,
    );
    const partner = [...remote.remoteParticipants.keys()].some((id) =>
      id.startsWith(info.teacher ? "s-" : "t-"),
    );
    void watch(
      ready && !paused && partner && camera && !camera.isMuted
        ? camera.track
        : undefined,
    );
  }
  function message(text, alert = false) {
    banner.textContent = text;
    banner.classList.toggle("alert", alert);
  }
  function button(label, fn, cls = "", disabled = false) {
    const b = el("button", cls, label);
    b.type = "button";
    b.disabled = disabled;
    b.onclick = async () => {
      if (disabled || b.disabled || closed) return;
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        message(
          e?.name === "NotAllowedError"
            ? "设备授权未开启，请允许浏览器使用摄像头或麦克风。"
            : e?.name === "NotFoundError"
              ? "未检测到可用的摄像头或麦克风。"
              : "操作未完成，请检查设备与网络后重试。",
          true,
        );
      } finally {
        b.disabled = false;
        drawSoon();
      }
    };
    return b;
  }
  function reportIncident(category) {
    if (!info?.connection || info.viewer || closed) return;
    void Promise.resolve(
      request({ action: "incident", connection: info.connection, category }),
    ).catch(() => {});
  }
  function command(action, target, turn, practice, handTicket) {
    return request({
      action,
      ...(action === "pulse" ? { quality: linkQuality(channels) } : {}),
      connection: info.connection,
      ...(target ? { target } : {}),
      ...(turn ? { turn } : {}),
      ...(practice ? { practice } : {}),
      ...(handTicket ? { handTicket } : {}),
    });
  }
  const studentsOnline = () =>
    [...remote.remoteParticipants.values()].filter((p) =>
      p.identity.startsWith("s-"),
    );
  const reading = readingRound({
    participants: studentsOnline,
    command: (action, id, practice) => manage(action, id, undefined, practice),
    redraw: drawSoon,
  });
  const readers = readingPanel({
    root,
    el,
    button,
    people: () =>
      studentsOnline().map((p) => ({
        id: p.identity,
        name: info.roster?.find((row) => row.id === p.identity)?.name ?? "学员",
      })),
    start: (id) => {
      if (
        !info.rights?.voice ||
        !info.classVoice ||
        paused ||
        !ready ||
        practice.active()
      )
        throw Error("未授权");
      return reading.start("reading", id);
    },
  });
  const speech = classVoice({
    redraw: drawSoon,
    lost(turn) {
      if (closed || !ready || info?.teacher) return;
      message("全班发言已中断，麦克风已关闭。请老师重新邀请。", true);
      void command("decline", undefined, turn).catch(() => {});
    },
  });
  const updates = new Set();
  const counter = el("strong", "room-timer");
  counter.hidden = true;
  counter.setAttribute("role", "timer");
  shell.insertBefore(counter, main);
  let focusId, clockInterval, clockId;
  function updateClock(value) {
    if (value === undefined) return;
    clearInterval(clockInterval);
    clockId = value?.id;
    if (!value) {
      counter.hidden = true;
      return;
    }
    const end = Date.now() + value.remainingMs;
    const update = () => {
      const ms = end - Date.now();
      counter.textContent =
        ({ exercise: "随堂练习", segment: "教学环节", break: "课间休息" }[
          value.kind
        ] || "课堂") +
        " · " +
        (ms <= 0 ? "时间到" : clockText(ms));
      counter.classList.toggle("network-alert", ms <= 10000);
      if (ms <= 0) {
        clearInterval(clockInterval);
        setTimeout(() => {
          if (clockId === value.id) counter.hidden = true;
        }, 5000);
      }
    };
    counter.hidden = false;
    clockInterval = setInterval(update, 500);
    update();
  }
  const rewards = encouragement({
    root,
    el,
    button,
    people: () =>
      (info?.roster ?? []).filter((p) => remote?.remoteParticipants.has(p.id)),
    send: (data) =>
      request({ action: "reward", connection: info.connection, ...data }),
  });
  const manager = roomTools({
    root,
    el,
    button,
    solo: managementOnly,
    redraw: drawSoon,
    close: cleanup,
    send: (command) =>
      request({
        action: "manage",
        ...(info?.connection ? { connection: info.connection } : {}),
        command,
      }),
    peers: () => [...(remote?.remoteParticipants.values() ?? [])],
    layout: (mode) => {
      focusId = ["class", "lesson"].includes(mode) ? undefined : mode;
      if (mode === "lesson") view.collapse();
      else view.expand();
      drawSoon();
      if (focusId)
        requestAnimationFrame(() =>
          main
            .querySelector(".spotlight")
            ?.scrollIntoView({ block: "nearest" }),
        );
    },
  });
  const practice = practicePanel({
    root,
    el,
    button,
    redraw: drawSoon,
    message,
    info: () => info,
    online: (id) => !!remote?.remoteParticipants.has(id),
    local: () => local,
    ready: () => ready && !closed && !paused,
    muteMain: async () => {
      if (inputs.pending("mic") || speech.live())
        throw Error("请先结束当前发言");
      if (local.localParticipant.isMicrophoneEnabled)
        await device("mic", false);
      if (local.localParticipant.isMicrophoneEnabled)
        throw Error("请先关闭课堂麦克风");
    },
    send: (command) =>
      request({ action: "group", connection: info.connection, command }),
  });
  let published,
    screenRequest = 0,
    screenDirty = false,
    screenBusy = false;
  function display(command) {
    if (closed || !ready || paused || !info?.connection)
      return Promise.reject(Error("通话尚未恢复，请稍后重试"));
    return request({ action: "display", connection: info.connection, command });
  }
  function bindTeaching() {
    if (!info.teacher) return;
    const current = info;
    onTeacher?.({
      canTeach: () => current === info && current.rights?.teaching !== false,
      participants: () =>
        info === current && ready && !closed
          ? (info.roster ?? [])
              .filter((p) => remote.remoteParticipants.has(p.id))
              .map(({ id, name }) => ({ id, name }))
          : [],
      dock(slot) {
        if (closed || !ready || current !== info || !slot.isConnected)
          return () => {};
        const detach = view.dock(slot);
        drawSoon();
        return () => {
          detach();
          drawSoon();
        };
      },
      expand() {
        if (ready && current === info) {
          view.expand();
          drawSoon();
        }
      },
      display(command) {
        if (current !== info) return Promise.reject(Error("通话设备已变更"));
        return display(command);
      },
      async sendAudio(track) {
        if (
          info !== current ||
          !ready ||
          closed ||
          paused ||
          current.rights?.teaching === false ||
          track.kind !== "audio"
        )
          throw Error("当前不能同步教材原音");
        const publisher = stage.localParticipant;
        const publication = await publisher.publishTrack(track, {
          name: "lesson-audio",
          source: Track.Source.ScreenShareAudio,
          dtx: false,
          stopMicTrackOnMute: false,
        });
        const stop = () => {
          if (publication.track)
            void publisher
              .unpublishTrack(publication.track, true)
              .catch(() => {});
          track.stop();
        };
        if (current !== info || !ready || closed) {
          stop();
          throw Error("课堂已关闭");
        }
        return stop;
      },
      subscribe(fn) {
        updates.add(fn);
        return () => updates.delete(fn);
      },
    });
  }
  let showing, quizBox;
  const figureView = { full: false, zoom: 1 };
  let boardView, pace;
  function clearSheet() {
    pace = undefined;
    boardView?.stop();
    boardView = undefined;
    quizBox?.stop();
    quizBox = undefined;
    host.classList.remove("writing");
    showing = undefined;
  }
  function dropSlide() {
    figureView.full = false;
    figureView.zoom = 1;
    clearSheet();
    screenRequest++;
    screenDirty = false;
    published = undefined;
    drawSoon();
  }
  async function readDisplay() {
    if (!ready || closed || paused || info.teacher) return;
    // A presenter may leave before the server disconnects the remaining seats.
    // Invalidate locally and wait for a real teacher to return before fetching.
    if (
      ![...remote.remoteParticipants.keys()].some((id) => id.startsWith("t-"))
    ) {
      if (published || screenBusy) dropSlide();
      return;
    }
    if (screenBusy) {
      screenDirty = true;
      return;
    }
    screenBusy = true;
    const id = ++screenRequest;
    try {
      const state = await display({ type: "read" });
      if (!ready || closed || id !== screenRequest) return;
      if (!state?.slide) clearSheet();
      published = state?.slide ? state : undefined;
      drawSoon();
    } catch (e) {
      if (closed || id !== screenRequest) return;
      if ([401, 403, 404, 409, 410].includes(e?.statusCode))
        return unavailable("通话已断开。请重新核对课次和身份。");
      dropSlide();
      message("暂时无法读取老师展示的内容，正在重试。", true);
    } finally {
      screenBusy = false;
      if (screenDirty) {
        screenDirty = false;
        void readDisplay();
      }
    }
  }
  function invalidated(bytes, participant, kind, topic) {
    if (
      !participant &&
      ready &&
      !closed &&
      (topic === "classroom.room.v1" || topic === "classroom.reward.v1")
    ) {
      if (refreshing) checkAgain = true;
      else void pulse();
      return;
    }
    if (
      !participant &&
      ready &&
      !closed &&
      !info.viewer &&
      topic === "classroom.group.v1"
    ) {
      void practice.refresh();
      return;
    }
    if (participant || !ready || closed || topic !== "classroom.display.v1")
      return;
    if (info.teacher) updates.forEach((fn) => fn());
    else void readDisplay();
  }
  function changedParticipant(p) {
    if (!ready || closed || info.teacher || !p?.identity.startsWith("t-"))
      return;
    if (!remote.remoteParticipants.has(p.identity)) {
      dropSlide();
      const me = local.localParticipant;
      if (me.attributes.inviter === p.identity && me.attributes.turn) {
        const turn = me.attributes.turn;
        voiceEpoch++;
        void inputs.set("mic", false).catch(() => {});
        void command("decline", undefined, turn).catch(() => {});
      }
    }
    if (info.projection) void readDisplay();
  }
  let visitExpiry;
  function applyRevision(result) {
    if (info.viewer && typeof result.remainingMs === "number") {
      clearTimeout(visitExpiry);
      visitExpiry = setTimeout(
        () => unavailable("本课旁听授权已到期，请返回课程列表。"),
        Math.max(0, result.remainingMs),
      );
    }
    updateClock(result.timer);
    if (info.teacher) {
      info.canReward = !!result.canReward && !!result.rights?.teaching;
      if (!info.canReward) rewards.reset();
    } else if (!info.viewer && Array.isArray(result.rewards)) {
      info.canRespond = true;
      rewards.show(result.rewards);
    }
    if (result.rights && info.teacher) {
      const changed = info.rights?.teaching !== result.rights.teaching;
      info.rights = result.rights;
      if (changed) updates.forEach((fn) => fn());
      drawSoon();
    }
    practice.heartbeat(result.activity);
    if (!("displayRevision" in result)) return;
    info.projection = true;
    if (info.teacher) {
      if (displayVersion !== result.displayRevision)
        updates.forEach((fn) => fn());
      displayVersion = result.displayRevision;
    } else if (!result.displayRevision) {
      if (published) dropSlide();
    } else if (result.displayRevision !== published?.revision)
      void readDisplay();
  }
  const contentKey = (state) => state?.contentRevision ?? state?.revision;
  function currentSlide() {
    clearSheet();
    showing = published;
    const slide = published.slide;
    const surface = el("div", "sheet");
    const reading = el("div", "reading-pane");
    reading.tabIndex = 0;
    reading.setAttribute("role", "region");
    reading.setAttribute("aria-label", "课堂内容");
    surface.append(reading);
    const prompt = el(
      "div",
      slide.large ? "prompt large" : "prompt",
      slide.text,
    );
    reading.append(el("h3", "", slide.title));
    const article = (published.quiz?.question ?? published.publicQuestion)
      ?.passage;
    if (article) reading.append(el("div", "reading-passage", article));
    reading.append(prompt);
    if (info.viewer && published.publicQuestion) {
      for (const [i, label] of published.publicQuestion.options.entries())
        reading.append(el("p", "", String.fromCharCode(65 + i) + ". " + label));
      if (published.publicQuestion.hint)
        reading.append(el("span", "word-hint", published.publicQuestion.hint));
    }
    if (!slide.figure) {
      figureView.full = false;
      figureView.zoom = 1;
    } else {
      const snapshot = published;
      reading.append(
        lessonFigure({
          view: figureView,
          report:
            info.teacher || info.viewer
              ? undefined
              : (status) =>
                  display({
                    type: "figureLoad",
                    screen: snapshot.screen,
                    status,
                  }).catch(() => {}),
          el,
          button,
          screen: snapshot.screen,
          caption: slide.text,
          display,
          active: () =>
            !closed &&
            ready &&
            showing === snapshot &&
            published?.screen === snapshot.screen,
        }),
      );
    }
    const boardSlot = el("div", "chalkboard");
    boardSlot.hidden = true;
    reading.append(boardSlot);
    boardView = studentBoard({
      el,
      button,
      slot: boardSlot,
      root,
      display,
      current: () => published,
    });
    boardView.show(published);
    if (published.quiz) {
      const snapshot = published;
      quizBox = answerBox({
        el,
        state: published,
        display,
        active: () =>
          !closed &&
          ready &&
          showing === snapshot &&
          published?.screen === snapshot.screen &&
          contentKey(published) === contentKey(snapshot),
        refresh: (result) => {
          if (result) {
            // A previous read may still be in flight. A newer slide must win.
            screenRequest++;
            published = result;
            drawSoon();
          }
          void readDisplay();
        },
      });
      surface.append(quizBox.box);
    }
    if (slide.solution) {
      const answer = el("div", "solution");
      answer.append(
        el("strong", "", "老师已公开答案"),
        el("p", "", slide.solution),
      );
      reading.append(answer);
    }
    if (!info.viewer && !info.teacher && info.canRespond) {
      const snapshot = published;
      pace = paceButtons({
        el,
        button,
        snapshot,
        display,
        active: () =>
          ready &&
          !closed &&
          showing === snapshot &&
          published?.screen === snapshot.screen,
        refresh: () => void readDisplay(),
      });
      reading.append(pace.controls);
    }
    return surface;
  }
  let displayVersion;

  function cleanup() {
    if (closed) return;
    closed = true;
    ready = false;
    document.removeEventListener("fullscreenchange", position);
    window.removeEventListener("pagehide", cleanup);
    release();
    view.destroy();
    host.remove();
    onClosed?.();
    previous?.focus?.();
  }
  function release() {
    clearTimeout(visitExpiry);
    manager.reset();
    rewards.reset();
    readers.close();
    focusId = undefined;
    updateClock(null);
    beforeEntry?.();
    beforeEntry = undefined;
    practice.reset();
    reading.cancel();
    stopMobile?.();
    stopMobile = undefined;
    stopViewport?.();
    stopViewport = undefined;
    host.classList.remove("learner");
    recovery?.close();
    interruptions?.close();
    speech.stop();
    clearInterval(monitorTimer);
    void watch();
    devices?.destroy();
    view.forgetDock();
    devices = undefined;
    inputs = undefined;
    onTeacher?.(undefined);
    updates.clear();
    dropSlide();
    displayVersion = undefined;
    clearInterval(timer);
    clearTimeout(retry);
    for (const room of channels) {
      for (const name of events) room.off(RoomEvent[name], drawSoon);
      room
        .off(RoomEvent.Disconnected, lost)
        .off(RoomEvent.Reconnecting, interrupted)
        .off(RoomEvent.SignalReconnecting, interrupted)
        .off(RoomEvent.Reconnected, reconnected)
        .off(RoomEvent.ParticipantConnected, refreshPeers)
        .off(RoomEvent.DataReceived, invalidated)
        .off(RoomEvent.ParticipantDisconnected, changedParticipant)
        .off(RoomEvent.ParticipantConnected, changedParticipant);
      for (const p of room.localParticipant.trackPublications.values())
        p.track?.stop();
      void room.disconnect().catch(() => {});
    }
    for (const [track, node] of nodes) {
      track.detach(node);
      node.remove();
    }
    nodes.clear();
    layout = undefined;
    channels = [];
    const receipt = info?.connection
      ? command("leave").catch(() => undefined)
      : undefined;
    info = undefined;
    return receipt;
  }
  window.addEventListener("pagehide", cleanup);
  function lost() {
    if (!ready || closed) return;
    unavailable("通话已断开。若已换设备或老师已下课，请返回课表核对。");
  }
  function mediaNode(track) {
    if (nodes.has(track)) return nodes.get(track);
    const node = track.attach();
    node.autoplay = true;
    node.dataset.source = track.source;
    if (track.kind === Track.Kind.Video) {
      node.muted = true;
      prepareInlineVideo(node);
    } else audio.append(node);
    nodes.set(track, node);
    return node;
  }
  function tile(p, label, self = false) {
    let box = layout.tiles.get(p);
    if (!box) {
      box = el("div", "tile" + (self ? " local" : ""));
      layout.tiles.set(p, box);
    }
    const video = p?.getTrackPublication(Track.Source.Camera);
    const picture =
      !self && !info.teacher && receive.active()
        ? keepControl(
            box.firstElementChild,
            el("span", "", "语音优先 · 已暂停接收视频"),
          )
        : video?.track && !video.isMuted
          ? mediaNode(video.track)
          : keepControl(
              box.firstElementChild,
              el("span", "", p ? "摄像头已关闭" : "等待连接"),
            );
    const caption = el(
      "b",
      "",
      label + (p?.isMicrophoneEnabled ? " · 麦克风开" : ""),
    );
    placeChildren(box, [picture, keepControl(box.lastElementChild, caption)]);
    return box;
  }
  function drawSoon() {
    if (!ready || closed || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (ready && !closed) draw();
    });
  }
  function choice(...buttons) {
    const row = el("div", "choices");
    row.append(...buttons);
    return row;
  }
  async function device(kind, enabled) {
    if (kind === "mic" && enabled && practice.locked())
      return message("请先退出小组，再开启课堂麦克风。", true);
    if (!navigator.mediaDevices?.getUserMedia)
      return message("请使用 HTTPS 或本机浏览器打开教室。", true);
    const current = inputs;
    try {
      await current.set(kind, enabled);
    } catch (e) {
      if (enabled && current === inputs)
        reportIncident(
          kind === "mic" ? "mic_unavailable" : "camera_unavailable",
        );
      throw e;
    }
    if (current === inputs) message("");
  }
  async function manage(action, target, turn, practice, handTicket) {
    if (paused && !["mute", "muteAll", "decline"].includes(action))
      throw Error("通话尚未恢复，请稍后重试");
    if (busy) throw Error("请等待上一项操作完成");
    busy = true;
    try {
      const result = await command(action, target, turn, practice, handTicket);
      if (action === "invite" && target && !practice) picks.called(target);
      if (result?.partial)
        message("部分学生尚未静音，请再次点击全班静音。", true);
      else if (result?.disconnectPending)
        message("正在收回全班发言权限，系统会自动重试。", true);
      else message("");
      return result;
    } finally {
      busy = false;
    }
  }
  async function acceptClass(turn) {
    const admission = info;
    const me = local.localParticipant;
    const permitted = () =>
      !closed &&
      ready &&
      !paused &&
      admission === info &&
      me.attributes.turn === turn &&
      ["class-invited", "class-accepted"].includes(me.attributes.voice) &&
      [...stage.remoteParticipants.keys()].some((id) => id.startsWith("t-"));
    try {
      await speech.start({
        url: info.url,
        turn,
        deviceId: local.getActiveDevice("audioinput"),
        permitted,
        admit: () => manage("acceptClass", undefined, turn),
      });
    } catch (error) {
      if (permitted())
        await command("decline", undefined, turn).catch(() => {});
      throw error;
    }
  }
  function endClass(turn) {
    speech.stop();
    return manage("decline", undefined, turn);
  }
  let voiceEpoch = 0;
  async function accept(turn) {
    const epoch = voiceEpoch;
    const admission = info;
    await manage("accept", undefined, turn);
    try {
      // Permission updates may arrive after the RPC response.
      for (
        let n = 0;
        n < 40 &&
        !closed &&
        ready &&
        admission === info &&
        local.localParticipant.attributes.voice !== "accepted";
        n++
      )
        await new Promise((resolve) => setTimeout(resolve, 50));
      if (closed || !ready || admission !== info) return;
      if (
        paused ||
        epoch !== voiceEpoch ||
        local.localParticipant.attributes.voice !== "accepted" ||
        local.localParticipant.attributes.turn !== turn
      )
        throw Error("邀请已失效");
      await device("mic", true);
    } catch (e) {
      if (admission === info && ready) await manage("decline", undefined, turn);
      throw e;
    }
  }
  async function callOnStudent(ticket) {
    // The persistent button must pick from the current class, not its first draw.
    const students = [...remote.remoteParticipants.values()].filter((p) =>
      p.identity.startsWith("s-"),
    );
    const picked = ticket ? raisedHands(students)[0] : picks.pick(students);
    if (!picked) return message("当前没有可邀请的学生");
    if (
      ticket &&
      (picked.identity !== ticket.identity ||
        picked.attributes.handTicket !== ticket.handTicket)
    )
      return message("举手顺序已更新，请重新选择。");
    await manage(
      "invite",
      picked.identity,
      undefined,
      undefined,
      picked.attributes.handTicket,
    );
  }
  function createLayout() {
    const left = el("aside");
    const panel = el("article");
    const grid = el("div", "grid" + (info.teacher ? "" : " viewer"));
    const note = el(
      "small",
      "",
      "仅在你主动开启时采集设备。退出通话不办理下课或扣课。",
    );
    const line = el("div", "line");
    if (info.teacher) {
      line.append(el("h3", "", "课堂管理"));
      panel.append(line);
    }
    panel.append(grid);
    main.classList.remove("presenting");
    main.replaceChildren(left, panel);
    return {
      left,
      panel,
      grid,
      note,
      line,
      tiles: new Map(),
      cards: new Map(),
    };
  }
  function draw() {
    devices?.update();
    const focus = root.activeElement?.textContent;
    const focusedStudent =
      root.activeElement?.closest(".card")?.dataset.identity;
    const scroll = main.querySelector(".grid")?.scrollLeft || 0;
    const me = local.localParticipant,
      people = [...remote.remoteParticipants.values()].filter((p) =>
        p.identity.startsWith(info.teacher ? "s-" : "t-"),
      );
    if (
      !info.teacher &&
      me.attributes.voice !== "accepted" &&
      me.isMicrophoneEnabled
    ) {
      me.getTrackPublication(Track.Source.Microphone)?.track?.stop();
      void inputs.set("mic", false).catch(() => {});
    }
    speech.check();
    const broadcast = [...stage.remoteParticipants.values()].filter(
      (p) =>
        p.identity.startsWith("v-") &&
        !speech.own(p.identity) &&
        p.isMicrophoneEnabled,
    );
    const current = new Set();
    if (!paused && (info.teacher || people.length)) {
      for (const p of broadcast) {
        const mic = p.getTrackPublication(Track.Source.Microphone);
        if (!mic?.track || mic.isMuted || mic.kind !== Track.Kind.Audio)
          continue;
        current.add(mic.track);
        mediaNode(mic.track).dataset.classVoice = "true";
      }
    }
    for (const p of [me, ...people]) {
      if (!info.teacher && p !== me && !paused)
        receive.apply(p.trackPublications.values());
      for (const pub of p.trackPublications.values()) {
        if (!pub.track) continue;
        current.add(pub.track);
        if (p !== me && pub.kind === Track.Kind.Audio) mediaNode(pub.track);
      }
    }
    for (const [track, node] of nodes)
      if (!current.has(track)) {
        track.detach(node);
        node.remove();
        nodes.delete(track);
      }
    const reconnecting = channels.some((r) => r.state !== "connected");
    const hands = raisedHands(people);
    const queue = new Map(hands.map((p, index) => [p, index + 1]));
    const compact = view.compact();
    const docked = view.docked() && info.teacher;
    const text = info.teacher
      ? compact || docked
        ? "在线 " + people.length + " · 举手 " + hands.length
        : "学生在线 " + people.length + " 人 · 举手 " + hands.length + " 人"
      : people.length
        ? "教师在线"
        : "等待教师进入";
    const name = el("div");
    const observers = [...stage.remoteParticipants.values()].map(
      (p) => p.identity.split("-")[0],
    );
    const watching = [
      ["supervisor", "主管巡课"],
      ["parent", "家长旁听"],
      ["trial", "学生试听"],
    ].flatMap(([id, label]) => {
      const count = observers.filter((p) => p === id).length;
      return count ? [label + " " + count + " 人"] : [];
    });
    const signal = signalLabel(channels);
    const speaking = speech.live()
      ? " · 全班能听见你"
      : broadcast.length
        ? " · 同学正在发言"
        : "";
    name.append(
      el("h2", "", title),
      el(
        "small",
        "",
        reconnecting
          ? "正在重新连接…"
          : text +
              speaking +
              (signal === "网络较弱"
                ? info.teacher || receive.active()
                  ? " · 网络较弱"
                  : " · 网络较弱，可在设备中开启语音优先"
                : "") +
              (watching.length ? " · " + watching.join(" · ") : ""),
      ),
    );
    if ((compact || docked) && info.teacher && hands.length)
      name.className = "waiting";
    if (docked) {
      name.setAttribute("role", "status");
      if (hands.length && !reconnecting) {
        // Find the current first raised hand at click time, even after a redraw.
        name.replaceChildren(
          button(
            "举手 " + hands.length + " / 在线 " + people.length,
            () => {
              if (view.tools()) view.toggleTools();
              drawSoon();
              requestAnimationFrame(() => {
                const raised = main.querySelector(
                  '.card[data-first-hand="true"]',
                );
                raised?.scrollIntoView({ block: "nearest", inline: "nearest" });
                raised?.querySelector("button")?.focus({ preventScroll: true });
              });
            },
            "primary",
          ),
        );
        if (speaking || signal === "网络较弱")
          name.append(
            el(
              "small",
              "",
              [speaking.slice(3), signal === "网络较弱" ? signal : ""]
                .filter(Boolean)
                .join(" · "),
            ),
          );
      }
    }
    const tools = button(
      view.tools() ? "显示学生" : "仅工具条",
      view.toggleTools,
    );
    tools.title = "只切换学生画面显示，保留当前音视频和举手提醒";
    const controls = docked
      ? choice(
          button(view.tools() ? "显示学生" : "收起视频", view.toggleTools),
          button("展开", view.expand),
        )
      : compact
        ? choice(
            button("换边", view.switchSide),
            ...(info.teacher ? [tools] : []),
            button("展开课堂", view.expand),
          )
        : choice(
            button("设备", () => devices.open()),
            button(host.classList.contains("light") ? "深色" : "浅色", () =>
              host.classList.toggle("light"),
            ),
            button(view.hasDock() ? "返回课件" : "收起", view.collapse),
            button("退出通话", cleanup, "danger"),
          );
    placeChildren(header, [
      keepControl(header.firstElementChild, name),
      keepControl(header.lastElementChild, controls),
    ]);
    layout ??= createLayout();
    const { left, panel, grid, note, line, tiles, cards } = layout;
    const present = !info.teacher && !!published?.slide;
    left.classList.toggle("preview-on", me.isCameraEnabled);
    const localTile = tile(me, "我", true);
    placeChildren(left, present ? [grid, localTile, note] : [localTile, note]);
    const connected = new Set(people);
    for (const p of tiles.keys())
      if (p !== me && !connected.has(p)) {
        tiles.delete(p);
        cards.delete(p);
      }
    const entries = [];
    const inClassTurn = people.some((p) =>
      p.attributes.voice?.startsWith("class-"),
    );
    const round = reading.state();
    if (info.teacher) {
      const blocked =
        !people.length ||
        paused ||
        people.some(
          (p) => p.attributes.voice && p.attributes.voice !== "quiet",
        );
      const management =
        info.rights?.voice === false
          ? choice()
          : practice.active()
            ? choice(
                practice.menu(),
                button("全班静音", () => manage("muteAll"), "danger", paused),
              )
            : round
              ? choice()
              : choice(
                  button(
                    "随机点名",
                    () => callOnStudent(),
                    "",
                    paused ||
                      people.every(
                        (p) =>
                          p.attributes.voice && p.attributes.voice !== "quiet",
                      ),
                  ),
                  button(
                    "全班静音",
                    () => manage("muteAll"),
                    "",
                    !people.length,
                  ),
                  button(
                    "全班齐读",
                    () => reading.start("chorus"),
                    "",
                    blocked,
                  ),
                  button(
                    "逐个跟读",
                    () => reading.start("follow", focusId),
                    "",
                    blocked,
                  ),
                  ...(info.classVoice && info.rights?.voice
                    ? [
                        button(
                          "轮流朗读",
                          () =>
                            readers.open(
                              focusId ??
                                raisedHands(studentsOnline())[0]?.identity,
                            ),
                          "",
                          blocked,
                        ),
                      ]
                    : []),
                  ...(info.projection ? [practice.menu()] : []),
                );
      if (
        info.rights?.voice !== false &&
        !round &&
        !practice.active() &&
        hands.length
      ) {
        const {
          identity,
          attributes: { handTicket },
        } = hands[0];
        const next =
          info.roster?.find((row) => row.id === identity)?.name || "学员";
        const invite = button(
          "邀请下一位",
          () => callOnStudent({ identity, handTicket }),
          "primary",
          blocked,
        );
        invite.dataset.request = handTicket || identity;
        const label = el(
          "small",
          "practice",
          "轮到 " + next + (blocked ? " · 请先结束当前发言或邀请" : ""),
        );
        management.append(invite, label);
      }
      if (round) {
        const chorus = round.mode === "chorus";
        const publicReading = round.mode === "reading";
        const id = round.ids[round.index];
        const name = info.roster?.find((row) => row.id === id)?.name ?? "学员";
        const opened = people.filter(
          (p) => p.attributes.practice === round.mode && p.isMicrophoneEnabled,
        ).length;
        const label = chorus
          ? "齐读 · 已开麦 " + opened + " / " + round.ids.length
          : id
            ? (publicReading ? "轮读 " : "跟读 ") +
              (round.index + 1) +
              " / " +
              round.ids.length +
              " · " +
              name
            : "本轮已结束";
        const state = el(
          "small",
          "practice",
          label +
            (round.skipped ? " · " + round.skipped + " 次未能邀请" : "") +
            (round.pending ? " · 邀请中" : ""),
        );
        state.setAttribute("role", "status");
        management.append(state);
        if (!chorus && id) {
          const pupil = people.find((p) => p.identity === id);
          const voice = pupil?.attributes.voice;
          if (!round.pending)
            state.append(
              document.createTextNode(
                " · " +
                  (!pupil
                    ? "已离开"
                    : voice?.endsWith("invited")
                      ? "等待确认"
                      : voice?.endsWith("accepted")
                        ? "已接受"
                        : "等待再次邀请"),
              ),
            );
          management.append(
            button(
              "再读一次",
              reading.repeat,
              "",
              !pupil || round.pending || round.ending || paused,
            ),
          );
        }
        if (!chorus && round.index + 1 < round.ids.length)
          management.append(
            button(
              "下一位",
              reading.next,
              "primary",
              round.pending || round.ending || paused,
            ),
          );
        management.append(
          button(
            round.ending ? "正在静音…" : "结束并全班静音",
            reading.end,
            "danger",
            round.ending,
          ),
        );
      }
      if (info.rights) {
        if (info.canReward)
          management.append(
            button("课堂鼓励", rewards.open, "", paused || !people.length),
          );
        management.append(button("课堂管理", manager.open, "", paused));
        if (focusId)
          management.append(
            button("取消放大", () => {
              focusId = undefined;
              drawSoon();
            }),
          );
      }
      // A hand update must not detach a different command under a finger.
      const bar = line.children[1];
      if (bar) {
        const existing = [...bar.children];
        placeChildren(
          bar,
          [...management.children].map(
            (next) => existing.find((prev) => prev.isEqualNode(next)) ?? next,
          ),
        );
      } else line.append(management);
    }
    if (!people.length)
      entries.push(
        el(
          "p",
          "status",
          info.teacher
            ? "等待本课学生进入。可以先检查摄像头和麦克风。"
            : "教师进入后将在这里显示画面。",
        ),
      );
    for (const p of people) {
      if (!info.teacher) {
        entries.push(tile(p, "授课教师"));
        continue;
      }
      const card = cards.get(p) ?? el("div", "card");
      cards.set(p, card);
      card.classList.toggle("raised", p.attributes.hand === "yes");
      card.classList.toggle("spotlight", p.identity === focusId);
      // Preserve media nodes and their streams while moving cards visually.
      card.style.order =
        p.identity === focusId
          ? "-10000"
          : queue.has(p)
            ? String(queue.get(p) - hands.length - 1)
            : "";
      card.dataset.firstHand = String(p === hands[0]);
      const label =
        info.roster?.find((row) => row.id === p.identity)?.name || "学员";
      const picture = tile(
        p,
        label +
          (queue.has(p) ? " · 举手 · 第 " + queue.get(p) + " 位" : "") +
          (["poor", "lost"].includes(p.connectionQuality) ? " · 网络较弱" : ""),
      );
      const voice = p.attributes.voice;
      const commands = [];
      if (info.rights?.voice === false) {
        commands.push(el("small", "", "发言管理未授权"));
      } else if (voice === "class-invited" || voice === "class-accepted") {
        commands.push(
          button(
            voice === "class-invited" ? "取消全班邀请" : "结束全班发言",
            () => manage("mute", p.identity),
            "danger",
          ),
        );
      } else if (voice === "accepted" || voice === "invited") {
        commands.push(
          button(voice === "invited" ? "取消邀请" : "静音", () =>
            manage("mute", p.identity),
          ),
        );
      } else if (!round && !practice.active()) {
        commands.push(
          button(
            "邀请发言",
            () => manage("invite", p.identity),
            p.attributes.hand === "yes" ? "primary" : "",
          ),
        );
        if (info.classVoice && !compact && (!voice || voice === "quiet"))
          commands.push(
            button(
              "邀请向全班发言",
              () => manage("inviteClass", p.identity),
              "",
              inClassTurn,
            ),
          );
      }
      placeChildren(card, [
        picture,
        ...commands.map((command, i) =>
          keepControl(card.children[i + 1], command),
        ),
      ]);
      card.dataset.identity = p.identity;
      entries.push(card);
    }
    if (focusId) {
      const at = entries.findIndex((card) => card.dataset.identity === focusId);
      if (at < 0) focusId = undefined;
      else entries.unshift(...entries.splice(at, 1));
    }
    placeChildren(grid, entries);
    if (present) {
      // Keep IME composition, focus and the student's draft during media changes.
      if (
        showing?.screen === published.screen &&
        contentKey(showing) === contentKey(published) &&
        showing.quiz?.mine === published.quiz?.mine &&
        showing.quiz?.mark === published.quiz?.mark &&
        showing.quiz?.automatic === published.quiz?.automatic &&
        showing.quiz?.showcase?.grant === published.quiz?.showcase?.grant &&
        showing.quiz?.showcase?.state === published.quiz?.showcase?.state &&
        showing.quiz?.showcase?.value === published.quiz?.showcase?.value &&
        main.querySelector(".sheet")
      ) {
        // A board publication updates only the drawing, never the answer form.
        const boardSlot = main.querySelector(".chalkboard");
        const focused = root.activeElement;
        const writing = focused?.closest(".answer-box");
        const revision = boardSlot?.dataset.revision;
        boardView?.show(published);
        pace?.update(published.pace);
        if (writing && revision !== boardSlot?.dataset.revision)
          requestAnimationFrame(() => {
            if (root.activeElement === focused)
              focused.scrollIntoView({ block: "nearest" });
          });
      } else {
        const changed = published.screen !== showing?.screen;
        const scrollTop = panel.querySelector(".reading-pane")?.scrollTop ?? 0;
        const reveal = published.slide.solution && !showing?.slide?.solution;
        panel.replaceChildren(currentSlide());
        main.classList.add("presenting");
        const reading = panel.querySelector(".reading-pane");
        reading.scrollTop = reveal
          ? reading.scrollHeight
          : changed
            ? 0
            : scrollTop;
        if (changed) main.scrollTop = 0;
      }
    } else {
      clearSheet();
      main.classList.remove("presenting");
      if (grid.parentElement !== panel) panel.replaceChildren(grid);
    }
    const actions = choice();
    if (!remote.canPlaybackAudio || !stage.canPlaybackAudio)
      actions.append(
        button(
          "开启声音",
          () =>
            Promise.all(
              [...new Set([remote, stage])].map((r) =>
                r.startAudio().catch((e) => {
                  reportIncident("audio_playback");
                  throw e;
                }),
              ),
            ),
          "primary",
        ),
      );
    if (!info.viewer)
      actions.append(
        button(
          me.isCameraEnabled ? "关闭摄像头" : "开启摄像头",
          () => device("camera", !me.isCameraEnabled),
          "",
          inputs.pending("camera"),
        ),
      );
    if (info.viewer) {
      actions.append(button("退出旁听", cleanup, "danger"));
    } else if (info.teacher && !practice.locked())
      actions.append(
        button(
          me.isMicrophoneEnabled ? "关闭麦克风" : "开启麦克风",
          () => device("mic", !me.isMicrophoneEnabled),
          "primary",
          inputs.pending("mic"),
        ),
      );
    else if (info.teacher || practice.active()) {
      // Only the separate group control can publish to the breakout room.
    } else if (me.attributes.voice === "class-invited") {
      const { turn } = me.attributes;
      actions.append(
        button(
          "同意向全班开麦",
          () => acceptClass(turn),
          "primary",
          !turn || busy || paused,
        ),
        button("暂不发言", () => endClass(turn)),
      );
    } else if (me.attributes.voice === "class-accepted") {
      const { turn } = me.attributes;
      actions.append(button("结束全班发言", () => endClass(turn), "danger"));
    } else if (me.attributes.voice === "invited") {
      const { turn } = me.attributes;
      actions.append(
        button(
          "接受并开麦",
          () => accept(turn),
          "primary",
          !turn || busy || paused || inputs.pending("mic"),
        ),
        button("暂不发言", () => manage("decline", undefined, turn)),
      );
    } else if (me.attributes.voice === "accepted") {
      const { turn } = me.attributes;
      actions.append(
        button(
          "结束发言",
          async () => {
            await device("mic", false);
            await manage("decline", undefined, turn);
          },
          "primary",
        ),
      );
    } else {
      const raised = me.attributes.hand === "yes";
      actions.append(
        button(
          raised ? "取消举手" : "举手",
          () => manage(raised ? "lower" : "hand"),
          "primary",
        ),
      );
    }
    let hint = "发言需老师邀请并由你确认。摄像头只给老师看。";
    if (info.teacher)
      hint = round
        ? round.mode === "reading"
          ? "学生同意后全班可听见朗读。点击下一位先结束当前发言。"
          : "跟读和齐读由学生确认开麦，只有老师能听见。"
        : info.classVoice
          ? "邀请发言仅老师听见。向全班发言只公开声音。"
          : "学生只接收授课端的音视频。";
    else if (me.attributes.voice === "class-invited")
      hint = "老师邀请你向全班发言。全班能听见你，摄像头仍只给老师看。";
    else if (me.attributes.voice === "class-accepted")
      hint = speech.live()
        ? "全班能听见你，摄像头只给老师看。"
        : "正在准备全班发言，可以随时结束。";
    else if (
      me.attributes.voice === "invited" ||
      me.attributes.voice === "accepted"
    )
      hint =
        (me.attributes.practice === "chorus"
          ? "全班齐读 · "
          : me.attributes.practice === "follow"
            ? "逐个跟读 · "
            : "") +
        (me.attributes.voice === "invited"
          ? "老师邀请你发言，接受后仅老师能听见。"
          : "正在发言，仅老师能听见。");
    else if (me.attributes.hand === "yes") hint = "已举手，等待老师邀请。";
    const groupMessage = practice.footer(actions);
    if (groupMessage) hint = groupMessage;
    if (info.viewer)
      hint =
        { parent: "家长旁听", supervisor: "主管巡课", trial: "学生试听" }[
          info.viewer
        ] + " · 仅可接收公开内容，身份已提示师生。";
    if (info.teacher && info.rights && !info.rights.owner)
      hint =
        "助教 · " +
        (info.rights.voice ? "可管理发言" : "未授权管理发言") +
        " · " +
        (info.rights.teaching ? "可展示教学" : "未授权教学展示");
    const consent = el(
      "small",
      !info.teacher && me.attributes.voice?.endsWith("invited")
        ? "consent"
        : "",
      hint,
    );
    consent.setAttribute("role", "status");
    // Equal button labels from two different invitations are not equivalent.
    // A new turn always requires a fresh, explicit press.
    const turn = practice.id() || me.attributes.turn;
    const sameTurn = layout.turn === turn && layout.participant === me;
    placeChildren(footer, [
      keepControl(footer.firstElementChild, consent),
      sameTurn ? keepControl(footer.lastElementChild, actions) : actions,
    ]);
    layout.turn = turn;
    layout.participant = me;
    if (scroll && compact && !hands.length) grid.scrollLeft = scroll;
    if (focus && !root.activeElement?.closest(".settings"))
      [...shell.querySelectorAll("button")]
        .find(
          (b) =>
            b.textContent === focus &&
            b.closest(".card")?.dataset.identity === focusedStudent,
        )
        ?.focus({ preventScroll: true });
  }
  let retry,
    failures = 0,
    paused = false,
    interruptions,
    reportedAt = 0,
    serverWarning = false;
  let recovery,
    interruptionNumber = 0,
    checkAgain = false;
  function warnConnection(text) {
    serverWarning = true;
    message(text, true);
  }
  function interrupted() {
    if (closed || !ready || !recovery.interrupt()) return;
    interruptionNumber++;
    paused = true;
    practice.reset();
    speech.stop();
    dropSlide();
    voiceEpoch++;
    if (!info.teacher) void inputs?.set("mic", false).catch(() => {});
    warnConnection("连接中断，正在恢复本课…");
    interruptions.mark();
    drawSoon();
  }
  function delayedRecovery() {
    if (!ready || closed || !paused || !recovery.pending()) return;
    const previous = info,
      watch = recovery;
    reportIncident("recovery_delayed");
    warnConnection(
      "网络恢复较慢，可切换网络后重新进入。重进后摄像头和麦克风保持关闭。",
    );
    banner.append(
      button(
        "重新进入本课",
        () => {
          if (!ready || closed || info !== previous || !watch.pending()) return;
          unavailable("正在结束旧连接并重新核对本课资格…", true);
        },
        "primary",
      ),
    );
  }
  function reconnected() {
    if (!closed && ready) recovery.connected();
  }
  function refreshPeers() {
    if (ready && info.teacher && !closed) {
      clearTimeout(retry);
      retry = setTimeout(pulse, 350);
    }
  }
  let callAttempt = 0;
  function unavailable(text, restart = false) {
    if (!ready || closed) return;
    ready = false;
    const previousAttempt = callAttempt;
    const receipt = release();
    view.expand();
    header.replaceChildren(el("h2", "", title), button("返回", cleanup));
    const retrySeat = () =>
      main.replaceChildren(
        choice(button("重新进入", () => start(), "primary")),
      );
    if (restart) main.replaceChildren();
    else retrySeat();
    footer.replaceChildren();
    message(text, true);
    void receipt?.then((result) => {
      if (closed || ready || previousAttempt !== callAttempt) return;
      if (
        !(
          result?.ended ||
          result?.cancelled ||
          result?.accessChanged ||
          result?.replaced
        )
      ) {
        // Never reuse the previous credentials or accept a device takeover
        // automatically. A delayed or missing receipt requires user action.
        if (restart) {
          if (result?.ok) void start();
          else {
            message("旧连接尚未确认关闭，请检查网络后重试。", true);
            retrySeat();
          }
        }
        return;
      }
      message(
        result.ended
          ? "本次课已结束，通话已断开。"
          : result.cancelled
            ? "本次课已取消，通话已断开。"
            : result.replaced
              ? "其他设备已接管本次通话，当前设备的通话已断开。"
              : "本课远程安排或授课资格已变化，通话已断开。请返回核对。",
      );
      main.replaceChildren(choice(button("返回课程", cleanup, "primary")));
    });
  }
  async function pulse() {
    if (
      closed ||
      !ready ||
      refreshing ||
      recovery.pending() ||
      channels.some((c) => c.state !== "connected")
    )
      return;
    refreshing = true;
    clearTimeout(retry);
    const run = info,
      at = interruptionNumber;
    const superseded = () =>
      closed ||
      !ready ||
      info !== run ||
      recovery.pending() ||
      at !== interruptionNumber;
    try {
      if (!(await interruptions.confirm()) || superseded()) return;
      const result = await command("pulse");
      if (superseded()) return;
      if (paused) {
        paused = false;
        drawSoon();
      }
      reportedAt = Date.now();
      failures = 0;
      applyRevision(result);
      if (serverWarning) {
        message("");
        serverWarning = false;
      }
      if (
        info.teacher &&
        JSON.stringify(result.roster) !== JSON.stringify(info.roster)
      ) {
        info.roster = result.roster;
        drawSoon();
      }
    } catch (e) {
      if (superseded()) return;
      if ([401, 403, 404, 409, 410].includes(e?.statusCode)) {
        unavailable("通话已断开。连接已失效，请核对课次和登录状态。");
      } else if (Date.now() - reportedAt > 35000) {
        unavailable(
          "长时间未能连接课堂服务，已关闭音视频。请检查网络后重新进入。",
        );
      } else {
        warnConnection("正在重新核对课堂连接，请检查网络。");
        retry = setTimeout(pulse, Math.min(8000, 2000 * ++failures));
      }
    } finally {
      refreshing = false;
      if (checkAgain) {
        checkAgain = false;
        void pulse();
      }
    }
  }
  async function start(challenge) {
    callAttempt++;
    header.replaceChildren(el("h2", "", title), button("取消", cleanup));
    main.replaceChildren();
    message("正在核对课次和身份…");
    header.querySelector("button")?.focus({ preventScroll: true });
    try {
      const v = await request({
        action: "join",
        ...(challenge ? { takeover: true, challenge } : {}),
      });
      if (closed) {
        if (v.connection)
          await request({ action: "leave", connection: v.connection });
        return;
      }
      if (v.confirmTakeover) {
        message("本账号已在另一窗口或设备连接，接管后原连接会退出。");
        main.append(
          choice(
            button("接管通话", () => start(v.challenge), "primary"),
            button("返回", cleanup),
          ),
        );
        return;
      }
      info = v;
      stage = new Room({ adaptiveStream: true, dynacast: true });
      floor = new Room({ adaptiveStream: true, dynacast: true });
      channels = [stage, floor];
      paused = false;
      recovery = channelRecovery(
        () =>
          !closed &&
          ready &&
          info === v &&
          channels.every((c) => c.state === "connected"),
        () => {
          if (refreshing) checkAgain = true;
          else void pulse();
        },
        delayedRecovery,
      );
      failures = 0;
      serverWarning = false;
      checkAgain = false;
      interruptions = reportInterruptions(() =>
        request({ action: "interrupted", connection: v.connection }),
      );
      local = v.teacher ? stage : floor;
      remote = v.teacher ? floor : stage;
      for (const room of channels) {
        for (const name of events) room.on(RoomEvent[name], drawSoon);
        room.on(RoomEvent.Disconnected, lost);
        room
          .on(RoomEvent.Reconnecting, interrupted)
          .on(RoomEvent.SignalReconnecting, interrupted)
          .on(RoomEvent.ParticipantConnected, refreshPeers)
          .on(RoomEvent.Reconnected, reconnected);
      }
      remote.on(RoomEvent.DataReceived, invalidated);
      remote.on(RoomEvent.ParticipantDisconnected, changedParticipant);
      remote.on(RoomEvent.ParticipantConnected, changedParticipant);
      await Promise.all([
        connectMedia(stage, v.url, v.stage),
        connectMedia(floor, v.url, v.floor),
      ]);
      if (closed) {
        await Promise.all(channels.map((r) => r.disconnect()));
        return;
      }
      const verified = await command("pulse");
      reportedAt = Date.now();
      if (closed) return;
      if (info.teacher && verified.roster) info.roster = verified.roster;
      ready = true;
      if (!info.teacher) {
        host.classList.add("learner");
        stopViewport = followStudentViewport(host, root);
        stopMobile = watchMobileSession(document, {
          stale: () => Date.now() - reportedAt > 45000,
          verify: async () => {
            const seen = reportedAt;
            await pulse();
            return ready && !closed && info === v && reportedAt > seen;
          },
          resume: () =>
            Promise.all(
              [...new Set([remote, stage])].map((r) => r.startAudio()),
            ),
          leave: () =>
            unavailable("离开页面时间较长，已关闭音视频，请重新进入教室。"),
        });
      }
      inputs = inputTracks({
        local,
        teacher: v.teacher,
        active: () => !closed && ready && !paused && info === v,
        changed: drawSoon,
      });
      devices = devicePanel({
        preference: info.teacher ? undefined : receive,
        root,
        el,
        button,
        local,
        inputs,
        receivers: [remote, stage],
        channels,
        publicMic: () =>
          local.localParticipant.attributes.voice === "class-accepted",
      });
      monitorTimer = setInterval(monitor, 2000);
      applyRevision(verified);
      bindTeaching();
      message("");
      draw();
      timer = setInterval(() => {
        if (
          (paused ||
            refreshing ||
            channels.some((c) => c.state !== "connected")) &&
          Date.now() - reportedAt > 45000
        ) {
          unavailable("通话已断开。连接长时间未恢复，请检查网络后重新进入。");
        } else void pulse();
      }, 12000);
    } catch (e) {
      if (closed) return;
      reportIncident("signal_failed");
      release();
      message(
        e?.message?.match(/^[\u4e00-\u9fff]/)
          ? e.message
          : "暂时无法进入教室，请检查课次状态和音视频服务。",
        true,
      );
      main.replaceChildren(
        choice(
          button("重试", () => start(), "primary"),
          button("返回", cleanup),
        ),
      );
    }
  }
  let beforeEntry;
  if (managementOnly) manager.open();
  else if (preflight)
    beforeEntry = deviceCheck({
      el,
      button,
      request,
      main,
      header,
      close: cleanup,
    });
  else if (waitForStart)
    beforeEntry = waitingRoom({
      el,
      button,
      request,
      main,
      header,
      title,
      join: () => void start(),
      close: cleanup,
    });
  else void start();
  return cleanup;
}
