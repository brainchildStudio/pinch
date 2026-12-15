// 로컬 브리지(server/)를 부르는 쪽. 브리지가 꺼져 있으면 있는 그대로 알린다. 가짜 응답은 만들지 않는다.
import { t } from "../i18n/index.ts";
import type { HqRequest } from "./render-config.ts";
import type { StepId } from "./aiplan.ts";
import type { SceneState } from "./scene.ts";
import type { Crop, StickerRequest } from "./sticker.ts";

export const BRIDGE = `http://127.0.0.1:${import.meta.env?.VITE_BRIDGE_PORT ?? 8787}`;

// 브리지는 시작 때 만든 토큰을 요구한다. 토큰은 dev 서버가 이 앱 페이지(같은 Origin)에만 건넨다(/__pinch/token, vite.config.ts).
// 브리지를 다시 켜면 토큰이 바뀌므로 403 이면 새로 받아 한 번 더 부른다.
let token = "";
async function getToken(fresh: boolean): Promise<string> {
  if (token && !fresh) return token;
  const res = await fetch("/__pinch/token", { cache: "no-store" });
  if (res.ok) token = ((await res.json()) as { token?: string }).token ?? "";
  return token;
}
/** 브리지로 보내는 fetch. 모든 호출이 이것을 거친다(토큰 헤더를 붙임). body 는 다시 보낼 수 있는 값(문자열, Blob)만 */
export async function bfetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = async (fresh: boolean) => {
    const headers = new Headers(init.headers);
    const tk = await getToken(fresh).catch(() => "");
    if (tk) headers.set("x-pinch-token", tk);
    return fetch(`${BRIDGE}${path}`, { ...init, headers });
  };
  const res = await send(false);
  return res.status === 403 ? send(true) : res;
}
export type AgentId = "claude" | "codex";
export type Health = { ok: true; agents: Record<AgentId, boolean>; blender: boolean; harness: boolean; sandbox?: boolean; sticker?: boolean };
export type Job = { id: string; kind: "scene" | "icon" | "hq" | "sheet" | "model" | "sticker"; status: "running" | "done" | "error"; stage: string; step?: StepId; result?: unknown; error?: string };

export async function health(): Promise<Health | null> {
  try {
    const res = await bfetch('/api/health', { signal: AbortSignal.timeout(1500) });
    return res.ok ? ((await res.json()) as Health) : null;
  } catch {
    return null;
  }
}

async function post(path: string, body: unknown): Promise<string> {
  const res = await bfetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json()) as { id?: string; error?: string };
  if (!res.ok || !json.id) throw new Error(json.error ?? t('b3.bridgeResp', { n: res.status }));
  return json.id;
}

