// Browser-side test fixture. All identities and lesson data here are synthetic.
const { Room, RoomEvent, Track } = window.LivekitClient;
const peers = [];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (ok, message) => {
  if (!ok) throw Error(message);
};
async function until(predicate, message) {
  for (let i = 0; i < 150; i++) {
    if (predicate()) return;
    await pause(100);
  }
  throw Error(message + ': ' + peers.map((p) => p.media.size + '/' + p.messages.length).join(','));
}
const issues = [];
let context;
function sources(index) {
  const canvas = document.createElement('canvas');
  canvas.width = index ? 320 : 640;
  canvas.height = index ? 180 : 360;
  const ctx = canvas.getContext('2d');
  let frame = 0;
  const draw = () => {
    ctx.fillStyle = '#173450';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f2ba38';
    ctx.fillRect((frame++ * 6) % canvas.width, 10, 40, 40);
    ctx.font = '24px sans-serif';
    ctx.fillText('Lab ' + index + ' / ' + frame, 10, 100);
  };
  draw();
  const interval = setInterval(draw, index ? 200 : 100);
  const audio = context.createMediaStreamDestination();
  const tone = context.createOscillator();
  tone.frequency.value = 400 + index * 50;
  const volume = context.createGain();
  volume.gain.value = 0.04;
  tone.connect(volume).connect(audio);
  tone.start();
  return {
    video: canvas.captureStream(index ? 5 : 10).getVideoTracks()[0],
    audio: audio.stream.getAudioTracks()[0],
    stop() {
      clearInterval(interval);
      tone.stop();
    },
  };
}

async function joinPeer(room, url, index, token) {
  const client = new Room({ adaptiveStream: false, dynacast: false });
  const peer = { client, media: new Map(), messages: [], receivedAt: [], sources: sources(index) };
  peers.push(peer);
  client.on(RoomEvent.TrackSubscribed, (track, pub, sender) => {
    if (index && sender.identity !== 'teacher') issues.push('student received peer media');
    peer.media.set(sender.identity + '-' + track.kind, track);
    const element = track.attach();
    element.muted = track.kind === 'video';
    element.autoplay = true;
    document.body.append(element);
  });
  client.on(RoomEvent.TrackUnsubscribed, (track, pub, sender) => {
    peer.media.delete(sender.identity + '-' + track.kind);
    track.detach().forEach((el) => el.remove());
  });
  client.on(RoomEvent.DataReceived, (bytes, sender, kind, topic) => {
    if (sender?.identity !== 'teacher' || topic !== 'public-lesson')
      issues.push('unexpected sender or topic');
    peer.receivedAt.push(performance.now());
    peer.messages.push(new TextDecoder().decode(bytes));
  });
  client.on(RoomEvent.Reconnecting, () => issues.push('unexpected reconnect'));
  client.on(RoomEvent.Disconnected, () => {
    if (!peer.leaving) issues.push('unexpected disconnect');
  });
  await client.connect(url, token, { autoSubscribe: true, rtcConfig: { iceServers: [] } });
  check(client.name === room, 'wrong room');
  const local = client.localParticipant;
  if (index)
    local.setTrackSubscriptionPermissions(false, [{ participantIdentity: 'teacher', allowAll: true }]);
  await local.publishTrack(peer.sources.video, {
    source: Track.Source.Camera,
    simulcast: false,
    videoCodec: 'vp8',
  });
  await local.publishTrack(peer.sources.audio, { source: Track.Source.Microphone, dtx: false });
}

window.joinLab = async ({ room, tokens, url }) => {
  context = new AudioContext();
  await context.resume();
  for (const [index, token] of tokens.entries()) await joinPeer(room, url, index, token);
  await until(
    () => peers.every((peer, i) => peer.media.size === (i ? 2 : 2 * (peers.length - 1))),
    'missing subscriptions',
  );
  await pause(1500);
};

async function counters() {
  const values = new Map();
  for (const [i, peer] of peers.entries()) {
    for (const [sender, track] of peer.media) {
      const report = await track.getRTCStatsReport();
      const stats = [...report.values()].find((s) => s.type === 'inbound-rtp' && s.kind === track.kind);
      check(stats, 'missing RTP ' + sender);
      values.set(i + '/' + sender, {
        bytes: stats.bytesReceived,
        packets: stats.packetsReceived,
        lost: stats.packetsLost,
        decoded: track.kind === 'video' ? stats.framesDecoded : stats.totalAudioEnergy,
      });
    }
  }
  return values;
}

