// 캐릭터 5개의 썸네일을 헤드리스 크롬으로 찍는다. 먼저 pnpm dev 를 띄워 둔다. 사용: pnpm thumbs
import { chromium } from "playwright";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const out = resolve(import.meta.dirname, "../public/thumbs");
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ["boomchi", "hochi", "solchi", "menchi", "dandi"];

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 256, height: 256 }, deviceScaleFactor: 1 });
for (const id of ids) {
  await page.goto(`${BASE}/?thumb=${id}`);
  await page.waitForSelector('[data-thumb-ready="1"]');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/${id}.png`, omitBackground: true });
  console.log("썸네일", id);
}
await browser.close();
