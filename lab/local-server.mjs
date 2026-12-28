import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { resolve, join } from "node:path";
import { readFile } from "node:fs/promises";
import { RoomServiceClient } from "livekit-server-sdk";
import assert from "node:assert/strict";

// The lab TURN listener and every relay allocation stay on the loopback device.
// Deny the complement of 127.0.0.1/32 (and IPv6), even if a client is modified.
function labRelay(port, classes, udpRelay) {
  // Two media connections per seat may gather several relay candidates each.
  // Reserve the same range per concurrent class, on the loopback device only.
  assert.ok([1, 2, 3].includes(classes));
  const firstPort = port + 100;
  const lastPort = firstPort + 128 * classes - 1;
  assert.ok(Number.isInteger(port) && port > 1024 && lastPort <= 65535);
  const excluded = ["::/0"];
  const host = 0x7f000001;
  for (let bits = 1; bits <= 32; bits++) {
    const step = 2 ** (32 - bits);
    const first = ((Math.floor(host / step) * step) ^ step) >>> 0;
    excluded.push(
      [24, 16, 8, 0].map((shift) => (first >>> shift) & 255).join(".") +
        "/" +
        bits,
    );
  }
  return [
    "turn:",
    "  enabled: true",
    '  bind_addresses: ["127.0.0.1"]',
    "  tls_port: " + (port + 3),
    ...(udpRelay ? ["  udp_port: " + (port + 4)] : []),
    "  external_tls: true",
    "  domain: classroom-loopback.invalid",
    "  relay_range_start: " + firstPort,
    "  relay_range_end: " + lastPort,
    '  allow_restricted_peer_cidrs: ["127.0.0.1/32"]',
    "  deny_peer_cidrs: " + JSON.stringify(excluded),
  ];
}
export async function launchLocal(
  port = 17880,
  { relay = false, classes = 1, udpRelay = false } = {},
) {
  const lab = resolve(import.meta.dirname, "../.data/livekit-lab");
  const exe = join(lab, "v1.14.1/livekit-server.exe");
  const digest = createHash("sha256")
    .update(await readFile(exe))
    .digest("hex");
  assert.equal(
    digest,
    "7a01a65b6bda14cc832a309998c41976a290364b2d55df5615b25af461b7a9b9",
  );
  const key = "lab" + randomBytes(8).toString("hex");
  const secret = randomBytes(32).toString("hex");
  const base = "http://127.0.0.1:" + port;
  const api = new RoomServiceClient(base, key, secret);
  const server = spawn(exe, ["--bind", "127.0.0.1", "--node-ip", "127.0.0.1"], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      // Only the disposable multi-class load test shares its host with
      // dozens of headless media endpoints. Prefer earlier Go GC there.
      ...(classes > 1 ? { GOGC: "35" } : {}),
      LIVEKIT_KEYS: key + ": " + secret,
      LIVEKIT_CONFIG: [
        "port: " + port,
        "token_revocation:",
        "  enabled: true",
        "rtc:",
        "  tcp_port: 0",
        "  udp_port: " + (port + 2),
        "  enable_loopback_candidate: true",
        "  use_external_ip: false",
        "  ips:",
        '    includes: ["127.0.0.1/32"]',
        ...(relay ? labRelay(port, classes, udpRelay) : []),
        "logging:",
        "  level: info",
      ].join("\n"),
    },
  });

  function stop() {
    if (server.exitCode === null && !server.killed) server.kill();
  }
  process.once("exit", stop);
  process.once("SIGINT", () => process.exit(130));
  process.once("SIGTERM", () => process.exit(143));
  return { key, secret, api, server, base, stop };
}
