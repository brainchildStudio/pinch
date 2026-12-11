// 자산 목록. 캐릭터는 코드에, 아이콘은 public/models/icons.json(내보내기 스크립트가 씀)과
// public/models/generated/index.json(브리지가 AI 로 만든 것), public/models/icons3d.json(세트 아이콘, scripts/import-icons3d.ts)에서 읽는다.
import type { Finish } from "./scene.ts";

export type Asset = {
  id: string;
  name: string;
  kind: "character" | "icon";
  /** 결별 모델 주소. 캐릭터는 clay 하나만 있다 */
  files: Partial<Record<Finish, string>>;
  thumb: string;
  generated?: boolean;
  /** 세트 아이콘의 세트 이름(ui, money, game, bom). 색만 든 glb 하나라 결은 화면이 런타임으로 바꾼다 */
  set?: string;
};

/** 결을 파일이 아니라 런타임 재질로 바꾸는 자산인가: 캐릭터, 가져온 파일, 세트 아이콘 */
export const runtimeLook = (a: { kind: Asset["kind"]; local?: boolean; set?: string }): boolean => a.kind === "character" || !!a.local || !!a.set;

/** 목록에서 묶어 보이는 이름표. 세트 아이콘은 세트 이름, 나머지는 기본, AI, 가져온 파일 */
export const groupOf = (a: { set?: string; generated?: boolean; local?: boolean }): string => a.set ?? (a.local ? "import" : a.generated ? "ai" : "base");

const base = import.meta.env?.BASE_URL ?? "/";

export const CHARACTERS: Asset[] = [
  { id: "menchi", name: "멘치" },
  { id: "hochi", name: "호치" },
  { id: "solchi", name: "솔치" },
  { id: "tachi", name: "타치" },
  // 붐치·단디는 다시 빚는 중이라 목록에서 숨김(12-06). 소프치도 목록에서 뺌(12-06, 사용자). 모델 파일은 그대로 둔다
].map((c) => ({ ...c, kind: "character" as const, files: { clay: `${base}models/${c.id}.glb` }, thumb: `${base}thumbs/${c.id}.png` }));

type IconEntry = { id: string; name: string; files: Partial<Record<Finish, string>>; thumb: string; set?: string };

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
  const [icons, generated, sets] = await Promise.all([loadIcons(`${base}models/icons.json`, false), loadIcons(`${base}models/generated/index.json`, true), loadIcons(`${base}models/icons3d.json`, false)]);
  return [...CHARACTERS, ...icons, ...generated, ...sets];
}
