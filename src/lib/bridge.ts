// 로컬 브리지(server/)를 부르는 쪽. 브리지가 꺼져 있으면 있는 그대로 알린다. 가짜 응답은 만들지 않는다.
import { t } from "../i18n/index.ts";
import type { HqRequest } from "./render-config.ts";
import type { StepId } from "./aiplan.ts";
import type { SceneState } from "./scene.ts";

export const BRIDGE = `http://127.0.0.1:${import.meta.env?.VITE_BRIDGE_PORT ?? 8787}`;
export type AgentId = "claude" | "codex";
export type Health = { ok: true; agents: Record<AgentId, boolean>; blender: boolean; harness: boolean };
export type Job = { id: string; kind: "scene" | "icon" | "hq"; status: "running" | "done" | "error"; stage: string; step?: StepId; result?: unknown; error?: string };

export async function health(): Promise<Health | null> {
  try {
    const res = await fetch(`${BRIDGE}/api/health`, { signal: AbortSignal.timeout(1500) });
    return res.ok ? ((await res.json()) as Health) : null;
  } catch {
    return null;
  }
}

async function post(path: string, body: unknown): Promise<string> {
  const res = await fetch(`${BRIDGE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json()) as { id?: string; error?: string };
  if (!res.ok || !json.id) throw new Error(json.error ?? t('b3.bridgeResp', { n: res.status }));
  return json.id;
}

/** 작업이 끝날 때까지 1초마다 본다. 진행 단계는 onStage 로 알린다. */
export async function waitJob(id: string, onStage: (s: string, step?: StepId) => void): Promise<Job> {
  for (;;) {
    const res = await fetch(`${BRIDGE}/api/jobs/${id}`);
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
    const res = await fetch(`${BRIDGE}/api/candidates`);
    return res.ok ? ((await res.json()) as CandidateBatch[]) : [];
  } catch {
    return [];
  }
}

/** AI 로 만든 아이콘 하나를 지운다(파일과 목록 항목). 생성물만 지워진다. */
export async function deleteGenerated(id: string): Promise<void> {
  const res = await fetch(`${BRIDGE}/api/generated/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? t('b3.bridgeResp', { n: res.status }));
}

export type HqResult = { png: string; device: string; samples: number; renderSec: number; totalSec: number };

/** 고퀄 렌더를 시작한다. 장면 값은 헤더, 본문은 glb. 이미 돌고 있으면 error "busy" */
export async function startHq(req: HqRequest, glb: ArrayBuffer): Promise<string> {
  const res = await fetch(`${BRIDGE}/api/hq`, { method: "POST", headers: { "content-type": "application/octet-stream", "x-pinch-hq": encodeURIComponent(JSON.stringify(req)) }, body: glb });
  const json = (await res.json()) as { id?: string; error?: string };
  if (!res.ok || !json.id) throw new Error(json.error ?? `bridge ${res.status}`);
  return json.id;
}

/** 끝난 결과 PNG 를 받는다 */
export async function fetchHqPng(path: string): Promise<Blob> {
  const res = await fetch(`${BRIDGE}${path}`);
  if (!res.ok) throw new Error(`bridge ${res.status}`);
  return res.blob();
}

/** 보관한 후보 하나를 지운다 */
export async function deleteCandidate(batchId: string, index: number): Promise<void> {
  const res = await fetch(`${BRIDGE}/api/candidates/${encodeURIComponent(batchId)}/${index}`, { method: "DELETE" });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? t('b3.bridgeResp', { n: res.status }));
}

/** 생성 아이콘이 만들어진 때(id별). 브리지가 꺼져 있으면 빈 값 */
export async function generatedDates(): Promise<Record<string, number>> {
  try {
    const res = await fetch(`${BRIDGE}/api/generated`);
    if (!res.ok) return {};
    const list = (await res.json()) as { id: string; createdAt: number | null }[];
    return Object.fromEntries(list.filter((g) => g.createdAt).map((g) => [g.id, g.createdAt as number]));
  } catch {
    return {};
  }
}
