const { Room, RoomEvent } = LivekitClient;
const teacher = location.port === "17900";
let closeCall;
const embedded = self !== top;
const room = new Room();
const role = teacher ? "教师端" : "学生端";
let access = location.hash.slice(1),
  pos = 0,
  state,
  studentUrl,
  frame,
  busy = false,
  toast,
  playback,
  remoteWindow;
let deliveryCount = 0;
const other = teacher ? "student" : "teacher";
document.body.classList.add(teacher ? "standalone" : "studentView");
if (embedded) document.body.classList.add("embedded");
$("title").textContent = "初一英语 · " + role;
document.title = role + " · 本机互动课堂";
$("logo").innerHTML = icon("book", 24);
function notice(t) {
  clearTimeout(toast);
  $("notice").textContent = t;
  toast = setTimeout(() => ($("notice").textContent = ""), 2800);
}
async function post(path, body = {}) {
  const response = await fetch("/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Lab-Access": access },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  });
  if (response.status === 401)
    throw Error("本节体验已过期，请从教师端新开一节课。");
  if (path === "audio" && response.ok) return response.blob();
  if (![409, 410].includes(response.status) && !response.ok)
    throw Error("本机连接异常，请重试。");
  return { status: response.status, value: await response.json() };
}
function updateStatus() {
  const ready = room.state === "connected";
  const online = room.remoteParticipants.has(other);
  $("status").textContent = state?.ended
    ? "已下课"
    : ready
      ? online
        ? "师生已连接"
        : teacher
          ? "等待学生进入"
          : "等待教师返回"
      : "连接已中断";
  $("status").classList.toggle(
    "wait",
    !ready || !online || Boolean(state?.ended),
  );
}
function tools() {
  $("tools").innerHTML =
    (teacher && state && !state.ended
      ? btn("rtc", "连接音视频", "soft small")
      : "") +
    btn("theme", "", "micro", "moon", 'aria-label="切换主题"') +
    (teacher && !frame && studentUrl && !state?.ended
      ? btn("embed", "恢复同屏", "soft small")
      : "") +
    (teacher && state && !state.ended
      ? btn("end", "结束课堂", "danger small")
      : "");
}
function mount() {
  if (!teacher || state?.ended || !studentUrl || frame) return;
  if (remoteWindow && !remoteWindow.closed) {
    remoteWindow.postMessage(
      { type: "return-to-frame", access: new URL(studentUrl).hash.slice(1) },
      new URL(studentUrl).origin,
    );
  }
  frame = document.createElement("iframe");
  frame.allow = "camera; microphone; autoplay";
  frame.src = studentUrl;
  frame.title = "学生课堂";
  $("preview").append(frame);
  $("preview").hidden = false;
  document.body.classList.replace("standalone", "paired");
  tools();
}
function detach() {
  const popup = window.open(studentUrl, "_blank", "popup,width=470,height=810");
  if (!popup) return notice("浏览器未允许弹窗，可继续同屏操作。");
  popup.opener = null;
  frame.remove();
  frame = null;
  $("preview").hidden = true;
  document.body.classList.replace("paired", "standalone");

  remoteWindow = popup;
  tools();
}
function controls(s) {
  if (teacher)
    return `<div class="actions">
 ${btn("show", s.shown ? "隐藏释义" : s.mode === "quiz" ? "公布答案" : "公开释义", "soft", "eye")}
 ${btn("quiz", s.mode === "quiz" ? "结束检测" : "发起检测", "soft", "quiz")}
 ${btn("follow", s.mode === "follow" ? "结束跟读" : "邀请跟读", "soft", "mic")}</div>
 ${s.hand ? '<div class="signal"><b>学生举手了</b>' + btn("clearHand", "回应举手", "small primary") + "</div>" : ""}
 <div class="line foot">${btn("prev", "上一个", "", "prev", !pos ? "disabled" : "")}<small>切词后重新隐藏释义和答案</small>${btn("next", "下一个", "primary", "next", pos === s.count - 1 ? "disabled" : "")}</div>`;
  return (
    '<div class="actions">' +
    btn("rtc", "连接音视频", "soft") +
    btn(
      "hand",
      s.hand ? "取消举手" : "举手",
      s.hand ? "soft" : "primary",
      "hand",
    ) +
    (s.mode === "follow"
      ? btn(
          "done",
          s.followed ? "已完成" : "跟读完成",
          "soft",
          "check",
          s.followed ? "disabled" : "",
        )
      : btn("play", "再听一次", "soft", "sound")) +
    "</div>"
  );
}
function activity(s) {
  if (s.mode === "quiz") {
    const answered = s.answer !== null;
    const result = answered ? "已选择 " + "ABCD"[s.answer] : "尚未作答";
    const feedback = teacher
      ? answered
        ? "学生" + result + (s.answer === s.right ? "，回答正确" : "，需要讲解")
        : "等待学生选择词义"
      : s.shown
        ? answered && s.answer === s.right
          ? "回答正确！"
          : "正确答案是 " + "ABCD"[s.right]
        : s.closed
          ? "本题已结束"
          : answered
            ? result + "，等待教师讲解"
            : "请选择一个答案";
    return `<section class="stack"><h2>课堂检测 · 选择词义</h2><div class="quiz">${s.options.map((o, i) => btn("pick" + i, "ABCD"[i] + "　" + o, (s.answer === i ? "selected " : "") + (s.right === i ? "right" : ""), "", teacher || answered || s.closed ? "disabled" : "")).join("")}</div><div class="feedback">${feedback}</div></section>`;
  }
  return (
    '<div class="example"><small>例句</small><p lang="en">' +
    s.example.replace(s.word, "<b>" + s.word + "</b>") +
    "</p></div>" +
    (s.mode === "follow"
      ? '<div class="feedback">' +
        (teacher
          ? s.followed
            ? "学生已确认完成跟读"
            : "已邀请学生跟读，等待确认"
          : s.followed
            ? "本次跟读已完成"
            : "点击喇叭播放发音，读一遍后点「跟读完成」。") +
        "</div>"
      : "")
  );
}
function render() {
  const s = state;
  const focus = document.activeElement?.dataset.action;
  tools();
  updateStatus();
  if (s.ended) {
    $("lesson").innerHTML =
      '<div class="panel stack dialog"><h1>本节体验课已结束</h1><p>未产生考勤、课消或费用。</p>' +
      (teacher ? btn("restart", "再开一节体验课", "primary") : "") +
      "</div>";
    return;
  }
  const pips = Array.from(
    { length: s.count },
    (_, i) => '<span class="' + (i <= pos ? "on" : "") + '"></span>',
  ).join("");
  $("lesson").innerHTML =
    `<section class="panel stack roomcard ${teacher ? "teacher" : "student"}">
 <div class="line"><h2>${s.mode === "quiz" ? "课堂检测" : s.mode === "follow" ? "单词跟读" : "单词带背"}　${pos + 1} / ${s.count}</h2><div class="pips">${pips}</div></div>
 <div class="hero">${landscape()}<div><div class="label">UNIT 06　 /　 IN THE WILD</div><div class="word">${s.word}</div>
 <div class="row phon">/${s.phon}/ ${btn("play", "", "sound", "sound", 'aria-label="播放单词发音"')}</div>
 <div class="meaning">${s.meaning || ""}${teacher ? '<span class="stamp ' + (s.shown ? "open" : "") + '">' + (s.shown ? "学生可见" : "仅教师可见") + "</span>" : ""}</div></div></div>
 ${activity(s)}${controls(s)}</section>
 <div class="note">${teacher ? "设备默认关闭，同机体验请佩戴耳机，避免回声。" : "本机体验课 · 点击喇叭听发音。"}　LiveKit 已接收 ${deliveryCount} 条更新</div>`;
  if (focus)
    document
      .querySelector('[data-action="' + focus + '"]')
      ?.focus({ preventScroll: true });
}
function receive(data) {
  if (
    !Number.isInteger(data?.revision) ||
    (state && data.revision <= state.revision)
  )
    return;
  if (data.ended || data.pos !== pos) playback?.pause();
  state = data;
  pos = data.pos ?? 0;
  if (data.ended) {
    closeCall?.();
    $("modal").close();
    room.disconnect();
  }
  render();
}
async function refresh() {
  receive((await post("state")).value);
}
async function click(key) {
  if (key === "rtc") {
    if (closeCall) return;
    closeCall = TeachingRtc.openClassroom({
      title: teacher ? "教师通话" : "学生通话",
      onClosed: () => {
        closeCall = undefined;
      },
      request: async (command) => {
        const { status, value } = await post("call", command);
        if (status !== 200) throw Error("课堂已结束");
        return value;
      },
    });
    return;
  }
  if (key === "theme") return document.body.classList.toggle("dark");
  if (key === "restart") {
    history.replaceState(null, "", "/");
    return location.reload();
  }
  if (key === "detach") return detach();
  if (key === "embed") return mount();
  if (key === "retry") return location.reload();
  if (key === "end") return $("modal").showModal();
  if (key === "cancel") return $("modal").close();
  if (key === "finish") {
    $("modal").close();
    key = "end";
  }
  if (key === "play") {
    const revision = state.revision;
    const blob = await post("audio", { revision });
    if (!(blob instanceof Blob) || revision !== state.revision) return;
    playback?.pause();
    if (playback) URL.revokeObjectURL(playback.src);
    playback = new Audio(URL.createObjectURL(blob));
    await playback.play();
    return;
  }
  if (busy || !state || state.ended) return;
  if (room.state !== "connected") return notice("正在等待重连");
  busy = true;
  try {
    const { status, value } = await post("action", {
      action: key,
      revision: state.revision,
    });
    if (status === 409) {
      receive(value);
      notice("课堂进度已更新，请核对后再操作。");
      return;
    }
    receive(value.state || value);
    if (value.sent === false) notice("操作已保存，另一端正在恢复进度。");
  } finally {
    busy = false;
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (b && !b.disabled)
    click(b.dataset.action).catch(() =>
      notice("操作未确认，请检查连接后刷新。"),
    );
});
function problem(message) {
  $("lesson").innerHTML =
    '<section class="panel stack dialog"><h2>暂时无法进入课堂</h2><p id="reason"></p>' +
    btn("retry", "重新连接", "primary") +
    (teacher ? btn("restart", "新开体验课") : "") +
    "</section>";
  $("reason").textContent = message;
}
let heartbeat;
async function join() {
  if (!access && teacher) {
    access = (await post("create")).value.access;
    history.replaceState(null, "", "#" + access);
  }
  const { status, value } = await post("join");
  if (status === 410) return receive(value);
  studentUrl = value.student;
  room.on(RoomEvent.DataReceived, (bytes, sender, kind, topic) => {
    if (topic !== "lesson" || sender) return;
    deliveryCount++;
    receive(JSON.parse(new TextDecoder().decode(bytes)));
  });
  room
    .on(RoomEvent.ParticipantConnected, updateStatus)
    .on(RoomEvent.ParticipantDisconnected, updateStatus);
  room
    .on(RoomEvent.Reconnecting, updateStatus)
    .on(RoomEvent.Reconnected, () => {
      updateStatus();
      refresh().catch(() => notice("同步失败，请刷新"));
    });
  room.on(RoomEvent.Disconnected, () => {
    clearInterval(heartbeat);
    if (!state?.ended)
      post("state")
        .then(({ value }) => {
          if (value.ended) receive(value);
          else problem("当前连接已断开或被另一窗口接管。");
        })
        .catch(() => problem("请确认本机服务正在运行。"));
    updateStatus();
  });
  await TeachingRtc.connectMedia(room,value.url,value.ticket);
  await refresh();
  mount();
  if (!state?.ended)
    heartbeat = setInterval(
      () => refresh().catch(() => notice("无法同步，请检查本机服务。")),
      15000,
    );
}
if (!teacher && !embedded) {
  window.addEventListener("message", (event) => {
    if (
      event.origin === "http://127.0.0.1:17900" &&
      event.data?.type === "return-to-frame" &&
      event.data.access === access
    )
      window.close();
  });
}
join().catch(() => problem("请通过本机教师端重新进入体验课。"));
