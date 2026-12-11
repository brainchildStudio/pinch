// 시트 먼저 흐름 화면 캡처. pnpm dev(5173) + pnpm bridge(8787) 를 먼저 띄운다.
//   SHEETS=<시트 주소,시트 주소> DSL_RUN=<run 번호> BPY_RUN=<run 번호> node e2e/sheet.ts
// GPT 그림 한도와 긴 모델링 시간을 아끼려고 「시트 그리기」와 「모델링 시작」 응답만 이미 만든 결과로 바꿔 끼운다.
// 시트 그림, 회차 기록(GET /api/runs), 비교판, 「완성(자산 추가)」는 실제 브리지가 답한다.
import { chromium, type Page } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const sheets = (process.env.SHEETS ?? "").split(",").filter(Boolean);
const runs = { dsl: process.env.DSL_RUN ?? "", bpy: process.env.BPY_RUN ?? "" };
if (sheets.length < 1 || !runs.dsl) throw new Error("SHEETS 와 DSL_RUN 이 필요해요");
const shots = resolve(import.meta.dirname, "../docs/shots/1211-sheet");
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript(() => localStorage.setItem("pinch:lang", "ko"));
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });

async function open(method: "dsl" | "bpy"): Promise<Page> {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("페이지 오류", e.message, (e.stack ?? "").split("\n").slice(0, 6).join(" | ")));
  await page.route("**/api/sheet", (r) => (r.request().method() === "POST" ? r.fulfill(json({ id: "fake-sheet" }, 202)) : r.fallback()));
  await page.route("**/api/jobs/fake-sheet", (r) => r.fulfill(json({ id: "fake-sheet", kind: "sheet", status: "done", stage: "끝", result: { batch: "x", sheets: sheets.map((url) => ({ url })) } })));
  await page.route("**/api/model", (r) => (r.request().method() === "POST" ? r.fulfill(json({ id: "fake-model", runId: runs[method] }, 202)) : r.fallback()));
  await page.route("**/api/jobs/fake-model", (r) => r.fulfill(json({ id: "fake-model", kind: "model", status: "done", stage: "끝" })));
  await page.goto(BASE);
  await page.waitForSelector('[data-asset="hochi"]');
  await page.getByTestId("tab-ai").click();
  await page.waitForSelector('[data-testid="sheet-flow"]');
  await page.waitForTimeout(2500);
  return page;
}
const pane = (page: Page) => page.locator(".k3-ai");
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${shots}/${name}.png` });
  await pane(page).screenshot({ path: `${shots}/${name}-pane.png` });
  console.log("캡처", name);
};

async function flow(method: "dsl" | "bpy", first: boolean) {
  const page = await open(method);
  if (first) {
    await shot(page, "01-request");
    await page.getByRole("button", { name: "캐릭터", exact: true }).click();
    await shot(page, "02-request-char");
    await page.getByRole("button", { name: "아이콘", exact: true }).click();
  }
  await page.getByTestId("sheet-req").fill("분홍 리본이 달린 초록 선물 상자");
  await page.getByTestId("sheet-draw").click();
  await page.waitForSelector('[data-testid="sheet-cands"] img');
  if (first) await shot(page, "03-sheets");
  await page.getByTestId("sheet-pick-0").click();
  if (method === "bpy") await page.getByRole("button", { name: "bpy 직접" }).click();
  if (first) await shot(page, "04-method");
  await page.getByTestId("sheet-start").click();
  await page.waitForSelector('[data-testid="sheet-rounds"] img');
  await page.waitForTimeout(1500);
  await shot(page, `05-rounds-${method}`);
  // 가장 점수 높은 회차를 화면에서 보고 자산으로 넣는다(실제 브리지)
  const best = page.locator(".k3-round.is-best");
  await best.getByRole("button", { name: "화면에서 보기" }).click();
  await page.waitForTimeout(3000);
  await shot(page, `06-preview-${method}`);
  await best.getByRole("button", { name: "완성(자산 추가)" }).click();
  await page.waitForSelector('[data-testid="sheet-added"], [data-testid="sheet-error"]', { timeout: 400_000 });
  console.log(method, "완성:", (await page.locator('[data-testid="sheet-added"], [data-testid="sheet-error"]').innerText()).replace(/\n+/g, " "));
  await page.waitForTimeout(3000);
  await shot(page, `07-done-${method}`);
  await page.close();
}

await flow("dsl", true);
if (runs.bpy) await flow("bpy", false);
await browser.close();
