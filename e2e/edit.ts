// 편집 기본기, 일괄 내보내기, 캐릭터 기능을 헤드리스 크롬으로 실제로 확인한다. pnpm dev 를 먼저 띄운다.
//   node e2e/edit.ts
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const shots = resolve(import.meta.dirname, "../docs/shots");
mkdirSync(shots, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "clay-e2e-"));

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const ok = (c: boolean, msg: string) => {
  console.log(c ? "통과" : "실패", msg);
  if (!c) process.exitCode = 1;
};

async function alpha(buf: Buffer) {
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext("2d")!;
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let sx = 0, sy = 0, n = 0, sum = 0;
    for (let y = 0; y < bmp.height; y++)
      for (let x = 0; x < bmp.width; x++) {
        const i = (y * bmp.width + x) * 4;
        if (d[i + 3] > 0) { sx += x; sy += y; n++; }
        sum = (sum * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3]) % 1000003;
      }
    const a = (x: number, y: number) => d[(y * bmp.width + x) * 4 + 3];
    return { w: bmp.width, h: bmp.height, corners: [a(0, 0), a(bmp.width - 1, 0), a(0, bmp.height - 1), a(bmp.width - 1, bmp.height - 1)], cx: n ? sx / n / bmp.width : 0, cy: n ? sy / n / bmp.height : 0, covered: n / (bmp.width * bmp.height), hash: sum };
  }, buf.toString("base64"));
}
async function download(trigger: () => Promise<void>, as: string) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), trigger()]);
  const path = join(work, as + "-" + dl.suggestedFilename());
  await dl.saveAs(path);
  return { name: dl.suggestedFilename(), path };
}
const read = () => page.getByTestId("angle-read").innerText();

const mode = process.argv[2] ?? "all";

const ang = page.getByRole("group", { name: "Angle presets" });
await page.goto(BASE);
await page.waitForSelector('[data-asset="menchi"]');
await page.waitForTimeout(3500);

if (mode === "all" || mode === "undo") {
  // 되돌리기: 슬라이더를 끌어 여러 값을 거쳐도 한 단계
  const r0 = await read();
  const sb = (await page.getByTestId("stage").boundingBox())!;
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(sb.x + sb.width / 2 + i * 8, sb.y + sb.height / 2);
  await page.mouse.up();
  const r1 = await read();
  ok(r1 !== r0, `끌어서 각도 바뀜 (${r0} -> ${r1})`);
  await ang.getByRole("button", { name: "Side", exact: true }).click();
  const r2 = await read();
  await page.keyboard.press("Meta+z");
  ok((await read()) === r1, "⌘Z 한 번으로 프리셋 직전 상태");
  await page.keyboard.press("Meta+z");
  ok((await read()) === r0, "⌘Z 한 번 더, 슬라이더 끌기 전체가 한 단계로 원래 각도");
  await page.keyboard.press("Meta+Shift+z");
  ok((await read()) === r1, "⌘⇧Z 다시하기");
  await page.getByTestId("redo").click();
  ok((await read()) === r2, "버튼 다시하기");
  await page.getByTestId("undo").click();
  await page.getByTestId("undo").click();
  ok((await read()) === r0 && (await page.getByTestId("undo").isDisabled()), "버튼 되돌리기 끝까지, 처음에서 비활성");
  await page.getByTestId("redo").click();
  await page.getByTestId("redo").click();
  await page.waitForTimeout(500);
}

if (mode === "all" || mode === "pan") {
  await ang.getByRole("button", { name: "Front" }).click();
  await page.getByRole("button", { name: "1024", exact: true }).click();
  const before = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "pan0")).path));
  const st = (await page.getByTestId("stage").boundingBox())!;
  await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(st.x + st.width / 2 + 120, st.y + st.height / 2 + 60, { steps: 6 });
  await page.mouse.up({ button: "right" });
  const after = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "pan1")).path));
  ok(after.cx > before.cx + 0.03 && after.cy > before.cy + 0.01, `우클릭 끌기 팬이 내보내기에 반영 (중심 ${before.cx.toFixed(3)},${before.cy.toFixed(3)} -> ${after.cx.toFixed(3)},${after.cy.toFixed(3)})`);
  ok(JSON.stringify(after.corners) === "[0,0,0,0]", "팬 후에도 모서리 알파 0");
  await page.screenshot({ path: `${shots}/07-pan.png` });
  await page.getByTestId("fit").click();
  const fit = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "pan2")).path));
  ok(Math.abs(fit.cx - before.cx) < 0.005 && Math.abs(fit.cy - before.cy) < 0.005, "화면 맞춤으로 원위치");
  // 스페이스 + 끌기
  await page.keyboard.down("Space");
  await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2);
  await page.mouse.down();
  await page.mouse.move(st.x + st.width / 2 - 100, st.y + st.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  const sp = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "pan3")).path));
  ok(sp.cx < before.cx - 0.03, "스페이스+끌기 팬");
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Meta+z");
}

