// 되돌리기 기록. 순수 함수만 둔다. 슬라이더처럼 연속으로 바뀌는 값은 같은 묶음 이름으로 한 단계에 모은다.

export type History<T> = { past: T[]; present: T; future: T[]; group: string | null };

export const LIMIT = 100;

export const initHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], group: null });

/** 새 상태를 기록한다. 값이 같으면 무시. 직전과 같은 묶음 이름이면 이전 단계에 합친다. */
export function pushHistory<T>(h: History<T>, next: T, group: string | null = null): History<T> {
  if (JSON.stringify(next) === JSON.stringify(h.present)) return h;
  if (group && h.group === group) return { ...h, present: next, future: [] };
  return { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [], group };
}

/** 묶음을 끝낸다. 다음 변경은 새 단계가 된다. */
export const endGroup = <T>(h: History<T>): History<T> => (h.group === null ? h : { ...h, group: null });

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], group: null };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), group: null };
}

export const canUndo = <T>(h: History<T>) => h.past.length > 0;
export const canRedo = <T>(h: History<T>) => h.future.length > 0;

const GROUPABLE = new Set(["rotation", "distance", "fov", "pan", "background", "shadow"]);

/** 변경 조각의 묶음 이름. 연속으로 바뀌는 값만 묶고, 나머지(선택, 프리셋 버튼 등)는 매번 한 단계. */
export function groupKeyOf(patch: object): string | null {
  const keys = Object.keys(patch);
  return keys.length > 0 && keys.every((k) => GROUPABLE.has(k)) ? keys.sort().join(",") : null;
}
