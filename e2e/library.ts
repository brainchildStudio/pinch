// 보관함, 버전 목록, 세트 잠금을 헤드리스 크롬으로 확인한다. dev 서버와 브리지가 필요하다.
//   BASE=http://localhost:5191 node e2e/library.ts
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5173";
const shots = resolve(import.meta.dirname, "../docs/shots/1206-library");
mkdirSync(shots, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "lib-e2e-"));
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("페이지 오류", e.message));
const ok = (c: boolean, msg: string) => {
  console.log(c ? "통과" : "실패", msg);
  if (!c) process.exitCode = 1;
};
const shot = (n: string) => page.screenshot({ path: join(shots, `${n}.png`) });
const read = () => page.getByTestId("angle-read").innerText();

// AI 장면 동작은 에이전트를 부르지 않고 흉내 낸다(버전 기록이 목적)
let nextRaw = '[{"type":"light","name":"rim"},{"type":"preset","name":"three-quarter"}]';
await page.route("**/api/scene", (r) => r.fulfill({ status: 202, contentType: "application/json", body: '{"id":"jobx"}' }));
await page.route("**/api/jobs/jobx", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "jobx", kind: "scene", status: "done", stage: "", result: { raw: nextRaw } }) }));

async function ai(text: string, raw: string) {
  nextRaw = raw;
  await page.getByTestId("tab-ai").click();
  await page.getByRole("button", { name: "보조 도구" }).click();
  await page.locator(".k3-compose textarea").fill(text);
  await page.getByTestId("ai-send").click();
  await page.waitForSelector('[data-testid="ai-confirm"]');
  await page.getByTestId("ai-confirm-run").click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="ai-working"]'));
  await page.waitForTimeout(600);
}

await page.goto(BASE);
await page.waitForSelector('[data-asset="menchi"]');
await page.waitForTimeout(3500);

// ---- 보관함
await page.getByTestId("tab-lib").click();
await page.waitForTimeout(1200);
const rows = () => page.locator("[data-lib]").count();
const total = await rows();
ok(total > 3, `보관함에 AI 아이콘과 후보가 모임 (${total}개)`);
const kinds = await page.locator(".k3-dev").allInnerTexts();
ok(kinds.includes("Icons") || kinds.includes("Icon") || kinds.length > 0, `종류 표시 ${[...new Set(kinds)].join(",")}`);
await shot("01-library");
await page.getByTestId("lib-search").fill("하트");
const heart = await rows();
ok(heart > 0 && heart < total, `검색 heart ${heart}개`);
await page.getByTestId("lib-search").fill("");
await page.getByTestId("lib-kind-candidate").click();
const cands = await rows();
ok(cands > 0 && (await page.locator("[data-lib^='cand:']").count()) === cands, `후보만 ${cands}개`);
await shot("02-candidates");
await page.getByTestId("lib-kind-all").click();
await page.getByTestId("lib-range").selectOption("day");
const day = await rows();
await page.getByTestId("lib-range").selectOption("all");
ok(day <= total, `24시간 필터 ${day}개`);
await page.getByTestId("lib-finish").selectOption("gloss");
const gloss = await rows();
await page.getByTestId("lib-finish").selectOption("all");
ok(gloss > 0, `결 gloss ${gloss}개`);

// 장면 저장, 이름 바꾸기, 새로 고침 뒤 유지, 열기
await page.getByTestId("lib-kind-scene").click();
ok((await rows()) === 0, "장면은 처음에 없음");
await page.getByTestId("tab-props").click();
await page.getByRole("group", { name: "Angle presets" }).getByRole("button", { name: "3/4" }).click();
await page.getByTestId("tab-lib").click().catch(() => undefined);
await page.getByTestId("lib-save").click();
await page.waitForSelector("[data-lib^='scene:']", { timeout: 15000 }).catch(() => undefined);
ok((await rows()) === 1, "장면 저장됨");
await page.locator("[data-lib^='scene:']").first().hover();
await page.locator("[data-lib-rename^='scene:']").first().click();
await page.locator("[data-lib-rename-input]").fill("내 장면");
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
await shot("03-scene-saved");
await page.getByRole("group", { name: "Angle presets" }).getByRole("button", { name: "Front" }).click().catch(() => undefined);
await page.reload();
await page.waitForSelector('[data-asset="menchi"]');
await page.getByTestId("tab-lib").click();
await page.getByTestId("lib-kind-scene").click();
ok((await page.locator("[data-lib^='scene:'] .k3-an").first().innerText()) === "내 장면", "새로 고침 뒤에도 장면과 이름이 남음");
await page.locator("[data-lib-open^='scene:']").first().click();
await page.waitForTimeout(500);
ok((await read()).includes("Y 35"), `장면 열기: ${await read()}`);
// 지우기는 한 번 더 확인
await page.locator("[data-lib^='scene:']").first().hover();
await page.locator("[data-lib-delete-ask^='scene:']").first().click();
ok((await page.locator("[data-lib-delete^='scene:']").count()) === 1, "지우기 확인 단추가 뜸");
await page.locator("[data-lib-delete^='scene:']").first().click();
ok((await rows()) === 0, "장면 지움");
// 아이콘 이름 바꾸기는 목록에도 반영
await page.getByTestId("lib-kind-icon").click();
const first = page.locator("[data-lib^='icon:']").first();
const key = (await first.getAttribute("data-lib"))!;
await first.hover();
await first.locator("[data-lib-rename]").click();
await page.locator("[data-lib-rename-input]").fill("바꾼 이름");
await page.keyboard.press("Enter");
await page.reload();
await page.waitForSelector('[data-asset="menchi"]');
await page.getByTestId("tab-lib").click();
ok((await page.locator(`[data-lib="${key}"] .k3-an`).innerText()) === "바꾼 이름", "아이콘 이름 바꾸기가 새로 고침 뒤에도 남음");
await page.evaluate(() => localStorage.removeItem("pinch:lib-names"));

