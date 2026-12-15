// 로컬 브리지. 화면(5173)이 부르면 claude -p / codex exec 를 띄우고, 새 아이콘은 Blender 헤드리스로 만든다.
// 실행: pnpm bridge   (기본 포트 8787, 이 PC 안에서만 받는다)
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { AGENTS, askAgent, isInstalled, run, type AgentId } from "./agents.ts";
import { iconPrompt, reviewPrompt, scenePrompt, type AssetBrief, type Variant } from "./prompts.ts";
import { MAX_FIXES as PLAN_MAX_FIXES, type StepId } from "../src/lib/aiplan.ts";
import { batchDir, listBatches, newBatchId, pickCandidate, readBatch, removeCandidate, saveBatch, type Batch, type Candidate } from "./candidates.ts";
import { extractJson } from "../src/lib/actions.ts";
import { checkQuality, validateIcon, type IconStyle } from "../src/lib/dsl.ts";
import { readGenerated, removeGenerated } from "./generated.ts";
import type { SceneState } from "../src/lib/scene.ts";
import { HQ_DIR, exclusive, renderHq } from "./hq.ts";
import { parseHqRequest } from "../src/lib/render-config.ts";
import { missingTools, renderStickers, stickerDir, stickerFile, toolPaths } from "./stickers.ts";
import { parseStickerRequest } from "../src/lib/sticker.ts";
import { defaultPresets, listPresets, readPreset } from "./presets.ts";
import { DEFAULT_APP_PORT, guardRequest, originAllowed } from "./guard.ts";
import { bestOf, drawSheets, finishRun, isRunId, modelRun, readRun, saveUpload, type Ctx } from "./sheetflow.ts";
import { parseModelRequest, parseSheetRequest } from "../src/lib/sheet.ts";
import { CONVERTED, defaultInbox, ensureInbox, pendingBlends, resolveInside, safeName, scanInbox, shortPath } from "./inbox.ts";

const PORT = Number(process.env.BRIDGE_PORT ?? 8787);
/** 앱(화면)이 뜬 포트. 브리지가 믿는 Origin 은 이 포트의 localhost, 127.0.0.1 뿐이다 */
const APP_PORT = Number(process.env.PINCH_APP_PORT ?? DEFAULT_APP_PORT);
const HARNESS = process.env.HARNESS ?? "";
const BLENDER = process.env.BLENDER ?? "/opt/homebrew/bin/blender";
const INBOX = resolve(defaultInbox());
const root = resolve(import.meta.dirname, "..");
const genDir = join(root, "public/models/generated");
const genIndex = join(genDir, "index.json");

// 시작 때마다 새로 만드는 무작위 토큰. 파일(권한 600)로 남기고 dev 서버가 앱 페이지에만 건넨다(vite.config.ts). 브리지를 다시 켜면 바뀐다.
const TOKEN = randomBytes(32).toString("hex");
const tokenFile = join(root, ".bridge", `token-${PORT}`);
mkdirSync(join(root, ".bridge"), { recursive: true, mode: 0o700 });
writeFileSync(tokenFile, TOKEN, { mode: 0o600 });
process.on("exit", () => rmSync(tokenFile, { force: true }));
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => process.exit(0));

type Job = { id: string; kind: "scene" | "icon" | "hq" | "sheet" | "model" | "sticker"; status: "running" | "done" | "error"; stage: string; step?: StepId; result?: unknown; error?: string; startedAt: number };
const jobs = new Map<string, Job>();
let seq = 0;

function startJob(kind: Job["kind"], work: (setStage: (s: string, step?: StepId) => void) => Promise<unknown>, id = `j${++seq}`): Job {
  const job: Job = { id, kind, status: "running", stage: "시작", startedAt: Date.now() };
  jobs.set(job.id, job);
  work((s, step) => {
    job.stage = s;
    if (step) job.step = step;
  })
    .then((result) => {
      job.result = result;
      job.status = "done";
      job.stage = "끝";
    })
    .catch((e: unknown) => {
      job.status = "error";
      job.error = e instanceof Error ? e.message : String(e);
    });
  return job;
}


