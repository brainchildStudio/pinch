// 시트 먼저 아이콘: GPT 그림 시트 만들기, 시트 기준 모델링 회차(도형 정의 | bpy 직접), 비교판과 겹침 점수.
// 브리지(index.ts)가 부른다. 그림 생성은 codex exec(ChatGPT 요금제, API 키 없음), 모델링 글은 claude 나 codex.
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { AGENTS, askAgent, run, type AgentId } from "./agents.ts";
import { resolveInside } from "./inbox.ts";
import { decodePng, encodePng, isPng } from "./png.ts";
import { bpyFixPrompt, bpyPrompt, charSheetPrompt, dslFixPrompt, dslSheetNote, measureText, pickStyleRefs, sheetColorsNote, sheetPrompt } from "./sheetPrompts.ts";
import { iconPrompt } from "./prompts.ts";
import { extractJson } from "../src/lib/actions.ts";
import { validateIcon } from "../src/lib/dsl.ts";
import { SHEET_URL, VIEWS, bestRound, checkBpyScript, composeBoard, extractPython, maskOf, maskOptOf, measureMask, rawMaskOf, scoreViews, shouldStop, splitPanels, stopScore, totalScore, viewsOf, type Kind, type Method, type ModelRequest, type Score, type SheetRequest } from "../src/lib/sheet.ts";
import { colorCell, colorScore, colorView, sheetPalette, solidMask, type ColorScore } from "../src/lib/colorScore.ts";
import { HOLE_JUDGED, holeCell, holeScore, holeView, type HoleScore } from "../src/lib/holes.ts";
import { detailMeasureText, detailRound, type DetailScore } from "../src/lib/detail.ts";
import { PROP_ROWS, proportionCell, proportionOf, proportionScore, type PropScore } from "../src/lib/proportion.ts";

export type Ctx = { blender: string; harness: string; root: string; genDir: string };
type Step = (s: string) => void;

const sheetsUrl = (batch: string) => `/models/generated/sheets/${batch}`;
const runsUrl = (id: string) => `/models/generated/runs/${id}`;
const sheetsDir = (c: Ctx) => join(c.genDir, "sheets");
/**
 * 모델링 작업 폴더는 public/ 밖(.bridge/runs)에 둔다. public/ 아래면 샌드박스 안 코드가 쓴 파일이 앱 Origin 으로 서빙된다(보안 보고서 H1).
 * 화면이 보는 결과물(그림, glb)만 회차가 끝날 때 검사해서 public/models/generated/runs/<id>/ 로 복사한다(publishRound).
 */
const runsDir = (c: Ctx) => join(c.root, ".bridge/runs");
const publishDir = (c: Ctx, id: string) => join(c.genDir, "runs", id);
/** 샌드박스 안 Blender 가 쓸 수 있는 유일한 폴더. run.json, 스크립트, 점수는 이 폴더 밖(작업 폴더 바로 아래)에 있다 */
const workDirOf = (dir: string) => join(dir, "work");

/** 저장한 시트 주소를 파일 경로로. parseModelRequest 가 모양을 이미 검사했다 */
export const sheetFile = (c: Ctx, url: string) => join(c.genDir, url.replace("/models/generated/", ""));

// ---- 1. GPT 그림 시트 ----

export type SheetResult = { url?: string; error?: string };

/** 결 기준 그림: 하네스의 한 시점 클레이 그림(webp)을 PNG 로 바꿔 쓴다. 하네스가 없으면 이 레포 썸네일 */
async function styleRefs(c: Ctx, prompt: string, dir: string, k: number): Promise<string[]> {
  const out: string[] = [];
  for (const name of pickStyleRefs(prompt)) {
    const src = join(c.harness || "/nonexistent", `public/clay/ref/clay/personal/${name}.webp`);
    const to = join(dir, `ref-${k}-${name}.png`);
    if (existsSync(src) && (await run("sips", ["-s", "format", "png", src, "--out", to], { timeoutMs: 30_000 })).code === 0 && existsSync(to)) out.push(to);
    else if (existsSync(join(c.root, `public/thumbs/${name}.png`))) out.push(join(c.root, `public/thumbs/${name}.png`));
  }
  return out;
}

