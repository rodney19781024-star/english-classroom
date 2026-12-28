// Local Windows development: Chromium may stop gathering a usable loopback UDP
// path after a camera permission is granted. Only the bundled loopback lab
// advertises this reserved name. Public WSS always keeps LiveKit's native ICE.
const labListeners = new WeakMap();

export function connectMedia(room, url, token) {
  labListeners.get(room)?.();
  const node = /^ws:\/\/127\.0\.0\.1:(\d+)\/?$/.exec(url);
  if (!node || !["127.0.0.1", "localhost"].includes(location.hostname))
    return room.connect(url, token);

  const engine = room.engine;
  const port = Number(node[1]) + 3;
  const rtcConfig = { iceServers: [] };
  // livekit-client 2.26.3 reads rtcConfig after 'joined' and again on signal
  // resume. Rewriting the first join response alone loses the local mapping
  // during ICE restart. Only the dedicated lab should use this mapping.
  const configure = ({ iceServers = [] }) => {
    const relay = iceServers.find((server) =>
      server.urls.some(
        (uri) => uri.split("?")[0] === "turns:classroom-loopback.invalid:443",
      ),
    );
    // In 2.26.3 even an empty array overrides the list supplied by a
    // self-hosted server. Only substitute the reserved local test relay.
    if (!relay && iceServers.length) {
      delete rtcConfig.iceServers;
      return;
    }
    rtcConfig.iceServers = relay
      ? [
          {
            username: relay.username,
            credential: relay.credential,
            urls: ["turn:127.0.0.1:" + port + "?transport=tcp"],
          },
        ]
      : [];
  };
  if (engine) {
    engine.on("joined", configure);
    // In 2.26.3 a signal resume returns a new TURN credential directly to
    // the engine without a 'joined' event. Use that reply before ICE starts.
    // This hook is per local room. Never change the SDK prototype or WSS.
    const signal = engine.client;
    const reconnect = signal?.reconnect;
    async function resume(...args) {
      const reply = await reconnect.apply(this, args);
      if (reply?.iceServers && signal.reconnect === resume) configure(reply);
      return reply;
    }
    if (reconnect) signal.reconnect = resume;
    labListeners.set(room, () => {
      if (signal?.reconnect === resume) signal.reconnect = reconnect;
      if (engine.rtcConfig === rtcConfig) engine.rtcConfig = {};
      engine.off("joined", configure);
      labListeners.delete(room);
    });
  }
  return room.connect(url, token, { rtcConfig });
}
