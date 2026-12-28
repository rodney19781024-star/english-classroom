// Timers are for display only. The business API owns the deadline, identity,
// duplicate check and the currently authorized screen.
export function answerBox({ el, state, display, refresh, active }) {
  const { quiz, screen } = state;
  const until = performance.now() + quiz.remainingMs;
  const box = el("div", "answer-box");
  const status = el("strong", "deadline");
  box.append(status);
  let form,
    submit,
    error,
    waiting = false;
  const left = () => Math.max(0, Math.ceil((until - performance.now()) / 1000));
  function tick() {
    const time = left();
    status.textContent = time
      ? "限时答题 · 剩余 " + time + " 秒"
      : "答题已结束";
    if (submit) submit.disabled = waiting || !time;
    if (!time) {
      clearInterval(timer);
      if (form && error)
        error.textContent = waiting ? "正在确认提交结果…" : "本题未提交";
    }
  }
  const timer = setInterval(tick, 300);
  if (quiz.mine) {
    box.append(el("p", "receipt", "已提交 · " + quiz.mine));
  } else if (left()) {
    form = el("form", "submit-reply");
    const input = el("input");
    input.setAttribute("aria-label", "我的答案");
    input.type = "text";
    input.placeholder = "输入答案，仅老师可见";
    input.maxLength = 160;
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.setAttribute("autocorrect", "off");
    input.enterKeyHint = "send";
    input.addEventListener("focus", () =>
      input.scrollIntoView({ block: "nearest" }),
    );
    submit = el("button", "primary", "提交答案");
    submit.type = "submit";
    error = el("small", "reply-error");
    error.setAttribute("role", "status");
    form.append(input, submit);
    box.append(form, error);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (waiting || !left() || !active()) return;
      const value = input.value.trim();
      if (
        !value ||
        /[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]|(?:https?:\/\/|www\.)/iu.test(
          value,
        )
      ) {
        error.textContent = "请输入有效答案，不能填写网址。";
        input.focus();
        return;
      }
      waiting = true;
      submit.disabled = true;
      input.readOnly = true;
      error.textContent = "提交中…";
      try {
        const result = await display({ type: "respond", screen, value });
        if (!active()) return;
        if (result?.screen !== screen || !result?.quiz?.mine) throw Error();
        refresh(result);
      } catch (err) {
        if (!active()) return;
        waiting = false;
        input.readOnly = false;
        submit.disabled = !left();
        error.textContent = "提交结果待核对，请检查网络后重试。";
        if ([401, 403, 404, 409, 410].includes(err?.statusCode)) refresh();
      }
    };
  } else box.append(el("small", "", "本题未提交"));
  tick();
  return {
    box,
    stop() {
      clearInterval(timer);
    },
  };
}
