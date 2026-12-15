// 가져온 3D 남기기 + Blender 폴더 반영을 헤드리스 크롬으로 확인한다. dev 서버와 브리지(PINCH_INBOX 가 INBOX 와 같게)를 먼저 띄운다.
//   BASE=http://localhost:5199 INBOX=<지켜보는 폴더> BLEND=<.blend 하나> node e2e/import.ts
import { chromium } from "playwright";
import { copyFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const INBOX = process.env.INBOX!;
const BLEND = process.env.BLEND!;
const models = resolve(import.meta.dirname, "../public/models");
const shots = resolve(import.meta.dirname, "../docs/shots/1206-import");
mkdirSync(shots, { recursive: true });
for (const f of readdirSync(INBOX)) rmSync(join(INBOX, f), { recursive: true, force: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const ok = (c: boolean, msg: string) => {
  console.log(c ? "통과" : "실패", msg);
  if (!c) process.exitCode = 1;
};
const snap = async () => (await page.locator('[data-testid="stage"] canvas').screenshot()).toString("base64");
const settle = (ms = 1800) => page.waitForTimeout(ms);
const meta = async () => (await page.locator(".k3-meta b").first().textContent()) ?? "";
const open = async () => {
  await page.goto(BASE);
  await page.waitForSelector('[data-testid="stage"] canvas');
  await settle();
};

await open();
ok(await page.locator('[data-testid="blender-state"]').getByText("Watching").isVisible(), "Blender 폴더 줄이 연결 상태(Watching)");
const dirText = (await page.locator('[data-testid="blender-dir"] small').first().textContent()) ?? "";
ok(dirText.includes("inbox"), `폴더 경로가 보임 ${dirText}`);
await page.locator('[data-testid="copy-inbox"]').click();
ok((await page.evaluate(() => navigator.clipboard.readText())).endsWith("inbox"), "폴더 경로 복사");
await page.screenshot({ path: `${shots}/01-blender-row.png` });

// 1. 가져오기 -> 새로 고침 뒤 남음
await page.locator('[data-testid="file-3d"]').setInputFiles({ name: "myhochi.glb", mimeType: "model/gltf-binary", buffer: (await import("node:fs")).readFileSync(join(models, "hochi.glb")) });
await settle(2500);
const item = page.locator('[data-asset^="imp-"]');
ok((await item.count()) === 1, "가져온 파일이 목록에 생김");
const thumb = await item.locator("img").getAttribute("src");
ok(!!thumb && thumb.startsWith("data:image/png"), "썸네일 PNG 가 목록 아이콘");
await page.screenshot({ path: `${shots}/02-imported.png` });
const before = await snap();
await open();
ok((await page.locator('[data-asset^="imp-"]').count()) === 1, "새로 고쳐도 목록에 남음");
ok((await page.locator('[data-asset^="imp-"] img').getAttribute("src"))?.startsWith("data:image/png") ?? false, "새로 고친 뒤에도 썸네일");
ok((await meta()).startsWith("myhochi"), `저장된 장면이 가져온 자산을 가리켜 복원 ${await meta()}`);
ok((await snap()) === before, "복원된 화면이 가져온 직후와 같다");
await page.screenshot({ path: `${shots}/03-after-reload.png` });

// 2. 이름 바꾸기
const id = (await page.locator('[data-asset^="imp-"]').getAttribute("data-asset"))!;
await page.locator(`[data-asset="${id}"]`).hover();
await page.locator(`[data-rename-ask="${id}"]`).click();
await page.locator(`[data-rename="${id}"]`).fill("내 호치");
await page.keyboard.press("Enter");
await settle(500);
await open();
ok((await page.locator(`[data-asset="${id}"] .k3-an`).textContent()) === "내 호치", "이름 바꾸기가 새로 고친 뒤에도 남음");

// 3. inbox 에 glb 복사 -> 자동 반영
copyFileSync(join(models, "dandi.glb"), join(INBOX, "pet.glb"));
await page.waitForSelector('[data-asset="inbox-pet"]', { timeout: 15000 });
await settle(2500);
ok((await meta()).startsWith("pet"), "새 파일이 자동으로 보임");
await page.screenshot({ path: `${shots}/04-inbox-new.png` });

// 4. 같은 이름으로 바뀌면 각도 유지, 모델만 다시
const box = (await page.locator('[data-testid="stage"] canvas').boundingBox())!;
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 20, { steps: 6 });
await page.mouse.up();
await settle(800);
const angle = await meta();
const one = await snap();
copyFileSync(join(models, "boomchi.glb"), join(INBOX, "pet.glb"));
await settle(6000);
ok((await page.locator('[data-asset^="inbox-"]').count()) === 1, "같은 이름이면 같은 자산(항목 하나)");
ok((await meta()) === angle, `각도 유지 ${angle}`);
ok((await snap()) !== one, "모델이 바뀐 파일로 다시 불러와짐");
await page.screenshot({ path: `${shots}/05-inbox-updated.png` });

// 5. .blend -> 변환 -> 반영
copyFileSync(BLEND, join(INBOX, "ball.blend"));
await page.waitForSelector('[data-asset="inbox-ball"]', { timeout: 60000 });
await settle(2500);
ok((await meta()).startsWith("ball"), "blend 가 변환되어 자동으로 보임");
await page.screenshot({ path: `${shots}/06-blend.png` });
const clips = await page.getByText(/BallAction/).count();
ok(clips > 0, "애니메이션 클립(BallAction) 유지");

// 6. 삭제(확인 한 번)
await open();
await page.locator(`[data-asset="${id}"]`).hover();
await page.locator(`[data-delete-ask="${id}"]`).click({ force: true });
await page.locator(`[data-delete="${id}"]`).click();
await settle(500);
ok((await page.locator(`[data-asset="${id}"]`).count()) === 0, "삭제 확인 뒤 목록에서 빠짐");
await open();
ok((await page.locator(`[data-asset="${id}"]`).count()) === 0, "새로 고쳐도 되살아나지 않음");
ok((await page.locator('[data-asset^="inbox-"]').count()) === 2, "inbox 자산은 새로 고쳐도 남음");

// 7. 폴더 밖 읽기 거절
// 브리지는 토큰을 요구하므로 앱 페이지가 받는 토큰을 붙여 부른다(토큰 없이는 403)
const evil = await page.evaluate(async () => {
  const { token } = (await (await fetch("/__pinch/token")).json()) as { token: string };
  return (await fetch("http://127.0.0.1:8787/api/inbox/file?name=../../../etc/passwd", { headers: { "x-pinch-token": token } })).status;
});
ok(evil === 404, `폴더 밖 경로 거절 ${evil}`);
await browser.close();
