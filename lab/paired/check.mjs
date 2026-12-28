import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
const out = resolve(import.meta.dirname, '../../outputs/livekit-lab');
try {
  const t = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const errors = [];
  t.on('pageerror', (e) => errors.push(e.message));
  t.on('console', (m) => {
    if (m.type() === 'error')
      errors.push(
        m
          .text()
          .replace(/#[a-f0-9]+/g, '#redacted')
          .slice(0, 400),
      );
  });
  const click = (p, key) =>
    p
      .locator('[data-action="' + key + '"]')
      .first()
      .tap({ timeout: 2400 });
  const see = (p, str) =>
    p.getByText(str, { exact: false }).first().waitFor({ state: 'visible', timeout: 3500 });
  const hidden = async (p, str) => assert.ok(!(await p.locator('body').innerText()).includes(str), str);
  await t.goto('http://127.0.0.1:17900/');

  const f = t.frameLocator('iframe');
  await see(f, 'explore');
  await see(t, '师生已连接');
  for (const [width, height] of [
    [1366, 768],
    [1180, 820],
    [820, 1180],
    [390, 844],
    [1440, 900],
  ]) {
    await t.setViewportSize({ width, height });
    assert.equal(await t.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(
      await t.frames()[1].evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
  }
  await click(t, 'theme');
  await click(t, 'theme');
  await t.screenshot({ path: out + '/paired.png', fullPage: true });
  await hidden(f, 'v. 探索');
  const studentRequest = (action, revision) =>
    t.frames()[1].evaluate(
      async ([action, revision]) => {
        const result = await post('action', { action, revision: revision ?? state.revision });
        return { code: result.status, fields: Object.keys(result.value), value: result.value.answer };
      },
      [action, revision],
    );
  const blocked = await studentRequest('show');
  assert.equal(blocked.code, 409);
  assert.ok(!blocked.fields.includes('meaning') && !blocked.fields.includes('right'));
  await click(t, 'show');
  await see(f, 'v. 探索');
  await click(t, 'next');
  await see(f, 'journey');
  await hidden(f, '旅行');
  await click(t, 'quiz');
  await see(f, '请选择一个答案');
  const before = await t.frames()[1].evaluate(() => state.revision);
  await click(f, 'pick1');
  await see(t, '需要讲解');
  const duplicated = await studentRequest('pick0');
  assert.equal(duplicated.code, 409);
  assert.equal(duplicated.value, 1);
  assert.ok(!duplicated.fields.includes('right') && !duplicated.fields.includes('meaning'));
  await hidden(f, '正确答案');
  await click(t, 'show');
  await see(f, '正确答案是 A');
  await click(t, 'next');
  await see(f, 'discover');
  assert.equal((await studentRequest('pick0', before)).code, 409);
  assert.ok(await t.frames()[1].evaluate(() => deliveryCount >= 4));
  await click(f, 'hand');
  await see(t, '学生举手了');
  await click(t, 'clearHand');
  await t.locator('[data-action=clearHand]').waitFor({ state: 'hidden', timeout: 3000 });
  await click(t, 'follow');
  await see(f, '跟读完成');
  await click(f, 'play');
  await t.frames()[1].waitForFunction(() => playback?.currentTime > 0, null, { timeout: 3000 });
  await click(f, 'done');
  await see(t, '学生已确认完成跟读');
  console.log('paired quiz, hand, follow passed');
  const pop = t.waitForEvent('popup', { timeout: 5000 });
  await click(t, 'detach');
  const s = await pop;
  await see(s, 'discover');
  await hidden(s, '发现');
  await click(t, 'next');
  await see(s, 'protect');
  await s.setViewportSize({ width: 390, height: 844 });
  await s.reload();
  await see(s, 'protect');
  await hidden(s, '保护');
  await click(t, 'show');
  await see(s, '保护');
  await s.screenshot({ path: out + '/paired-student.png' });
  await click(t, 'embed');
  await see(f, 'protect');
  assert.equal(s.isClosed(), true);
  await click(t, 'end');
  await click(t, 'finish');
  await see(f, '已结束');
  await see(t, '已结束');
  await click(t, 'restart');
  await see(f, 'explore');
  await hidden(f, 'v. 探索');
  assert.deepEqual(
    errors.filter((m) => !m.includes('409')),
    [],
  );
  console.log('window, reentry, end passed');
} finally {
  await browser.close();
}
