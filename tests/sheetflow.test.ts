import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { claimRunId, collectRoundFiles, isRunId, parseRun, publishRound, readRun, sandboxProfile, type Ctx } from "../server/sheetflow.ts";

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

// ---- 보안 보고서 H2, H1 ----

const ID = "run-abc123";
const sheet = "/models/generated/sheets/up1/s0.png";
const good = () => ({
  id: ID,
  kind: "icon",
  prompt: "별",
  agent: "claude",
  method: "bpy",
  sheet,
  createdAt: 1,
  rounds: [{ n: 0, model: "", board: `/models/generated/runs/${ID}/r0-board.png`, views: { front: `/models/generated/runs/${ID}/r0-front.png` }, scores: [0.5], mean: 0.5, glb: `/models/generated/runs/${ID}/r0.glb`, notes: [] }],
});

function withCtx(fn: (c: Ctx, root: string) => void) {
  const root = mkdtempSync(join(tmpdir(), "pinch-ctx-"));
  try {
    fn({ blender: "/opt/homebrew/bin/blender", harness: "/h", root, genDir: join(root, "public/models/generated") }, root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const put = (root: string, id: string, run: unknown) => {
  mkdirSync(join(root, ".bridge/runs", id), { recursive: true });
  writeFileSync(join(root, ".bridge/runs", id, "run.json"), JSON.stringify(run));
};

describe("H2: run.json 은 읽을 때마다 검사한다", () => {
  test("정상 기록은 통과한다", () =>
    withCtx((c, root) => {
      put(root, ID, good());
      expect(readRun(c, ID).id).toBe(ID);
    }));
  test("변조: id 가 요청한 id 와 다르면 거부(샌드박스 쓰기 범위를 넓히던 길)", () =>
    withCtx((c, root) => {
      for (const evil of ["../../../../../../Users/victim", "run-other", "/Users/victim", ""]) {
        put(root, ID, { ...good(), id: evil });
        expect(() => readRun(c, ID), evil).toThrow("망가졌어요");
      }
    }));
  test("변조: sheet 경로 탈출과 모양 벗어남은 거부", () =>
    withCtx((c, root) => {
      for (const evil of ["/models/generated/sheets/../../../../etc/passwd", "/models/generated/../../../../Users/victim/secret.png", "/Users/victim/secret.png", "../x.png", "/models/generated/sheets/up1/s0.png/../../../x.png", 1, null]) {
        put(root, ID, { ...good(), sheet: evil });
        expect(() => readRun(c, ID), String(evil)).toThrow("망가졌어요");
      }
    }));
  test("변조: 회차 주소가 이 run 폴더 밖이면 거부", () =>
    withCtx((c) => {
      const run = good();
      run.rounds[0].glb = "/models/generated/runs/run-other/r0.glb";
      expect(() => parseRun(c, ID, run)).toThrow("망가졌어요");
      const run2 = good();
      run2.rounds[0].board = `/models/generated/runs/${ID}/../../../x.png`;
      expect(() => parseRun(c, ID, run2)).toThrow("망가졌어요");
    }));
  test("변조: 형식이 다른 값(agent, method, defId)도 거부, 요청 id 모양이 틀려도 거부", () =>
    withCtx((c) => {
      for (const patch of [{ agent: "sh" }, { method: "x" }, { defId: "../../x" }, { rounds: "x" }]) expect(() => parseRun(c, ID, { ...good(), ...patch }), JSON.stringify(patch)).toThrow();
      expect(() => parseRun(c, "../x", { ...good(), id: "../x" })).toThrow();
    }));
  test("작업 폴더는 public/ 밖(.bridge/runs)이다", () =>
    withCtx((c, root) => {
      put(root, ID, good());
      expect(existsSync(join(root, ".bridge/runs", ID, "run.json"))).toBe(true);
      expect(existsSync(join(c.genDir, "runs", ID, "run.json"))).toBe(false);
      // 예전 위치(public 아래)에 놓인 run.json 은 읽지 않는다
      mkdirSync(join(c.genDir, "runs/run-old1"), { recursive: true });
      writeFileSync(join(c.genDir, "runs/run-old1/run.json"), JSON.stringify({ ...good(), id: "run-old1" }));
      expect(() => readRun(c, "run-old1")).toThrow("없는 작업");
    }));
});

describe("H1: 샌드박스 밖으로 옮기는 결과는 검사한다", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const glb = Buffer.concat([Buffer.from("glTF"), Buffer.alloc(16)]);
  const setup = () => {
    const root = mkdtempSync(join(tmpdir(), "pinch-collect-"));
    const dir = join(root, "run");
    const work = join(dir, "work");
    mkdirSync(work, { recursive: true });
    return { root, dir, work };
  };
  test("정해진 이름의 PNG, glb 만 작업 폴더에서 복사한다", () => {
    const { root, dir, work } = setup();
    try {
      writeFileSync(join(work, "r0-front.png"), png);
      writeFileSync(join(work, "r0.glb"), glb);
      writeFileSync(join(work, "evil.html"), "<script>alert(1)</script>");
      collectRoundFiles(work, dir, 0, ["front"]);
      expect(readFileSync(join(dir, "r0-front.png")).equals(png)).toBe(true);
      expect(existsSync(join(dir, "evil.html"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  test("심볼릭 링크, 매직 바이트가 틀린 파일, 빠진 파일은 거부한다", () => {
    const { root, dir, work } = setup();
    try {
      writeFileSync(join(root, "secret.txt"), "비밀");
      writeFileSync(join(work, "r0.glb"), glb);
      symlinkSync(join(root, "secret.txt"), join(work, "r0-front.png"));
      expect(() => collectRoundFiles(work, dir, 0, ["front"])).toThrow("일반 파일");
      rmSync(join(work, "r0-front.png"));
      writeFileSync(join(work, "r0-front.png"), "<html>");
      expect(() => collectRoundFiles(work, dir, 0, ["front"])).toThrow("형식");
      rmSync(join(work, "r0-front.png"));
      expect(() => collectRoundFiles(work, dir, 0, ["front"])).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  test("화면용 복사는 이름이 맞는 그림, glb 만 public 쪽으로", () =>
    withCtx((c, root) => {
      const dir = join(root, ".bridge/runs", ID);
      mkdirSync(join(dir, "work"), { recursive: true });
      for (const f of ["r0-front.png", "r0-board.png", "r0.glb", "r0.py", "run.json", "r1-front.png"]) writeFileSync(join(dir, f), "x");
      publishRound(c, ID, dir, 0);
      const out = join(c.genDir, "runs", ID);
      expect(["r0-front.png", "r0-board.png", "r0.glb"].every((f) => existsSync(join(out, f)))).toBe(true);
      expect(["r0.py", "run.json", "r1-front.png", "work"].some((f) => existsSync(join(out, f)))).toBe(false);
    }));
  test("새 샌드박스 프로필: 홈 읽기 전체 차단, 필요한 폴더만 다시 허용, 쓰기는 작업 폴더만", () => {
    const home = "/Users/tester";
    const p = sandboxProfile("/Users/tester/proj/.bridge/runs/run-a/work", home, ["/Users/tester/proj/scripts", "/Users/tester/harness"]);
    expect(p).toContain('(deny file-read-data (subpath "/Users/tester"))');
    // 허용은 홈 차단 규칙 뒤에 와야 이긴다(SBPL 은 뒤 규칙 우선)
    expect(p.indexOf('(allow file-read-data')).toBeGreaterThan(p.indexOf('(deny file-read-data (subpath "/Users/tester"))'));
    for (const d of ["/Users/tester/proj/scripts", "/Users/tester/harness", "/Users/tester/proj/.bridge/runs/run-a/work"]) expect(p).toContain(`(subpath "${d}")`);
    // 예전엔 읽혔던 비밀들이 허용 목록에도 없고 따로 한 번 더 막혀 있다
    for (const secret of [".codex", ".claude.json", ".npmrc", ".netrc", ".docker", ".zsh_history", ".ssh", ".aws", ".gnupg", ".config"]) expect(p).toContain(`(subpath "/Users/tester/${secret}")`);
    expect(p.indexOf("(deny file-read* ")).toBeGreaterThan(p.indexOf("(allow file-read-data"));
    expect(p).toContain("(deny network*)");
    expect(p).toContain('(allow file-write* (subpath "/Users/tester/proj/.bridge/runs/run-a/work")');
    expect(p).not.toContain('(allow file-write* (subpath "/Users/tester")');
    expect(p).toContain('(deny process-exec (literal "/usr/bin/open")');
    expect(() => sandboxProfile("/w", "/")).toThrow();
    expect(() => sandboxProfile("/w", "relative")).toThrow();
  });
  // 실제 sandbox-exec 로 확인(가짜 홈 폴더를 쓰므로 진짜 홈은 건드리지 않는다). Blender 는 부르지 않고 cat, sh 만 쓴다
  test.runIf(process.platform === "darwin" && existsSync("/usr/bin/sandbox-exec"))("실제 샌드박스: 비밀 읽기와 홈 쓰기는 막히고 허용한 폴더는 된다", () => {
    // 임시 폴더(/private/var/folders)는 프로필이 쓰기를 열어 두므로 가짜 홈은 레포의 .bridge/ (gitignore) 아래에 둔다
    mkdirSync(join(import.meta.dirname, "../.bridge"), { recursive: true });
    const home = realpathSync(mkdtempSync(join(import.meta.dirname, "../.bridge/test-home-")));
    try {
      mkdirSync(join(home, ".codex"), { recursive: true });
      writeFileSync(join(home, ".codex/auth.json"), "TOKEN");
      writeFileSync(join(home, ".npmrc"), "TOKEN");
      mkdirSync(join(home, "proj/scripts"), { recursive: true });
      writeFileSync(join(home, "proj/scripts/ok.py"), "OK");
      writeFileSync(join(home, "proj/.env"), "TOKEN");
      const work = join(home, "proj/.bridge/runs/run-a/work");
      mkdirSync(work, { recursive: true });
      const prof = sandboxProfile(work, home, [join(home, "proj/scripts")]);
      const sb = (...cmd: string[]) => spawnSync("sandbox-exec", ["-p", prof, ...cmd], { encoding: "utf8" });
      expect(sb("/bin/cat", join(home, ".codex/auth.json")).status).not.toBe(0);
      expect(sb("/bin/cat", join(home, ".npmrc")).status).not.toBe(0);
      expect(sb("/bin/cat", join(home, "proj/.env")).status).not.toBe(0);
      expect(sb("/bin/cat", join(home, "proj/scripts/ok.py")).stdout).toBe("OK");
      expect(sb("/bin/sh", "-c", `echo x > ${join(work, "a.txt")}`).status).toBe(0);
      expect(sb("/bin/sh", "-c", `echo x > ${join(home, "pwned.txt")}`).status).not.toBe(0);
      expect(sb("/bin/sh", "-c", `echo x > ${join(home, "proj/.bridge/runs/run-a/run.json")}`).status).not.toBe(0); // run.json 은 못 고친다
      expect(existsSync(join(home, "pwned.txt"))).toBe(false);
      expect(sb("/usr/bin/open", "-a", "NoSuchApp").status).not.toBe(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
