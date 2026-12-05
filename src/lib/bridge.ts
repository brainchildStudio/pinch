// 로컬 브리지(server/)를 부르는 쪽. 브리지가 꺼져 있으면 있는 그대로 알린다. 가짜 응답은 만들지 않는다.
import type { Asset } from "./assets.ts";
import type { SceneState } from "./scene.ts";

export const BRIDGE = "http://127.0.0.1:8787";
export type AgentId = "claude" | "codex";
export type Health = { ok: true; agents: Record<AgentId, boolean>; blender: boolean; harness: boolean };
export type Job = { id: string; kind: "scene" | "icon"; status: "running" | "done" | "error"; stage: string; result?: unknown; error?: string };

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
  if (!res.ok || !json.id) throw new Error(json.error ?? `브리지 응답 ${res.status}`);
  return json.id;
}

/** 작업이 끝날 때까지 1초마다 본다. 진행 단계는 onStage 로 알린다. */
export async function waitJob(id: string, onStage: (s: string) => void): Promise<Job> {
  for (;;) {
    const res = await fetch(`${BRIDGE}/api/jobs/${id}`);
    const job = (await res.json()) as Job;
    if (job.status !== "running") return job;
    onStage(job.stage);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

export const startScene = (agent: AgentId, state: SceneState, assets: Asset[], prompt: string) =>
  post("/api/scene", { agent, state, assets: assets.map((a) => ({ id: a.id, name: a.name })), prompt });

export const startIcon = (agent: AgentId, prompt: string, existingIds: string[]) => post("/api/icon", { agent, prompt, existingIds });

/** AI 로 만든 아이콘 하나를 지운다(파일과 목록 항목). 생성물만 지워진다. */
export async function deleteGenerated(id: string): Promise<void> {
  const res = await fetch(`${BRIDGE}/api/generated/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `브리지 응답 ${res.status}`);
}