if (mode === "all" || mode === "char") {
  await page.locator('[data-asset="hochi"]').click();
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "1024", exact: true }).click();
  const orig = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "hochi-orig")).path));
  const hashes: Record<string, number> = { Original: orig.hash };
  for (const f of ["Clay", "Glossy", "Glass"]) {
    await page.getByRole("button", { name: f, exact: true }).click();
    await page.waitForTimeout(1200);
    const a = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "hochi-" + f)).path));
    hashes[f] = a.hash;
    if (f === "Glass") await page.screenshot({ path: `${shots}/08-character-finish.png` });
  }
  ok(new Set(Object.values(hashes)).size === 4, `캐릭터 재질 결 네 가지가 서로 다른 그림 ${JSON.stringify(hashes)}`);
  await page.getByRole("button", { name: "Original", exact: true }).click();
  await page.waitForTimeout(1000);
  const back = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "hochi-back")).path));
  ok(back.hash === orig.hash, "원본으로 되돌리면 처음과 같은 그림");

  // 애니메이션
  await page.getByText("Rest pose", { exact: true }).waitFor();
  const names = await page.getByRole("group", { name: "Animation clips" }).locator("button").allInnerTexts();
  console.log("애니메이션 목록", names.join(", "));
  ok(names.length === 9, "기본 자세 + 클립 8개");
  await page.getByRole("button", { name: "Walk", exact: true }).click();
  await page.waitForTimeout(1500);
  const t1 = await page.getByTestId("anim-read").innerText();
  await page.waitForTimeout(700);
  const t2 = await page.getByTestId("anim-read").innerText();
  ok(t1 !== t2, `재생 중 시간 흐름 (${t1} -> ${t2})`);
  await page.getByTestId("anim-play").click();
  const p1 = await page.getByTestId("anim-read").innerText();
  await page.waitForTimeout(800);
  ok((await page.getByTestId("anim-read").innerText()) === p1, "멈춤");
  const slider = page.getByTestId("anim-time");
  const max = Number(await slider.getAttribute("max"));
  const poses: number[] = [];
  for (const frac of [0.1, 0.5]) {
    await slider.evaluate((el: HTMLInputElement, v) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(el, String(v));
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, max * frac);
    await page.waitForTimeout(600);
    const a = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), `frame${frac}`)).path));
    poses.push(a.hash);
    ok(JSON.stringify(a.corners) === "[0,0,0,0]", `프레임 ${frac} 내보내기 모서리 알파 0`);
    if (frac === 0.5) await page.screenshot({ path: `${shots}/09-animation.png` });
  }
  ok(poses[0] !== poses[1], "멈춘 프레임마다 다른 자세로 내보내짐");
  const again = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "frame-again")).path));
  ok(again.hash === poses[1], "같은 프레임은 같은 그림(결정적)");
  await page.getByRole("button", { name: "Rest pose" }).click();
  await page.waitForTimeout(800);
  const rest = await alpha(readFileSync((await download(() => page.getByTestId("export-btn").click(), "rest")).path));
  ok(rest.hash === back.hash, "기본 자세로 돌리면 처음 그림과 같음");
  await page.locator('[data-asset="menchi"]').click();
}

if (mode === "all" || mode === "batch") {
  await page.locator('[data-asset="menchi"]').click();
  await page.getByRole("tab", { name: /3D icons/ }).click();
  await page.locator('[data-asset="coin"]').click({ modifiers: ["Meta"] });
  await page.getByRole("tab", { name: /Characters/ }).click();
  await page.locator('[data-asset="hochi"]').click({ modifiers: ["Meta"] });
  const section = page.locator("body");
  const angs = page.getByRole("group", { name: "Batch angles" });
  await angs.getByRole("button", { name: "Side" }).click();
  await angs.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "512", exact: true }).click();
  console.log("일괄 안내:", (await page.locator(".k3-hint").filter({ hasText: "images," }).innerText()));
  await page.screenshot({ path: `${shots}/06-batch.png` });
  const dlp = page.waitForEvent("download", { timeout: 180000 });
  await page.getByTestId("batch-btn").click();
  await page.waitForSelector('[data-testid="batch-progress"]', { timeout: 5000 }).then(() => console.log("진행 표시 확인"), () => console.log("진행 표시 못 봄"));
  const dl = await dlp;
  const zip = join(work, dl.suggestedFilename());
  await dl.saveAs(zip);
  const out = join(work, "unzipped");
  mkdirSync(out);
  execFileSync("unzip", ["-q", zip, "-d", out]);
  const files = readdirSync(out).sort();
  console.log("zip", dl.suggestedFilename(), files.join(" "));
  ok(files.length === 9, `zip 안 PNG ${files.length}장 (기대 9 = 자산 3 x 각도 3)`);
  const expect = ["menchi", "coin", "hochi"].flatMap((a) => ["front", "side", "back"].map((p) => `${a}-${p}.png`)).sort();
  ok(JSON.stringify(files) === JSON.stringify(expect), "파일명 <자산>-<각도>.png");
  for (const f of files) {
    const r = await alpha(readFileSync(join(out, f)));
    const good = r.w === 512 && r.h === 512 && JSON.stringify(r.corners) === "[0,0,0,0]" && r.covered > 0.02;
    ok(good, `${f} ${r.w}x${r.h} 모서리 알파 ${r.corners} 덮임 ${r.covered.toFixed(3)}`);
  }
  const h = new Set<number>();
  for (const f of files.filter((x) => x.startsWith("coin"))) h.add((await alpha(readFileSync(join(out, f)))).hash);
  ok(h.size >= 2, "같은 자산의 각도별 그림이 서로 다름");
}
await browser.close();