async function sceneJob(body: { agent: AgentId; state: SceneState; assets: AssetBrief[]; prompt: string }, setStage: Step) {
  setStage(`${body.agent} 에게 묻는 중`);
  const raw = await askAgent(body.agent, scenePrompt(body.state, body.assets, body.prompt));
  return { raw };
}

/** 자기 검토 한도. 처음 그림 뒤 고침은 이만큼까지만 */
const MAX_FIXES = PLAN_MAX_FIXES;
const reviewDir = join(genDir, "review");
/** 에이전트 전용 시점. 에디터의 카메라와 상관없이 Blender 가 따로 찍는다 */
const AGENT_VIEWS = ["front", "three", "side"];
/** 새 아이콘은 하네스 빌더가 필요하다. HARNESS 가 없으면 이유를 알려 주고 멈춘다 */
const harnessArgs = (): string[] => {
  if (!HARNESS) throw new Error("HARNESS 환경변수가 필요해요. 하네스 레포 위치를 지정해 주세요 (예: HARNESS=/path/to/ai-design-harness pnpm bridge)");
  return ["--harness", HARNESS];
};

type Round = { n: number; sheet: string; issues: string[]; ok: boolean };
type Step = (s: string, step?: StepId) => void;

/** 정의로 정면, 3/4, 옆 시트 한 장을 찍어 review 폴더에 둔다. 낱장은 지운다 */
async function renderSheet(def: Record<string, unknown>, id: string, n: number): Promise<string> {
  mkdirSync(reviewDir, { recursive: true });
  const defPath = join(reviewDir, `${id}-r${n}.json`);
  const sheet = join(reviewDir, `${id}-r${n}-sheet.png`);
  writeFileSync(defPath, JSON.stringify(def));
  const r = await run(BLENDER, ["-b", "--python", join(root, "scripts/blender_export.py"), "--", ...harnessArgs(), "--icon", defPath, "--out", reviewDir, "--name", `${id}-r${n}`, "--views", ...AGENT_VIEWS, "--viewpx", "512", "--sheet", sheet], { timeoutMs: 240_000 });
  rmSync(defPath, { force: true });
  for (const v of AGENT_VIEWS) rmSync(join(reviewDir, `${id}-r${n}-${v}.png`), { force: true });
  if (r.code !== 0 || !r.stdout.includes("CLAYSHEET")) throw new Error(`검토용 그림 실패: ${(r.stderr || r.stdout).trim().slice(-300)}`);
  return sheet;
}

type Written = { def: Record<string, unknown>; colorNote: string; notes: string[] };

/** 에이전트가 정의 하나를 쓰고, 규칙 검사와 모양 점검에 걸리면 이유를 붙여 한 번만 다시 쓴다 */
async function writeDef(agent: AgentId, prompt: string, existingIds: string[], style: IconStyle, variant?: Variant): Promise<Written> {
  const judge = (raw: string): { def?: Record<string, unknown>; problems: string[] } => {
    let def: Record<string, unknown>;
    try {
      def = extractJson(raw) as Record<string, unknown>;
    } catch (e) {
      return { problems: [`JSON 을 읽지 못했어요: ${e instanceof Error ? e.message : String(e)}`] };
    }
    const rules = validateIcon(def);
    return { def, problems: rules.length ? rules : checkQuality(def, style) };
  };
  let raw = await askAgent(agent, iconPrompt(prompt, existingIds, { style, variant }));
  let verdict = judge(raw);
  const notes: string[] = [];
  if (verdict.problems.length) {
    notes.push(`첫 정의가 점검에 걸려 다시 씀: ${verdict.problems.join(" / ")}`);
    raw = await askAgent(agent, iconPrompt(prompt, existingIds, { style, variant, retry: { previous: raw.trim().slice(0, 6000), problems: verdict.problems } }));
    verdict = judge(raw);
  }
  const def = verdict.def;
  const rules = def ? validateIcon(def) : verdict.problems;
  if (!def || rules.length) throw new Error(`아이콘 정의가 규칙에 맞지 않아요: ${rules.join(" / ")}`);
  if (verdict.problems.length) notes.push(`다시 써도 남은 점검 이유: ${verdict.problems.join(" / ")}`);
  const colorNote = typeof def.colorNote === "string" ? def.colorNote.trim() : "";
  delete def.colorNote;
  return { def, colorNote, notes };
}

