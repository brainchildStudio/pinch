// 세트 아이콘(icons3d) 자산 목록, 뷰포트, 재질 결 바꾸기, 선물 bpy 비교판 캡처. pnpm dev + pnpm bridge 를 먼저 띄운다.
//   BASE=http://localhost:5195 BPY_RUN=<run 번호> SHEET=<시트 주소> node e2e/icons3d.ts
// 시트 그리기와 모델링 시작 응답만 이미 만든 결과로 바꿔 끼운다(e2e/sheet.ts 와 같은 방식). 새 그림은 그리지 않는다.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { decodePng } from "../server/png.ts";

const BASE = process.env.BASE ?? "http://localhost:5173";
const run = process.env.BPY_RUN ?? "";
const sheet = process.env.SHEET ?? "";
const shots = resolve(import.meta.dirname, "../docs/shots/1211-icons3d");
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript(() => localStorage.setItem("pinch:lang", "ko"));
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
await page.goto(BASE);
await page.waitForSelector('[data-asset="hochi"]');

// 1. 자산 목록: 세트별 묶음
await page.getByRole("tab", { name: /3D 아이콘/ }).click();
await page.waitForSelector('[data-group="ui"]');
const groups = await page.locator(".k3-agroup").evaluateAll((els) => els.map((e) => `${(e as HTMLElement).dataset.group}:${e.textContent}`));
console.log("묶음", groups.join(" | "));
await page.screenshot({ path: `${shots}/01-list-top.png` });
for (const g of ["ui", "money", "game", "bom"]) {
  await page.locator(`[data-group="${g}"]`).evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(700);
  await page.locator(".k-left").screenshot({ path: `${shots}/02-list-${g}.png` });
}

// 2. 새 아이콘 몇 개를 뷰포트에
const view = async (id: string) => {
  await page.locator(`[data-asset="${id}"]`).click();
  await page.waitForTimeout(3500);
};
for (const id of ["ui-home", "money-piggy", "game-gift", "game-trophy", "bom-truck", "bom-toilet"]) {
  await view(id);
  await page.screenshot({ path: `${shots}/03-view-${id}.png` });
  console.log("캡처", id);
}

// 3. 재질 결: 원본, 클레이, 글로시, 글래스. 뷰포트 그림이 결마다 달라지는지 픽셀로 잰다
for (const id of ["game-gift", "bom-truck"]) {
  await view(id);
  const canvas = page.locator("canvas").first();
  const pics: Record<string, Buffer> = {};
  for (const f of ["원본", "클레이", "글로시", "글래스"]) {
    await page.getByRole("group", { name: "재질 결" }).getByRole("button", { name: f, exact: true }).click();
    await page.waitForTimeout(2500);
    pics[f] = await canvas.screenshot({ path: `${shots}/04-finish-${id}-${f}.png` });
  }
  const diff = (a: Buffer, b: Buffer) => {
    const x = decodePng(a), y = decodePng(b);
    let n = 0;
    for (let i = 0; i < x.data.length; i += 4) if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 24) n++;
    return ((n / (x.data.length / 4)) * 100).toFixed(1);
  };
  console.log(`결 ${id}: 바뀐 픽셀 % 원본→클레이 ${diff(pics["원본"], pics["클레이"])}, 클레이→글로시 ${diff(pics["클레이"], pics["글로시"])}, 글로시→글래스 ${diff(pics["글로시"], pics["글래스"])}`);
  await page.getByRole("group", { name: "재질 결" }).getByRole("button", { name: "원본", exact: true }).click();
}

// 4. 선물 bpy 비교판(도형 도구로 다시 돌린 회차)
if (run && sheet) {
  await page.route("**/api/sheet", (r) => (r.request().method() === "POST" ? r.fulfill(json({ id: "fake-sheet" }, 202)) : r.fallback()));
  await page.route("**/api/jobs/fake-sheet", (r) => r.fulfill(json({ id: "fake-sheet", kind: "sheet", status: "done", stage: "끝", result: { batch: "x", sheets: [{ url: sheet }] } })));
  await page.route("**/api/model", (r) => (r.request().method() === "POST" ? r.fulfill(json({ id: "fake-model", runId: run }, 202)) : r.fallback()));
  await page.route("**/api/jobs/fake-model", (r) => r.fulfill(json({ id: "fake-model", kind: "model", status: "done", stage: "끝" })));
  await page.getByTestId("tab-ai").click();
  await page.waitForSelector('[data-testid="sheet-flow"]');
  await page.getByTestId("sheet-req").fill("분홍 리본이 달린 초록 선물 상자");
  await page.getByTestId("sheet-draw").click();
  await page.waitForSelector('[data-testid="sheet-cands"] img');
  await page.getByTestId("sheet-pick-0").click();
  await page.getByRole("button", { name: "bpy 직접" }).click();
  await page.getByTestId("sheet-start").click();
  await page.waitForSelector('[data-testid="sheet-rounds"] img');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${shots}/05-gift-rounds.png` });
  await page.locator(".k3-ai").screenshot({ path: `${shots}/05-gift-rounds-pane.png` });
  await page.locator(".k3-round.is-best").getByRole("button", { name: "화면에서 보기" }).click();
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${shots}/06-gift-preview.png` });
  console.log("캡처 선물 비교판");
}
await browser.close();
