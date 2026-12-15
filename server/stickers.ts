// 스티커 뽑기: 모델(glb)과 감정 요청을 Blender 헤드리스(scripts/sticker_render.py)로 그리고,
// ffmpeg 로 줄여 img2webp 로 4프레임 움직이는 webp, cwebp 로 멈춘 webp 를 만든다.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run } from "./agents.ts";
import { STICKER, type Crop, type StickerRequest } from "../src/lib/sticker.ts";
import { allOk, checkMotion, readWebp } from "../src/lib/webp.ts";

export const STICKER_TIMEOUT_MS = 15 * 60_000;
/** 150KB 를 넘으면 이 순서로 화질을 낮춰 다시 만든다 */
export const QUALITY_STEPS = [75, 60, 45] as const;
const STILL_QUALITY = 80;

export type Tools = { blender: string; ffmpeg: string; img2webp: string; cwebp: string };
export const toolPaths = (blender: string): Tools => ({
  blender,
  ffmpeg: process.env.FFMPEG ?? "/opt/homebrew/bin/ffmpeg",
  img2webp: process.env.IMG2WEBP ?? "/opt/homebrew/bin/img2webp",
  cwebp: process.env.CWEBP ?? "/opt/homebrew/bin/cwebp",
});
export const missingTools = (t: Tools): string[] => (Object.entries(t) as [string, string][]).filter(([, p]) => !existsSync(p)).map(([k]) => k);

export type CellResult = { id: string; ok: boolean; kb?: number; kbStill?: number; error?: string };
export type StickerResult = { cells: CellResult[]; crop?: Crop };

/** 팩과 모델 판 하나가 쓰는 폴더 */
export const stickerDir = (base: string, pack: string, version: number) => join(base, pack, `v${version}`);

export const blenderArgs = (script: string, spec: string, out: string) => ["-b", "-P", script, "--", spec, out];
export const ffmpegArgs = (src: string, dst: string, size: number) => ["-loglevel", "error", "-y", "-i", src, "-vf", `scale=${size}:${size}:flags=lanczos`, dst];
export function img2webpArgs(frames: string[], ms: readonly number[], quality: number, out: string): string[] {
  const args = ["-lossy", "-q", String(quality), "-loop", "0"];
  frames.forEach((f, i) => args.push("-d", String(ms[i]), f));
  return [...args, "-o", out];
}
export const cwebpArgs = (src: string, dst: string, quality = STILL_QUALITY) => ["-quiet", "-q", String(quality), src, "-o", dst];

/** Blender 가 찍는 줄에서 단계와 자르기 값을 읽는다 */
export function parseStickerLine(line: string): { stage?: string; crop?: Crop } {
  if (line.startsWith("PINCHSTAGE ")) return { stage: line.slice(11).trim() };
  if (line.startsWith("PINCHCROP ")) {
    try {
      const c = JSON.parse(line.slice(10)) as Crop;
      if ([c.side, c.cx, c.cy].every((n) => typeof n === "number" && Number.isFinite(n))) return { crop: { side: c.side, cx: c.cx, cy: c.cy } };
    } catch {
      /* 깨진 줄은 무시 */
    }
  }
  return {};
}

/** Blender 스크립트가 읽는 spec. 모델 경로는 브리지가 정한다 */
export function blenderSpec(req: StickerRequest, model: string) {
  return { model, size: req.size, samples: req.samples, roles: req.roles, faces: req.faces, crop: req.crop, stickers: req.stickers };
}