type IconBody = { agent: AgentId; prompt: string; existingIds: string[]; style?: IconStyle; review?: boolean; candidates?: number };

/** 새 아이콘 1단계. 후보가 1개면 바로 끝까지, 2~3개면 후보마다 미리보기 시트를 만들어 두고 고르기를 기다린다 */
async function iconJob(body: IconBody, setStage: Step) {
  harnessArgs();
  const style: IconStyle = body.style === "puffy" ? "puffy" : "clay";
  const review = body.review !== false;
  const count = Math.min(3, Math.max(1, Math.round(Number(body.candidates ?? 1)) || 1));
  const taken = [...body.existingIds, ...readGenerated(genDir).map((g) => g.id)];
  if (count === 1) {
    setStage(`${body.agent} 가 아이콘 정의를 쓰는 중`, "write");
    const w = await writeDef(body.agent, body.prompt, taken, style);
    return finishIcon(body.agent, body.prompt, w, body.existingIds, style, review, setStage);
  }
  setStage(`${body.agent} 가 후보 ${count}안을 쓰는 중`, "write");
  const written = await Promise.all(Array.from({ length: count }, (_, i) => writeDef(body.agent, body.prompt, taken, style, { n: i + 1, total: count }).then((w) => ({ ok: true as const, w }), (e: unknown) => ({ ok: false as const, why: e instanceof Error ? e.message : String(e) }))));
  const good = written.flatMap((x) => (x.ok ? [x.w] : []));
  if (!good.length) throw new Error(`후보를 하나도 만들지 못했어요: ${written.map((x) => (x.ok ? "" : x.why)).join(" / ")}`);
  const batchId = newBatchId();
  const dir = batchDir(genDir, batchId);
  mkdirSync(dir, { recursive: true });
  const candidates: Candidate[] = [];
  for (const [i, w] of good.entries()) {
    setStage(`후보 ${i + 1}/${good.length} 미리보기 그리는 중`, "preview");
    const defPath = join(dir, `c${i}.json`);
    writeFileSync(defPath, JSON.stringify(w.def));
    const r = await run(BLENDER, ["-b", "--python", join(root, "scripts/blender_export.py"), "--", ...harnessArgs(), "--icon", defPath, "--out", dir, "--name", `c${i}`, "--views", ...AGENT_VIEWS, "--viewpx", "384", "--sheet", join(dir, `c${i}-sheet.png`), "--glb", join(dir, `c${i}.glb`)], { timeoutMs: 240_000 });
    rmSync(defPath, { force: true });
    for (const v of AGENT_VIEWS) rmSync(join(dir, `c${i}-${v}.png`), { force: true });
    const base = `/models/generated/candidates/${batchId}`;
    if (r.code !== 0 || !r.stdout.includes("CLAYSHEET")) {
      written.push({ ok: false, why: `후보 ${i + 1} 미리보기 실패` });
      continue;
    }
    candidates.push({ name: String(w.def.name ?? `후보 ${i + 1}`), sheet: `${base}/c${i}-sheet.png`, glb: `${base}/c${i}.glb`, def: w.def, colorNote: w.colorNote, notes: w.notes });
  }
  if (!candidates.length) throw new Error("후보 미리보기를 하나도 그리지 못했어요");
  const batch: Batch = { id: batchId, prompt: body.prompt, agent: body.agent, style, review, createdAt: Date.now(), picked: null, candidates };
  saveBatch(genDir, batch);
  setStage("후보를 고르는 중", "pick");
  return { phase: "pick", batch: { ...batch, candidates: candidates.map(({ def: _d, ...c }) => c) } };
}

