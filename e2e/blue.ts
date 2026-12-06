// 킬른 구조 + 블루 톤 화면을 헤드리스 크롬으로 확인하고 docs/shots/1206-blue 에 찍는다. dev 서버를 먼저 띄운다.
//   BASE=http://localhost:5199 node e2e/blue.ts
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const shots = resolve(import.meta.dirname, "../docs/shots/1206-blue");
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const ok = (c: boolean, msg: string) => {
  console.log(c ? "통과" : "실패", msg);
  if (!c) process.exitCode = 1;
};
const snap = async () => (await page.locator('[data-testid="stage"] canvas').screenshot()).toString("base64");
const settle = () => page.waitForTimeout(1600);

await page.goto(BASE);
await page.waitForSelector('[data-testid="stage"] canvas');
await settle();
const base = await snap();
await page.screenshot({ path: `${shots}/01-menchi.png` });
ok((await page.title()) === "Pinch", "제목이 Pinch");
ok(await page.getByText("Pinch", { exact: true }).first().isVisible(), "맨 위 바에 Pinch");

// 아이콘 탭
await page.getByRole("tab", { name: /3D icons/ }).click();
await page.locator('[data-asset="coin"]').click();
await settle();
await page.screenshot({ path: `${shots}/02-icons.png` });
ok((await snap()) !== base, "아이콘을 고르면 화면이 달라진다");
await page.getByRole("tab", { name: /Characters/ }).click();
await page.locator('[data-asset="menchi"]').click();
await settle();

// 주색 + 표정
await page.locator('button[aria-label="Main color #2b6cff"]').click();
await settle();
await page.getByRole("button", { name: "Sad", exact: true }).click();
await settle();
const blue = await snap();
ok(blue !== base, "주색과 표정을 바꾸면 화면이 달라진다");
await page.screenshot({ path: `${shots}/03-tint-face.png` });
await page.locator('[data-testid="tint-orig"]').click();
await page.getByRole("button", { name: "Smile", exact: true }).click();
await settle();

// AI 탭
await page.locator('[data-testid="tab-ai"]').click();
await settle();
await page.screenshot({ path: `${shots}/04-ai.png` });
ok((await page.locator('[data-testid="bridge-off"]').count()) === 0, "브리지가 켜져 있으면 꺼짐 안내가 없다");
await page.locator('[data-testid="tab-props"]').click();

// 내보내기: PNG 한 장
const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('[data-testid="export-btn"]').scrollIntoViewIfNeeded().then(() => page.locator('[data-testid="export-btn"]').click())]);
ok(/menchi-front\.png$/.test(dl.suggestedFilename()), `PNG 파일명 ${dl.suggestedFilename()}`);
await page.waitForTimeout(500);
await page.screenshot({ path: `${shots}/05-export-png.png` });

// 위 바 내보내기(일괄 ZIP)
const [zip] = await Promise.all([page.waitForEvent("download"), page.locator('[data-testid="fire"]').click()]);
ok(/\.zip$/.test(zip.suggestedFilename()), `ZIP 파일명 ${zip.suggestedFilename()}`);
await page.waitForTimeout(500);
await page.screenshot({ path: `${shots}/06-export-zip.png` });

// 되돌리기, 언어 전환
await page.getByRole("button", { name: "KO" }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${shots}/07-ko.png` });
await page.getByRole("button", { name: "EN" }).click();
await browser.close();
