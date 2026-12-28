import { fork, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
mkdirSync("outputs/livekit-lab", { recursive: true });
const host = fork("lab/paired/serve.mjs", {
  windowsHide: true,
  stdio: ["ignore", "ignore", "inherit", "ipc"],
});
const closed = once(host, "exit");
try {
  const [signal] = await Promise.race([
    once(host, "message", { signal: AbortSignal.timeout(30000) }),
    closed.then(() => {
      throw Error("Demo failed to start. Check LiveKit binary and ports.");
    }),
  ]);
  assert.equal(signal, "ready");
  for (const args of [["check-av.mjs", "--pregranted"], ["check.mjs"]]) {
    const task = spawn(
      process.execPath,
      ["lab/paired/" + args[0], ...args.slice(1)],
      { windowsHide: true, stdio: "inherit", timeout: 120000 },
    );
    const [code] = await once(task, "exit");
    assert.equal(code, 0, args[0] + " failed");
  }
} finally {
  if (host.connected) host.disconnect();
  await closed;
}