/** 작업이 끝날 때까지 1초마다 본다. 진행 단계는 onStage 로 알린다. */
export async function waitJob(id: string, onStage: (s: string, step?: StepId) => void): Promise<Job> {
  for (;;) {
    const res = await bfetch(`/api/jobs/${id}`);
    const job = (await res.json()) as Job;
    if (job.status !== "running") return job;
    onStage(job.stage, job.step);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

export const startScene = (agent: AgentId, state: SceneState, assets: { id: string; name: string }[], prompt: string) =>
  post("/api/scene", { agent, state, assets, prompt });

export type IconStyle = "clay" | "puffy";
/** 자기 검토 한 회차. sheet 는 에이전트 전용 카메라로 찍은 정면, 3/4, 옆 한 장 */
export type IconRound = { n: number; sheet: string; issues: string[]; ok: boolean };
export const startIcon = (agent: AgentId, prompt: string, existingIds: string[], opts: { style?: IconStyle; review?: boolean; candidates?: number } = {}) => post("/api/icon", { agent, prompt, existingIds, ...opts });

export type CandidateInfo = { name: string; sheet: string; glb: string; colorNote: string; notes: string[] };
export type CandidateBatch = { id: string; prompt: string; agent: AgentId; style: IconStyle; review: boolean; createdAt: number; picked: number | null; candidates: CandidateInfo[] };
/** 고른 후보 하나만 검토와 만들기를 거친다 */
export const startPick = (batchId: string, index: number, existingIds: string[], review: boolean) => post("/api/icon/pick", { batchId, index, existingIds, review });
/** 보관한 후보 묶음. 브리지가 꺼져 있으면 빈 목록 */
export async function listCandidates(): Promise<CandidateBatch[]> {
  try {
    const res = await bfetch('/api/candidates');
    return res.ok ? ((await res.json()) as CandidateBatch[]) : [];
  } catch {
    return [];
  }
}

/** AI 로 만든 아이콘 하나를 지운다(파일과 목록 항목). 생성물만 지워진다. */
export async function deleteGenerated(id: string): Promise<void> {
  const res = await bfetch(`/api/generated/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? t('b3.bridgeResp', { n: res.status }));
}

export type HqResult = { png: string; device: string; samples: number; renderSec: number; totalSec: number };

/** 고퀄 렌더를 시작한다. 장면 값은 헤더, 본문은 glb. 이미 돌고 있으면 error "busy" */
export async function startHq(req: HqRequest, glb: ArrayBuffer): Promise<string> {
  const res = await bfetch('/api/hq', { method: "POST", headers: { "content-type": "application/octet-stream", "x-pinch-hq": encodeURIComponent(JSON.stringify(req)) }, body: glb });
  const json = (await res.json()) as { id?: string; error?: string };
  if (!res.ok || !json.id) throw new Error(json.error ?? `bridge ${res.status}`);
  return json.id;
}

/** 끝난 결과 PNG 를 받는다 */
export async function fetchHqPng(path: string): Promise<Blob> {
  const res = await bfetch(path);
  if (!res.ok) throw new Error(`bridge ${res.status}`);
  return res.blob();
}

/** 보관한 후보 하나를 지운다 */
export async function deleteCandidate(batchId: string, index: number): Promise<void> {
  const res = await bfetch(`/api/candidates/${encodeURIComponent(batchId)}/${index}`, { method: "DELETE" });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? t('b3.bridgeResp', { n: res.status }));
}

/** 생성 아이콘이 만들어진 때(id별). 브리지가 꺼져 있으면 빈 값 */
export async function generatedDates(): Promise<Record<string, number>> {
  try {
    const res = await bfetch('/api/generated');
    if (!res.ok) return {};
    const list = (await res.json()) as { id: string; createdAt: number | null }[];
    return Object.fromEntries(list.filter((g) => g.createdAt).map((g) => [g.id, g.createdAt as number]));
  } catch {
    return {};
  }
}

// ---- 시트 먼저 흐름 ----
export type SheetItem = { url?: string; error?: string }
/** GPT 그림 시트를 count 장 그린다(codex, ChatGPT 요금제 한도를 씀) */
export const startSheet = (prompt: string, count: number, kind: Kind = 'icon', base = '') => post('/api/sheet', { prompt, count, kind, base })
/** 내 그림(PNG, JPEG)을 시트로 올린다. 저장된 주소를 돌려준다 */
export async function uploadSheet(file: Blob): Promise<string> {
  const res = await bfetch('/api/sheet/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file })
  const json = (await res.json()) as { url?: string; error?: string }
  if (!res.ok || !json.url) throw new Error(json.error ?? t('b3.bridgeResp', { n: res.status }))
  return json.url
}

export type Method = 'dsl' | 'bpy'
export type Kind = 'icon' | 'char'
/** scores, mean 은 실루엣 겹침, color 는 색 영역 겹침(옛 기록에는 없음), total 은 둘의 평균 */
export type RunRound = { n: number; model?: string; board: string; views: Record<string, string>; scores: number[]; mean: number; color?: { views: number[]; mean: number }; prop?: { views: number[]; score: number }; hole?: { views: (number | null)[]; score: number | null }; detail?: { wall: number; corner: number; ring: number | null; score: number }; total?: number; glb: string; notes: string[] }
export type Run = { id: string; kind?: Kind; prompt: string; agent: AgentId; method: Method; sheet: string; rounds: RunRound[]; stopped?: string }
export type ModelOpts = { agent: AgentId; kind?: Kind; model?: string; prompt: string; method: Method; sheet: string; rounds: number; note?: string; existingIds: string[]; runId?: string }
/** 모델링 회차를 시작한다. runId 가 있으면 그 작업에 이어서 더 돈다 */
export async function startModel(o: ModelOpts): Promise<{ id: string; runId: string }> {
  const res = await bfetch('/api/model', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) })
  const json = (await res.json()) as { id?: string; runId?: string; error?: string }
  if (!res.ok || !json.id) throw new Error(json.error ?? t('b3.bridgeResp', { n: res.status }))
  return { id: json.id, runId: json.runId ?? '' }
}
export async function getRun(id: string): Promise<Run | null> {
  try {
    const res = await bfetch(`/api/runs/${encodeURIComponent(id)}`, { cache: 'no-store' })
    return res.ok ? ((await res.json()) as Run) : null
  } catch {
    return null
  }
}
/** 고른 회차를 자산으로 넣는다 */
export const startFinish = (runId: string, round: number, existingIds: string[]) => post('/api/model/finish', { runId, round, existingIds })

// ---- 캐릭터 팩: 스티커 뽑기와 감정 프리셋 ----
export type StickerCell = { id: string; ok: boolean; kb?: number; kbStill?: number; error?: string };
export type StickerResult = { cells: StickerCell[]; crop?: Crop };

/** 스티커 렌더를 시작한다. glb 를 비우면 같은 판으로 이미 올린 모델을 쓴다. 이미 돌고 있으면 error "busy" */
export async function startSticker(req: StickerRequest, glb?: ArrayBuffer): Promise<string> {
  const res = await bfetch('/api/sticker', { method: "POST", headers: { "content-type": "application/octet-stream", "x-pinch-sticker": encodeURIComponent(JSON.stringify(req)) }, body: glb ?? new ArrayBuffer(0) });
  const json = (await res.json()) as { id?: string; error?: string };
  if (!res.ok || !json.id) throw new Error(json.error ?? `bridge ${res.status}`);
  return json.id;
}

/** 칸 하나의 결과 webp 를 받는다 */
export async function fetchSticker(pack: string, version: number, id: string, kind: "motion" | "still"): Promise<Blob> {
  const res = await bfetch(`/api/sticker/${pack}/${version}/${id}/${kind}.webp`);
  if (!res.ok) throw new Error(`bridge ${res.status}`);
  return res.blob();
}

/** 프리셋 폴더의 파일 이름들. 브리지가 꺼져 있으면 null */
export async function listPresetFiles(): Promise<{ dir: string; files: string[] } | null> {
  try {
    const res = await bfetch('/api/presets');
    return res.ok ? ((await res.json()) as { dir: string; files: string[] }) : null;
  } catch {
    return null;
  }
}

export async function fetchPresetFile(name: string): Promise<string> {
  const res = await bfetch(`/api/presets/file?name=${encodeURIComponent(name)}`);
  if (!res.ok) throw new Error(`bridge ${res.status}`);
  return res.text();
}
