// 지켜보는 폴더(Blender 연결). 폴더 안의 .glb 와 .blend 를 훑어 화면에 알리고, 읽기 경로를 폴더 안으로 가둔다.
import { mkdirSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";

export const CONVERTED = ".converted";
/** 막 쓰이는 중인 파일은 이만큼(ms) 안 바뀐 뒤에 본다 */
export const SETTLE_MS = 600;

export type InboxEntry = { name: string; from: "glb" | "blend"; mtime: number; size: number };

export const defaultInbox = () => process.env.PINCH_INBOX ?? join(homedir(), "Pinch/inbox");
export const ensureInbox = (dir: string) => mkdirSync(join(dir, CONVERTED), { recursive: true });

/** 파일 이름(확장자 뺀 것)만 허용한다. 경로 구분자, 점으로 시작, 빈 이름은 거절 */
export const safeName = (name: string): boolean => !!name && name === basename(name) && !name.startsWith(".") && !/[\\/\0]/.test(name) && name !== "..";

/** dir 안의 파일 경로. 밖으로 나가면 오류 */
export function resolveInside(dir: string, ...parts: string[]): string {
  const root = resolve(dir);
  const p = resolve(root, ...parts);
  const rel = relative(root, p);
  if (!rel || rel.startsWith("..") || rel.split(sep).includes("..") || resolve(p) !== p) throw new Error("지켜보는 폴더 밖은 읽을 수 없어요");
  return p;
}

const list = (dir: string): { file: string; mtime: number; size: number }[] => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile() && !d.name.startsWith("."))
      .map((d) => {
        const s = statSync(join(dir, d.name));
        return { file: d.name, mtime: s.mtimeMs, size: s.size };
      });
  } catch {
    return [];
  }
};

/** 변환 인자. 받은 .blend 속 스크립트는 자동 실행하지 않는다. --disable-autoexec 는 파일 경로보다 앞이어야 먹는다 */
export const blendArgs = (blend: string, script: string, out: string): string[] => ["-b", "--disable-autoexec", blend, "--python", script, "--", out];

/**
 * 화면에 보여 줄 3D 목록. 폴더 바로 아래 .glb 와, .blend 를 변환한 .converted/<이름>.glb.
 * 같은 이름이면 더 최근 것. 아직 쓰이는 중인 파일은 뺀다.
 */
export function scanInbox(dir: string, now = Date.now()): InboxEntry[] {
  const out = new Map<string, InboxEntry>();
  const put = (file: string, from: InboxEntry["from"], mtime: number, size: number) => {
    const name = file.replace(/\.glb$/i, "");
    if (!safeName(name) || now - mtime < SETTLE_MS || size === 0) return;
    const prev = out.get(name);
    if (!prev || mtime > prev.mtime) out.set(name, { name, from, mtime, size });
  };
  for (const f of list(dir)) if (/\.glb$/i.test(f.file)) put(f.file, "glb", f.mtime, f.size);
  for (const f of list(join(dir, CONVERTED))) if (/\.glb$/i.test(f.file)) put(f.file, "blend", f.mtime, f.size);
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** 변환이 필요한 .blend: 변환본이 없거나 .blend 가 더 최근인 것 */
export function pendingBlends(dir: string, now = Date.now()): { name: string; path: string; mtime: number }[] {
  const done = new Map(list(join(dir, CONVERTED)).map((f) => [f.file, f.mtime]));
  return list(dir)
    .filter((f) => /\.blend$/i.test(f.file) && now - f.mtime >= SETTLE_MS)
    .map((f) => ({ name: f.file.replace(/\.blend$/i, ""), path: join(dir, f.file), mtime: f.mtime }))
    .filter((b) => safeName(b.name) && (done.get(`${b.name}.glb`) ?? 0) < b.mtime);
}

/** 화면에 보이는 경로(홈은 ~) */
export const shortPath = (p: string) => (p.startsWith(homedir()) ? `~${p.slice(homedir().length)}` : p);
