const awards = { praise: "送一颗星", like: "点赞", cheer: "加油" };
const receipt = {
  praise: "老师送来一颗星",
  like: "老师为你点赞",
  cheer: "老师为你加油",
};

// Keep the same event ID, recipients and award until a lost reply is reconciled.
export function encouragement({ root, el, button, people, send }) {
  const panel = el("dialog", "settings oral");
  panel.setAttribute("aria-label", "课堂鼓励");
  const notice = el("strong", "award-notice");
  notice.setAttribute("role", "status");
  notice.hidden = true;
  root.append(panel, notice);
  let pending,
    sending = false,
    epoch = 0,
    timeout,
    seen = new Set();
  let recipients = [],
    chosen = new Set(),
    kind = "like";
  const close = () => {
    if (!sending) panel.close();
  };
  panel.oncancel = (e) => {
    if (sending) e.preventDefault();
  };
  panel.onclose = () => {
    if (panel.open) return;
    panel.replaceChildren();
    if (!pending) {
      recipients = [];
      chosen.clear();
    }
  };
  function render(text = "") {
    const body = el("div", "oral-panel");
    const status = el("div", "oral-result", text);
    status.setAttribute("role", "status");
    const names = el("div", "choices");
    names.setAttribute("role", "group");
    names.setAttribute("aria-label", "选择鼓励对象");
    const summary = el("strong");
    const selected = () => {
      summary.textContent = "已选 " + chosen.size + " 人 · " + awards[kind];
      confirm.disabled = !chosen.size || sending;
    };
    const apply = () => {
      for (const n of names.children)
        n.setAttribute("aria-pressed", String(chosen.has(n.dataset.target)));
      selected();
    };
    const confirm = button(
      pending ? "核对并重试" : "确认发送",
      async () => {
        if (sending || !chosen.size) return;
        const round = epoch;
        const data = pending ?? {
          kind,
          targets: [...chosen],
          eventId: crypto.randomUUID(),
        };
        pending = data;
        sending = true;
        render("正在发送…");
        try {
          const result = await send(data);
          if (round !== epoch) return;
          pending = undefined;
          sending = false;
          chosen = new Set();
          recipients = people();
          render("已向 " + result.count + " 人发送 · " + awards[data.kind]);
        } catch (e) {
          if (round !== epoch) return;
          sending = false;
          if ([400, 401, 403, 404, 409, 410].includes(e?.statusCode)) {
            pending = undefined;
            chosen = new Set();
            recipients = people();
            render("名单或授权已变化，请核对课堂记录后重新选择。");
          } else
            render("结果待核对。点击“核对并重试”会使用原请求，避免重复发放。");
        }
      },
      "primary",
      sending,
    );
    for (const person of recipients) {
      const select = button(
        person.name,
        () => {
          if (pending) return;
          if (chosen.has(person.id)) chosen.delete(person.id);
          else chosen.add(person.id);
          apply();
        },
        "",
        !!pending,
      );
      select.dataset.target = person.id;
      names.append(select);
    }
    const bulk = el("div", "choices");
    bulk.append(
      button(
        "全选在线学生",
        () => {
          chosen = new Set(recipients.map((p) => p.id));
          apply();
        },
        "",
        !!pending,
      ),
      button(
        "清除选择",
        () => {
          chosen.clear();
          apply();
        },
        "",
        !!pending,
      ),
      button(
        "刷新名单",
        () => {
          chosen.clear();
          recipients = people();
          render();
        },
        "",
        !!pending,
      ),
    );
    const options = el("div", "choices");
    for (const [id, label] of Object.entries(awards)) {
      const option = button(
        label,
        () => {
          if (pending) return;
          kind = id;
          for (const n of options.children)
            n.setAttribute("aria-pressed", String(n === option));
          selected();
        },
        "",
        !!pending,
      );
      option.setAttribute("aria-pressed", String(kind === id));
      options.append(option);
    }
    apply();
    const actions = el("div", "choices");
    actions.append(confirm, button("返回课堂", close, "", sending));
    body.append(
      el("h2", "", "课堂鼓励"),
      status,
      el(
        "small",
        "",
        "仅通知选中的在线学生，记入课堂记录。送星每人加 1 星，点赞和加油不加星。",
      ),
      bulk,
      names,
      options,
      summary,
      actions,
    );
    panel.replaceChildren(body);
  }
  function open() {
    if (!pending) {
      recipients = people();
      chosen = new Set();
      kind = "like";
    }
    render(pending ? "上次发送结果待核对，请使用原请求重试。" : "");
    if (!panel.open) panel.showModal();
  }
  return {
    open,
    show(rows) {
      if (!rows) return;
      const fresh = rows.filter((r) => receipt[r.kind] && !seen.has(r.id));
      seen = new Set(rows.map((r) => r.id));
      if (!fresh.length) return;
      notice.textContent = Object.keys(receipt)
        .flatMap((key) => {
          const count = fresh.filter((r) => r.kind === key).length;
          return count ? [receipt[key] + (count > 1 ? " × " + count : "")] : [];
        })
        .join(" · ");
      notice.hidden = false;
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        notice.hidden = true;
        notice.textContent = "";
      }, 6000);
    },
    reset() {
      epoch++;
      sending = false;
      pending = undefined;
      recipients = [];
      chosen.clear();
      if (panel.open) panel.close();
      panel.replaceChildren();
      clearTimeout(timeout);
      notice.hidden = true;
      notice.textContent = "";
      seen.clear();
    },
  };
}

export function paceButtons({
  el,
  button,
  snapshot,
  display,
  active,
  refresh,
}) {
  const controls = el("div", "choices pace");
  const status = el("small");
  status.setAttribute("role", "status");
  let selected = snapshot.pace,
    pending = false;
  const options = [
    ["understood", "听懂了"],
    ["repeat", "再讲一次"],
  ];
  const buttons = options.map(([value, label]) =>
    button(label, async () => {
      if (pending || !active()) return;
      pending = true;
      status.textContent = "正在提交…";
      try {
        const result = await display({
          type: "pace",
          screen: snapshot.screen,
          value: selected === value ? null : value,
        });
        if (!active()) return;
        selected = result.pace;
        refresh();
      } catch {
        if (active()) status.textContent = "未确认，请重试";
        pending = false;
        return;
      }
      pending = false;
      paint();
    }),
  );
  function paint() {
    for (let i = 0; i < buttons.length; i++)
      buttons[i].setAttribute(
        "aria-pressed",
        String(options[i][0] === selected),
      );
    status.textContent = selected ? "已反馈 · 再点可撤回" : "老师只看本页人数";
  }
  paint();
  controls.append(...buttons, status);
  return {
    controls,
    update(value) {
      if (!pending && value !== selected) {
        selected = value;
        paint();
      }
    },
  };
}