window.sampleLab = async (seconds) => {
  let first = await counters();
  const start = performance.now();
  const students = peers.slice(1);
  const deliveryMs = [];
  const lesson = [{ word: 'improve' }, { word: 'improve', meaning: '改善，提高' }, { word: 'repeat' }];
  const rounds = Math.max(3, Math.ceil(seconds / 10));
  let bytes = 0,
    packets = 0,
    lost = 0;
  for (let step = 0; step < rounds; step++) {
    const text = JSON.stringify({ lesson: peers[0].client.name, step, ...lesson[step % lesson.length] });
    const sent = performance.now();
    await peers[0].client.localParticipant.publishData(new TextEncoder().encode(text), {
      reliable: true,
      topic: 'public-lesson',
    });
    await until(() => students.every((s) => s.messages[step] === text), 'lesson sync failed');
    deliveryMs.push(Math.round(Math.max(...students.map((s) => s.receivedAt[step])) - sent));
    await pause(Math.max(0, (seconds * 1000 * (step + 1)) / rounds - performance.now() + start));
    const last = await counters();
    check(!issues.length, issues.join(','));
    check(
      students.every((s) => s.messages.length === step + 1),
      'duplicate or cross-room message',
    );
    check(first.size === students.length * 4 && last.size === first.size, 'unexpected media count');
    for (const [name, before] of first) {
      const after = last.get(name);
      check(
        after?.bytes > before.bytes && after.decoded > before.decoded,
        'no decoded media: ' + name + JSON.stringify({ before, after }),
      );
      bytes += after.bytes - before.bytes;
      packets += after.packets - before.packets;
      lost += after.lost - before.lost;
    }
    first = last;
  }
  const elapsed = (performance.now() - start) / 1000;
  return {
    seconds: +elapsed.toFixed(2),
    receivedTracks: first.size,
    bytes,
    packets,
    lost,
    receivedPayloadMbps: +((bytes * 8) / elapsed / 1e6).toFixed(3),
    lessonDeliveries: students.length * rounds,
    slowestStudentMsByStep: deliveryMs,
    peerMediaLeaks: 0,
  };
};
// A planned exit and a new session. The fixture explicitly sends a fresh snapshot.
async function leave(peer) {
  peer.leaving = true;
  peer.sources.stop();
  await peer.client.disconnect();
}
window.departLast = async () => {
  const old = peers.pop();
  await leave(old);
  await until(() => peers[0].media.size === (peers.length - 1) * 2, 'stale tracks after exit');
};
window.returnLast = async (token) => {
  const teacher = peers[0].client;
  const state = JSON.stringify({ lesson: teacher.name, word: 'review' });
  const send = (destinationIdentities) =>
    teacher.localParticipant.publishData(new TextEncoder().encode(state), {
      reliable: true,
      topic: 'public-lesson',
      destinationIdentities,
    });
  const others = peers.slice(1);
  const count = others.map((peer) => peer.messages.length);
  await send(undefined);
  await until(
    () => others.every((peer, i) => peer.messages[count[i]] === state),
    'lesson did not advance',
  );
  await joinPeer(teacher.name, location.origin.replace('http:', 'ws:'), peers.length, token);
  const returned = peers.at(-1);
  await until(
    () =>
      returned.media.size === 2 &&
      teacher.remoteParticipants.size === peers.length - 1 &&
      peers[0].media.size === (peers.length - 1) * 2,
    'missing tracks on reentry',
  );
  await pause(500);
  await send([returned.client.localParticipant.identity]);
  await until(() => returned.messages[0] === state, 'snapshot not restored');
  await pause(1000);
  check(!issues.length, issues.join(','));
  check(
    others.every((peer, i) => peer.messages.length === count[i] + 1) && returned.messages.length === 1,
    'snapshot delivered to wrong recipients',
  );
  const stats = await counters();
  for (const [id, value] of stats) check(value.decoded > 0, 'no media after reentry: ' + id);
  return 'fresh session, targeted snapshot and media verified';
};
window.leaveLab = async () => {
  for (const peer of peers) {
    await leave(peer);
  }
  await context.close();
};