/** 캐릭터 시트에 붙이는 시리즈 참고와 배치 그림(scripts/make-char-layout.ts 가 만든다) */
const CHAR_REFS = ["menchi", "hochi"];
export const CHAR_LAYOUT = "server/char-layout.png";

/** 시트 한 장: codex 가 작업 폴더에 sheet.png 를 그린다. 결 기준으로 기존 클레이 아이콘 한 장을 붙인다 */
async function drawOne(c: Ctx, req: SheetRequest, dir: string, k: number): Promise<string> {
  const prompt = req.prompt;
  const work = join(dir, `work-${k}`);
  mkdirSync(work, { recursive: true });
  try {
    // 캐릭터: (확정 그림) + 시리즈 캐릭터 둘 + 배치 그림. 아이콘: 결 기준 그림 둘
    const refs = req.kind === "char" ? [...(req.base ? [sheetFile(c, req.base)] : []), ...CHAR_REFS.map((n) => join(c.root, `public/thumbs/${n}.png`)).filter((f) => existsSync(f)), join(c.root, CHAR_LAYOUT)] : await styleRefs(c, prompt, dir, k);
    const text = req.kind === "char" ? charSheetPrompt(prompt, !!req.base) : sheetPrompt(prompt);
    const r = await run("codex", ["exec", "--skip-git-repo-check", "-s", "workspace-write", "-C", work, ...refs.flatMap((f) => ["-i", f])], { input: text, cwd: work, timeoutMs: 600_000 });
    const pngs = readdirSync(work).filter((f) => f.toLowerCase().endsWith(".png"));
    const pick = pngs.includes("sheet.png") ? "sheet.png" : pngs.sort((a, b) => statSync(join(work, b)).size - statSync(join(work, a)).size)[0];
    if (!pick) throw new Error(`그림을 못 받았어요(코드 ${r.code}): ${(r.stderr || r.stdout).trim().slice(-300)}`);
    const buf = readFileSync(join(work, pick));
    decodePng(buf); // 읽을 수 있는 PNG 인지
    const to = join(dir, `s${k}.png`);
    writeFileSync(to, buf);
    return to;
  } finally {
    rmSync(work, { recursive: true, force: true });
    for (const f of readdirSync(dir)) if (f.startsWith(`ref-${k}-`)) rmSync(join(dir, f), { force: true });
  }
}

/** 시트 count 장. 하나가 실패해도 나머지는 살린다(실패분만 다시 그리면 됨) */
export async function drawSheets(c: Ctx, req: SheetRequest, setStage: Step): Promise<{ batch: string; sheets: SheetResult[] }> {
  const batch = `sh${Date.now().toString(36)}`;
  const dir = join(sheetsDir(c), batch);
  mkdirSync(dir, { recursive: true });
  const { count } = req;
  setStage(`GPT 가 시트 ${count}장을 그리는 중`);
  const sheets = await Promise.all(Array.from({ length: count }, (_, k) => drawOne(c, req, dir, k).then((): SheetResult => ({ url: `${sheetsUrl(batch)}/s${k}.png` }), (e: unknown): SheetResult => ({ error: e instanceof Error ? e.message : String(e) }))));
  if (!sheets.some((s) => s.url)) throw new Error(`시트를 하나도 못 그렸어요: ${sheets.map((s) => s.error).join(" / ")}`);
  return { batch, sheets };
}

/** 내가 올린 그림. PNG 는 그대로, JPEG 는 macOS sips 로 PNG 로 바꿔 저장한다 */
export async function saveUpload(c: Ctx, buf: Buffer): Promise<string> {
  const batch = `up${Date.now().toString(36)}`;
  const dir = join(sheetsDir(c), batch);
  mkdirSync(dir, { recursive: true });
  const to = join(dir, "s0.png");
  if (isPng(buf)) {
    decodePng(buf);
    writeFileSync(to, buf);
  } else if (buf[0] === 0xff && buf[1] === 0xd8) {
    const src = join(dir, "in.jpg");
    writeFileSync(src, buf);
    const r = await run("sips", ["-s", "format", "png", src, "--out", to], { timeoutMs: 30_000 });
    rmSync(src, { force: true });
    if (r.code !== 0 || !existsSync(to)) throw new Error("JPEG 를 PNG 로 바꾸지 못했어요");
    decodePng(readFileSync(to));
  } else throw new Error("PNG 나 JPEG 그림만 올릴 수 있어요");
  return `${sheetsUrl(batch)}/s0.png`;
}

