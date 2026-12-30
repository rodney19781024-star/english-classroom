import { dispose } from "@livekit/rtc-node";
import { configuration } from "./admission.mjs";
import { startBridge } from "./bridge.mjs";
try {
  const service = startBridge(configuration(), {
    port: Number(process.env.CLASSROOM_NATIVE_PORT || 7898),
    maxClients: Number(process.env.CLASSROOM_NATIVE_MAX_CLIENTS || 32),
  });
  const port = await service.listening;
  console.log("Native classroom listening on loopback port", port);
  let stopped = false;
  async function stop() {
    if (stopped) return;
    stopped = true;
    await service.stop();
    await dispose();
  }
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
} catch {
  console.error(
    "Classroom gateway could not start. Verify environment and loopback port.",
  );
  process.exitCode = 1;
}