function runBlender(tools: Tools, script: string, spec: string, out: string, onStage: (s: string) => void): Promise<Crop | undefined> {
  return new Promise((resolve, reject) => {
    const child = spawn(tools.blender, blenderArgs(script, spec, out), { stdio: ["ignore", "pipe", "pipe"] });
    let crop: Crop | undefined;
    let tail = "";
    let buf = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`timeout ${STICKER_TIMEOUT_MS / 1000}s`));
    }, STICKER_TIMEOUT_MS);
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const p = parseStickerLine(line);
        if (p.stage) onStage(`render:${p.stage}`);
        if (p.crop) crop = p.crop;
        tail = (tail + "\n" + line).slice(-600);
      }
    });
    child.stderr.on("data", (d: Buffer) => (tail = (tail + "\n" + d.toString()).slice(-600)));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`blender: ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(crop);
      else reject(new Error(`blender exit ${code}: ${tail.trim()}`));
    });
  });
}

/** 한 칸: 프레임 줄이기, 움직이는 webp(150KB 안쪽이 될 때까지 화질 낮춤), 멈춘 webp */
async function assemble(tools: Tools, id: string, frames: string[], outDir: string): Promise<CellResult> {
  const small = frames.map((_, i) => join(outDir, `${id}-s${i + 1}.png`));
  for (let i = 0; i < frames.length; i++) {
    const r = await run(tools.ffmpeg, ffmpegArgs(frames[i], small[i], STICKER.size), { timeoutMs: 60_000 });
    if (r.code !== 0) return { id, ok: false, error: `ffmpeg: ${r.stderr.trim().slice(-200)}` };
  }
  const motion = join(outDir, `${id}.webp`);
  let kb = Infinity;
  for (const q of QUALITY_STEPS) {
    const r = await run(tools.img2webp, img2webpArgs(small, STICKER.ms, q, motion), { timeoutMs: 60_000 });
    if (r.code !== 0) return { id, ok: false, error: `img2webp: ${r.stderr.trim().slice(-200)}` };
    kb = statSync(motion).size / 1024;
    if (kb <= STICKER.maxKb) break;
  }
  const info = readWebp(new Uint8Array(readFileSync(motion)));
  if (!info) return { id, ok: false, error: "webp 를 읽지 못함" };
  const chk = checkMotion(info, STICKER);
  if (!allOk(chk)) return { id, ok: false, error: `규격 어긋남 ${JSON.stringify(chk)}` };
  const still = join(outDir, `${id}-still.webp`);
  const s = await run(tools.cwebp, cwebpArgs(small[0], still), { timeoutMs: 60_000 });
  if (s.code !== 0) return { id, ok: false, error: `cwebp: ${s.stderr.trim().slice(-200)}` };
  for (const f of small) rmSync(f, { force: true });
  return { id, ok: true, kb: Math.round(kb * 10) / 10, kbStill: Math.round((statSync(still).size / 1024) * 10) / 10 };
}

export async function renderStickers(opts: { tools: Tools; script: string; dir: string; req: StickerRequest; onStage: (s: string) => void }): Promise<StickerResult> {
  const { tools, dir, req } = opts;
  const model = join(dir, "model.glb");
  const frameDir = join(dir, "frames");
  const outDir = join(dir, "webp");
  mkdirSync(frameDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  const spec = join(dir, "spec.json");
  writeFileSync(spec, JSON.stringify(blenderSpec(req, model)));
  const crop = await runBlender(tools, opts.script, spec, frameDir, opts.onStage);
  const cells: CellResult[] = [];
  for (const s of req.stickers) {
    opts.onStage(`pack:${s.id}`);
    const frames = s.frames.map((_, i) => join(frameDir, `${s.id}-${i + 1}.png`));
    if (!frames.every((f) => existsSync(f))) {
      cells.push({ id: s.id, ok: false, error: "렌더 그림이 없음" });
      continue;
    }
    try {
      cells.push(await assemble(tools, s.id, frames, outDir));
    } catch (e) {
      cells.push({ id: s.id, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
  for (const s of req.stickers) for (let i = 1; i <= STICKER.frames; i++) rmSync(join(frameDir, `${s.id}-${i}.png`), { force: true });
  return { cells, crop: req.crop ?? crop };
}

/** 결과 파일 주소. 모양이 맞는 것만 파일 경로로 바꾼다 */
export const STICKER_FILE = /^\/api\/sticker\/([a-z0-9]{4,24})\/(\d{1,3})\/([a-z][a-z0-9-]{0,23})\/(motion|still)\.webp$/;
export function stickerFile(base: string, pathname: string): string | null {
  const m = STICKER_FILE.exec(pathname);
  if (!m) return null;
  return join(stickerDir(base, m[1], Number(m[2])), "webp", m[4] === "still" ? `${m[3]}-still.webp` : `${m[3]}.webp`);
}
