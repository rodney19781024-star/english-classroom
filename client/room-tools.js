const timers = { segment: "教学环节", exercise: "随堂练习", break: "课间休息" };
export function linkQuality(rooms) {
  const list = rooms.map((r) => r.localParticipant.connectionQuality);
  if (list.includes("lost")) return "lost";
  if (list.includes("poor")) return "poor";
  if (!list.length || list.some((q) => q !== "good" && q !== "excellent"))
    return "unknown";
  return list.includes("good") ? "good" : "excellent";
}
export function clockText(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return (
    String(Math.floor(seconds / 60)).padStart(2, "0") +
    ":" +
    String(seconds % 60).padStart(2, "0")
  );
}
export function roomTools({
  root,
  el,
  button,
  send,
  peers,
  layout,
  solo,
  close,
  redraw,
}) {
  let panel = el("dialog", "settings management");
  panel.setAttribute("aria-label", "课堂管理");
  root.append(panel);
  const alert = el("p", "operation-feedback");
  alert.setAttribute("role", "status");
  const body = el("div", "management-body");
  const tabs = el("div", "choices");
  const head = el("div", "line");
  head.append(
    el("h2", "", "课堂管理"),
    button(solo ? "完成" : "返回通话", () => panel.close()),
  );
  const confirm = el("div", "oral-panel");
  confirm.hidden = true;
  panel.append(head, tabs, alert, confirm, body);
  let current = "学生状态",
    data,
    generation = 0,
    writing = false,
    tick,
    poll,
    selected;
  function cleanup() {
    generation++;
    clearInterval(tick);
    clearInterval(poll);
    selected = undefined;
    confirm.hidden = true;
    confirm.replaceChildren();
    body.replaceChildren();
    data = undefined;
    writing = false;
  }
  panel.addEventListener("close", () => {
    cleanup();
    if (solo) close();
  });
  function error(e) {
    alert.textContent =
      e?.statusCode && /^[\u4e00-\u9fff]/.test(e.message)
        ? e.message
        : "更新失败，请刷新并核对当前权限和网络。";
  }
  function apply(result) {
    data = result;
    if (result.timer) data.until = Date.now() + result.timer.remainingMs;
    if (!data.students?.some((p) => p.identity === selected))
      selected = undefined;
    render();
  }
  async function read(quiet = false) {
    if (writing || !panel.open) return;
    const at = ++generation;
    try {
      const result = await send({ type: "status" });
      if (at !== generation || !panel.open) return;
      if (
        quiet &&
        (current !== "学生状态" ||
          !confirm.hidden ||
          body.contains(root.activeElement))
      )
        return;
      if (!quiet) alert.textContent = "";
      apply(result);
    } catch (e) {
      if (at === generation) {
        error(e);
        if ([401, 403, 404].includes(e.statusCode)) {
          cleanup();
          tabs.replaceChildren();
        }
      }
    }
  }
  function ask(title, command) {
    if (writing) return;
    alert.textContent = "";
    confirm.hidden = false;
    const cancel = button("取消操作", () => {
      confirm.hidden = true;
      confirm.replaceChildren();
    });
    const ok = button("确认操作", () => save(command), "danger");
    confirm.replaceChildren(el("strong", "", title), row(cancel, ok));
    cancel.focus();
    confirm.scrollIntoView({ block: "nearest" });
  }
  async function save(command) {
    if (writing) return;
    const at = ++generation;
    writing = true;
    alert.textContent = "正在保存…";
    try {
      const result = await send(command);
      if (!panel.open || at !== generation) return;
      confirm.hidden = true;
      confirm.replaceChildren();
      alert.textContent = result.disconnectPending
        ? "设置已生效，部分通话正在重试断开。"
        : "已保存";
      apply(result);
    } catch (e) {
      if (at === generation) error(e);
    } finally {
      if (at === generation) writing = false;
    }
  }
  function option(label, items, initial) {
    const select = el("select");
    select.setAttribute("aria-label", label);
    for (const [key, title] of items) {
      const item = el("option", "", title);
      item.value = String(key);
      item.selected = String(initial) === String(key);
      select.append(item);
    }
    return select;
  }
  function row(...controls) {
    const node = el("div", "choices");
    node.append(...controls);
    return node;
  }
  const duration = () =>
    option(
      "授权时长",
      [15, 30, 60, 90, 120, 180, 240].map((m) => [m, m + " 分钟"]),
      90,
    );
  function studentPanel() {
    const participants = peers();
    const { students, rights, counts } = data;
    const connected = students.filter((p) => p.online).length;
    const warned = students.filter(
      (p) => p.online && ["poor", "lost"].includes(p.quality),
    );
    const summary = el(
      "strong",
      "",
      "远程 " +
        students.length +
        " 人 · 在线 " +
        connected +
        " · 已作答 " +
        students.filter((s) => s.answered).length,
    );
    body.append(
      summary,
      el(
        "p",
        "",
        "巡课 " +
          counts.supervisor +
          " · 旁听 " +
          counts.parent +
          " · 试听 " +
          counts.trial,
      ),
    );
    if (warned.length)
      body.append(
        el(
          "p",
          "network-alert",
          warned.map((s) => s.name).join("、") +
            " 网络不稳定，可先关闭摄像头。",
        ),
      );
    if (!solo)
      body.append(
        row(
          button("课件优先", () => {
            panel.close();
            layout("lesson");
          }),
          button("学生优先", () => {
            panel.close();
            layout("class");
          }),
        ),
      );
    for (const s of students) {
      const p = participants.find((p) => p.identity === s.identity);
      const quality =
        {
          unknown: "待检测",
          good: "良好",
          excellent: "优",
          poor: "较弱",
          lost: "中断",
        }[s.quality] ?? "待检测";
      const states = [
        s.blocked ? "已限制" : s.online ? "在线" : s.waiting ? "候课" : "离线",
      ];
      if (s.online) states.push("网络" + quality);
      if (p?.attributes.hand === "yes") states.push("举手");
      if (p?.isMicrophoneEnabled || p?.attributes.voice === "class-accepted")
        states.push("已开麦");
      else if (p?.attributes.voice?.endsWith("invited"))
        states.push("邀请发言中");
      if (s.answered) states.push("本题已答");
      const line = el("div", "pupil-state");
      line.append(el("strong", "", s.name), el("span", "", states.join(" · ")));
      const subject = s.studentId,
        actions = row();
      if (!solo && p)
        actions.append(
          button("重点放大", () => {
            panel.close();
            layout(s.identity);
          }),
        );
      if (rights.owner) {
        if (s.online)
          actions.append(
            button("移出", () =>
              ask("移出 " + s.name + "，本人可再次进入。", {
                type: "kick",
                subject,
              }),
            ),
          );
        actions.append(
          s.blocked
            ? button("恢复进入", () => save({ type: "restore", subject }))
            : button(
                "限制重进",
                () =>
                  ask(
                    "移出 " +
                      s.name +
                      " 并限制本课重进，同时结束该生家长旁听。",
                    { type: "block", subject },
                  ),
                "danger",
              ),
        );
      }
      line.append(actions);
      body.append(line);
    }
    if (!students.length) body.append(el("p", "", "暂无远程学生。"));
  }
  function timerPanel() {
    const { timer, live, rights } = data;
    const status = el("strong", "timer-label");
    body.append(status);
    const draw = () =>
      (status.textContent = timer
        ? timers[timer.kind] + " · " + clockText(data.until - Date.now())
        : "暂无计时");
    draw();
    tick = setInterval(draw, 500);
    if (!live) {
      body.append(el("p", "", "开课后可以发起计时。"));
      return;
    }
    if (!rights.teaching) return;
    if (timer)
      body.append(
        button("停止计时", () =>
          save({ type: "stopTimer", expected: timer.id }),
        ),
      );
    const kind = option("计时用途", Object.entries(timers), "segment");
    const seconds = option(
      "倒计时时长",
      [
        10, 30, 60, 120, 180, 300, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200,
      ].map((n) => [n, n < 60 ? n + " 秒" : n / 60 + " 分钟"]),
      300,
    );
    body.append(
      row(kind, seconds),
      el("p", "", "师生共享同一个倒计时，结束时不会收卷、下课或扣课。"),
      button(
        timer ? "重新计时" : "开始计时",
        () =>
          save({
            type: "timer",
            kind: kind.value,
            seconds: Number(seconds.value),
            expected: timer?.id ?? null,
          }),
        "primary",
      ),
    );
  }
  function permissions() {
    const r = data.rights;
    const rights = el(
      "p",
      "",
      "助教可连接本人音视频、查看学生状态。只有授课教师可管理旁听、试听和进出限制。撤回授权将断开助教当前通话。正式考勤与扣课仍按原业务权限。",
    );
    body.append(rights);
    if (!r.assignment) {
      body.append(
        el(
          "p",
          "",
          "本课尚未安排助教。如需协助，请先在教学安排中指定本课助教。",
        ),
      );
      return;
    }
    for (const [field, label] of [
      ["assistantVoice", "助教管理发言、静音和分组"],
      ["assistantTeaching", "助教展示课件、板书、答题、计时与学习评价"],
    ]) {
      const control = el("div", "line");
      control.append(
        el("span", "", label),
        el("strong", "", r[field] ? "已允许" : "未允许"),
      );
      if (r.owner)
        control.append(
          button(r[field] ? "撤回授权" : "允许", () =>
            ask(
              label + "，确认" + (r[field] ? "撤回" : "授予") + "本课权限？",
              {
                type: "assistant",
                assignment: r.assignment,
                voice:
                  field === "assistantVoice" ? !r[field] : r.assistantVoice,
                teaching:
                  field === "assistantTeaching"
                    ? !r[field]
                    : r.assistantTeaching,
                revision: r.revision,
              },
            ),
          ),
        );
      body.append(control);
    }
  }
  function visitors() {
    body.append(
      el(
        "p",
        "",
        "仅允许听课和查看公开课件。不能开麦、打开摄像头、答题或查看名单。进入时会向师生显示旁听身份。授权从现在起限本课生效，下课后失效。",
      ),
    );
    const minutes = duration();
    const role = option(
      "来宾身份",
      [
        ["trial", "试听学生"],
        ["supervisor", "主管巡课"],
      ],
      "trial",
    );
    const name = el("input");
    name.setAttribute("aria-label", "来宾姓名");
    name.placeholder = "输入完整姓名";
    name.maxLength = 60;
    const results = el("div", "oral-panel");
    const invite = (role, subject, name) =>
      ask(
        "允许 " +
          name +
          " " +
          { trial: "试听", supervisor: "巡课", parent: "的已验证家长旁听" }[
            role
          ] +
          " " +
          minutes.value +
          " 分钟？",
        { type: "allow", role, subject, minutes: Number(minutes.value) },
      );
    const clear = () => results.replaceChildren();
    role.onchange = clear;
    name.oninput = clear;
    body.append(
      row(el("span", "", "授权时长"), minutes),
      row(
        role,
        name,
        button("查找", async () => {
          const kind = role.value,
            q = name.value.trim();
          clear();
          if (!q) {
            alert.textContent = "请输入完整姓名。";
            return;
          }
          const at = ++generation;
          try {
            const r = await send({ type: "search", role: kind, name: q });
            if (
              at !== generation ||
              name.value.trim() !== q ||
              role.value !== kind
            )
              return;
            alert.textContent = "";
            if (!r.items.length)
              results.append(el("p", "", "未找到符合权限和绑定条件的人选。"));
            if (r.items.length > 1) {
              results.append(el("p", "", "存在同名人员，请核实档案后再授权。"));
              return;
            }
            for (const person of r.items)
              results.append(
                row(
                  el("strong", "", person.name),
                  button("临时授权", () =>
                    invite(kind, person.id, person.name),
                  ),
                ),
              );
          } catch (e) {
            error(e);
          }
        }),
      ),
      results,
    );
    for (const p of data.visitors)
      body.append(
        row(
          el(
            "span",
            "",
            (p.name || "已不可用") +
              " · " +
              (p.role === "trial" ? "试听" : "巡课") +
              " · " +
              (p.online ? "在线" : "未连接") +
              " · " +
              new Date(p.expiresAt).toLocaleTimeString() +
              " 到期",
          ),
          button("结束授权", () =>
            ask("确定结束本次授权并断开对方？", {
              type: "withdraw",
              role: p.role,
              subject: p.subject,
            }),
          ),
        ),
      );
    body.append(el("h3", "", "家长旁听 · 默认关闭"));
    for (const s of data.students) {
      const line = row(
        el(
          "span",
          "",
          s.name +
            (s.parent
              ? " · " + new Date(s.parent).toLocaleTimeString() + " 到期"
              : ""),
        ),
      );
      line.append(
        s.parent
          ? button("结束旁听", () =>
              ask("结束 " + s.name + " 的家长旁听？", {
                type: "withdraw",
                role: "parent",
                subject: s.studentId,
              }),
            )
          : button(
              "允许旁听",
              () => invite("parent", s.studentId, s.name),
              "",
              s.blocked,
            ),
      );
      body.append(line);
    }
  }
  function render() {
    clearInterval(tick);
    body.replaceChildren();
    tabs.replaceChildren();
    const pages = {
      学生状态: studentPanel,
      计时器: timerPanel,
      助教权限: permissions,
      ...(data.rights.owner ? { 试听与旁听: visitors } : {}),
    };
    if (!pages[current]) current = "学生状态";
    for (const label of Object.keys(pages)) {
      const b = button(
        label,
        () => {
          if (!writing) {
            confirm.hidden = true;
            alert.textContent = "";
            current = label;
            render();
          }
        },
        current === label ? "primary" : "",
      );
      b.setAttribute("aria-pressed", String(label === current));
      tabs.append(b);
    }
    tabs.append(button("刷新", () => read()));
    pages[current]();
  }
  function open() {
    if (panel.open) return;
    panel.showModal();
    alert.textContent = "正在读取课堂状态…";
    tabs.replaceChildren(button("刷新", () => read()));
    body.replaceChildren();
    void read();
    poll = setInterval(() => {
      if (current === "学生状态" && !writing && confirm.hidden) void read(true);
    }, 6000);
  }
  return {
    open,
    reset() {
      cleanup();
      if (panel.open) panel.close();
    },
    resetAccess() {
      if (panel.open) void read();
    },
  };
}
