// AI 흐름 확인: 보내기 전 요약, 진행 단계, 장면 하이라이트, 후보 고르기, 형태 확인 토글, 보관한 후보.
// 브리지(8787)와 dev 서버가 떠 있어야 한다. 실제 에이전트와 Blender 를 부른다(약 5~10분).
//   BASE=http://localhost:5173 node e2e/aiflow.ts
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const out = resolve(import.meta.dirname, "../docs/shots/1206-ai-flow");
mkdirSync(out, { recursive: true });
let n = 0;
const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(`실패: ${m}`);
  console.log("ok", m);
};

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript(() => localStorage.setItem("pinch:lang", "ko"));
const page = await ctx.newPage();
const shot = (name: string) => page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png` });
await page.goto(BASE);
await page.waitForSelector('[data-asset="hochi"]');
await page.getByTestId("tab-ai").click();
await page.getByRole("button", { name: "보조 도구" }).click();
await page.waitForSelector("text=사용 가능");

// 형태 확인 토글(메인 뷰포트)
await page.waitForTimeout(1500);
await page.getByTestId("ins-shape").click();
await page.waitForTimeout(600);
await shot("shape-only");
await page.getByTestId("ins-wire").click();
await page.waitForTimeout(600);
await shot("wireframe");
await page.getByTestId("ins-spin").click();
await page.waitForTimeout(1200);
await shot("spin-mid");
await page.getByTestId("ins-wire").click();
await page.getByTestId("ins-shape").click();

// 장면: 요약 -> 실행 -> 하이라이트
await page.getByLabel("AI 에게 보낼 말").fill("스튜디오 조명으로 바꾸고 배경을 투명하게");
await page.getByTestId("ai-send").click();
await page.waitForSelector('[data-testid="ai-confirm"]');
await shot("scene-confirm");
await page.getByTestId("ai-confirm-run").click();
await page.waitForSelector('[data-testid="ai-working"]');
await shot("scene-working");
await page.waitForSelector("text=개 적용", { timeout: 180_000 }).catch(() => undefined);
await page.waitForTimeout(500);
await shot("scene-flash");
const flashed = await page.locator(".k-w3").first().getAttribute("data-ai-flash");
console.log("flash", flashed);

// 새 아이콘: 후보 3 + 검토
await page.getByRole("button", { name: "도형 정의로 바로 만들기" }).click();
await page.getByLabel("AI 에게 보낼 말").fill("작은 로켓");
await page.getByTestId("ai-send").click();
await page.waitForSelector('[data-testid="ai-confirm"]');
await shot("icon-confirm");
await page.getByTestId("ai-confirm-run").click();
await page.waitForSelector('[data-testid="ai-steps"]');
await shot("icon-working-write");
await page.waitForSelector('[data-testid="ai-cands"]', { timeout: 900_000 });
await page.waitForTimeout(800);
await shot("candidates");
const nc = await page.locator('[data-testid="ai-cands"] figure').count();
ok(nc >= 2, `후보 ${nc}안`);
await page.getByTestId("cand-view-0").click();
await page.waitForTimeout(2000);
await page.getByTestId("ins-shape").click();
await page.waitForTimeout(600);
await shot("candidate-in-viewport-shape");
await page.getByTestId("ins-wire").click();
await page.waitForTimeout(600);
await shot("candidate-in-viewport-wire");
await page.getByTestId("ins-wire").click();
await page.getByTestId("ins-shape").click();
await page.getByTestId("cand-pick-0").click();
await page.waitForSelector('[data-testid="ai-steps"]');
await shot("pick-working");
await page.waitForSelector("text=새 아이콘 추가", { timeout: 900_000 });
await page.waitForTimeout(1500);
await shot("icon-done");
await page.getByTestId("ai-log").evaluate((el) => el.scrollTo(0, el.scrollHeight));
await shot("icon-done-rounds");
ok((await page.locator('[data-testid="ai-rounds"] img').count()) >= 1, "검토 시트 있음");
await page.locator('[data-testid="ai-saved"] summary').click();
await shot("saved-list");
ok((await page.getByTestId("saved-open").count()) >= 1, "보관한 후보 목록");
await browser.close();
