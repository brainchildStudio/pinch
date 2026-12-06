// 세트 프리셋: 마감, 빛, 카메라와 각도, 배경, 색을 묶어 잠그는 값. 순수 함수만 둔다. 저장은 localStorage(pinch:presets).
import { readState, type SceneState } from "./scene.ts";

export const PRESET_KEYS = ["finish", "charFinish", "light", "shadow", "rotation", "distance", "fov", "pan", "background", "tint"] as const;
export type PresetKey = (typeof PRESET_KEYS)[number];
export type PresetValues = Pick<SceneState, PresetKey>;
export type SetPreset = { id: string; name: string; values: PresetValues };
export type PresetStore = { list: SetPreset[]; active: string | null; locked: boolean };

export const EMPTY_PRESETS: PresetStore = { list: [], active: null, locked: false };

export const MAX_PRESETS = 12;

export function makePreset(id: string, name: string, s: SceneState): SetPreset {
  const values = {} as Record<PresetKey, unknown>;
  for (const k of PRESET_KEYS) values[k] = JSON.parse(JSON.stringify(s[k]));
  return { id, name: name.replace(/\s+/g, " ").trim().slice(0, 30) || "Set", values: values as PresetValues };
}

/** 프리셋 값을 장면에 덮는다. 자산과 표정은 그대로 */
export const applyPreset = (s: SceneState, v: PresetValues): SceneState => ({ ...s, ...JSON.parse(JSON.stringify(v)) });

/** 잠긴 값을 건드리는 변경 조각을 걸러낸다 */
export function stripLocked(patch: Partial<SceneState>, locked: boolean): Partial<SceneState> {
  if (!locked) return patch;
  const out: Partial<SceneState> = {};
  for (const [k, v] of Object.entries(patch)) if (!(PRESET_KEYS as readonly string[]).includes(k)) (out as Record<string, unknown>)[k] = v;
  return out;
}

/** 지금 장면이 프리셋과 같은지 */
export const matchesPreset = (s: SceneState, v: PresetValues) => PRESET_KEYS.every((k) => JSON.stringify(s[k]) === JSON.stringify(v[k]));

/** 저장된 값을 읽는다. 깨졌거나 모양이 다르면 빈 값, 없는 프리셋을 가리키면 잠금 해제 */
export function readPresets(raw: unknown): PresetStore {
  if (typeof raw !== "object" || !raw) return EMPTY_PRESETS;
  const r = raw as Partial<PresetStore>;
  const list = (Array.isArray(r.list) ? r.list : [])
    .filter((p): p is SetPreset => !!p && typeof p.id === "string" && typeof p.name === "string" && typeof p.values === "object" && !!p.values)
    .map((p) => ({ id: p.id, name: p.name, values: pickValues(p.values) }))
    .slice(0, MAX_PRESETS);
  const active = list.some((p) => p.id === r.active) ? (r.active as string) : null;
  return { list, active, locked: !!active && r.locked === true };
}

const pickValues = (v: Partial<PresetValues>): PresetValues => {
  const full = readState(v);
  return Object.fromEntries(PRESET_KEYS.map((k) => [k, full[k]])) as PresetValues;
};
