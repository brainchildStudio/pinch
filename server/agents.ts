// 로컬 CLI 에이전트(claude, codex)를 한 번 띄워 글 하나를 받아 온다. API 키는 쓰지 않는다.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type AgentId = "claude" | "codex";
export const AGENTS: AgentId[] = ["claude", "codex"];

export function run(cmd: string, args: string[], opts: { input?: string; cwd?: string; timeoutMs: number; env?: NodeJS.ProcessEnv }): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${cmd} 가 ${Math.round(opts.timeoutMs / 1000)}초 안에 끝나지 않았어요`));
    }, opts.timeoutMs);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`${cmd} 를 실행하지 못했어요: ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(opts.input ?? "");
  });
}

/** 설치 여부. which 로 찾는다. */
export async function isInstalled(cmd: string): Promise<boolean> {
  try {
    const r = await run("which", [cmd], { timeoutMs: 3000 });
    return r.code === 0;
  } catch {
    return false;
  }
}

/** claude -p 는 --image 옵션이 없어서 stream-json 입력으로 이미지(base64)를 붙인다. 결과 줄(type result)의 글을 돌려준다 */
export function claudeImageInput(prompt: string, images: readonly string[]): string {
  const content = [
    ...images.map((f) => ({ type: "image", source: { type: "base64", media_type: "image/png", data: readFileSync(f).toString("base64") } })),
    { type: "text", text: prompt },
  ];
  return JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n";
}

export function claudeResultText(stdout: string): string {
  for (const line of stdout.split("\n").reverse()) {
    if (!line.startsWith("{")) continue;
    try {
      const j = JSON.parse(line) as { type?: string; result?: string; is_error?: boolean };
      if (j.type === "result") {
        if (j.is_error) throw new Error(String(j.result ?? "").slice(0, 300));
        return String(j.result ?? "");
      }
    } catch (e) {
      if (e instanceof SyntaxError) continue;
      throw e;
    }
  }
  return "";
}

/** images 가 있으면 그림 파일(PNG 경로)을 함께 보여 준다. claude 는 stream-json 입력, codex 는 -i. model 이 비면 CLI 기본 모델(claude --model, codex -m) */
export async function askAgent(agent: AgentId, prompt: string, timeoutMs = 180_000, images: readonly string[] = [], model = ""): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "clay-agent-"));
  try {
    if (agent === "claude") {
      // 도구, 스킬, 설정(훅 포함)을 모두 끄고 글만 받는다. 중첩 실행 표시는 지운다.
      const env = { ...process.env };
      for (const k of Object.keys(env)) if (k.startsWith("CLAUDE_CODE") || k === "CLAUDECODE") delete env[k];
      const base = ["-p", "--tools", "", "--no-session-persistence", "--disable-slash-commands", "--setting-sources", "", ...(model ? ["--model", model] : [])];
      if (images.length) {
        const r = await run("claude", [...base, "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"], { input: claudeImageInput(prompt, images), cwd: dir, timeoutMs, env });
        const text = claudeResultText(r.stdout);
        if (r.code !== 0 || !text.trim()) throw new Error(`claude 실패(코드 ${r.code}): ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
        return text;
      }
      const r = await run("claude", [...base, "--output-format", "text"], { input: prompt, cwd: dir, timeoutMs, env });
      if (r.code !== 0 || !r.stdout.trim()) throw new Error(`claude 실패(코드 ${r.code}): ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
      return r.stdout;
    }
    const out = join(dir, "last.txt");
    const r = await run("codex", ["exec", "--skip-git-repo-check", "-s", "read-only", "--ephemeral", ...(model ? ["-m", model] : []), "-o", out, ...(images.length ? images.flatMap((f) => ["-i", f]) : ["-"])], { input: prompt, cwd: dir, timeoutMs });
    let text = "";
    try {
      text = readFileSync(out, "utf8");
    } catch {
      /* 아래에서 실패로 처리 */
    }
    if (r.code !== 0 || !text.trim()) throw new Error(`codex 실패(코드 ${r.code}): ${(r.stderr || r.stdout).trim().slice(-300)}`);
    return text;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
