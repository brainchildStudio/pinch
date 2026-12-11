// 색 영역 점수 화면 캡처: 모델링 회차에 실루엣과 색 영역 점수가 나란히 나오는지. pnpm dev + pnpm bridge 를 먼저 띄운다.
//   BASE=http://localhost:5196 RUNS=<이름:run 번호,이름:run 번호> SHEET=<시트 주소> [SHOTS=docs/shots/<폴더>] node e2e/color-score.ts
// 시트 그리기와 모델링 시작 응답만 이미 만든 결과로 바꿔 끼운다(e2e/sheet.ts 와 같은 방식). 새 그림은 그리지 않는다.
import { chromium } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const runs = (process.env.RUNS ?? "").split(",").filter(Boolean).map((s) => s.split(":"));
const sheet = process.env.SHEET ?? "";
if (!runs.length || !sheet) throw new Error("RUNS 와 SHEET 가 필요해요");
const root = resolve(import.meta.dirname, "..");
const shots = resolve(root, process.env.SHOTS ?? "docs/shots/1211-color-score");
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript(() => localStorage.setItem("pinch:lang", "ko"));
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });

for (const [name, run] of runs) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("페이지 오류", e.message));
  await page.route("**/api/sheet", (r) => (r.request().method() === "POST" ? r.fulfill(json({ id: "fake-sheet" }, 202)) : r.fallback()));
  await page.route("**/api/jobs/fake-sheet", (r) => r.fulfill(json({ id: "fake-sheet", kind: "sheet", status: "done", stage: "끝", result: { batch: "x", sheets: [{ url: sheet }] } })));
  await page.route("**/api/model", (r) => (r.request().method() === "POST" ? r.fulfill(json({ id: "fake-model", runId: run }, 202)) : r.fallback()));
  await page.route("**/api/jobs/fake-model", (r) => r.fulfill(json({ id: "fake-model", kind: "model", status: "done", stage: "끝" })));
  await page.goto(BASE);
  await page.waitForSelector('[data-asset="hochi"]');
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
  const rounds = page.locator('[data-testid="sheet-rounds"] .k3-round');
  const n = await rounds.count();
  for (let i = 0; i < n; i++) {
    console.log(name, await page.getByTestId(`sheet-score-${i}`).innerText());
    await rounds.nth(i).screenshot({ path: `${shots}/${name}-round${i + 1}.png` });
    copyFileSync(resolve(root, `public/models/generated/runs/${run}/r${i}-board.png`), `${shots}/${name}-board${i + 1}.png`);
  }
  await rounds.nth(0).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/${name}-screen.png` });
  await page.close();
}
await browser.close();
