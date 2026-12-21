// 유튜브 1편용 한국어 화면을 docs/shots/1221-ko 에 찍는다. dev(5199)와 bridge 를 먼저 띄운다.
//   BASE=http://localhost:5199 node e2e/ko-1221.ts
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const shots = resolve(import.meta.dirname, "../docs/shots/1221-ko");
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => localStorage.setItem("pinch:lang", "ko"));
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const settle = (ms = 1800) => page.waitForTimeout(ms);
const shot = async (name: string) => { await page.screenshot({ path: `${shots}/${name}.png` }); console.log("찍음", name); };
const tryStep = async (name: string, fn: () => Promise<void>) => { try { await fn(); } catch (e) { console.log("실패", name, (e as Error).message.split("\n")[0]); } };

await page.goto(BASE);
await page.waitForSelector('[data-testid="stage"] canvas');
await settle(2500);
await shot("01-menchi");

await tryStep("02-icons", async () => {
  await page.getByRole("tab").nth(1).click();
  await page.locator('[data-asset="coin"]').click();
  await settle();
  await shot("02-icons");
  await page.getByRole("tab").nth(0).click();
  await page.locator('[data-asset="menchi"]').click();
  await settle();
});

await tryStep("04-ai", async () => {
  await page.locator('[data-testid="tab-ai"]').click();
  await page.mouse.move(1100, 500); await page.mouse.down(); await page.mouse.move(1110, 500); await page.mouse.up();
  await settle(4000);
  await shot("04-ai");
});

await tryStep("05-export", async () => {
  await page.locator('[data-testid="tab-props"]').click();
  await page.locator('[data-testid="export-btn"]').scrollIntoViewIfNeeded();
  await settle();
  await shot("05-export-png");
});

await tryStep("06-blender-row", async () => {
  await page.locator('[data-testid="copy-inbox"]').scrollIntoViewIfNeeded();
  await settle(800);
  await page.locator('[data-testid="copy-inbox"]').locator("xpath=ancestor::*[self::section or self::div][2]").screenshot({ path: `${shots}/06-blender-inbox.png` });
  console.log("찍음 06-blender-inbox");
});

await tryStep("07-pack", async () => {
  await page.locator('[data-testid="mode-pack"]').click();
  await settle(2500);
  await shot("07-pack");
});

await browser.close();
