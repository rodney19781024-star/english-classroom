// Test protocol over the private pipe of a disposable container. Never put
// the ephemeral lab credentials or media grants in process arguments or logs.
import { createInterface } from "node:readline";
import { exercise } from "./smoke.mjs";
const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
async function call(action, params) {
  process.stdout.write("LAB " + JSON.stringify({ action, params }) + "\n");
  const { value } = await lines.next();
  const reply = JSON.parse(value);
  if (reply.error) throw Error("lab rejected " + action);
  return reply;
}
const config = await call("config");
try {
  await exercise(config, async (url) => ({
    probe: await call("probe", url),
    teacher: (action, extra) => call("teacher", { action, extra }),
    student: (action, extra) => call("student", { action, extra }),
    joinTeacher: () => call("teacher", { action: "join" }),
    joinStudent: () => call("student", { action: "join" }),
    block: () => call("block"),
  }));
} finally {
  process.stdin.destroy();
}
