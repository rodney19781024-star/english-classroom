// A learner's private receipt is distinct from a teacher-approved example.
// A local deadline removes the example even if the next pulse is delayed.
function showExample({ el, state, display, refresh, active }, box) {
  const { quiz, screen } = state;
  const s = quiz.showcase;
  if (!s || s.remainingMs <= 0 || (!s.grant && s.state !== "live")) return;
  const stage = el("section", "showcase");
  stage.setAttribute("aria-live", "polite");
  const invited = s.state === "invited";
  const live = s.state === "live";
  stage.append(
    el(
      "strong",
      "",
      live
        ? s.grant
          ? "你的作答正在展示"
          : "同学上台展示"
        : invited
          ? "老师邀请你上台展示"
          : "已同意上台，等待老师确认",
    ),
  );
  stage.append(el("span", "showcase-value", live ? s.value : quiz.mine));
  if (s.grant) {
    if (!live)
      stage.append(
        el(
          "small",
          "",
          "确认后，老师可向本班在线师生展示上面的作答，最多两分钟。请先检查内容，系统不附姓名和评价，不会开麦或打开摄像头。",
        ),
      );
    const actions = el("div", "showcase-actions");
    const notice = el("small", "showcase-notice");
    let busy = false;
    function action(label, step) {
      const b = el("button", "showcase-" + step, label);
      b.type = "button";
      b.onclick = async () => {
        if (!active() || busy || stage.hidden) return;
        busy = true;
        for (const item of actions.children) item.disabled = true;
        notice.textContent = "正在确认…";
        try {
          const result = await display({
            type: "showcase",
            screen,
            step,
            grant: s.grant,
          });
          if (active() && result?.screen === screen) refresh(result);
        } catch {
          if (!active()) return;
          notice.textContent = "结果待核对，请检查网络。";
          refresh();
          busy = false;
          for (const item of actions.children) item.disabled = false;
        }
      };
      actions.append(b);
    }
    if (invited) {
      action("同意上台", "accept");
      action("暂不上台", "decline");
    } else action(live ? "结束我的展示" : "撤回同意", "stop");
    stage.append(actions, notice);
  }
  box.append(stage);
  return setTimeout(() => {
    stage.hidden = true;
    if (active()) refresh();
  }, s.remainingMs);
}