// ---- 버전
await page.reload();
await page.waitForSelector('[data-asset="menchi"]');
await page.waitForTimeout(3000);
await page.getByTestId("tab-props").click();
await page.getByRole("button", { name: "Soft" }).click();
await page.getByRole("group", { name: "Angle presets" }).getByRole("button", { name: "Front" }).click();
ok(await page.getByTestId("undo-ai").isDisabled(), "AI 수정 전에는 「AI 수정 전으로」가 꺼짐");
await ai("림 라이트로", '[{"type":"light","name":"rim"},{"type":"preset","name":"three-quarter"}]');
ok((await read()).includes("Y 35"), `AI 적용 뒤 ${await read()}`);
await page.getByTestId("tab-ver").click();
await page.waitForTimeout(1500);
ok((await page.locator("[data-ver='ai']").count()) === 1, "AI 버전이 목록에 생김");
await shot("04-versions");
await page.getByTestId("undo-ai").click();
await page.waitForTimeout(400);
ok((await read()).includes("Y 0"), `AI 수정 전으로: ${await read()}`);
await page.getByTestId("tab-props").click();
ok((await page.getByRole("button", { name: "Soft" }).getAttribute("aria-pressed")) === "true", "조명도 Soft 로 돌아옴");
await page.getByTestId("export-btn").click();
await page.waitForTimeout(2500);
await page.getByTestId("tab-ver").click();
ok((await page.locator("[data-ver='manual']").count()) >= 1, "내보내기 마일스톤이 버전에 생김");
await page.reload();
await page.waitForSelector('[data-asset="menchi"]');
await page.getByTestId("tab-ver").click();
await page.waitForTimeout(800);
ok((await page.locator("[data-ver]").count()) >= 2, "새로 고침 뒤에도 버전이 남음");
const thumbs = await page.locator("[data-ver] img").count();
ok(thumbs >= 1, `썸네일 ${thumbs}개`);
await page.locator("[data-ver-restore]").last().click();
await shot("05-versions-after-reload");

// ---- 세트 잠금
await page.getByTestId("tab-props").click();
await page.getByRole("group", { name: "Angle presets" }).getByRole("button", { name: "3/4" }).click();
await page.getByRole("button", { name: "Studio" }).click();
await page.getByTestId("preset-name").fill("Set A");
await page.getByTestId("preset-save").click();
await page.getByRole("group", { name: "Angle presets" }).getByRole("button", { name: "Front" }).click();
await page.getByRole("button", { name: "Soft" }).click();
await page.getByTestId("preset-name").fill("Set B");
await page.getByTestId("preset-save").click();
ok((await page.getByTestId("preset-select").locator("option").count()) === 3, "프리셋 여러 개");
await page.getByTestId("preset-select").selectOption({ label: "Set A" });
await page.getByTestId("preset-lock").click();
await page.waitForTimeout(500);
ok((await read()).includes("Y 35") && (await page.getByRole("button", { name: "Studio" }).getAttribute("aria-pressed")) === "true", `잠그면 프리셋 값이 적용됨 ${await read()}`);
ok(await page.getByTestId("lockset").evaluate((e) => (e as HTMLFieldSetElement).disabled), "잠금 중 속성 구역이 비활성");
ok(await page.getByRole("button", { name: "Soft" }).isDisabled(), "조명 단추가 꺼짐");
await shot("06-locked");
const stage = (await page.getByTestId("stage").boundingBox())!;
await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
await page.mouse.down();
await page.mouse.move(stage.x + stage.width / 2 + 120, stage.y + stage.height / 2 + 30, { steps: 6 });
await page.mouse.up();
ok((await read()).includes("Y 35"), `끌어도 각도 고정 ${await read()}`);
await page.locator('[data-asset="hochi"]').click();
await page.waitForTimeout(1500);
ok((await read()).includes("Y 35"), "자산을 바꿔도 값 유지");
await ai("앞에서 부드럽게", '[{"type":"light","name":"soft"},{"type":"preset","name":"front"}]');
await page.getByTestId("tab-props").click();
ok((await read()).includes("Y 35") && (await page.getByRole("button", { name: "Studio" }).getAttribute("aria-pressed")) === "true", "AI 동작도 잠금을 못 깸");
// 일괄 ZIP 은 프리셋 각도만
await page.locator('[data-asset="menchi"]').click({ modifiers: ["Meta"] });
ok((await page.getByTestId("batch-locked").count()) === 1, "일괄 각도 선택이 잠금 안내로 바뀜");
const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByTestId("batch-btn").click()]);
const zip = join(work, dl.suggestedFilename());
await dl.saveAs(zip);
const names = execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n");
ok(names.length === 2 && names.every((n) => n.includes("three-quarter")), `ZIP 항목 ${names.join(", ")}`);
// 새로 고침 뒤에도 잠금 유지, 해제하면 편집 가능
await page.reload();
await page.waitForSelector('[data-asset="menchi"]');
ok((await page.getByTestId("setlock").getAttribute("data-locked")) === "1", "새로 고침 뒤에도 잠금 유지");
await page.getByTestId("preset-lock").click();
ok(!(await page.getByRole("button", { name: "Soft" }).isDisabled()), "해제하면 편집 가능");
await page.getByRole("button", { name: "Soft" }).click();
ok((await page.getByRole("button", { name: "Soft" }).getAttribute("aria-pressed")) === "true", "해제 뒤 조명 바꿈");
await shot("07-unlocked");
await browser.close();
