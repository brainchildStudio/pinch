// 헤드리스 크롬으로 화면 캡처와 동작 확인을 한다. pnpm dev 를 먼저 띄운다.
//   node scripts/shots.ts off    브리지가 꺼진 상태의 AI 패널 캡처
//   node scripts/shots.ts main   편집기 캡처 + PNG 내보내기 알파 확인
//   node scripts/shots.ts ai     브리지를 켠 뒤 장면 조작(Claude)과 새 아이콘(Codex)을 한 번씩 실제로 돌림
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const shots = resolve(import.meta.dirname, "../docs/shots");
mkdirSync(shots, { recursive: true });
const mode = process.argv[2] ?? "main";

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));

async function open() {
  await page.goto(BASE);
  await page.waitForSelector('[data-asset="hochi"]');
  await page.waitForTimeout(3500);
}

async function alphaReport(buf: Buffer) {
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext("2d")!;
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let clear = 0, solid = 0;
    for (let i = 3; i < d.length; i += 4) d[i] === 0 ? clear++ : d[i] === 255 && solid++;
    const px = (x: number, y: number) => d[(y * bmp.width + x) * 4 + 3];
    return { w: bmp.width, h: bmp.height, cornerAlpha: [px(0, 0), px(bmp.width - 1, 0), px(0, bmp.height - 1), px(bmp.width - 1, bmp.height - 1)], clearRatio: +(clear / (d.length / 4)).toFixed(3), solidRatio: +(solid / (d.length / 4)).toFixed(3) };
  }, buf.toString("base64"));
}

async function download(trigger: () => Promise<void>) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), trigger()]);
  const path = `${shots}/_tmp-${dl.suggestedFilename()}`;
  await dl.saveAs(path);
  return { name: dl.suggestedFilename(), path };
}

if (mode === "off") {
  await open();
  await page.getByTestId("tab-ai").click();
  await page.waitForSelector('[data-testid="bridge-off"]');
  await page.screenshot({ path: `${shots}/03-ai-bridge-off.png` });
  console.log("브리지 꺼짐 안내 캡처 완료");
}

if (mode === "main") {
  await open();
  await page.screenshot({ path: `${shots}/01-editor-character.png` });
  await page.locator('[data-asset="coin"]').click();
  await page.getByRole("button", { name: "3/4" }).click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${shots}/02-editor-icon.png` });
  for (const size of [512, 1024, 2048]) {
    await page.getByRole("button", { name: String(size), exact: true }).click();
    const d = await download(() => page.getByTestId("export-btn").click());
    const rep = await alphaReport(readFileSync(d.path));
    console.log("내보내기", size, d.name, JSON.stringify(rep));
  }
  // 배경색 넣기를 켜면 알파가 꽉 차야 한다
  await page.getByRole("button", { name: "연초록" }).click();
  await page.getByLabel("배경색 넣기 (끄면 투명)").check();
  const d = await download(() => page.getByTestId("export-btn").click());
  console.log("배경색 넣은 내보내기", d.name, JSON.stringify(await alphaReport(readFileSync(d.path))));
}

if (mode === "ai") {
  await open();
  await page.getByTestId("tab-ai").click();
  await page.getByRole("button", { name: "보조 도구" }).click();
  await page.waitForSelector("text=브리지 켜짐");
  // 1) 장면 조작 (Claude)
  await page.getByLabel("AI 에게 보낼 말").fill("옆모습으로 돌리고 배경은 연초록, 확대해서 1024로 내보내 줘");
  const dl = page.waitForEvent("download", { timeout: 200000 });
  await page.getByTestId("ai-send").click();
  await page.waitForSelector("text=개 동작 적용", { timeout: 200000 });
  const file = await dl;
  const path = `${shots}/_tmp-${file.suggestedFilename()}`;
  await file.saveAs(path);
  console.log("장면 조작 내보내기 파일", file.suggestedFilename(), JSON.stringify(await alphaReport(readFileSync(path))));
  console.log("장면 조작 기록:", (await page.getByTestId("ai-log").innerText()).replace(/\n+/g, " | "));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${shots}/04-ai-scene.png` });
  // 2) 새 아이콘 (Codex)
  await page.getByRole("button", { name: "Codex" }).click();
  await page.getByRole("button", { name: "도형 정의로 바로 만들기" }).click();
  await page.getByLabel("AI 에게 보낼 말").fill("노란 별 모양 배지, 가운데 흰 동그라미");
  await page.getByTestId("ai-send").click();
  await page.waitForSelector("text=새 아이콘 추가", { timeout: 400000 });
  console.log("새 아이콘 기록:", (await page.getByTestId("ai-log").innerText()).replace(/\n+/g, " | "));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${shots}/05-ai-new-icon.png` });
}
await browser.close();
