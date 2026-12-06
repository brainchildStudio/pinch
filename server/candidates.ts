// 후보 묶음 보관. public/models/generated/candidates/<묶음 id>/batch.json 에 후보 정의와 그림 주소를 둔다.
// 고르지 않은 후보도 지우지 않고 남겨 다시 열 수 있다.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const BATCH_ID = /^b[a-z0-9]{3,12}$/;
export type Candidate = { name: string; sheet: string; glb: string; def: Record<string, unknown>; colorNote: string; notes: string[] };
export type Batch = { id: string; prompt: string; agent: string; style: string; review: boolean; createdAt: number; picked: number | null; candidates: Candidate[] };

export const batchDir = (genDir: string, id: string) => join(genDir, "candidates", id);
export const newBatchId = () => `b${Date.now().toString(36)}`;

export function saveBatch(genDir: string, b: Batch): void {
  if (!BATCH_ID.test(b.id)) throw new Error("묶음 id 모양이 올바르지 않아요");
  mkdirSync(batchDir(genDir, b.id), { recursive: true });
  writeFileSync(join(batchDir(genDir, b.id), "batch.json"), JSON.stringify(b, null, 2));
}

export function readBatch(genDir: string, id: unknown): Batch {
  if (typeof id !== "string" || !BATCH_ID.test(id)) throw new Error("묶음 id 모양이 올바르지 않아요");
  const file = join(batchDir(genDir, id), "batch.json");
  if (!existsSync(file)) throw new Error("없는 후보 묶음이에요");
  return JSON.parse(readFileSync(file, "utf8")) as Batch;
}

/** 보관한 묶음 목록, 최근 것이 앞. 정의 본문은 빼고 보낸다 */
export type BatchSummary = Omit<Batch, "candidates"> & { candidates: Omit<Candidate, "def">[] };
export function listBatches(genDir: string): BatchSummary[] {
  const dir = join(genDir, "candidates");
  if (!existsSync(dir)) return [];
  const out: Batch[] = [];
  for (const id of readdirSync(dir)) {
    try {
      out.push(readBatch(genDir, id));
    } catch {
      /* 깨진 묶음은 건너뜀 */
    }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt).map((b) => ({ ...b, candidates: b.candidates.map(({ def: _d, ...c }) => c) }))
}

export function pickCandidate(b: Batch, index: unknown): Candidate {
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= b.candidates.length) throw new Error("고른 후보 번호가 올바르지 않아요");
  return b.candidates[index];
}