// ---- 2. 모델링 회차 ----

/** scores, mean 은 실루엣 겹침. color 는 색 영역 겹침, prop 은 비율(높이별 폭, 둘 다 12-11 뒤 회차부터), total 은 있는 점수의 평균 */
export type RunRound = { n: number; model: string; board: string; views: Record<string, string>; scores: number[]; mean: number; color?: ColorScore; prop?: PropScore; hole?: HoleScore; detail?: DetailScore; detailNotes?: string[]; total?: number; glb: string; notes: string[] };
export type Run = { id: string; kind?: Kind; prompt: string; agent: AgentId; method: Method; sheet: string; createdAt: number; defId?: string; colorNote?: string; rounds: RunRound[]; stopped?: string };

const RUN_ID = /^run-[a-z0-9]+$/;
export const isRunId = (s: unknown): s is string => typeof s === "string" && RUN_ID.test(s);
/** 새 run 번호를 정하고 그 폴더를 만든다. 번호는 시각(ms)이라 브리지 둘이 같은 ms 에 시작하면 한 폴더에 섞여 쓴다(12-11 실제로 겹침). 폴더가 이미 있으면 다음 번호로 */
export function claimRunId(dir: string, now = Date.now()): string {
  mkdirSync(dir, { recursive: true });
  for (let t = now; ; t++) {
    const id = `run-${t.toString(36)}`;
    try {
      mkdirSync(join(dir, id));
      return id;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
}
const SHEETS_PREFIX = "/models/generated/sheets/";
const DEF_ID = /^[a-z][a-z0-9-]{1,40}$/;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * run.json 내용 검사. 이 파일은 한때 샌드박스 안 코드가 고칠 수 있었고, 지금도 디스크에서 읽은 값이라 믿지 않는다(보고서 H2).
 * 요청한 id 와 같아야 하고, 경로로 쓰이는 값(id, sheet, 회차 파일 주소)은 모양과 폴더 안 여부를 매번 확인한다.
 */
export function parseRun(c: Ctx, id: string, raw: unknown): Run {
  const bad = (why: string): never => {
    throw new Error(`작업 기록이 망가졌어요(${why})`);
  };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return bad("모양");
  const r = raw as Record<string, unknown>;
  if (!isRunId(id) || r.id !== id) return bad("id");
  if (typeof r.sheet !== "string" || !SHEET_URL.test(r.sheet)) return bad("sheet");
  try {
    resolveInside(sheetsDir(c), r.sheet.slice(SHEETS_PREFIX.length));
  } catch {
    return bad("sheet 위치");
  }
  if (typeof r.prompt !== "string") return bad("prompt");
  if (!AGENTS.includes(r.agent as AgentId)) return bad("agent");
  if (r.method !== "dsl" && r.method !== "bpy") return bad("method");
  if (r.kind !== undefined && r.kind !== "icon" && r.kind !== "char") return bad("kind");
  if (r.defId !== undefined && !(typeof r.defId === "string" && DEF_ID.test(r.defId))) return bad("defId");
  if (r.colorNote !== undefined && typeof r.colorNote !== "string") return bad("colorNote");
  if (r.stopped !== undefined && typeof r.stopped !== "string") return bad("stopped");
  if (!isNum(r.createdAt)) return bad("createdAt");
  if (!Array.isArray(r.rounds)) return bad("rounds");
  const own = new RegExp(`^${runsUrl(id)}/r\\d+(-[a-z0-9]+)?\\.(png|glb)$`);
  r.rounds.forEach((x: unknown, i) => {
    const q = x as Record<string, unknown> | null;
    if (typeof q !== "object" || q === null || q.n !== i) return bad(`회차 ${i}`);
    const urls = [q.board, q.glb, ...(typeof q.views === "object" && q.views !== null ? Object.values(q.views) : [null])];
    if (!urls.every((u) => typeof u === "string" && own.test(u))) return bad(`회차 ${i} 주소`);
    if (!isNum(q.mean) || !Array.isArray(q.scores) || !q.scores.every(isNum) || !Array.isArray(q.notes) || !q.notes.every((t) => typeof t === "string")) return bad(`회차 ${i} 점수`);
    if (q.total !== undefined && !isNum(q.total)) return bad(`회차 ${i} total`);
  });
  return r as unknown as Run;
}

export const readRun = (c: Ctx, id: string): Run => {
  if (!isRunId(id)) throw new Error("run 번호가 올바르지 않아요");
  const f = join(runsDir(c), id, "run.json");
  if (!existsSync(f)) throw new Error("없는 작업이에요");
  return parseRun(c, id, JSON.parse(readFileSync(f, "utf8")));
};
const saveRun = (c: Ctx, r: Run) => {
  if (!isRunId(r.id)) throw new Error("run 번호가 올바르지 않아요");
  writeFileSync(join(runsDir(c), r.id, "run.json"), JSON.stringify(r, null, 2));
};

/** 회차 결과(그림, glb)를 화면이 보는 폴더로 복사한다. 이 폴더는 브리지만 쓴다(샌드박스는 못 씀) */
export function publishRound(c: Ctx, id: string, dir: string, n: number): void {
  const pub = publishDir(c, id);
  mkdirSync(pub, { recursive: true });
  const re = new RegExp(`^r${n}(-[a-z0-9]+)?\\.(png|glb)$`);
  for (const f of readdirSync(dir)) if (re.test(f)) copyFileSync(join(dir, f), join(pub, f));
}

const MAX_OUT_BYTES = 64 * 1024 * 1024;
/**
 * 샌드박스가 만든 결과를 작업 폴더 밖으로 옮긴다. 샌드박스 안 코드가 쓴 것은 믿지 않는다:
 * 정해진 이름만, 심볼릭 링크 아님, 크기 한도, 매직 바이트(PNG, glTF)가 맞을 때만 복사한다.
 */
export function collectRoundFiles(work: string, dir: string, n: number, views: string[]): void {
  const want = [...views.map((v) => ({ name: `r${n}-${v}.png`, magic: (b: Buffer) => isPng(b) })), { name: `r${n}.glb`, magic: (b: Buffer) => b.subarray(0, 4).toString("latin1") === "glTF" }];
  for (const w of want) {
    const from = join(work, w.name);
    const st = existsSync(from) ? lstatSync(from) : null;
    if (!st || !st.isFile() || st.isSymbolicLink()) throw new Error(`${w.name} 이 없거나 일반 파일이 아니에요`);
    if (st.size > MAX_OUT_BYTES) throw new Error(`${w.name} 이 너무 커요`);
    const buf = readFileSync(from);
    if (!w.magic(buf)) throw new Error(`${w.name} 의 파일 형식이 맞지 않아요`);
    writeFileSync(join(dir, w.name), buf);
  }
}

/** 홈 폴더 안에서 읽기를 따로 막는 비밀 위치(홈 전체를 이미 막지만, 허용 폴더가 이 안에 들어와도 끝까지 막으려고 한 번 더) */
const SECRET_HOME = [".ssh", ".aws", ".gnupg", ".config", ".codex", ".claude", ".claude.json", ".npmrc", ".yarnrc", ".netrc", ".docker", ".kube", ".gitconfig", ".git-credentials", ".zsh_history", ".bash_history", ".zshrc", ".zprofile", ".bashrc", ".env", "Library/Keychains", "Library/Cookies", "Library/Mail", "Library/Messages", "Library/Safari", "Library/LaunchAgents"];

/**
 * macOS sandbox-exec 프로필. 쓰기는 작업 폴더(workDir)와 임시 폴더뿐, 네트워크 막음.
 * 읽기: 홈 폴더 안은 통째로 막고(보고서 H1: 예전엔 ~/.ssh 등 넷만 막아 ~/.codex/auth.json, ~/.npmrc 가 읽혔음), readDirs(레포 scripts, 하네스, 이 작업의 스크립트 폴더)와
 * Blender 사용자 설정 폴더만 다시 연다. 홈 밖(/System, /Library, /opt, /Applications 등)은 Blender 와 파이썬이 쓰므로 그대로 연다.
 * SBPL 은 뒤에 쓴 규칙이 이긴다. file-read-data 만 막아 stat 같은 메타 읽기는 열어 둠(경로 확인이 깨지지 않게).
 * 한계: (allow default) 바탕이라 프로세스 실행과 mach 서비스가 열려 있다. open, osascript, launchctl 실행만 막았고,
 * 완전한 해법은 (deny default) 바탕 허용 목록이다(Blender 실측이 필요해 아직 안 함, 설계는 docs/security-notes.md).
 */
export function sandboxProfile(workDir: string, home: string, readDirs: string[] = []): string {
  if (!isAbsolute(home) || home === "/") throw new Error("홈 폴더 경로가 올바르지 않아요");
  const q = (p: string) => JSON.stringify(p);
  const allow = [workDir, ...readDirs.filter(Boolean), `${home}/Library/Application Support/Blender`].map((d) => `(subpath ${q(d)})`).join(" ");
  const secrets = SECRET_HOME.map((n) => `(subpath ${q(`${home}/${n}`)})`).join(" ");
  const noExec = ["/usr/bin/open", "/usr/bin/osascript", "/usr/bin/osacompile", "/bin/launchctl", "/usr/bin/sandbox-exec"].map((p) => `(literal ${q(p)})`).join(" ");
  return `(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (subpath ${q(workDir)}) (subpath "/private/var/folders") (subpath "/private/tmp") (subpath "/dev"))(deny file-read-data (subpath ${q(home)}))(allow file-read-data ${allow})(deny file-read* ${secrets})(deny process-exec ${noExec})`;
}

const harnessArgs = (c: Ctx): string[] => {
  if (!c.harness) throw new Error("HARNESS 환경변수가 필요해요. 하네스 레포 위치를 지정해 주세요 (예: HARNESS=/path/to/ai-design-harness pnpm bridge)");
  return ["--harness", c.harness];
};

const tail = (s: string) => s.trim().slice(-500);

/** 도형 정의 한 회차: 에이전트가 정의를 쓰고 Blender 가 세 시점을 찍는다 */
async function dslRound(c: Ctx, r: Run, dir: string, n: number, note: string, model: string, taken: string[], setStage: Step, noteOut: string[]): Promise<void> {
  const prev = n > 0 ? r.rounds[n - 1] : null;
  const palette = sheetColors(c, r);
  const judge = (raw: string): { def?: Record<string, unknown>; problems: string[] } => {
    try {
      const def = extractJson(raw) as Record<string, unknown>;
      // 시트 색은 서버가 넣는다(에이전트는 sheet1, sheet2 역할 이름만 쓴다)
      if (palette.length) def.sheetColors = palette.map((q) => q.hex);
      else delete def.sheetColors;
      return { def, problems: validateIcon(def) };
    } catch (e) {
      return { problems: [`JSON 을 읽지 못했어요: ${e instanceof Error ? e.message : String(e)}`] };
    }
  };
  const images = [prev ? join(dir, `r${n - 1}-board.png`) : sheetFile(c, r.sheet)];
  const m = measures(c, r);
  const base = prev ? dslFixPrompt(r.prompt, readFileSync(join(dir, `r${n - 1}.json`), "utf8"), n + 1, 3, scoreIn(prev), note, m, palette) : iconPrompt(r.prompt, taken, { style: "clay" }) + dslSheetNote + sheetColorsNote(palette) + `\n${m}` + (note ? `\n## 사용자 메모\n${note}\n` : "");
  setStage(`${r.agent} 가 시트를 보고 정의를 ${prev ? "고치는" : "쓰는"} 중 (${n + 1}회차)`);
  let raw = await askAgent(r.agent, base, 300_000, images, model);
  let v = judge(raw);
  if (v.problems.length) {
    noteOut.push(`정의가 점검에 걸려 다시 씀: ${v.problems.join(" / ")}`);
    raw = await askAgent(r.agent, `${base}\n\n## 다시 쓰기\n앞서 쓴 정의가 아래 이유로 걸렸습니다. 고친 정의 전체를 JSON 하나로 답하세요.\n이유: ${v.problems.join(" / ")}\n앞서 쓴 정의: ${raw.trim().slice(0, 6000)}\n`, 300_000, images, model);
    v = judge(raw);
  }
  if (!v.def || v.problems.length) throw new Error(`아이콘 정의가 규칙에 맞지 않아요: ${v.problems.join(" / ")}`);
  const def = v.def;
  const colorNote = typeof def.colorNote === "string" ? def.colorNote.trim() : "";
  delete def.colorNote;
  if (!r.defId) {
    let id = String(def.id);
    for (let k = 2; taken.includes(id); k++) id = `${def.id}-${k}`;
    r.defId = id;
    r.colorNote = colorNote;
  }
  def.id = r.defId;
  const defPath = join(dir, `r${n}.json`);
  writeFileSync(defPath, JSON.stringify(def, null, 2));
  setStage(`Blender 가 세 시점을 찍는 중 (${n + 1}회차)`);
  const out = await run(c.blender, ["-b", "--python", join(c.root, "scripts/blender_export.py"), "--", ...harnessArgs(c), "--icon", defPath, "--out", dir, "--name", `r${n}`, "--views", ...VIEWS, "--viewpx", "512", "--flat", "1", "--glb", join(dir, `r${n}.glb`)], { timeoutMs: 240_000 });
  if (out.code !== 0 || !existsSync(join(dir, `r${n}-side.png`))) throw new Error(`Blender 실패: ${tail(out.stderr || out.stdout)}`);
}

/** bpy 직접 한 회차: 에이전트가 파이썬을 쓰고, 샌드박스 안의 headless Blender 가 돌려 세 시점과 glb 를 낸다. 오류는 에이전트에게 돌려줘 두 번까지 고치게 한다 */
async function bpyRound(c: Ctx, r: Run, dir: string, n: number, note: string, model: string, setStage: Step, noteOut: string[]): Promise<void> {
  const prev = n > 0 ? r.rounds[n - 1] : null;
  const images = [prev ? join(dir, `r${n - 1}-board.png`) : sheetFile(c, r.sheet)];
  const prevScript = prev ? readFileSync(join(dir, `r${n - 1}.py`), "utf8") : "";
  const kind = r.kind ?? "icon";
  const m = measures(c, r);
  const base = prev ? bpyFixPrompt(r.prompt, prevScript, n + 1, 3, scoreIn(prev), note, kind, m) : bpyPrompt(r.prompt, kind, m) + (note ? `\n## 사용자 메모\n${note}\n` : "");
  let err = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    setStage(`${r.agent} 가 시트를 보고 bpy 스크립트를 ${prev || attempt ? "고치는" : "쓰는"} 중 (${n + 1}회차${attempt ? `, 오류 수정 ${attempt}` : ""})`);
    const raw = await askAgent(r.agent, err ? `${base}\n\n## 직전 시도 실패 (이유를 고쳐 스크립트 전체를 다시 답하세요)\n${err}\n` : base, 300_000, images, model);
    const script = extractPython(raw);
    const bad = checkBpyScript(script);
    if (bad.length) {
      err = bad.join(" / ");
      noteOut.push(`스크립트 검사에 걸림: ${err}`);
      continue;
    }
    const py = join(dir, `r${n}.py`);
    writeFileSync(py, script);
    setStage(`Blender 가 스크립트를 돌리는 중 (${n + 1}회차)`);
    // 샌드박스가 쓰는 곳은 work 폴더 하나. 시도마다 비운 새 폴더로 시작하고, 끝나면 검사한 결과만 밖으로 옮긴다
    const work = workDirOf(dir);
    rmSync(work, { recursive: true, force: true });
    mkdirSync(work, { recursive: true });
    const profile = sandboxProfile(work, process.env.HOME ?? "/nonexistent", [join(c.root, "scripts"), c.harness, dir, dirname(c.blender)]);
    const out = await run("sandbox-exec", ["-p", profile, c.blender, "-b", "--python", join(c.root, "scripts/bpy_round.py"), "--", "--harness", c.harness, "--script", py, "--out", work, "--name", `r${n}`, "--views", viewsOf(kind).map((v) => `${v.id}:${v.yaw}`).join(",")], { cwd: work, timeoutMs: 240_000 });
    if (out.stdout.includes("BPYDONE")) {
      try {
        collectRoundFiles(work, dir, n, viewsOf(kind).map((v) => v.id));
        rmSync(work, { recursive: true, force: true });
        return;
      } catch (e) {
        noteOut.push(`결과 파일 검사에 걸림: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    err = tail(`${out.stdout.split("\n").filter((l) => /Error|Traceback|File "model.py"|BPYFAIL|line \d+/.test(l)).join("\n")}\n${out.stderr}`);
    noteOut.push(`스크립트 실행 실패: ${err.slice(-200)}`);
  }
  throw new Error(`bpy 스크립트가 세 번 다 실패했어요: ${err.slice(-300)}`);
}

const scoreIn = (r: RunRound) => ({ views: r.scores, mean: r.mean, color: r.color, prop: r.prop, hole: r.hole, detail: r.detail, detailNotes: r.detailNotes });

/** 시트 주요색(도형 정의 방식에 넘김) */
function sheetColors(c: Ctx, r: Run) {
  const kind = r.kind ?? "icon";
  return sheetPalette(splitPanels(decodePng(readFileSync(sheetFile(c, r.sheet))), viewsOf(kind).length, maskOptOf(kind)), maskOptOf(kind));
}

/** 시트 칸마다 픽셀 실측을 글로(프롬프트에 붙임) */
function measures(c: Ctx, r: Run): string {
  const kind = r.kind ?? "icon";
  const panels = splitPanels(decodePng(readFileSync(sheetFile(c, r.sheet))), viewsOf(kind).length, maskOptOf(kind));
  return measureText(kind, panels.map((p) => measureMask(maskOf(p, maskOptOf(kind)), PROP_ROWS)))
    + detailMeasureText(kind, panels.map((p) => rawMaskOf(p, maskOptOf(kind))));
}

/** 시점 PNG 를 시트와 견줘 점수(실루엣, 색 영역, 비율)와 비교판을 남긴다. 캐릭터는 위 시트 다섯 방향, 아래 같은 각도의 3D */
export function scoreRound(c: Ctx, r: Run, dir: string, n: number): { score: Score; round: RunRound } {
  const kind = r.kind ?? "icon";
  const ids = viewsOf(kind).map((v) => v.id);
  const panels = splitPanels(decodePng(readFileSync(sheetFile(c, r.sheet))), ids.length, maskOptOf(kind));
  const views = ids.map((v) => decodePng(readFileSync(join(dir, `r${n}-${v}.png`))));
  const score = scoreViews(panels, views, maskOptOf(kind));
  const cell = kind === "char" ? 192 : 256;
  const details = panels.map((p, i) => colorView(p, views[i], maskOptOf(kind)));
  const color = colorScore(details);
  // 비율: 모델은 불투명한 곳만(바닥 그림자가 맨 아래 줄 폭을 넓히지 않게)
  const masks = panels.map((p, i) => [maskOf(p, maskOptOf(kind)), solidMask(views[i])] as const);
  const prop = proportionScore(kind, masks.map(([a, b]) => proportionOf(a, b)));
  // 구멍: 시트와 모델에서 물체에 갇힌 바탕을 뽑아 견줌(정면 기준, 시트에 구멍이 없으면 건너뜀)
  const hole = holeScore(panels.map((p, i) => holeView(p, views[i], maskOptOf(kind))), HOLE_JUDGED);
  // 모양 세부: 손잡이를 뺀 몸통 벽, 모서리 둥글기, 손잡이 굵기(정면, 옆. 아이콘만)
  const dr = detailRound(kind, panels.map((p, i) => [rawMaskOf(p, maskOptOf(kind)), solidMask(views[i])] as const));
  writeFileSync(join(dir, `r${n}-board.png`), encodePng(composeBoard(panels, views, cell, { across: kind === "char", sheetOpt: maskOptOf(kind), extra: [details.map((d) => colorCell(d, cell)), masks.map(([a, b], i) => proportionCell(a, b, cell, prop.detail[i])), panels.map((p, i) => holeCell(p, views[i], cell, maskOptOf(kind)))] })));
  const base = runsUrl(r.id);
  return { score, round: { n, model: "", board: `${base}/r${n}-board.png`, views: Object.fromEntries(ids.map((v) => [v, `${base}/r${n}-${v}.png`])), scores: score.views, mean: score.mean, color, prop, hole, detail: dr?.score, detailNotes: dr?.notes, total: totalScore(score.mean, color.mean, prop.score, hole.score, dr?.score.score), glb: `${base}/r${n}.glb`, notes: [] } };
}

/** 모델링 회차를 돌린다. 새 작업이면 run 을 만들고, runId 가 있으면 이어서 note 를 붙여 더 돈다. 점수 기준을 넘으면 멈춘다 */
export async function modelRun(c: Ctx, req: ModelRequest, runId: string | undefined, taken: string[], setStage: Step, onRun: (id: string) => void): Promise<Run> {
  harnessArgs(c);
  let r: Run;
  if (runId) r = readRun(c, runId);
  else {
    r = { id: claimRunId(runsDir(c)), kind: req.kind, prompt: req.prompt, agent: req.agent, method: req.method, sheet: req.sheet, createdAt: Date.now(), rounds: [] };
  }
  onRun(r.id);
  saveRun(c, r);
  const dir = join(runsDir(c), r.id);
  for (let k = 0; k < req.rounds; k++) {
    const n = r.rounds.length;
    const notes: string[] = [];
    try {
      if (r.method === "dsl") await dslRound(c, r, dir, n, k === 0 ? req.note : "", req.model, taken, setStage, notes);
      else await bpyRound(c, r, dir, n, k === 0 ? req.note : "", req.model, setStage, notes);
    } catch (e) {
      if (n === 0) throw e;
      r.stopped = e instanceof Error ? e.message : String(e);
      break;
    }
    setStage(`시트와 견주는 중 (${n + 1}회차)`);
    const { round } = scoreRound(c, r, dir, n);
    round.notes = notes;
    round.model = req.model;
    publishRound(c, r.id, dir, n);
    r.rounds.push(round);
    r.stopped = undefined;
    saveRun(c, r);
    const kind = r.kind ?? "icon";
    if (shouldStop(stopScore(kind, { views: round.scores, mean: round.mean }), round.color ? stopScore(kind, round.color) : null, round.prop?.score, k + 1, req.rounds, req.target, req.colorTarget, round.hole?.score, round.detail?.score)) break;
  }
  saveRun(c, r);
  return r;
}

export const bestOf = (r: Run) => bestRound(r.rounds.map((x) => x.total ?? x.mean));

// ---- 3. 완성 ----

type Asset = { id: string; name: string; files: Record<string, string>; thumb: string };

/** 고른 회차를 자산으로. 도형 정의는 기존 빌드(결 셋과 썸네일)로, bpy 는 그 회차 glb 를 세 결에 같이 쓴다 */
export async function finishRun(c: Ctx, runId: string, roundN: number, taken: string[], setStage: Step, buildDef: (def: Record<string, unknown>, colorNote: string) => Promise<{ asset: Asset }>, writeIndex: (a: Asset) => void): Promise<{ phase: "done"; asset: Asset; colorNote?: string; run: string; round: number }> {
  const r = readRun(c, runId);
  const round = r.rounds.find((x) => x.n === roundN);
  if (!round) throw new Error("없는 회차예요");
  const dir = join(runsDir(c), r.id);
  if (r.method === "dsl") {
    const def = JSON.parse(readFileSync(join(dir, `r${roundN}.json`), "utf8")) as Record<string, unknown>;
    const { asset } = await buildDef(def, r.colorNote ?? "");
    return { phase: "done", asset, colorNote: r.colorNote, run: r.id, round: roundN };
  }
  setStage("목록에 넣는 중");
  let id = `sheet-${r.id.slice(-6)}`;
  for (let k = 2; taken.includes(id); k++) id = `sheet-${r.id.slice(-6)}-${k}`;
  mkdirSync(c.genDir, { recursive: true });
  const glb = join(dir, `r${roundN}.glb`);
  for (const s of ["", "-gloss", "-glass"]) copyFileSync(glb, join(c.genDir, `${id}${s}.glb`));
  copyFileSync(join(dir, `r${roundN}-${r.kind === "char" ? "front" : "three"}.png`), join(c.genDir, `${id}.png`));
  const name = r.prompt.length > 16 ? `${r.prompt.slice(0, 16)}...` : r.prompt;
  const asset: Asset = { id, name, files: { clay: `/models/generated/${id}.glb`, gloss: `/models/generated/${id}-gloss.glb`, glass: `/models/generated/${id}-glass.glb` }, thumb: `/models/generated/${id}.png` };
  writeIndex(asset);
  return { phase: "done", asset, run: r.id, round: roundN };
}

