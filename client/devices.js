const labels = {
  videoinput: "摄像头",
  audioinput: "麦克风",
  audiooutput: "扬声器",
};

export function choices(kind, devices) {
  const seen = new Set(),
    items = [];
  for (const d of devices) {
    if (d.kind !== kind || !d.deviceId || seen.has(d.deviceId)) continue;
    seen.add(d.deviceId);
    items.push({
      id: d.deviceId,
      label: d.label?.trim() || labels[kind] + " " + (items.length + 1),
    });
  }
  return items;
}

export function signalLabel(channels) {
  if (channels.some((c) => c.state !== "connected")) return "正在重新连接";
  const links = channels.map((c) => c.localParticipant.connectionQuality);
  if (links.some((q) => q === "lost" || q === "poor")) return "网络较弱";
  if (!links.length || links.some((q) => q !== "good" && q !== "excellent"))
    return "等待网络检测";
  return links.every((q) => q === "excellent") ? "网络优秀" : "网络良好";
}

// A teacher hears two subscriptions. Never leave just the private microphone
// playing out of a different device if one of the switches fails.
export async function changeDevice({ local, receivers, inputs }, kind, id) {
  if (!Object.hasOwn(labels, kind) || !id) throw Error("无法使用该设备");
  if (kind !== "audiooutput") {
    if (inputs) return inputs.choose(kind, id);
    if (!(await local.switchActiveDevice(kind, id)))
      throw Error("输入设备切换失败");
    return;
  }
  const rooms = [...new Set(receivers)];
  const prior = rooms.map((room) => room.getActiveDevice(kind) ?? "");
  const results = await Promise.allSettled(
    rooms.map((room) => room.switchActiveDevice(kind, id)),
  );
  if (results.some((r) => r.status === "rejected" || !r.value)) {
    await Promise.allSettled(
      rooms.map((room, i) => room.switchActiveDevice(kind, prior[i])),
    );
    throw Error("输出设备切换失败");
  }
}

// Only resume video that this preference actually paused.
export function receivePreference() {
  let voiceOnly = false;
  const paused = new WeakSet();
  return {
    active: () => voiceOnly,
    toggle() {
      voiceOnly = !voiceOnly;
    },
    apply(publications) {
      for (const pub of publications) {
        if (pub.kind !== "video") continue;
        if (voiceOnly && pub.isDesired) {
          pub.setSubscribed(false);
          paused.add(pub);
        } else if (!voiceOnly && paused.has(pub)) {
          pub.setSubscribed(true);
          paused.delete(pub);
        }
      }
    },
  };
}

// Do not request permissions just to list devices. Before the user opts in,
// browsers may expose only a default choice or no devices at all.
export function devicePanel({
  root,
  el,
  button,
  local,
  inputs: inputTracks,
  receivers,
  channels,
  publicMic,
  preference,
}) {
  const box = el("dialog", "settings");
  box.setAttribute("aria-label", "设备与网络");
  const title = el("div", "line");
  const signal = el("span", "signal");
  const message = el("p", "device-result");
  const inputs = el("div", "device-inputs");
  const video = el("div", "status notice alert");
  video.setAttribute("role", "status");
  const actions = el("div", "choices");
  const refresh = button("刷新设备", () => list());
  const done = button("完成", () => box.close(), "primary");
  done.autofocus = true;
  let busy = false,
    sequence = 0,
    disposed = false;
  const sets = new Map();
  signal.setAttribute("role", "status");
  message.setAttribute("role", "status");
  title.append(el("h3", "", "设备与网络"), signal);
  actions.append(refresh, done);
  if (preference) {
    const label = () => (preference.active() ? "恢复接收视频" : "开启语音优先");
    const action = button(label(), () => {
      preference.toggle();
      action.textContent = label();
      action.setAttribute("aria-pressed", String(preference.active()));
    });
    action.setAttribute("aria-pressed", String(preference.active()));
    const option = el("div", "line");
    option.append(
      el("small", "", "网络不稳时可暂停接收教师视频，保留声音、课件和答题。"),
      action,
    );
    box.append(option);
  }
  box.append(
    title,
    el(
      "small",
      "",
      "选择设备不会自动开启摄像头或麦克风。没有设备名称时，请先在通话中授权并开启相应设备。",
    ),
    inputs,
    message,
    video,
    actions,
  );
  root.append(box);
  function update() {
    if (!box.open) return;
    const label = signalLabel(channels);
    if (signal.textContent !== label) signal.textContent = label;
    signal.classList.toggle("weak", label === "网络较弱");
    for (const [kind, { control, available }] of sets) {
      control.disabled =
        busy ||
        !available ||
        (kind === "audioinput" &&
          (publicMic() || inputTracks.pending("mic"))) ||
        (kind === "videoinput" && inputTracks.pending("camera"));
    }
    refresh.disabled = busy;
  }
  function device(kind) {
    return (kind === "audiooutput" ? receivers[0] : local).getActiveDevice(
      kind,
    );
  }
  async function choose(kind, control) {
    if (disposed || busy || !box.open || control.disabled) return;
    const previous = device(kind);
    busy = true;
    update();
    message.textContent = "正在切换" + labels[kind] + "…";
    try {
      await changeDevice(
        { local, receivers, inputs: inputTracks },
        kind,
        control.value,
      );
      message.textContent = labels[kind] + "已切换";
    } catch {
      control.value = previous ?? "";
      message.textContent =
        "切换失败，请检查设备连接与浏览器权限，刷新后再试。";
    } finally {
      busy = false;
      update();
    }
  }
  async function list() {
    if (disposed || busy || !box.open) return;
    const run = ++sequence;
    message.textContent = "正在读取设备…";
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (disposed || !box.open || run !== sequence || busy) return;
      sets.clear();
      inputs.replaceChildren();
      for (const [kind, label] of Object.entries(labels)) {
        const field = el("label");
        const control = el("select");
        const options = choices(kind, devices);
        const output = kind === "audiooutput";
        const supports =
          !output || typeof HTMLMediaElement.prototype.setSinkId === "function";
        const available = supports && options.length > 0;
        const current = device(kind);
        if (!available || !options.some((o) => o.id === current)) {
          const placeholder = el(
            "option",
            "",
            !supports
              ? "跟随系统输出"
              : available
                ? "跟随系统默认"
                : "授权后可选或暂无设备",
          );
          placeholder.value = "";
          placeholder.disabled = true;
          control.append(placeholder);
        }
        if (available) {
          for (const { id, label } of options) {
            const option = el("option", "", label);
            option.value = id;
            control.append(option);
          }
        }
        control.value =
          available && options.some((d) => d.id === current) ? current : "";
        control.onchange = () => void choose(kind, control);
        sets.set(kind, { control, available });
        field.append(el("span", "", label), control);
        inputs.append(field);
      }
      message.textContent = publicMic() ? "结束全班发言后可更换麦克风。" : "";
    } catch {
      if (!disposed && run === sequence)
        message.textContent = "无法读取设备，请检查浏览器权限或系统设置。";
    } finally {
      update();
    }
  }
  const changed = () => {
    if (box.open) void list();
  };
  navigator.mediaDevices?.addEventListener?.("devicechange", changed);
  return {
    open() {
      if (disposed || box.open) return;
      box.showModal();
      update();
      void list();
    },
    update,
    cameraMessage(text) {
      video.textContent = text;
    },
    destroy() {
      disposed = true;
      sequence++;
      navigator.mediaDevices?.removeEventListener?.("devicechange", changed);
      if (box.open) box.close();
      box.remove();
      sets.clear();
    },
  };
}
