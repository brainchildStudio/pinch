// 풍선 결 아이콘을 AI 탭에서 실제로 만들어 본다(에이전트 x 요청). 브리지(8787)와 dev 서버가 떠 있어야 한다.
//   BASE=http://localhost:5199 node e2e/puffy.ts
// 결과: docs/shots/1206-puffy/<에이전트>-<요청>-ai.png (AI 탭 화면), <에이전트>-<요청>-r<회차>-<방향>.png, result.json
import { chromium } from "playwright";
import { copyFileSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5199";
const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "docs/shots/1206-puffy");
mkdirSync(out, { recursive: true });

const CASES = [
  { agent: "Claude", key: "claude", what: "bell", text: "알림 종, 풍선 결로" },
  { agent: "Claude", key: "claude", what: "heart", text: "하트, 풍선 결로" },
  { agent: "Codex", key: "codex", what: "bell", text: "알림 종, 풍선 결로" },
  { agent: "Codex", key: "codex", what: "heart", text: "하트, 풍선 결로" },
] as const;

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });

async function one(c: (typeof CASES)[number]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addInitScript(() => localStorage.setItem("pinch:lang", "ko"));
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.waitForSelector('[data-asset="hochi"]');
  await page.getByTestId("tab-ai").click();
  await page.getByRole("button", { name: "보조 도구" }).click();
  await page.waitForSelector("text=사용 가능");
  await page.getByRole("button", { name: c.agent, exact: true }).click();
  await page.getByRole("button", { name: "도형 정의로 바로 만들기" }).click();
  await page.getByRole("button", { name: "풍선 결" }).click();
  await page.getByLabel("AI 에게 보낼 말").fill(c.text);
  const t0 = Date.now();
  await page.getByTestId("ai-send").click();
  await page.waitForSelector("text=새 아이콘 추가", { timeout: 900_000 });
  const sec = Math.round((Date.now() - t0) / 1000);
  await page.waitForTimeout(1500);
  const srcs = await page.$$eval('[data-testid="ai-rounds"] img', (els) => els.map((e) => (e as HTMLImageElement).src));
  const log = (await page.getByTestId("ai-log").innerText()).replace(/\n+/g, " | ");
  await page.getByTestId("ai-log").screenshot({ path: `${out}/${c.key}-${c.what}-ai.png` });
  const files: string[] = [];
  for (const s of srcs) {
    const rel = new URL(s).pathname; // /models/generated/review/<id>-r0-front.png
    const m = /-r(\d)-(front|three)\.png$/.exec(rel)!;
    const to = `${c.key}-${c.what}-r${m[1]}-${m[2]}.png`;
    copyFileSync(resolve(root, "public" + rel), `${out}/${to}`);
    files.push(to);
  }
  const thumbSrc = await page.getByTestId("ai-preview").getAttribute("src");
  const id = /generated\/([a-z0-9-]+)\.png/.exec(thumbSrc ?? "")![1];
  const sizes = Object.fromEntries(["", "-gloss", "-glass"].map((s) => [s || "clay", Math.round(statSync(resolve(root, `public/models/generated/${id}${s}.glb`)).size / 1024)]));
  copyFileSync(resolve(root, `public/models/generated/${id}.png`), `${out}/${c.key}-${c.what}-final.png`);
  await ctx.close();
  return { ...c, id, sec, sizesKB: sizes, files, log };
}

const results = [];
for (const batch of [[CASES[0], CASES[3]], [CASES[1], CASES[2]]]) results.push(...(await Promise.all(batch.map(one))));
writeFileSync(`${out}/result.json`, JSON.stringify(results, null, 2));
for (const r of results) console.log(r.key, r.what, r.id, `${r.sec}s`, JSON.stringify(r.sizesKB), `\n  ${r.log}`);
await browser.close();
