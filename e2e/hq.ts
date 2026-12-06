// 고퀄 렌더를 헤드리스 크롬에서 실제로 눌러 본다. dev 서버(BASE)와 브리지(8787)를 먼저 띄운다.
//   BASE=http://localhost:5199 node e2e/hq.ts            (기본: 멘치 파랑+윙크, 종, 가져온 glb 하나)
// 웹 PNG 와 고퀄 PNG 를 docs/shots/1206-hq/ 에 저장하고, hq_compare.py 로 ΔE 를 잰다.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const root = resolve(import.meta.dirname, "..");
const out = join(root, "docs/shots/1206-hq");
mkdirSync(out, { recursive: true });
const QUALITY = (process.env.QUALITY ?? "fast") as "fast" | "final";
const base = { assetId: "menchi", rotation: { x: 0, y: 0, z: 0 }, distance: 5.5, fov: 32, background: { mode: "transparent" }, light: "soft", finish: "clay", charFinish: "original", shadow: 0.3, pan: { x: 0, y: 0 }, tint: "", face: "smile" };
const hash = (s: object) => `#s=${Buffer.from(encodeURIComponent(JSON.stringify({ ...base, ...s }))).toString("base64")}`;

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const ok = (c: boolean, msg: string) => {
  console.log(c ? "통과" : "실패", msg);
  if (!c) process.exitCode = 1;
};
const blender = process.env.BLENDER ?? "/opt/homebrew/bin/blender";

async function one(name: string, state: object, importGlb?: string) {
  await page.goto("about:blank");
  await page.goto(BASE + hash(state));
  await page.waitForSelector('[data-testid="stage"] canvas');
  if (importGlb) {
    await page.locator('[data-testid="file-3d"]').setInputFiles({ name: "mine.glb", mimeType: "model/gltf-binary", buffer: readFileSync(importGlb) });
    await page.waitForTimeout(1500);
    await page.locator('[data-asset^="imp-"]').first().click();
  }
  await page.waitForTimeout(2500);
  await page.locator(`[data-testid="hq-q-${QUALITY}"]`).click();
  const t0 = Date.now();
  await page.locator('[data-testid="hq-btn"]').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, `${name}-progress.png`) });
  await page.waitForSelector('[data-testid="hq-modal"]', { timeout: 240_000 });
  const sec = (Date.now() - t0) / 1000;
  const save = async (k: string, file: string) => {
    const b64 = await page.evaluate(async (sel) => {
      const src = document.querySelector<HTMLImageElement>(sel)!.src;
      const buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    }, `[data-testid="hq-img-${k}"]`);
    writeFileSync(file, Buffer.from(b64, "base64"));
  };
  await save("web", join(out, `${name}-web.png`));
  await save("hq", join(out, `${name}-hq.png`));
  await page.screenshot({ path: join(out, `${name}-modal.png`) });
  const dl = await page.locator('[data-testid="hq-download"]').getAttribute("download");
  const log = execFileSync(blender, ["-b", "-P", join(root, "scripts/hq_compare.py"), "--", join(out, `${name}-web.png`), join(out, `${name}-hq.png`), join(out, `${name}-sheet.png`)], { encoding: "utf8" });
  const r = JSON.parse(log.split("\n").find((l) => l.startsWith("HQCOMPARE "))!.slice(10));
  console.log(name, QUALITY, `${sec.toFixed(1)}s`, "파일명", dl, "ΔE", r.dE.toFixed(2), "dS", r.dS.toFixed(3), "dV", r.dV.toFixed(3));
  ok(r.dE < 4, `${name} ΔE ${r.dE.toFixed(2)} < 4`);
  await page.keyboard.press("Escape");
}

await one("menchi-blue-wink", { tint: "#2f6bff", face: "wink" });
await one("bell", { assetId: "bell" });
await one("imported", {}, join(root, "public/models/hochi.glb"));
await browser.close();
