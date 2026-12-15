// 감정 프리셋 폴더(기본 ~/Pinch/presets, 환경변수 PINCH_PRESETS). 레포 밖에 두는 외부 파일을 읽어 줄 뿐이다.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { resolveInside, safeName } from "./inbox.ts";

export const defaultPresets = () => process.env.PINCH_PRESETS ?? join(homedir(), "Pinch/presets");
const MAX_BYTES = 256 * 1024;

/** 폴더 안 .json 파일 이름(확장자 포함). 폴더가 없으면 빈 목록 */
export function listPresets(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json") && safeName(f) && statSync(join(dir, f)).isFile())
    .sort();
}

/** 이름이 목록에 있는 파일만 읽는다. 아니면 null */
export function readPreset(dir: string, name: string): string | null {
  if (!safeName(name) || !listPresets(dir).includes(name)) return null;
  const path = resolveInside(dir, name);
  return statSync(path).size > MAX_BYTES ? null : readFileSync(path, "utf8");
}
