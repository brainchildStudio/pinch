// 자산 목록. 캐릭터 5개는 코드에, 아이콘은 public/models/icons.json(내보내기 스크립트가 씀)과
// public/models/generated/index.json(브리지가 AI 로 만든 것)에서 읽는다.
import type { Finish } from "./scene.ts";

export type Asset = {
  id: string;
  name: string;
  kind: "character" | "icon";
  /** 결별 모델 주소. 캐릭터는 clay 하나만 있다 */
  files: Partial<Record<Finish, string>>;
  thumb: string;
  generated?: boolean;
};

const base = import.meta.env?.BASE_URL ?? "/";

export const CHARACTERS: Asset[] = [
  { id: "menchi", name: "멘치" },
  { id: "hochi", name: "호치" },
  { id: "boomchi", name: "붐치" },
  { id: "dandi", name: "단디" },
  { id: "solchi", name: "솔치" },
].map((c) => ({ ...c, kind: "character" as const, files: { clay: `${base}models/${c.id}.glb` }, thumb: `${base}thumbs/${c.id}.png` }));

type IconEntry = { id: string; name: string; files: Partial<Record<Finish, string>>; thumb: string };

async function loadIcons(url: string, generated: boolean): Promise<Asset[]> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return [];
    const list = (await res.json()) as IconEntry[];
    return list.map((e) => ({ ...e, kind: "icon" as const, generated }));
  } catch {
    return [];
  }
}

export async function loadAssets(): Promise<Asset[]> {
  const [icons, generated] = await Promise.all([loadIcons(`${base}models/icons.json`, false), loadIcons(`${base}models/generated/index.json`, true)]);
  return [...CHARACTERS, ...icons, ...generated];
}