/** 고른 후보 하나만 자기 검토와 만들기를 거쳐 목록에 넣는다 */
async function pickJob(body: { batchId: string; index: number; existingIds: string[]; review?: boolean }, setStage: Step) {
  const batch = readBatch(genDir, body.batchId);
  const c = pickCandidate(batch, body.index);
  const out = await finishIcon(batch.agent as AgentId, batch.prompt, { def: structuredClone(c.def), colorNote: c.colorNote, notes: c.notes }, body.existingIds, batch.style === "puffy" ? "puffy" : "clay", body.review ?? batch.review, setStage);
  batch.picked = body.index;
  saveBatch(genDir, batch);
  return out;
}

async function finishIcon(agent: AgentId, prompt: string, w: Written, existingIds: string[], style: IconStyle, review: boolean, setStage: Step) {
  let def = w.def;
  let colorNote = w.colorNote;
  const notes = [...w.notes];
  let id = def.id as string;
  const taken = new Set([...existingIds, ...readGenerated(genDir).map((g) => g.id)]);
  for (let n = 2; taken.has(id); n++) id = `${def.id}-${n}`;
  def.id = id;

  // 자기 검토: 에이전트 전용 시트(정면, 3/4, 옆 한 장)를 보여 주고 정의를 고치게 한다. 최대 MAX_FIXES 번 고치고 멈춘다.
  const rounds: Round[] = [];
  if (review) {
    try {
      for (let n = 0; n <= MAX_FIXES; n++) {
        setStage(`검토용 시트 ${n + 1}번째 그리는 중`, "review");
        const sheet = await renderSheet(def, id, n);
        const round: Round = { n, sheet: `/models/generated/review/${id}-r${n}-sheet.png`, issues: [], ok: false };
        rounds.push(round);
        if (n === MAX_FIXES) break;
        setStage(`${agent} 가 시트를 보고 검토하는 중 (${n + 1}/${MAX_FIXES})`, "review");
        const ans = await askAgent(agent, reviewPrompt(prompt, JSON.stringify(def), style, n + 1, MAX_FIXES), 240_000, [sheet]);
        const j = extractJson(ans) as { ok?: boolean; issues?: unknown; def?: unknown };
        round.issues = Array.isArray(j.issues) ? j.issues.filter((x): x is string => typeof x === "string") : [];
        if (j.ok === true || !j.def) {
          round.ok = true;
          break;
        }
        const next = j.def as Record<string, unknown>;
        next.id = id;
        const nextNote = typeof next.colorNote === "string" ? next.colorNote.trim() : "";
        delete next.colorNote;
        const bad = validateIcon(next);
        if (bad.length) {
          notes.push(`검토 ${n + 1}회차 고침이 규칙에 맞지 않아 버림: ${bad.join(" / ")}`);
          break;
        }
        if (nextNote && !colorNote) colorNote = nextNote;
        def = next;
      }
    } catch (e) {
      notes.push(`자기 검토를 멈춤: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  setStage("Blender 로 만드는 중", "build");
  mkdirSync(genDir, { recursive: true });
  const defPath = join(genDir, `${id}.json`);
  writeFileSync(defPath, JSON.stringify(def, null, 2));
  const r = await run(
    BLENDER,
    ["-b", "--python", join(root, "scripts/blender_export.py"), "--", ...harnessArgs(), "--icon", defPath, "--out", genDir, "--name", id, "--finishes", "clay", "gloss", "glass", "--thumb", join(genDir, `${id}.png`), "--maxkb", "600"],
    { timeoutMs: 240_000 },
  );
  if (r.code !== 0 || !r.stdout.includes("CLAYEXPORT")) throw new Error(`Blender 실패: ${(r.stderr || r.stdout).trim().slice(-400)}`);

  setStage("목록에 넣는 중", "add");
  const entry = {
    id,
    name: def.name as string,
    files: { clay: `/models/generated/${id}.glb`, gloss: `/models/generated/${id}-gloss.glb`, glass: `/models/generated/${id}-glass.glb` },
    thumb: `/models/generated/${id}.png`,
  };
  writeFileSync(genIndex, JSON.stringify([...readGenerated(genDir), entry], null, 2));
  return { phase: "done", asset: entry, colorNote, notes, rounds, style };
}

// Blender 폴더: .blend 가 새로 생기거나 바뀌면 헤드리스 Blender 로 .glb 로 내보낸다(한 번에 하나).
const converting = new Set<string>();
const convertErrors = new Map<string, string>();
const failedAt = new Map<string, number>();
async function convertLoop() {
  try {
    ensureInbox(INBOX);
    for (const b of pendingBlends(INBOX)) {
      if (converting.has(b.name) || (failedAt.get(b.name) ?? 0) >= b.mtime) continue;
      converting.add(b.name);
      const out = resolveInside(INBOX, CONVERTED, `${b.name}.glb`);
      const r = await run(BLENDER, ["-b", b.path, "--python", join(root, "scripts/blend_to_glb.py"), "--", out], { timeoutMs: 240_000 });
      converting.delete(b.name);
      if (r.code === 0 && r.stdout.includes("PINCHEXPORT")) convertErrors.delete(b.name);
      else {
        failedAt.set(b.name, b.mtime);
        convertErrors.set(b.name, (r.stderr || r.stdout).trim().slice(-300));
      }
    }
  } catch (e) {
    console.log("Blender 폴더 오류", e instanceof Error ? e.message : String(e));
  }
  setTimeout(() => void convertLoop(), 1000);
}
void convertLoop();

const hqLock = exclusive();
const stickerLock = exclusive();
const STICKER_BASE = join(root, ".bridge/stickers");
const PRESETS = resolve(defaultPresets());
const flow: Ctx = { blender: BLENDER, harness: HARNESS, root, genDir };
const modelLock = exclusive();

/** 본문을 바이트 그대로 받는다. 한도를 넘으면 끊는다 */
const readBinary = (req: IncomingMessage, limit: number): Promise<Buffer> =>
  new Promise((ok, fail) => {
    const parts: Buffer[] = [];
    let n = 0;
    req.on("data", (d: Buffer) => {
      n += d.length;
      if (n > limit) return void fail(new Error("본문이 너무 커요"));
      parts.push(d);
    });
    req.on("end", () => ok(Buffer.concat(parts)));
    req.on("error", fail);
  });

function send(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

const readBody = (req: IncomingMessage): Promise<unknown> =>
  new Promise((ok, fail) => {
    let s = "";
    req.on("data", (d) => (s += d));
    req.on("end", () => {
      try {
        ok(s ? JSON.parse(s) : {});
      } catch {
        fail(new Error("본문이 JSON 이 아니에요"));
      }
    });
  });

createServer(async (req, res) => {
  // 이 PC 의 화면(localhost)만 허용한다. Host, Origin, 본문 형식이 어긋나면 일을 시작하기 전에 막는다.
  res.setHeader("vary", "origin");
  // 앱 Origin 에는 거절 사유도 읽히게 CORS 헤더를 먼저 붙인다(토큰이 낡았을 때 화면이 403 을 보고 새 토큰으로 다시 부른다)
  const origin = req.headers.origin ?? "";
  if (originAllowed(origin, APP_PORT)) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("access-control-allow-headers", "content-type, x-pinch-hq, x-pinch-sticker, x-pinch-token");
    res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  }
  const rejected = guardRequest(req, PORT, { appPort: APP_PORT, token: TOKEN });
  if (rejected) return send(res, rejected.code, { error: rejected.error });
  if (req.method === "OPTIONS") return void res.writeHead(204).end();
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (req.method === "GET" && url.pathname === "/api/health") {
      const [claude, codex] = await Promise.all([isInstalled("claude"), isInstalled("codex")]);
      return send(res, 200, { ok: true, agents: { claude, codex }, blender: existsSync(BLENDER), harness: !!HARNESS && existsSync(join(HARNESS, "tools/clay/blender/clay_build.py")), sandbox: existsSync("/usr/bin/sandbox-exec"), sticker: missingTools(toolPaths(BLENDER)).length === 0 });
    }
    if (req.method === "GET" && url.pathname === "/api/inbox") {
      ensureInbox(INBOX);
      return send(res, 200, { dir: INBOX, shown: shortPath(INBOX), files: scanInbox(INBOX), converting: [...converting], errors: Object.fromEntries(convertErrors), blender: existsSync(BLENDER) });
    }
    if (req.method === "GET" && url.pathname === "/api/inbox/file") {
      const name = url.searchParams.get("name") ?? "";
      const hit = safeName(name) ? scanInbox(INBOX).find((f) => f.name === name) : undefined;
      if (!hit) return send(res, 404, { error: "폴더에 없는 파일이에요" });
      const path = resolveInside(INBOX, ...(hit.from === "blend" ? [CONVERTED] : []), `${name}.glb`);
      res.writeHead(200, { "content-type": "model/gltf-binary", "cache-control": "no-store" });
      return void res.end(readFileSync(path));
    }
    if (req.method === "POST" && url.pathname === "/api/hq") {
      // 본문은 glb 그대로, 장면 값은 x-pinch-hq 헤더(JSON, URL 인코딩)
      let hq;
      try {
        hq = parseHqRequest(JSON.parse(decodeURIComponent(String(req.headers["x-pinch-hq"] ?? ""))));
      } catch (e) {
        return send(res, 400, { error: `bad:${e instanceof Error ? e.message : String(e)}` });
      }
      if (!existsSync(BLENDER)) return send(res, 400, { error: "noblender" });
      const glb = await readBinary(req, 200 * 1024 * 1024);
      if (glb.length < 20 || glb.subarray(0, 4).toString() !== "glTF") return send(res, 400, { error: "bad:glb" });
      const release = hqLock();
      if (!release) return send(res, 409, { error: "busy" });
      const id = `hq${++seq}`;
      startJob(
        "hq",
        async (s) => {
          try {
            const r = await renderHq({ blender: BLENDER, script: join(root, "scripts/hq_render.py"), id, glb, req: hq, onStage: s });
            return { png: `/api/hq/${id}.png`, ...r.report };
          } finally {
            release();
          }
        },
        id,
      );
      return send(res, 202, { id });
    }
    if (req.method === "GET" && /^\/api\/hq\/hq\d+\.png$/.test(url.pathname)) {
      const file = join(HQ_DIR, url.pathname.slice("/api/hq/".length));
      if (!existsSync(file)) return send(res, 404, { error: "gone" });
      res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
      return void res.end(readFileSync(file));
    }
    if (req.method === "GET" && url.pathname === "/api/presets") return send(res, 200, { dir: PRESETS, files: listPresets(PRESETS) });
    if (req.method === "GET" && url.pathname === "/api/presets/file") {
      const text = readPreset(PRESETS, url.searchParams.get("name") ?? "");
      if (text === null) return send(res, 404, { error: "폴더에 없는 프리셋이에요" });
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      return void res.end(text);
    }
    if (req.method === "POST" && url.pathname === "/api/sticker") {
      // 본문은 모델 glb(비어 있으면 같은 판으로 이미 올린 것을 씀), 요청은 x-pinch-sticker 헤더(JSON, URL 인코딩)
      let sr;
      try {
        sr = parseStickerRequest(JSON.parse(decodeURIComponent(String(req.headers["x-pinch-sticker"] ?? ""))));
      } catch (e) {
        return send(res, 400, { error: `bad:${e instanceof Error ? e.message : String(e)}` });
      }
      const tools = toolPaths(BLENDER);
      const missing = missingTools(tools);
      if (missing.length) return send(res, 400, { error: `notool:${missing.join(",")}` });
      const dir = stickerDir(STICKER_BASE, sr.pack, sr.version);
      const model = join(dir, "model.glb");
      const glb = await readBinary(req, 200 * 1024 * 1024);
      if (glb.length) {
        if (glb.length < 20 || glb.subarray(0, 4).toString() !== "glTF") return send(res, 400, { error: "bad:glb" });
      } else if (!existsSync(model)) return send(res, 400, { error: "bad:nomodel" });
      const release = stickerLock();
      if (!release) return send(res, 409, { error: "busy" });
      if (glb.length) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(model, glb);
      }
      const job = startJob("sticker", async (s) => {
        try {
          return await renderStickers({ tools, script: join(root, "scripts/sticker_render.py"), dir, req: sr, onStage: s });
        } finally {
          release();
        }
      });
      return send(res, 202, { id: job.id });
    }
    if (req.method === "GET" && url.pathname.startsWith("/api/sticker/")) {
      const file = stickerFile(STICKER_BASE, url.pathname);
      if (!file || !existsSync(file)) return send(res, 404, { error: "gone" });
      res.writeHead(200, { "content-type": "image/webp", "cache-control": "no-store" });
      return void res.end(readFileSync(file));
    }
    if (req.method === "GET" && url.pathname.startsWith("/api/jobs/")) {
      const job = jobs.get(url.pathname.slice("/api/jobs/".length));
      return job ? send(res, 200, job) : send(res, 404, { error: "없는 작업이에요" });
    }
    if (req.method === "POST" && (url.pathname === "/api/scene" || url.pathname === "/api/icon")) {
      const body = (await readBody(req)) as { agent?: AgentId; prompt?: string };
      if (!body.agent || !AGENTS.includes(body.agent)) return send(res, 400, { error: "agent 는 claude 또는 codex 여야 해요" });
      if (typeof body.prompt !== "string" || !body.prompt.trim()) return send(res, 400, { error: "prompt 가 비었어요" });
      const job =
        url.pathname === "/api/scene"
          ? startJob("scene", (s) => sceneJob(body as Parameters<typeof sceneJob>[0], s))
          : startJob("icon", (s) => iconJob({ ...(body as Parameters<typeof iconJob>[0]), existingIds: (body as { existingIds?: string[] }).existingIds ?? [] }, s));
      return send(res, 202, { id: job.id });
    }
    // ---- 시트 먼저 흐름 ----
    if (req.method === "POST" && url.pathname === "/api/sheet") {
      let r;
      try {
        r = parseSheetRequest(await readBody(req));
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
      if (!(await isInstalled("codex"))) return send(res, 400, { error: "codex 가 설치돼 있지 않아요" });
      const job = startJob("sheet", (s) => drawSheets(flow, r, s));
      return send(res, 202, { id: job.id });
    }
    if (req.method === "POST" && url.pathname === "/api/sheet/upload") {
      try {
        return send(res, 200, { url: await saveUpload(flow, await readBinary(req, 20 * 1024 * 1024)) });
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (req.method === "POST" && url.pathname === "/api/model") {
      const body = (await readBody(req)) as { runId?: string; existingIds?: string[] };
      let r;
      try {
        r = parseModelRequest(body);
        if (body.runId !== undefined && !isRunId(body.runId)) throw new Error("run 번호가 올바르지 않아요");
        if (body.runId) readRun(flow, body.runId);
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
      const release = modelLock();
      if (!release) return send(res, 409, { error: "busy" });
      const taken = [...(body.existingIds ?? []), ...readGenerated(genDir).map((g) => g.id)];
      let runId = body.runId ?? "";
      const job = startJob("model", async (s) => {
        try {
          const run = await modelRun(flow, r, body.runId, taken, s, (id) => (runId = id));
          return { run, best: bestOf(run) };
        } finally {
          release();
        }
      });
      // 새 작업이면 run 번호가 곧 정해진다(회차가 끝날 때마다 GET /api/runs/<번호> 로 볼 수 있음)
      for (let i = 0; i < 20 && !runId; i++) await new Promise((ok) => setTimeout(ok, 50));
      return send(res, 202, { id: job.id, runId });
    }
    if (req.method === "POST" && url.pathname === "/api/model/finish") {
      const body = (await readBody(req)) as { runId?: string; round?: number; existingIds?: string[] };
      if (!isRunId(body.runId) || !Number.isInteger(body.round)) return send(res, 400, { error: "runId 와 round 가 필요해요" });
      try {
        readRun(flow, body.runId);
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
      const taken = [...(body.existingIds ?? []), ...readGenerated(genDir).map((g) => g.id)];
      const run = readRun(flow, body.runId);
      const job = startJob("model", (s) =>
        finishRun(
          flow,
          body.runId!,
          body.round!,
          taken,
          s,
          async (def, colorNote) => {
            const out = await finishIcon(run.agent, run.prompt, { def, colorNote, notes: [] }, body.existingIds ?? [], "clay", false, s);
            return { asset: out.asset };
          },
          (asset) => writeFileSync(genIndex, JSON.stringify([...readGenerated(genDir), asset], null, 2)),
        ),
      );
      return send(res, 202, { id: job.id });
    }
    if (req.method === "GET" && url.pathname.startsWith("/api/runs/")) {
      try {
        return send(res, 200, readRun(flow, url.pathname.slice("/api/runs/".length)));
      } catch (e) {
        return send(res, 404, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/candidates") return send(res, 200, listBatches(genDir));
    if (req.method === "DELETE" && url.pathname.startsWith("/api/candidates/")) {
      const [batchId, index] = url.pathname.slice("/api/candidates/".length).split("/");
      try {
        return send(res, 200, { removed: removeCandidate(genDir, decodeURIComponent(batchId), Number(index)) });
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    // 생성 아이콘이 만들어진 때(파일 수정 시각). 보관함의 날짜 거르기가 쓴다
    if (req.method === "GET" && url.pathname === "/api/generated") {
      return send(res, 200, readGenerated(genDir).map((g) => ({ id: g.id, createdAt: existsSync(join(genDir, `${g.id}.glb`)) ? Math.round(statSync(join(genDir, `${g.id}.glb`)).mtimeMs) : null })));
    }
    if (req.method === "POST" && url.pathname === "/api/icon/pick") {
      const body = (await readBody(req)) as { batchId?: string; index?: number; existingIds?: string[]; review?: boolean };
      try {
        pickCandidate(readBatch(genDir, body.batchId), body.index);
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
      const job = startJob("icon", (s) => pickJob({ batchId: body.batchId!, index: body.index!, existingIds: body.existingIds ?? [], review: body.review }, s));
      return send(res, 202, { id: job.id });
    }
    if (req.method === "DELETE" && url.pathname.startsWith("/api/generated/")) {
      try {
        return send(res, 200, { removed: removeGenerated(genDir, decodeURIComponent(url.pathname.slice("/api/generated/".length))) });
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    send(res, 404, { error: "없는 주소예요" });
  } catch (e) {
    send(res, 500, { error: e instanceof Error ? e.message : String(e) });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`브리지가 http://127.0.0.1:${PORT} 에서 기다려요`));
