// No publication grant is issued when the teacher previews the order.
export function readingPanel({ root, el, button, people, start }) {
  const dialog = el("dialog", "settings oral");
  dialog.setAttribute("aria-label", "轮流朗读");
  root.append(dialog);
  const close = () => {
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
  };
  dialog.onclose = () => {
    if (!dialog.open) dialog.replaceChildren();
  };
  function open(first) {
    const list = people();
    if (!list.length) return;
    const panel = el("div", "oral-panel");
    const choices = el("select");
    choices.setAttribute("aria-label", "起读学生");
    for (const entry of list) {
      const option = el("option", "", entry.name);
      option.value = entry.id;
      option.selected = entry.id === first;
      choices.append(option);
    }
    const order = el("p");
    const selected = () => {
      const i = list.findIndex((p) => p.id === choices.value);
      order.textContent =
        "朗读顺序 · " +
        [...list.slice(i), ...list.slice(0, i)].map((p) => p.name).join(" → ");
    };
    choices.onchange = selected;
    selected();
    const line = el("div", "choices");
    const message = el("div", "oral-result");
    message.setAttribute("role", "alert");
    line.append(
      button("返回通话", close),
      button(
        "开始轮读",
        async () => {
          const current = people();
          if (
            current.length !== list.length ||
            current.some((p, i) => p.id !== list[i].id)
          ) {
            message.textContent = "在线学生已变化，请重新打开并确认顺序。";
            return;
          }
          try {
            const work = start(choices.value);
            close();
            await work;
          } catch {
            if (dialog.open) message.textContent = "请先结束已有发言或邀请。";
          }
        },
        "primary",
      ),
    );
    panel.append(
      el("h2", "", "轮流朗读"),
      el(
        "p",
        "",
        "从选定学生开始，每次只邀请一位。学生确认后全班能听见声音。再读一次也需重新同意，摄像头仍只给教师看。",
      ),
      el("strong", "", "起读学生"),
      choices,
      order,
      message,
      line,
    );
    dialog.replaceChildren(panel);
    dialog.showModal();
  }
  return { open, close };
}
