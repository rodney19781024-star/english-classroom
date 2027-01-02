import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBox } from "../client/quiz.js";
import { followStudentViewport } from "../client/student-viewport.js";
import { lessonFigure } from "../client/figure.js";

test("a temporary image error retries only the same live screen, and stale pages stop", async (t) => {
  t.mock.timers.enable({apis:["setTimeout"]});
  let current = true;
  const requests = [], reports = [];
  const el = () => ({replaceChildren() {}});
  lessonFigure({
    el, screen: "s1", button: el, active: () => current,
    display: async ({screen}) => { requests.push(screen); throw Error("offline"); },
    report: (status) => reports.push(status),
  });
  await Promise.resolve();
  t.mock.timers.tick(1500);
  await Promise.resolve();
  assert.deepEqual(requests, ["s1","s1"]);
  current=false;
  t.mock.timers.tick(12000);
  assert.equal(requests.length,2);
  assert.deepEqual(reports, []);
});

function exercise(t, display, remainingMs = 8000, extra = {}) {
  const nodes = new Map();
  function el(tag, cls, textContent) {
    const node = Object.assign(new EventTarget(), {
      textContent,
      classList: {
        toggle(name, on) {
          node[name] = on;
        },
      },
      children: [],
      setAttribute(name, value) {
        this[name] = value;
      },
      append(...items) {
        this.children.push(...items);
      },
      focus() {},
    });
    nodes.set(cls || tag, node);
    return node;
  }
  let active = true;
  const results = [];
  const controller = answerBox({
    el,
    display,
    active: () => active,
    refresh: (value) => results.push(value),
    state: { screen: "A", quiz: { remainingMs, ...extra } },
  });
  t.after(() => controller.stop());
  const send = () =>
    nodes.get("submit-reply").onsubmit({ preventDefault() {} });
  return {
    nodes,
    input: nodes.get("input"),
    send,
    results,
    leave: () => {
      active = false;
    },
  };
}
test("touch choices submit only selected letters and lock after confirmation", async (t) => {
  for (const kind of ["multiple", "binary", "single"]) {
    const calls = [];
    const { nodes, send, input } = exercise(
      t,
      async (cmd) => {
        calls.push(cmd.value);
        return { screen: "A", quiz: { mine: cmd.value } };
      },
      5000,
      { question: { kind, options: ["sun", "rain"] } },
    );
    assert.equal(input, undefined);
    await send();
    assert.equal(calls.length, 0);
    const [a, b] = nodes.get("answer-choices").children;
    b.onclick();
    a.onclick();
    assert.equal(b["aria-pressed"], String(kind === "multiple"));
    await Promise.all([send(), send()]);
    assert.deepEqual(calls, [kind === "multiple" ? "A,B" : "A"]);
    assert.ok(a.disabled);
  }
});
test("an automatic result is distinguished from teacher feedback", (t) => {
  const { nodes } = exercise(t, assert.fail, 0, {
    question: { kind: "spelling", hint: "b__k" },
    mine: "book",
    automatic: true,
    mark: "correct",
  });
  assert.equal(nodes.get("word-hint").textContent, "b__k");
  assert.equal(nodes.get("teacher-comment").textContent, "自动批改 · 正确");
});
test("showcase needs an explicit learner action, scoped to this screen and invitation", async(t)=>{
  const pending=[];
  const {nodes,results}=exercise(t,async(command)=>{
    pending.push(command);
    return {screen:"A",quiz:{mine:"reads",showcase:{state:"accepted"}}};
  },0,{mine:"reads",showcase:{state:"invited",grant:"only",remainingMs:60000}});
  assert.equal(pending.length,0);
  assert.equal(nodes.get("showcase-value").textContent,"reads");
  await Promise.all([nodes.get("showcase-accept").onclick(),nodes.get("showcase-decline").onclick()]);
  assert.deepEqual(pending,[{type:"showcase",screen:"A",step:"accept",grant:"only"}]);
  assert.equal(results[0].quiz.showcase.state,"accepted");
});
test("a peer has no stage controls and the public example clears at the deadline", async(t)=>{
 const {nodes}=exercise(t,assert.fail,0,{mine:"not for others",showcase:{state:"live",value:"reads",remainingMs:5}});
 assert.equal(nodes.get("showcase-value").textContent,"reads");
 assert.equal(nodes.has("showcase-stop"),false);
 assert.equal(nodes.has("showcase-accept"),false);
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(nodes.get("showcase").hidden,true);
});
test("race receipt and teacher feedback are independent", (t) => {
  const render = (extra) =>
    exercise(t, assert.fail, 0, { race: true, ...extra }).nodes;
  assert.equal(render({}).get("small").textContent, "本轮未抢到");
  assert.equal(render({ mark: "correct" }).has("teacher-comment"), false);
  const mine = { mine: "reads" };
  assert.equal(render(mine).get("receipt").textContent, "抢答成功 · reads");
  for (const [mark, label] of [
    ["correct", "正确"],
    ["review", "需复习"],
    ["pending", null],
  ]) {
    assert.equal(
      render({ ...mine, mark }).get("teacher-comment")?.textContent,
      label ? "老师反馈 · " + label : undefined,
    );
  }
});
test("IME confirmation and double taps never send duplicate answers", async (t) => {
  let resolve;
  const pending = new Promise((r) => {
    resolve = r;
  });
  const calls = [];
  const { input, nodes, send, results } = exercise(t, (cmd) => {
    calls.push(cmd);
    return pending;
  });
  assert.equal(nodes.get("deadline").urgent, true);
  input.value = "  橙子 ";
  input.dispatchEvent(new Event("compositionstart"));
  await send();
  assert.equal(calls.length, 0);
  input.dispatchEvent(new Event("compositionend"));
  const work = send();
  await send();
  assert.deepEqual(calls, [{ type: "respond", screen: "A", value: "橙子" }]);
  const receipt = { screen: "A", quiz: { mine: "橙子" } };
  resolve(receipt);
  await work;
  assert.deepEqual(results, [receipt]);
});
test("reconcile an uncertain submission through a read and keep the draft", async (t) => {
  let attempts = 0;
  const { input, nodes, results, send } = exercise(t, async () => {
    attempts++;
    throw Error("connection lost");
  });
  input.value = "rabbit";
  await send();
  assert.equal(attempts, 1);
  assert.deepEqual(results, [undefined]);
  assert.equal(input.value, "rabbit");
  assert.equal(input.readOnly, false);
  assert.match(nodes.get("reply-error").textContent, /待核对/);
});
test("ignore a late receipt after the teacher changes the question", async (t) => {
  const { input, send, leave, results } = exercise(t, async () => ({
    screen: "A",
    quiz: { mine: "one" },
  }));
  input.value = "one";
  const work = send();
  leave();
  await work;
  assert.equal(results.length, 0);
});
test("closed questions never allow new input", (t) => {
  const { input, nodes } = exercise(t, () => assert.fail(), 0);
  assert.equal(input, undefined);
  assert.equal(nodes.get("deadline").textContent, "答题已结束");
});
test("typing follows the visible viewport and detaches all listeners on exit", () => {
  const viewport = Object.assign(new EventTarget(), {
    height: 360,
    offsetTop: 22,
    scale: 1,
  });
  const root = Object.assign(new EventTarget(), {
    activeElement: { closest: () => true },
  });
  let scheduled;
  const win = {
    visualViewport: viewport,
    requestAnimationFrame(fn) {
      scheduled = fn;
      return 1;
    },
    cancelAnimationFrame() {
      scheduled = undefined;
    },
  };
  const style = new Map();
  const classes = new Set();
  const stop = followStudentViewport(
    {
      ownerDocument: { defaultView: win },
      classList: {
        toggle(k, on) {
          if (on) classes.add(k);
          else classes.delete(k);
        },
        remove(k) {
          classes.delete(k);
        },
      },
      style: {
        setProperty(k, v) {
          style.set(k, v);
        },
        removeProperty(k) {
          style.delete(k);
        },
      },
    },
    root,
  );
  root.dispatchEvent(new Event("focusin"));
  scheduled();
  assert.equal(style.get("--student-height"), "360px");
  assert.equal(style.get("--student-top"), "22px");
  viewport.height = 280;
  viewport.dispatchEvent(new Event("resize"));
  scheduled();
  assert.equal(style.get("--student-height"), "280px");
  viewport.scale = 2;
  viewport.dispatchEvent(new Event("scroll"));
  scheduled();
  assert.equal(classes.has("writing"), false);
  viewport.dispatchEvent(new Event("resize"));
  stop();
  assert.equal(style.size, 0);
  root.dispatchEvent(new Event("focusout"));
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(scheduled, undefined);
});
