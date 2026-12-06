// 색 바꾸기, 표정 바꾸기, 기즈모를 헤드리스 크롬으로 확인하고 docs/shots/1206 에 찍는다. pnpm dev 를 먼저 띄운다.
//   node e2e/bench.ts
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const shots = resolve(import.meta.dirname, "../docs/shots/1206");
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const ok = (c: boolean, msg: string) => {
  console.log(c ? "통과" : "실패", msg);
  if (!c) process.exitCode = 1;
};
const stage = () => page.locator('[data-testid="stage"] canvas');
const snap = async () => (await stage().screenshot()).toString("base64");
const settle = () => page.waitForTimeout(1500);
const pick = async (name: string) => {
  await page.getByRole("button", { name }).first().click();
  await settle();
};

await page.goto(BASE);
await page.waitForSelector('[data-testid="stage"] canvas');
await pick("멘치");
await settle();
const base = await snap();
await page.screenshot({ path: `${shots}/01-menchi-original.png` });

// 색 바꾸기
await page.locator('button[aria-label="주색 #2b6cff"]').click();
await settle();
const blue = await snap();
ok(blue !== base, "주색을 바꾸면 화면이 달라진다");
await page.screenshot({ path: `${shots}/02-menchi-tint-blue.png` });
await page.locator('button[aria-label="주색 #e2677f"]').click();
await settle();
await page.screenshot({ path: `${shots}/03-menchi-tint-pink.png` });
await page.locator('[data-testid="tint-orig"]').click();
await settle();
ok((await snap()) === base, "원본을 누르면 파일 색으로 돌아온다");

// 표정
const faceBtns = page.locator("section", { has: page.getByText("표정", { exact: true }) }).locator(".seg button");
ok((await faceBtns.count()) === 7, "표정 일곱 개가 보인다");
const smile = await snap();
await faceBtns.filter({ hasText: "윙크" }).click();
await settle();
const wink = await snap();
ok(wink !== smile, "표정을 바꾸면 화면이 달라진다");
await page.screenshot({ path: `${shots}/04-menchi-face-wink.png` });
await faceBtns.filter({ hasText: "슬픔" }).click();
await settle();
await page.screenshot({ path: `${shots}/05-menchi-face-sad.png` });

// 되돌리기: 표정 슬픔 -> 윙크
await page.keyboard.press("Meta+z");
await settle();
ok((await snap()) === wink, "되돌리기로 이전 표정으로 돌아온다");

// 기즈모
ok(await page.locator('[data-testid="gizmo"]').isVisible(), "기즈모가 보인다");
await page.locator('[data-testid="gz--x"] .dot').click({ force: true });
await page.waitForTimeout(600);
ok((await page.locator(".hud .read").innerText()).includes("Y 90°"), "옆 끝을 누르면 옆면 각도(Y 90)로 간다");
await page.screenshot({ path: `${shots}/06-gizmo-side.png` });
const box = (await page.locator('[data-testid="gizmo-disc"]').boundingBox())!;
await page.mouse.move(box.x + 46, box.y + 46);
await page.mouse.down();
await page.mouse.move(box.x + 46 + 60, box.y + 46 + 20, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(300);
const rd = await page.locator(".hud .read").innerText();
ok(!rd.includes("Y 90°"), `기즈모 끌기로 각도가 바뀐다 (${rd})`);
await page.screenshot({ path: `${shots}/07-gizmo-drag.png` });
const d0 = await page.locator(".hud .read").innerText();
const z = (await page.locator('[data-testid="gizmo-zoom"]').boundingBox())!;
await page.mouse.move(z.x + 14, z.y + 14);
await page.mouse.down();
await page.mouse.move(z.x + 14, z.y - 40, { steps: 5 });
await page.mouse.up();
await settle();
await page.screenshot({ path: `${shots}/08-gizmo-zoom-in.png` });
const p = (await page.locator('[data-testid="gizmo-pan"]').boundingBox())!;
await page.mouse.move(p.x + 14, p.y + 14);
await page.mouse.down();
await page.mouse.move(p.x - 60, p.y + 60, { steps: 5 });
await page.mouse.up();
await settle();
ok(await page.locator('[data-testid="fit"]').isEnabled(), "손 도구로 화면 이동하면 화면 맞춤이 켜진다");
await page.screenshot({ path: `${shots}/09-gizmo-pan.png` });
ok(d0 === (await page.locator(".hud .read").innerText()), "확대·이동은 각도를 바꾸지 않는다");

// 기존 팬(우클릭 끌기)과 겹치지 않음
await page.locator('[data-testid="fit"]').click();
const st = (await page.locator('[data-testid="stage"]').boundingBox())!;
await page.mouse.move(st.x + 300, st.y + 300);
await page.mouse.down({ button: "right" });
await page.mouse.move(st.x + 360, st.y + 330, { steps: 4 });
await page.mouse.up({ button: "right" });
ok(await page.locator('[data-testid="fit"]').isEnabled(), "우클릭 끌기 팬이 그대로 된다");

// 아이콘과 종
await pick("알림 종");
await page.screenshot({ path: `${shots}/10-bell-hunyuan.png` });
await page.locator('button[aria-label="주색 #2b6cff"]').click();
await settle();
await page.screenshot({ path: `${shots}/11-bell-tint-blue.png` });
await browser.close();
