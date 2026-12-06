// 고퀄 렌더: 웹이 보낸 glb 와 장면 값을 Blender 헤드리스(scripts/hq_render.py)로 그린다. 한 번에 하나만.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blenderParams, type HqRequest } from "../src/lib/render-config.ts";

export const HQ_DIR = join(tmpdir(), "pinch-hq");
export const HQ_TIMEOUT_MS = 10 * 60_000;
/** 결과 PNG 를 남겨 두는 개수. 그보다 오래된 것은 지운다 */
const KEEP = 6;

/** 동시에 하나만 돌리는 자물쇠. 잡으면 놓는 함수를, 이미 돌고 있으면 null 을 준다 */
export function exclusive() {
  let busy = false;
  return () => {
    if (busy) return null;
    busy = true;
    return () => void (busy = false);
  };
}

export type HqReport = { device: string; samples: number; renderSec: number; totalSec: number };

/** Blender 가 찍는 한 줄을 읽는다. 단계 이름이면 단계, 끝 보고면 보고를 준다 */
export function parseLine(line: string): { stage?: string; report?: HqReport } {
  if (line.startsWith("PINCHSTAGE ")) return { stage: line.slice(11).trim() };
  if (line.startsWith("PINCHHQ ")) {
    try {
      return { report: JSON.parse(line.slice(8)) as HqReport };
    } catch {
      return {};
    }
  }
  return {};
}

export function prune(dir = HQ_DIR, keep = KEEP) {
  if (!existsSync(dir)) return;
  const files = readdirSync(dir)
    .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const x of files.slice(keep)) rmSync(join(dir, x.f), { force: true });
}

export function renderHq(opts: { blender: string; script: string; id: string; glb: Buffer; req: HqRequest; onStage: (s: string) => void }): Promise<{ png: string; report: HqReport }> {
  mkdirSync(HQ_DIR, { recursive: true });
  prune();
  const glb = join(HQ_DIR, `${opts.id}.glb`);
  const params = join(HQ_DIR, `${opts.id}.json`);
  const png = join(HQ_DIR, `${opts.id}.png`);
  writeFileSync(glb, opts.glb);
  writeFileSync(params, JSON.stringify(blenderParams(opts.req)));
  const cleanup = () => {
    rmSync(glb, { force: true });
    rmSync(params, { force: true });
  };
  return new Promise((resolve, reject) => {
    const child = spawn(opts.blender, ["-b", "-P", opts.script, "--", params, glb, png], { stdio: ["ignore", "pipe", "pipe"] });
    let report: HqReport | undefined;
    let tail = "";
    let buf = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      cleanup();
      reject(new Error(`timeout ${HQ_TIMEOUT_MS / 1000}s`));
    }, HQ_TIMEOUT_MS);
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const p = parseLine(line);
        if (p.stage) opts.onStage(p.stage);
        if (p.report) report = p.report;
        tail = (tail + "\n" + line).slice(-600);
      }
    });
    child.stderr.on("data", (d: Buffer) => (tail = (tail + "\n" + d.toString()).slice(-600)));
    child.on("error", (e) => {
      clearTimeout(timer);
      cleanup();
      reject(new Error(`blender: ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      cleanup();
      if (code === 0 && report && existsSync(png)) resolve({ png, report });
      else reject(new Error(`blender exit ${code}: ${tail.trim()}`));
    });
  });
}
