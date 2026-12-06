// 고정 자세를 실제 화면에서 확인한다. 캐릭터 x 자세 캡처, 새로 고침 뒤 유지, 공유 링크, PNG 내보내기 차이.
//   BASE=http://localhost:5192 node e2e/poses.ts      -> docs/shots/1206-poses/
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const out = resolve(import.meta.dirname, "../docs/shots/1206-poses");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const ok = (c: boolean, msg: string) => {
  console.log(c ? "통과" : "실패", msg);
  if (!c) process.exitCode = 1;
};
const base = { assetId: "menchi", rotation: { x: 0, y: 0, z: 0 }, distance: 5.5, fov: 32, background: { mode: "transparent" }, light: "soft", finish: "clay", charFinish: "original", shadow: 0.3, pan: { x: 0, y: 0 }, tint: "", face: "smile", pose: "" };
const hash = (s: object) => `#s=${Buffer.from(encodeURIComponent(JSON.stringify({ ...base, ...s }))).toString("base64")}`;
const chars = ["menchi", "hochi", "tachi", "sofchi", "solchi"];
const angles: Record<string, { x: number; y: number; z: number }> = { front: { x: 0, y: 0, z: 0 }, tq: { x: 8, y: 35, z: 0 } };
const poses = ["", "wave", "cheer", "jump", "run", "walk", "dance", "curious", "lookup", "shy"];

const files: Record<string, string> = {};
for (const [an, rotation] of Object.entries(angles)) {
  await page.goto("about:blank");
  await page.goto(BASE + hash({ rotation }));
  await page.waitForSelector('[data-asset="menchi"]');
  for (const c of chars) {
    await page.click(`[data-asset="${c}"]`);
    await page.waitForTimeout(2200);
    if (c !== "solchi") await page.waitForSelector('[data-testid="pose-row"]', { timeout: 8000 });
    const chips = await page.locator('[data-testid="pose-row"] [data-pose]').evaluateAll((els) => els.map((e) => e.getAttribute("data-pose")));
    if (an === "front") console.log(c, "칩", chips.join(",") || "(없음, 구역 숨김)");
    if (c === "solchi") ok(chips.length === 0, "솔치는 자세 칸이 숨겨짐");
    for (const p of poses) {
      if (c === "solchi" && p) continue;
      if (p) await page.locator(`[data-testid="pose-row"] [data-pose="${p}"]`).click();
      else if (chips.length) await page.locator(`[data-testid="pose-row"] [data-pose=""]`).click();
      await page.waitForTimeout(350);
      const f = join(out, `${c}-${p || "rest"}-${an}.png`);
      await page.locator('[data-testid="stage"] canvas').screenshot({ path: f });
      files[`${c}/${p || "rest"}/${an}`] = f;
    }
  }
}

// 유지: 자세를 고르고 새로 고침해도 남음, 공유 링크에 pose 가 실림
await page.goto("about:blank");
await page.goto(BASE);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('[data-asset="menchi"]');
await page.waitForTimeout(2000);
await page.locator('[data-pose="wave"]').click();
await page.waitForTimeout(800);
await page.reload();
await page.waitForSelector('[data-pose="wave"]');
ok((await page.locator('[data-pose="wave"]').getAttribute("aria-pressed")) === "true", "새로 고침 뒤 자세 유지");
await page.goto("about:blank");
await page.goto(BASE + hash({ pose: "cheer" }));
await page.waitForSelector('[data-pose="cheer"]');
ok((await page.locator('[data-pose="cheer"]').getAttribute("aria-pressed")) === "true", "공유 링크의 자세가 적용됨");

// PNG 내보내기에 자세가 찍힘
async function exportBytes(pose: string) {
  await page.goto("about:blank");
  await page.goto(BASE + hash({ pose }));
  await page.waitForSelector('[data-testid="stage"] canvas');
  await page.waitForTimeout(2500);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-btn").click()]);
  const p = join(out, `export-${pose || "rest"}.png`);
  await dl.saveAs(p);
  return readFileSync(p);
}
const a = await exportBytes("");
const b = await exportBytes("wave");
ok(!a.equals(b), "PNG 내보내기가 자세에 따라 달라짐");
await browser.close();
console.log(JSON.stringify(files));
