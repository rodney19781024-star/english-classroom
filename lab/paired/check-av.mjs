import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--mute-audio",
    "--disable-gpu",
    "--num-raster-threads=1",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  hasTouch: true,
});
page.setDefaultTimeout(18000);
const errors = [];
page.on("console", (m) => {
  if (m.type() === "error")
    console.log(
      m
        .text()
        .replace(/#[a-f0-9]+/g, "#...")
        .slice(0, 180),
    );
});
page.on("pageerror", (e) => errors.push(e.message));
const teacher = page.locator("english-live-room");
let learner;
const tap = (p, name) => p.getByRole("button", { name, exact: true }).tap();
async function playback(p, sel) {
  const start = Date.now();
  while (Date.now() - start < 9000) {
    if (
      await p
        .locator(sel)
        .first()
        .evaluate(
          (e) =>
            !e.paused &&
            e.currentTime > 0.1 &&
            (e.tagName !== "VIDEO" || e.videoWidth > 0),
        )
    )
      return;
    await page.waitForTimeout(150);
  }
  throw Error("没有播放 " + sel);
}
try {
  if (process.argv.includes("--pregranted")) {
    await page.context().grantPermissions(["camera", "microphone"]);
  }
  await page.goto("http://127.0.0.1:17900/");
  await page.frameLocator("iframe").locator("[data-action=rtc]").waitFor();
  const paired = process.argv.includes("--embedded");
  const [student] = paired
    ? [page.frameLocator("iframe")]
    : await Promise.all([
        page.waitForEvent("popup"),
        page.locator("[data-action=detach]").tap(),
      ]);
  learner = student.locator("english-live-room");
  if (!paired) await student.setViewportSize({ width: 390, height: 844 });
  await student.locator("[data-action=rtc]").tap();
  await learner.getByText("等待教师进入", { exact: true }).waitFor();
  await page.locator("[data-action=rtc]").tap();
  await teacher.getByText("体验学生", { exact: true }).waitFor();
  assert.equal(await teacher.locator("video,audio").count(), 0);
  assert.equal(await learner.locator("video,audio").count(), 0);
  await page.context().grantPermissions(["camera", "microphone"]);
  await tap(teacher, "开启摄像头");
  await playback(learner, "article video");
  await tap(teacher, "开启麦克风");
  await playback(learner, "audio");
  await tap(learner, "开启摄像头");
  await playback(teacher, "article video");
  await tap(learner, "举手");
  await teacher.getByText("体验学生 · 举手").waitFor();
  await tap(teacher, "邀请发言");
  await learner.getByText("接受并开麦").waitFor();
  assert.equal(await teacher.locator("audio").count(), 0);
  await tap(learner, "接受并开麦");
  await playback(teacher, "audio");
  if (!paired)
    await student.screenshot({
      path: resolve(
        import.meta.dirname,
        "../../outputs/livekit-lab/student-av.png",
      ),
    });
  await tap(teacher, "浅色");
  await page.screenshot({
    path: resolve(
      import.meta.dirname,
      paired
        ? "../../outputs/livekit-lab/paired-av.png"
        : "../../outputs/livekit-lab/teacher-av.png",
    ),
  });
  await tap(teacher, "静音");
  await learner.getByText("举手", { exact: true }).waitFor();
  await teacher.locator("audio").waitFor({ state: "detached" });
  await tap(teacher, "随机点名");
  await tap(learner, "接受并开麦");
  await playback(teacher, "audio");
  await tap(teacher, "全班静音");
  await teacher.locator("audio").waitFor({ state: "detached" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  const checkWidth = async (p) =>
    assert.equal(
      await p
        .locator("section")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      true,
    );
  await checkWidth(teacher);
  await checkWidth(learner);
  await tap(teacher, "收起");
  await page.setViewportSize({ width: 820, height: 1100 });
  await checkWidth(teacher)
  assert.ok(await teacher.locator("article video").first().isVisible(),"收起后老师应继续看到学生画面")
  await playback(teacher,"article video")
  const side=async()=> (await teacher.boundingBox()).x
  const before=await side()
  await tap(teacher,"换边")
  assert.ok(Math.abs(before-await side())>90)
  await tap(learner,"举手")
  await teacher.getByText("体验学生 · 举手").waitFor()
  await tap(teacher,"邀请发言")
  await tap(learner,"暂不发言")
  await tap(teacher,"展开课堂");
  await checkWidth(teacher);
  await tap(teacher, "退出通话");
  await learner.getByText("等待教师进入", { exact: true }).waitFor();
  await tap(learner, "退出通话");
  assert.deepEqual(errors, []);
  console.log(
    "PASS real LiveKit camera and microphone playback in both directions, consent, hand, pick, mute, mute all, disconnect",
  );
} catch (e) {
  for (const p of [teacher, learner].filter(Boolean))
    console.log(
      await p
        .locator("section")
        .allInnerTexts()
        .catch(() => []),
    );
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
