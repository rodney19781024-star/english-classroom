import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { connectMedia } from "../client/connect.js";

function fixture(t, hostname = "127.0.0.1") {
  const previous = globalThis.location;
  globalThis.location = { hostname };
  t.after(() => {
    if (previous === undefined) delete globalThis.location;
    else globalThis.location = previous;
  });
  const room = { engine: new EventEmitter(), connect: (...args) => args };
  const joined = (credential) =>
    room.engine.emit("joined", {
      iceServers: [
        { urls: ["stun:unused.invalid:3478"] },
        {
          urls: ["turns:classroom-loopback.invalid:443?transport=tcp"],
          username: "lab",
          credential,
        },
      ],
    });
  return { room, joined };
}

test("the isolated TURN settings survive a signal resume and update at the next full join", (t) => {
  const { room, joined } = fixture(t);
  const [, , options] = connectMedia(room, "ws://127.0.0.1:18270", "ticket");
  const config = options.rtcConfig;
  assert.deepEqual(config.iceServers, []);
  joined("first");
  const local = [
    {
      urls: ["turn:127.0.0.1:18273?transport=tcp"],
      username: "lab",
      credential: "first",
    },
  ];
  assert.deepEqual(config.iceServers, local);
  room.engine.emit("signalResumed");
  assert.deepEqual(config.iceServers, local);
  joined("next");
  assert.deepEqual(config.iceServers, [{ ...local[0], credential: "next" }]);
  room.engine.emit("joined", { iceServers: [] });
  assert.deepEqual(config.iceServers, []);
});

test("a second connection uses its own port and WSS keeps the SDK's ICE configuration", (t) => {
  const { room, joined } = fixture(t, "localhost");
  connectMedia(room, "ws://127.0.0.1:17910", "one");
  const [, , options] = connectMedia(room, "ws://127.0.0.1:18270", "two");
  joined("again");
  assert.equal(room.engine.listenerCount("joined"), 1);
  assert.deepEqual(options.rtcConfig.iceServers[0].urls, [
    "turn:127.0.0.1:18273?transport=tcp",
  ]);
  const url = "wss://school.invalid";
  assert.deepEqual(connectMedia(room, url, "official"), [url, "official"]);
  assert.equal(room.engine.listenerCount("joined"), 0);
});

test("a non-local page never opts into lab media overrides", (t) => {
  const { room } = fixture(t, "school.invalid");
  const url = "ws://127.0.0.1:18270";
  assert.deepEqual(connectMedia(room, url, "ticket"), [url, "ticket"]);
  assert.equal(room.engine.listenerCount("joined"), 0);
});

test("a signal resume refreshes the local relay credential before restarting ICE", async (t) => {
  const { room, joined } = fixture(t);
  const response = {
    iceServers: [
      {
        urls: ["turns:classroom-loopback.invalid:443?transport=tcp"],
        username: "rotated",
        credential: "from-resume",
      },
    ],
  };
  const reconnect = async function (url) {
    assert.equal(this, room.engine.client);
    assert.equal(url, "ws://127.0.0.1:18270");
    return response;
  };
  room.engine.client = { reconnect };
  const [, , options] = connectMedia(room, "ws://127.0.0.1:18270", "ticket");
  joined("before");
  const value = await room.engine.client.reconnect("ws://127.0.0.1:18270");
  assert.equal(value, response);
  assert.deepEqual(options.rtcConfig.iceServers, [
    {
      username: "rotated",
      credential: "from-resume",
      urls: ["turn:127.0.0.1:18273?transport=tcp"],
    },
  ]);
  assert.deepEqual(response.iceServers[0].urls, [
    "turns:classroom-loopback.invalid:443?transport=tcp",
  ]);
  connectMedia(room, "wss://school.invalid", "real");
  assert.equal(room.engine.client.reconnect, reconnect);
});

test("a separately configured local media server keeps its own ICE list and credentials", async (t) => {
  const { room, joined } = fixture(t);
  const reply = {
    iceServers: [
      {
        urls: ["turns:own-relay.invalid:443"],
        username: "own",
        credential: "private",
      },
    ],
  };
  room.engine.client = { reconnect: async () => reply };
  const [, , options] = connectMedia(room, "ws://127.0.0.1:7880", "test");
  const direct = () =>
    assert.equal(
      "iceServers" in options.rtcConfig,
      false,
      "Let LiveKit use the supplied ICE servers",
    );
  room.engine.emit("joined", reply);
  direct();
  joined("local");
  assert.equal(options.rtcConfig.iceServers[0].credential, "local");
  await room.engine.client.reconnect();
  direct();
  assert.equal(reply.iceServers[0].credential, "private");
});