// Timers are for display only. The business API owns the deadline, identity,
// duplicate check and the currently authorized screen.
export function answerBox({ el, state, display, refresh, active }) {
  const { quiz, screen } = state;
  const missed = quiz.race ? "本轮未抢到" : "本题未提交";
  const until = performance.now() + quiz.remainingMs;
  const box = el("div", "answer-box");
  const status = el("strong", "deadline");
  status.setAttribute("role", "timer");
  box.append(status);
  const exampleTimer = showExample(
    { el, state, display, refresh, active },
    box,
  );
  const { kind, options = [], hint } = quiz.question || {};
  const labels = {
    single: "单选题",
    multiple: "多选题 · 选全正确项",
    binary: "判断题",
    dictation: "听老师读词，填写完整单词",
    spelling: "补全拼写，填写完整单词",
    correction: "纠正拼写错误，填写正确单词",
    fill: "填入完整答案",
  };
  if (labels[kind])
    box.append(el("strong", "answer-instruction", labels[kind]));
  if (hint) box.append(el("span", "word-hint", hint));
  const selected = new Set();
  const choices = [];
  function renderChoices() {
    choices.forEach(({ key, button }) => {
      button.setAttribute("aria-pressed", String(selected.has(key)));
      button.disabled = waiting || !left() || !!quiz.mine;
    });
  }
  let form,
    submit,
    input,
    error,
    uncertain = false,
    composing = false,
    waiting = false;
  const left = () => Math.max(0, Math.ceil((until - performance.now()) / 1000));
  function tick() {
    const time = left();
    const label = quiz.race
      ? time
        ? "抢答 · 仅收第一份 · 剩余 " + time + " 秒"
        : "抢答已结束"
      : time
        ? "限时答题 · 剩余 " + time + " 秒"
        : "答题已结束";
    if (status.textContent !== label) status.textContent = label;
    status.classList.toggle("urgent", !quiz.mine && time > 0 && time <= 10);
    if (submit) submit.disabled = waiting || !time;
    if (!time) {
      clearInterval(timer);
      renderChoices();
      if (input) input.readOnly = true;
      if (form && error)
        error.textContent = waiting
          ? "正在确认提交结果…"
          : uncertain
            ? "提交结果待核对，请联系老师确认。"
            : missed;
    }
  }
  const timer = setInterval(tick, 300);
  if (options.length) {
    const list = el("div", "answer-choices");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "答题选项");
    options.forEach((label, i) => {
      const key = String.fromCharCode(65 + i);
      const button = el("button", "answer-choice", key + ". " + label);
      if (quiz.mine?.split(",").includes(key)) selected.add(key);
      button.type = "button";
      button.onclick = () => {
        if (waiting || !left() || !active() || quiz.mine) return;
        if (kind !== "multiple") selected.clear();
        if (selected.has(key)) selected.delete(key);
        else selected.add(key);
        if (error && !uncertain) error.textContent = "";
        renderChoices();
      };
      choices.push({ key, button });
      list.append(button);
    });
    renderChoices();
    box.append(list);
  }
  if (quiz.mine) {
    const receipt = el(
      "p",
      "receipt",
      (quiz.race ? "抢答成功 · " : "已提交 · ") + quiz.mine,
    );
    receipt.setAttribute("role", "status");
    box.append(receipt);
    if (quiz.mark === "correct" || quiz.mark === "review") {
      const comment = el(
        "strong",
        "teacher-comment",
        (quiz.automatic ? "自动批改" : "老师反馈") +
          (quiz.mark === "correct" ? " · 正确" : " · 需复习"),
      );
      comment.setAttribute("role", "status");
      box.append(comment);
    }
  } else if (left()) {
    form = el("form", "submit-reply");
    if (!choices.length) {
      input = el("input");
      input.addEventListener("compositionstart", () => {
        composing = true;
      });
      input.addEventListener("compositionend", () => {
        composing = false;
      });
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
      form.append(input);
    }
    submit = el("button", "primary", quiz.race ? "提交抢答" : "提交答案");
    submit.type = "submit";
    error = el("small", "reply-error");
    error.setAttribute("role", "status");
    form.append(submit);
    box.append(form, error);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (composing || waiting || !left() || !active()) return;
      const value = input ? input.value.trim() : [...selected].sort().join(",");
      if (!value && !input) {
        error.textContent = "请先选择答案。";
        return;
      }
      if (
        !value ||
        /[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]|(?:https?:\/\/|www\.)/iu.test(
          value,
        )
      ) {
        error.textContent = "请输入有效答案，不能填写网址。";
        input?.focus();
        return;
      }
      waiting = true;
      uncertain = false;
      submit.disabled = true;
      if (input) input.readOnly = true;
      renderChoices();
      error.textContent = "提交中…";
      try {
        const result = await display({ type: "respond", screen, value });
        if (!active()) return;
        if (result?.screen !== screen || !result?.quiz?.mine) throw Error();
        refresh(result);
      } catch {
        if (!active()) return;
        waiting = false;
        uncertain = true;
        if (input) input.readOnly = !left();
        renderChoices();
        submit.disabled = !left();
        error.textContent = left()
          ? "提交结果待核对，请检查网络后重试。"
          : "提交结果待核对，请联系老师确认。";
        // A lost response does not tell us whether the server accepted it.
        // Only read the student's own receipt. Never replay a submission.
        refresh();
      }
    };
  } else box.append(el("small", "", missed));
  tick();
  return {
    box,
    stop() {
      clearInterval(timer);
      clearTimeout(exampleTimer);
    },
  };
}
