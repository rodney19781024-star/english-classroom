import { launchLocal } from './local-server.mjs';
import { randomBytes } from 'node:crypto';
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { AccessToken } from 'livekit-server-sdk';
import { chromium } from 'playwright-core';

const [classes = 1, students = 10, seconds = 15] = process.argv.slice(2).map(Number);
for (const [n, max] of [
  [classes, 3],
  [students, 10],
  [seconds, 5400],
]) {
  assert(
    Number.isInteger(n) && n >= 1 && n <= max,
    'Usage: node run.mjs [1-3 classes] [1-10 students] [1-5400 seconds]',
  );
}
const { key, secret, api, server, base, stop } = await launchLocal();
let log = '';
for (const stream of [server.stdout, server.stderr]) {
  stream.on('data', (chunk) => {
    log = (log + chunk).slice(-4000);
  });
}
let browser;
const timeout = setTimeout(
  () => {
    console.error('Lab timeout');
    process.exit(1);
  },
  (seconds + 120) * 1000,
);

function ticket(room, i) {
  const identity = i === 0 ? 'teacher' : 'pupil-' + i;
  const token = new AccessToken(key, secret, { identity, ttl: 180 });
  token.addGrant({
    room,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: i === 0,
  });
  return token.toJwt();
}
async function startClass(index) {
  const room = 'lab-' + index + '-' + randomBytes(5).toString('hex');
  const tokens = await Promise.all(Array.from({ length: students + 1 }, (_, i) => ticket(room, i)));
  const page = await browser.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning')
      log += m.text().replace(/\?[^\s']+/g, '?...') + '\n';
  });
  page.on('response', (r) => {
    log += r.status() + ' ' + new URL(r.url()).pathname + '\n';
  });
  page.on('websocket', (s) => {
    log += 'WS ' + new URL(s.url()).pathname + '\n';
    s.on('socketerror', (m) => {
      log += m + '\n';
    });
  });
  await page.route('**/*', (route) => {
    const url = route.request().url();
    return url.startsWith(base + '/') ? route.continue() : route.abort();
  });
  await page.goto(base + '/');
  await page.addScriptTag({
    path: join(import.meta.dirname, '../node_modules/livekit-client/dist/livekit-client.umd.js'),
  });
  await page.addScriptTag({ path: join(import.meta.dirname, 'classroom.js') });
  await page.evaluate((config) => window.joinLab(config), {
    room,
    tokens,
    url: base.replace('http:', 'ws:'),
  });
  return { room, page };
}

try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw Error('LiveKit startup failed');
    if (
      await api.listRooms().then(
        () => true,
        () => false,
      )
    )
      break;
    if (i === 59) throw Error('LiveKit API not ready');
    await sleep(200);
  }
  console.log('LiveKit ready, PID', server.pid);
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ],
  });
  const rooms = await Promise.all(Array.from({ length: classes }, (_, i) => startClass(i)));
  const verifyRoster = async () => {
    for (const { room } of rooms) {
      const members = await api.listParticipants(room);
      assert.equal(members.length, students + 1);
      for (const member of members) {
        assert.equal(member.tracks.length, 2);
        assert.equal(member.permission.canPublishData, member.identity === 'teacher');
      }
    }
  };
  await verifyRoster();
  console.log('Connected', classes * (students + 1), 'participants. Sampling', seconds, 'seconds');
  const results = await Promise.all(
    rooms.map(({ page }) => page.evaluate((n) => window.sampleLab(n), seconds)),
  );
  await verifyRoster();
  for (const [i, { room, page }] of rooms.entries()) {
    await page.evaluate(() => window.departLast());
    for (let j = 0; j < 25 && (await api.listParticipants(room)).length !== students; j++)
      await sleep(200);
    assert.equal((await api.listParticipants(room)).length, students);
    results[i].reentry = await page.evaluate(
      (token) => window.returnLast(token),
      await ticket(room, students),
    );
  }
  await verifyRoster();
  for (const { page } of rooms) await page.evaluate(() => window.leaveLab());
  for (const { room } of rooms) {
    for (let i = 0; i < 25 && (await api.listParticipants(room)).length; i++) await sleep(200);
    assert.equal((await api.listParticipants(room)).length, 0);
  }
  const report = {
    date: new Date().toISOString(),
    livekit: '1.14.1',
    browser: browser.version(),
    scope: 'localhost, synthetic media, one page per class',
    classes,
    students,
    seconds,
    results,
  };
  const out = resolve(import.meta.dirname, '../outputs/livekit-lab');
  await mkdir(out, { recursive: true });
  const file = join(out, classes + 'x' + (students + 1) + '-' + seconds + 's-' + Date.now() + '.json');
  await writeFile(file, JSON.stringify(report, null, 2) + '\n');
  console.log('PASS', file, results);
} catch (error) {
  console.error(
    (String(error.stack) + '\n' + log)
      .replaceAll(secret, '[secret]')
      .replaceAll(key, '[key]')
      .replace(/eyJ[\w.-]+/g, '[jwt]')
      .replace(/access_token=[^&\s]+/g, 'access_token=[redacted]'),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  stop();
  clearTimeout(timeout);
}
