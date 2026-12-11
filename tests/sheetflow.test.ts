import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { claimRunId, isRunId } from "../server/sheetflow.ts";

test("같은 시각에 시작한 run 둘은 번호가 갈린다", () => {
  const dir = mkdtempSync(join(tmpdir(), "pinch-runs-"));
  try {
    const a = claimRunId(dir, 1796961877975);
    const b = claimRunId(dir, 1796961877975);
    expect(a).toBe("run-mxigpexj");
    expect(b).not.toBe(a);
    expect(isRunId(b)).toBe(true);
    expect(existsSync(join(dir, a)) && existsSync(join(dir, b))).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
