// AI 로 만든 아이콘(public/models/generated/)의 삭제. 생성물 목록(index.json)에 있는 id 만, 그 폴더 안 파일만 지운다.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const ID = /^[a-z][a-z0-9-]{1,30}$/;
export type GeneratedEntry = { id: string; name: string; [k: string]: unknown };

export const readGenerated = (dir: string): GeneratedEntry[] => {
  const index = join(dir, "index.json");
  return existsSync(index) ? (JSON.parse(readFileSync(index, "utf8")) as GeneratedEntry[]) : [];
};

/** id 하나가 지우는 파일 이름들 */
export const filesOf = (id: string) => [`${id}.glb`, `${id}-gloss.glb`, `${id}-glass.glb`, `${id}.png`, `${id}.json`];

/** 지운 파일 이름 목록. 생성물이 아니거나 id 모양이 이상하면 Error. */
export function removeGenerated(dir: string, id: unknown): string[] {
  if (typeof id !== "string" || !ID.test(id)) throw new Error("id 모양이 올바르지 않아요");
  const list = readGenerated(dir);
  if (!list.some((g) => g.id === id)) throw new Error("AI 로 만든 아이콘이 아니에요");
  const base = resolve(dir);
  const removed: string[] = [];
  for (const name of filesOf(id)) {
    const path = resolve(base, name);
    if (!path.startsWith(base + sep)) throw new Error("경로가 올바르지 않아요");
    if (existsSync(path)) {
      rmSync(path);
      removed.push(name);
    }
  }
  writeFileSync(join(base, "index.json"), JSON.stringify(list.filter((g) => g.id !== id), null, 2));
  return removed;
}
