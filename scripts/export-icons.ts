// 하네스의 클레이 아이콘 12개를 결별 .glb 와 썸네일로 내보낸다. 결과는 public/models/icons/ 와 public/models/icons.json.
// 사용: HARNESS=<하네스 레포 위치> pnpm icons   (HARNESS 필수)
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

// 12-07 부터 기본 아이콘은 Fable 로 빚은 판(.omc/samples/blender-hand/fable)이 정본이다. 덮어쓰지 않게 FORCE=1 일 때만 돈다.
if (process.env.FORCE !== "1") {
  console.log("기본 아이콘은 Fable 판이 정본이라 건너뜀. 하네스 판으로 되돌리려면 FORCE=1 pnpm icons");
  process.exit(0);
}

const HARNESS = process.env.HARNESS;
if (!HARNESS) {
  console.error("HARNESS 환경변수가 필요해요. 하네스 레포 위치를 지정해 주세요 (예: FORCE=1 HARNESS=/path/to/ai-design-harness pnpm icons)");
  process.exit(1);
}
const BLENDER = process.env.BLENDER ?? "/opt/homebrew/bin/blender";
const root = resolve(import.meta.dirname, "..");
const iconDir = join(HARNESS, "tools/clay/icons");
const out = join(root, "public/models/icons");
const thumbs = join(root, "public/thumbs");
mkdirSync(out, { recursive: true });
mkdirSync(thumbs, { recursive: true });

const files = readdirSync(iconDir).filter((f) => f.endsWith(".json")).sort();
const manifest = [];
for (const f of files) {
  const def = JSON.parse(readFileSync(join(iconDir, f), "utf8")) as { id: string; name: string };
  const r = spawnSync(
    BLENDER,
    ["-b", "--python", join(root, "scripts/blender_export.py"), "--", "--harness", HARNESS, "--icon", join(iconDir, f), "--out", out, "--name", def.id, "--finishes", "clay", "gloss", "glass", "--thumb", join(thumbs, `${def.id}.png`)],
    { encoding: "utf8" },
  );
  if (r.status !== 0 || !r.stdout.includes("CLAYEXPORT")) {
    console.error(r.stdout.slice(-2000), r.stderr.slice(-2000));
    throw new Error(`${def.id} 내보내기 실패`);
  }
  manifest.push({
    id: def.id,
    name: def.name,
    files: { clay: `/models/icons/${def.id}.glb`, gloss: `/models/icons/${def.id}-gloss.glb`, glass: `/models/icons/${def.id}-glass.glb` },
    thumb: `/thumbs/${def.id}.png`,
  });
  console.log("내보냄", def.id);
}
writeFileSync(join(root, "public/models/icons.json"), JSON.stringify(manifest, null, 2) + "\n");
