// 남아 있는 회차 기록을 지금 점수 규칙(실루엣 + 색 영역 + 비율 + 구멍)으로 다시 채점한다. 모델링은 다시 하지 않는다.
//   node scripts/rescore-runs.ts <run 번호> [<run 번호> ...]      표만 찍는다
//   WRITE=1 node scripts/rescore-runs.ts <run 번호>               run.json 과 비교판도 새로 쓴다(색 영역 칸, 폭 비교 칸, 구멍 칸이 붙는다)
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readRun, scoreRound, type Ctx } from "../server/sheetflow.ts";
import { viewsOf } from "../src/lib/sheet.ts";
import { regionLine } from "../src/lib/colorScore.ts";
import { holeLine, HOLE_JUDGED } from "../src/lib/holes.ts";
import { proportionLine } from "../src/lib/proportion.ts";

const root = resolve(import.meta.dirname, "..");
const c: Ctx = { blender: "", harness: "", root, genDir: join(root, "public/models/generated") };
const write = process.env.WRITE === "1";
for (const id of process.argv.slice(2)) {
  const run = readRun(c, id);
  const dir = join(c.genDir, "runs", id);
  const names = viewsOf(run.kind ?? "icon").map((v) => v.ko);
  const boards = run.rounds.map((r) => (write ? null : readFileSync(join(dir, `r${r.n}-board.png`))));
  run.rounds = run.rounds.map((old, i) => {
    const { round } = scoreRound(c, run, dir, old.n);
    if (boards[i]) writeFileSync(join(dir, `r${old.n}-board.png`), boards[i]!);
    console.log(`${id} ${run.method} ${old.n + 1}회차  실루엣 ${round.mean} (${round.scores.join("/")})  색 영역 ${round.color!.mean} (${round.color!.views.join("/")})  비율 ${round.prop!.score} (${round.prop!.views.join("/")})  구멍 ${round.hole!.score ?? "건너뜀"} (${round.hole!.views.map((v) => v ?? "-").join("/")})  종합 ${round.total}`);
    if (process.env.V === "1") round.color!.regions.forEach((regions, k) => console.log(`   ${names[k]}: ${regionLine({ iou: round.color!.views[k], regions })}\n   ${names[k]} 비율: ${proportionLine(round.prop!.detail[k])}\n      모델 ${round.prop!.detail[k].model.join(" ")}\n      시트 ${round.prop!.detail[k].sheet.join(" ")}`));
    if (process.env.V === "1") console.log(`   ${holeLine(round.hole!.detail[HOLE_JUDGED[0]], round.hole!.score)}`);
    return { ...round, model: old.model, notes: old.notes };
  });
  if (write) writeFileSync(join(dir, "run.json"), JSON.stringify(run, null, 2));
}
