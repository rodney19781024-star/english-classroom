import { groupAudio } from "./group-audio.js";
import { assignRoles, balanceTeams, practiceBatches } from "./group-plan.js";

const roles = {
  a: "角色 A",
  b: "角色 B",
  c: "角色 C",
  d: "角色 D",
  customer: "顾客",
  seller: "店员",
  guide: "导游",
  tourist: "游客",
  host: "主持人",
  guest: "嘉宾",
  narrator: "旁白",
  reader: "朗读者",
};
const teamName = (n) => "第 " + n + " 组";
export function practicePanel({
  root,
  el,
  button,
  info,
  online,
  local,
  send,
  muteMain,
  ready,
  redraw,
  message,
}) {
  let activity,
    expires,
    timeout,
    generation = 0,
    pending = false,
    loading = false,
    again = false;
  let draft;
  const dialog = el("dialog", "settings oral");
  const note = el("p", "oral-result");
  note.setAttribute("role", "status");
  dialog.setAttribute("aria-label", "分组口语与角色扮演");
  root.append(dialog);
  const sound = groupAudio({
    root,
    changed: () => {
      redraw();
      if (dialog.open && activity && !pending) render();
    },
    removed: () => void refresh(),
    lost: (ticket) => {
      if (ready() && activity?.ticket === ticket) {
        message("小组连接已中断，麦克风已关闭。", true);
        void leave();
      }
    },
  });
  function apply(value) {
    const old = activity;
    clearTimeout(timeout);
    activity = value;
    if (sound.ticket() && (value?.ticket !== sound.ticket() || value?.leaving))
      sound.stop();
    if (value) {
      expires = Date.now() + value.remainingMs;
      timeout = setTimeout(
        () => {
          apply(null);
          void refresh();
        },
        Math.max(0, value.remainingMs),
      );
    }
    if (dialog.open && (value || old)) render();
    if (!dialog.open && !value) dialog.replaceChildren();
    if (old || value) redraw();
  }
  function reset() {
    generation++;
    pending = false;
    again = false;
    loading = false;
    draft = undefined;
    dialog.close();
    apply(null);
    sound.stop();
    dialog.replaceChildren();
  }
  async function refresh() {
    if (!ready()) return;
    if (pending || loading) {
      again = true;
      return;
    }
    loading = true;
    const at = generation;
    try {
      const value = await send({ type: "read" });
      if (at === generation && ready()) apply(value.activity);
    } catch {
      if (dialog.open) note.textContent = "分组状态更新失败，请重试。";
    } finally {
      loading = false;
      if (again && !pending) {
        again = false;
        void refresh();
      }
    }
  }
  function problem(text) {
    if (dialog.open) note.textContent = text;
    else message(text, true);
  }
  async function act(fn) {
    if (pending || !ready()) return;
    const at = ++generation;
    note.textContent = "";
    pending = true;
    redraw();
    try {
      await fn(() => at === generation && ready());
    } catch (e) {
      if (at === generation)
        problem(
          e?.name === "NotAllowedError"
            ? "请允许使用麦克风，再手动开麦。"
            : e?.statusCode && e.message
              ? e.message
              : "小组操作未完成，请检查设备或网络后重试。",
        );
    } finally {
      if (at === generation) {
        pending = false;
        redraw();
        if (dialog.open && activity) render();
        void refresh();
      }
    }
  }
  function available() {
    return (info().roster ?? []).filter((p) => !online || online(p.id));
  }
  function open() {
    if (!activity && info().teacher) {
      const roster = available();
      if (!draft) {
        const first = practiceBatches(roster)[0]?.length ?? 0;
        draft = {
          mode: "group",
          minutes: 5,
          size: 2,
          seats: roster.map((p, i) => ({
            target: p.id,
            name: p.name,
            team: i < first ? 1 : 0,
            role: "a",
          })),
        };
        balanceTeams(draft.seats, 2);
      } else {
        const previous = new Map(draft.seats.map((s) => [s.target, s]));
        draft.seats = roster.map(
          (p) =>
            previous.get(p.id) ?? {
              target: p.id,
              name: p.name,
              team: 0,
              role: "a",
            },
        );
      }
    }
    note.textContent = "";
    render();
    if (!dialog.open) dialog.showModal();
    void refresh();
  }
  function change(command) {
    return act(async (valid) => {
      const reply = await send(command);
      if (!valid()) return;
      if (reply.disconnectPending)
        problem("正在收回小组语音权限，系统会自动重试。");
      if ("activity" in reply) apply(reply.activity);
    });
  }
  function leave() {
    const { ticket, id } = activity ?? {};
    sound.stop();
    if (ticket && id) return change({ type: "exit", id, ticket });
  }
  function enter(team) {
    if (!activity || activity.ticket) return;
    const { id } = activity;
    return act(async (valid) => {
      await muteMain();
      if (!valid() || activity?.id !== id) return;
      const res = await send({ type: "enter", id, ...(team ? { team } : {}) });
      if (!valid()) return;
      apply(res.activity);
      if (!activity?.ticket) return;
      try {
        await sound.enter({
          ...res,
          ticket: activity.ticket,
          url: info().url,
          output: local().getActiveDevice("audiooutput"),
        });
      } catch (e) {
        if (valid() && activity?.id === id)
          await send({ type: "exit", id, ticket: activity.ticket }).catch(
            () => {},
          );
        throw e;
      }
    });
  }
  function microphone() {
    return act(async (valid) => {
      if (!sound.live()) await muteMain();
      if (valid())
        await sound.microphone(
          !sound.live(),
          local().getActiveDevice("audioinput"),
        );
    });
  }
  function select(label, items, value, onChange) {
    const menu = el("select");
    menu.setAttribute("aria-label", label);
    for (const [key, title] of items) {
      const option = el("option", "", title);
      option.value = key;
      option.selected = String(value) === String(key);
      menu.append(option);
    }
    menu.onchange = () => onChange(menu.value);
    return menu;
  }
  function render() {
    const head = el("div", "line");
    head.append(
      el("h2", "", "分组口语与角色扮演"),
      button("返回通话", () => dialog.close()),
    );
    const content = el("div", "oral-panel");
    dialog.replaceChildren(head, note, content);
    if (!activity) {
      if (!draft || !info().teacher) {
        content.append(el("p", "", "本轮活动已结束"));
        return;
      }
      const d = draft;
      const mode = select(
        "练习方式",
        [
          ["group", "分组口语"],
          ["role", "角色扮演"],
        ],
        d.mode,
        (k) => {
          d.mode = k;
          render();
        },
      );
      const duration = select(
        "练习分钟",
        [1, 3, 5, 10, 15, 20, 30].map((n) => [n, n + " 分钟"]),
        d.minutes,
        (n) => (d.minutes = Number(n)),
      );
      const line = el("div", "choices");
      line.append(mode, duration);
      content.append(
        line,
        el(
          "p",
          "",
          "均分或打乱只调整参加者，并重置角色。组内只共享声音和角色，加入后再开麦。单轮最多 48 人。",
        ),
      );
      const tools = el("div", "choices");
      const summary = el("strong");
      summary.setAttribute("role", "status");
      const updateCount = () => {
        const attending = d.seats.filter((s) => s.team);
        const groups = new Set(attending.map((s) => s.team));
        summary.textContent =
          "参加 " +
          attending.length +
          " / " +
          d.seats.length +
          " 人 · " +
          groups.size +
          " 组" +
          (attending.length > 48
            ? " · 请先调整到 48 人以内"
            : attending.length > 1 &&
                [...groups].some(
                  (n) => attending.filter((s) => s.team === n).length === 1,
                )
              ? " · 有单人组，可重新均分"
              : "");
      };
      const arrange = (shuffle) => {
        if (d.seats.filter((s) => s.team).length > 48)
          return problem("请先将参加人数调整到 48 人以内。");
        note.textContent = "";
        balanceTeams(d.seats, d.size, shuffle ? Math.random : undefined);
        render();
      };
      tools.append(
        select(
          "目标小组人数",
          [2, 3, 4].map((n) => [n, n + " 人一组"]),
          d.size,
          (v) => {
            d.size = Number(v);
          },
        ),
        button("重新均分", () => arrange(false)),
        button("打乱重组", () => arrange(true)),
      );
      if (d.seats.length > 48) {
        const batches = practiceBatches(d.seats);
        tools.append(
          select(
            "按名单分批参加",
            [
              ["", "按名单分批参加"],
              ...batches.map((group, i) => [
                i,
                "第 " + (i + 1) + " 批 · " + group.length + " 人",
              ]),
            ],
            "",
            (v) => {
              if (v === "") return;
              const selected = new Set(batches[Number(v)]);
              for (const seat of d.seats)
                seat.team = selected.has(seat) ? 1 : 0;
              arrange(false);
            },
          ),
        );
      }
      content.append(tools);
      if (d.mode === "role") {
        const presets = el("div", "choices");
        for (const [id, title] of [
          ["shop", "购物对话"],
          ["travel", "旅行问答"],
          ["interview", "人物采访"],
          ["rotate", "组内换角"],
        ])
          presets.append(
            button(title, () => {
              assignRoles(d.seats, id);
              render();
            }),
          );
        content.append(presets);
      }
      updateCount();
      content.append(summary);
      const teams = [
        [0, "不参加"],
        ...Array.from({ length: Math.min(24, d.seats.length) }, (_, i) => [
          i + 1,
          teamName(i + 1),
        ]),
      ];
      for (const s of d.seats) {
        const line = el("div", "oral-seat");
        line.append(
          el("strong", "", s.name),
          select(s.name + "分组", teams, s.team, (n) => {
            s.team = Number(n);
            updateCount();
          }),
        );
        if (d.mode === "role")
          line.append(
            select(
              s.name + "角色",
              Object.entries(roles),
              s.role,
              (k) => (s.role = k),
            ),
          );
        content.append(line);
      }
      content.append(
        button(
          "发出分组邀请",
          () => {
            const seats = d.seats
              .filter((s) => s.team)
              .map(({ team, role, target }) => ({ team, role, target }));
            if (!seats.length) {
              note.textContent = "请至少选择一位学生。";
              return;
            }
            if (seats.length > 48)
              return problem("请先将参加人数调整到 48 人以内。");
            const current = new Set(available().map((s) => s.id));
            if (seats.some((s) => !current.has(s.target)))
              return problem("有学生已离开，请返回通话再打开分组核对名单。");
            return change({
              type: "start",
              mode: d.mode,
              minutes: d.minutes,
              seats,
            });
          },
          "primary",
          pending,
        ),
      );
      return;
    }
    const { id, team, role, seats, ticket, mode } = activity;
    const staff = !!info().teacher;
    const status = el(
      "strong",
      "",
      (mode === "role" ? "角色扮演" : "口语练习") +
        " · " +
        (team ? teamName(team) + " · " + role : "老师可选择一组指导"),
    );
    content.append(
      status,
      el(
        "p",
        "",
        "进入小组时关闭课堂麦克风。小组开麦仅组员和入组老师可听，不向同学开放摄像头。",
      ),
    );
    if (ticket) {
      const row = el("div", "choices");
      appendControls(row);
      content.append(row);
      const peers = sound.peers();
      content.append(
        el(
          "p",
          "",
          peers.length
            ? "同组在线 · " +
                peers
                  .map((p) => p.role + (p.speaking ? "（发言中）" : ""))
                  .join("、")
            : "等待组员加入",
        ),
      );
    } else if (!staff)
      content.append(
        button("加入小组（先静音）", () => enter(), "primary", pending),
      );
    if (staff && seats) {
      const attending = seats.filter((s) => !s.disabled);
      content.append(
        el(
          "strong",
          "",
          "已加入 " +
            attending.filter((s) => s.joined && s.online).length +
            " / " +
            attending.length +
            " 人 · " +
            new Set(attending.map((s) => s.team)).size +
            " 组",
        ),
      );
      for (const n of [...new Set(seats.map((s) => s.team))].sort(
        (a, b) => a - b,
      )) {
        const group = el("div", "oral-panel");
        const row = el("div", "line");
        row.append(el("strong", "", teamName(n)));
        if (!ticket)
          row.append(
            button(
              "进入" + teamName(n) + "指导",
              () => enter(n),
              "primary",
              pending,
            ),
          );
        group.append(row);
        for (const s of seats.filter((s) => s.team === n)) {
          const line = el("div", "line");
          const name =
            info().roster?.find((p) => p.id === s.target)?.name ?? "已离线";
          line.append(
            el(
              "span",
              "",
              name +
                " · " +
                s.role +
                " · " +
                (s.disabled
                  ? "已移出"
                  : !s.online
                    ? "离线"
                    : s.joined
                      ? "已接受"
                      : "待加入"),
            ),
          );
          if (!s.disabled)
            line.append(
              button(
                "移出小组",
                () => change({ type: "remove", id, target: s.target }),
                "",
                pending,
              ),
            );
          group.append(line);
        }
        content.append(group);
      }
      content.append(
        button(
          "结束全部分组",
          () => {
            sound.stop();
            draft = undefined;
            return change({ type: "finish", id });
          },
          "danger",
          pending,
        ),
      );
    }
    content.append(button("刷新分组", refresh, "", pending));
  }
  function appendControls(actions) {
    if (sound.connected())
      actions.append(
        button(
          sound.live() ? "小组静音" : "小组开麦",
          microphone,
          "primary",
          pending || sound.pending(),
        ),
      );
    if (sound.blocked()) actions.append(button("播放小组声音", sound.play));
    actions.append(button("退出小组", leave, "danger", pending));
  }
  return {
    reset,
    refresh,
    active: () => !!activity,
    locked: () => !!activity?.ticket || pending,
    open,
    id: () => activity?.id,
    menu: () => button(activity ? "管理分组" : "分组口语", open, "", pending),
    footer(actions) {
      if (!activity) return "";
      const { mode, team, role, ticket } = activity;
      if (!info().teacher || ticket)
        actions.append(
          button(
            ticket ? "查看小组" : "查看分组邀请",
            open,
            "primary",
            pending,
          ),
        );
      if (ticket) appendControls(actions);
      const guide =
        !info().teacher && sound.peers().some((p) => p.guide)
          ? " · 老师已入组"
          : "";
      return (
        (mode === "role" ? "角色扮演" : "分组口语") +
        (team ? " · " + teamName(team) + " · " + role : "") +
        " · " +
        Math.ceil(Math.max(0, expires - Date.now()) / 60000) +
        " 分钟内结束" +
        guide +
        (ticket
          ? sound.live()
            ? " · 仅本组能听见你"
            : sound.connected()
              ? " · 小组麦克风已关"
              : " · 小组声音待连接，请退出后重试"
          : info().teacher
            ? " · 可入组指导"
            : " · 仅组内共享声音，老师可入组指导")
      );
    },
    heartbeat(value) {
      if (
        !loading &&
        !pending &&
        value !== undefined &&
        (value?.id !== activity?.id ||
          value?.ticket !== activity?.ticket ||
          activity)
      )
        void refresh();
    },
  };
}
