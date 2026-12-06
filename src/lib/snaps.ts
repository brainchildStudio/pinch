// 장면 스냅숏(버전)과 보관함 목록의 순수 함수. 저장은 snapStore.ts, 화면은 app/Library.tsx.
import type { SceneState } from "./scene.ts";

export type SnapSource = "ai" | "manual" | "scene";
/** version 은 되돌리기용 자동 기록, scene 은 사용자가 보관함에 저장한 장면 */
export type Snap = {
  id: string;
  type: "version" | "scene";
  source: SnapSource;
  name: string;
  /** 버전 목록의 짧은 라벨(AI 요청 문장, 내보내기 등) */
  label: string;
  at: number;
  state: SceneState;
  /** AI 가 바꾸기 전 장면. AI 버전에만 있다 */
  before?: SceneState;
  thumb: string | null;
};

export const MAX_VERSIONS = 40;
export const MAX_SCENES = 100;

const same = (a: SceneState, b: SceneState) => JSON.stringify(a) === JSON.stringify(b);

/** 새 버전을 넣는다. 가장 최근 버전과 장면·출처가 같으면 넣지 않고, 한도를 넘으면 오래된 버전을 떨군다. */
export function addVersion(list: Snap[], snap: Snap, max = MAX_VERSIONS): { list: Snap[]; dropped: Snap[] } {
  const versions = list.filter((s) => s.type === "version").sort((a, b) => b.at - a.at);
  if (versions[0] && versions[0].source === snap.source && same(versions[0].state, snap.state)) return { list, dropped: [] };
  const kept = [snap, ...versions].slice(0, max);
  const droppedIds = new Set(versions.filter((v) => !kept.includes(v)).map((v) => v.id));
  return { list: [...list.filter((s) => !droppedIds.has(s.id)), snap], dropped: list.filter((s) => droppedIds.has(s.id)) };
}

export const versionsOf = (list: Snap[]) => list.filter((s) => s.type === "version").sort((a, b) => b.at - a.at);
export const scenesOf = (list: Snap[]) => list.filter((s) => s.type === "scene").sort((a, b) => b.at - a.at);

/** 가장 최근 AI 버전. 「AI 수정 전으로」가 쓴다 */
export const lastAi = (list: Snap[]): Snap | undefined => versionsOf(list).find((v) => v.source === "ai" && v.before);

/** 장면의 결 이름. 캐릭터는 charFinish, 아이콘은 finish */
export const finishOf = (s: SceneState, isChar: boolean): string => (isChar ? s.charFinish : s.finish);

export type LibKind = "icon" | "candidate" | "scene";
export type LibItem = { key: string; kind: LibKind; name: string; thumb: string | null; /** 쓸 수 있는 결 */ finishes: string[]; at: number | null };
export type LibFilter = { q: string; kind: "all" | LibKind; finish: "all" | "clay" | "gloss" | "glass"; range: "all" | "day" | "week" };

const DAY = 86_400_000;

/** 검색어, 종류, 결, 기간으로 거른다. 최근 것이 앞. 날짜를 모르는 항목은 기간이 「전체」일 때만 보인다 */
export function filterLib(items: LibItem[], f: LibFilter, now: number): LibItem[] {
  const q = f.q.trim().toLowerCase();
  const span = f.range === "day" ? DAY : f.range === "week" ? 7 * DAY : Infinity;
  return items
    .filter((i) => (!q || i.name.toLowerCase().includes(q)) && (f.kind === "all" || i.kind === f.kind) && (f.finish === "all" || i.finishes.includes(f.finish)) && (span === Infinity || (i.at !== null && now - i.at <= span)))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}
