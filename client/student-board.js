import { paintBoard, showBoard } from "./board.js";
const point = (e, canvas) => {
  const box = canvas.getBoundingClientRect();
  return [
    Math.max(
      0,
      Math.min(1000, Math.round(((e.clientX - box.left) * 1000) / box.width)),
    ),
    Math.max(
      0,
      Math.min(560, Math.round(((e.clientY - box.top) * 560) / box.height)),
    ),
  ];
};

// The authorized learner can send one draft to the instructor. Student
// strokes never enter the class drawing without a separate teacher action.
export function studentBoard({ el, button, slot, root, display, current }) {
  const entry = el("div", "choices");
  slot.after(entry);
  let dialog,
    entryVersion,
    grant,
    expected,
    draft = [],
    drawing,
    modalCanvas;
  function close() {
    if (dialog?.open) dialog.close();
    dialog?.remove();
    dialog = undefined;
    drawing = undefined;
    modalCanvas = undefined;
  }
  function open() {
    const state = current();
    if (!state?.write || state.write.grant !== grant || state.write.submitted)
      return;
    close();
    const { screen, board } = state;
    const panel = (dialog = el("dialog", "settings student-ink"));
    dialog.setAttribute("aria-label", "提交板书");
    const message = el(
      "p",
      "",
      "仅将笔迹交给老师，老师选用后才会向全班展示。请勿书写姓名或个人资料。",
    );
    message.setAttribute("role", "status");
    const canvas = (modalCanvas = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg",
    ));
    canvas.setAttribute("aria-label", "学生书写区");
    const before = board?.lines || [];
    const options = {
      slide: state.slide,
      picture: slot.parentElement?.querySelector(".figure img")?.src,
      background: board?.background,
    };
    let mode = "pen",
      busy = false;
    const draw = () =>
      paintBoard(
        canvas,
        [...before, ...draft, ...(drawing ? [drawing.stroke] : [])],
        options,
      );
    const controls = el("div", "choices");
    const pen = button("手写", () => tool("pen")),
      ellipse = button("圈选", () => tool("ellipse"));
    function tool(t) {
      if (drawing || busy) return;
      mode = t;
      pen.setAttribute("aria-pressed", String(t === "pen"));
      ellipse.setAttribute("aria-pressed", String(t === "ellipse"));
    }
    tool(mode);
    const valid = () =>
      panel.open &&
      current()?.screen === screen &&
      current()?.write?.grant === state.write.grant &&
      current()?.board?.revision === board?.revision;
    const submit = button(
      "交给老师",
      async () => {
        if (!valid() || busy || drawing) return;
        if (!draft.length) {
          message.textContent = "请先手写或圈选。";
          return;
        }
        busy = true;
        try {
          const receipt = await display({
            type: "sketch",
            screen,
            grant: state.write.grant,
            expected: board?.revision ?? null,
            lines: draft,
          });
          if (!valid()) return;
          if (!receipt.write?.submitted) throw Error("unconfirmed");
          state.write = receipt.write;
          close();
          show(state);
        } catch {
          if (valid())
            message.textContent =
              "提交结果待核对，请保留当前板书并联系老师确认。";
        } finally {
          busy = false;
        }
      },
      "primary",
    );
    controls.append(
      pen,
      ellipse,
      button("撤销一笔", () => {
        if (!busy && !drawing) {
          draft.pop();
          draw();
        }
      }),
      button("收起", close),
      submit,
    );
    canvas.onpointerdown = (e) => {
      if (busy || !e.isPrimary || e.button !== 0 || drawing) return;
      if (
        draft.length >= 40 ||
        draft.reduce((s, l) => s + l.points.length, 0) > 3840
      ) {
        message.textContent = "本次笔迹已满，请撤销后重试。";
        return;
      }
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const p = point(e, canvas);
      drawing = {
        id: e.pointerId,
        stroke: {
          tool: mode,
          points: mode === "pen" ? [p] : [p, p],
          color: "green",
          width: 6,
        },
      };
      draw();
    };
    const move = (e) => {
      if (drawing?.id !== e.pointerId) return;
      const next = point(e, canvas),
        points = drawing.stroke.points;
      if (mode === "ellipse") points[1] = next;
      else if (points.length < 160) points.push(next);
      draw();
    };
    canvas.onpointermove = move;
    canvas.onpointerup = (e) => {
      if (drawing?.id !== e.pointerId) return;
      move(e);
      draft.push(drawing.stroke);
      drawing = undefined;
      draw();
    };
    canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
      if (drawing?.id === e.pointerId) {
        drawing = undefined;
        draw();
      }
    };
    panel.append(el("h2", "", "老师邀请你书写"), message, canvas, controls);
    root.append(panel);
    panel.showModal();
    draw();
  }
  const verdict = {
    correct: "写得好",
    review: "再检查一下",
    retry: "请订正再交",
  };
  function showReview() {
    const state = current();
    const feedback = state?.write?.feedback;
    if (!feedback || state.write.grant !== grant) return;
    close();
    const panel = (dialog = el("dialog", "settings student-ink"));
    panel.setAttribute("aria-label", "老师的批改");
    const canvas = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg",
    );
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "我的原稿和老师的批注");
    const actions = el("div", "choices");
    actions.append(button("返回课堂", close));
    if (!state.write.submitted)
      actions.append(button("订正书写", open, "primary"));
    panel.append(
      el("h2", "", "老师的批改 · " + verdict[feedback.mark]),
      el(
        "p",
        "",
        "只有你和老师能看到批注。课堂切换画面或结束邀请后，这里将关闭。",
      ),
      canvas,
      actions,
    );
    root.append(panel);
    panel.showModal();
    paintBoard(
      canvas,
      [...(state.board?.lines || []), ...feedback.original, ...feedback.lines],
      {
        slide: state.slide,
        background: state.board?.background,
        picture: slot.parentElement?.querySelector(".figure img")?.src,
      },
    );
  }
  function show(state) {
    showBoard(slot, state?.board, { slide: state?.slide, laser: state?.laser });
    const next = state?.write;
    if (grant !== next?.grant || expected !== state?.board?.revision) {
      close();
      draft = [];
      entryVersion = undefined;
      grant = next?.grant;
      expected = state?.board?.revision;
    }
    if (!next) {
      entry.replaceChildren();
      return;
    }
    const version = [next.grant, next.submitted, next.feedback?.mark].join("/");
    if (version === entryVersion) return;
    entryVersion = version;
    close();
    if (next.feedback) {
      const result = el(
        "strong",
        "",
        "老师反馈 · " + verdict[next.feedback.mark],
      );
      result.setAttribute("role", "status");
      entry.replaceChildren(result, button("查看批改", showReview, "primary"));
      if (!next.submitted) entry.append(button("订正书写", open));
      return;
    }
    entry.replaceChildren(
      next.submitted
        ? el("strong", "", "板书已交给老师")
        : button("接受邀请并书写", open, "primary"),
    );
  }
  const figure = () => {
    slot.dataset.revision = "";
    show(current());
  };
  slot.parentElement.addEventListener("classroom-figure", figure);
  return {
    show,
    stop() {
      slot.parentElement?.removeEventListener("classroom-figure", figure);
      close();
      draft = [];
      entry.remove();
    },
  };
}
