import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { BATCH_ID, listBatches, newBatchId, pickCandidate, readBatch, removeCandidate, saveBatch, type Batch } from "./candidates.ts";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "cand-"));
  dirs.push(d);
  return d;
};
const batch = (id: string, createdAt: number): Batch => ({
  id, prompt: "종", agent: "claude", style: "clay", review: true, createdAt, picked: null,
  candidates: [0, 1].map((i) => ({ name: `안${i}`, sheet: `/s${i}.png`, glb: `/g${i}.glb`, def: { id: `x${i}` }, colorNote: "", notes: [] })),
});

describe("후보 묶음", () => {
  test("새 id 는 규칙에 맞음", () => expect(BATCH_ID.test(newBatchId())).toBe(true));
  test("저장하고 읽음", () => {
    const d = tmp();
    saveBatch(d, batch("babc123", 1));
    expect(readBatch(d, "babc123").candidates).toHaveLength(2);
  });
  test("이상한 id 는 거부", () => {
    const d = tmp();
    expect(() => readBatch(d, "../x")).toThrow();
    expect(() => readBatch(d, "bnone1")).toThrow();
  });
  test("목록은 최근 순이고 정의 본문이 없음", () => {
    const d = tmp();
    saveBatch(d, batch("baaa111", 1));
    saveBatch(d, batch("bbbb222", 5));
    const l = listBatches(d) as { id: string; candidates: object[] }[];
    expect(l.map((b) => b.id)).toEqual(["bbbb222", "baaa111"]);
    expect("def" in l[0].candidates[0]).toBe(false);
  });
  test("후보 번호 검사", () => {
    const b = batch("bccc333", 1);
    expect(pickCandidate(b, 1).name).toBe("안1");
    expect(() => pickCandidate(b, 2)).toThrow();
    expect(() => pickCandidate(b, "0")).toThrow();
  });
});

describe("후보 지우기", () => {
  test("후보 하나와 파일을 지우고 마지막이면 폴더도 지움", () => {
    const d = tmp();
    const b = batch("bddd444", 1);
    b.candidates = [0, 1].map((i) => ({ ...b.candidates[i], sheet: `/models/generated/candidates/bddd444/c${i}-sheet.png`, glb: `/models/generated/candidates/bddd444/c${i}.glb` }));
    saveBatch(d, b);
    for (const f of ["c0-sheet.png", "c0.glb", "c1-sheet.png", "c1.glb"]) writeFileSync(join(d, "candidates/bddd444", f), "x");
    expect(removeCandidate(d, "bddd444", 0).sort()).toEqual(["c0-sheet.png", "c0.glb"]);
    expect(readBatch(d, "bddd444").candidates).toHaveLength(1);
    expect(() => removeCandidate(d, "bddd444", 3)).toThrow();
    removeCandidate(d, "bddd444", 0);
    expect(existsSync(join(d, "candidates/bddd444"))).toBe(false);
  });
});
