// AI 가 돌려주는 장면 동작. 에이전트 출력(글)에서 JSON 을 꺼내고, 검증하고, 상태에 적용한다. 순수 함수만 둔다.
import { t } from '../i18n/index.ts'
import {
  EXPORT_SIZES,
  LIGHTS,
  LIMITS,
  PRESETS,
  clamp,
  clampRotation,
  type ExportSize,
  type LightId,
  type PresetId,
  type SceneState,
} from "./scene.ts";
import { HEX6 } from "./palette.ts";
import { POSE_IDS, POSES } from "./poses.ts";

export type Action =
  | { type: "rotate"; x?: number; y?: number; z?: number; mode: "set" | "add" }
  | { type: "preset"; name: PresetId }
  | { type: "camera"; distance?: number; fov?: number }
  | { type: "background"; mode: "transparent" | "solid"; color?: string }
  | { type: "light"; name: LightId }
  | { type: "pose"; name: string }
  | { type: "select"; asset: string }
  | { type: "export"; size: ExportSize };

export type ParseResult = { actions: Action[]; errors: string[] };

/** 글 속에서 첫 JSON 값(객체 또는 배열)을 꺼낸다. 코드펜스와 앞뒤 설명을 견딘다. */
export function extractJson(text: string): unknown {
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidates = fence ? [fence[1], text] : [text];
  for (const src of candidates) {
    const start = src.search(/[{[]/);
    if (start < 0) continue;
    const open = src[start];
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inStr = false;
    for (let i = start; i < src.length; i++) {
      const c = src[i];
      if (inStr) {
        if (c === "\\") i++;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) {
        try {
          return JSON.parse(src.slice(start, i + 1));
        } catch {
          break;
        }
      }
    }
  }
  throw new Error(t('act.noJson'));
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 동작 하나를 검증한다. 못 쓰면 이유를 문자열로 돌려준다. 범위를 넘는 숫자는 범위 안으로 맞춘다. */
export function validateAction(raw: unknown, assetIds: readonly string[]): Action | string {
  if (!isObj(raw)) return t('act.badShape');
  switch (raw.type) {
    case "rotate": {
      const out: Action = { type: "rotate", mode: raw.mode === "add" ? "add" : "set" };
      let any = false;
      for (const k of ["x", "y", "z"] as const) {
        if (raw[k] === undefined) continue;
        if (!isNum(raw[k])) return t('act.rotNum', { k });
        out[k] = out.mode === "add" ? clamp(raw[k], -360, 360) : clampRotation(raw[k]);
        any = true;
      }
      return any ? out : t('act.rotNone');
    }
    case "preset": {
      const p = PRESETS.find((q) => q.id === raw.name);
      return p ? { type: "preset", name: p.id } : t('act.unkAngle', { v: String(raw.name) });
    }
    case "camera": {
      const out: Action = { type: "camera" };
      if (raw.distance !== undefined) {
        if (!isNum(raw.distance)) return t('act.distNum');
        out.distance = clamp(raw.distance, LIMITS.distance.min, LIMITS.distance.max);
      }
      if (raw.fov !== undefined) {
        if (!isNum(raw.fov)) return t('act.fovNum');
        out.fov = clamp(raw.fov, LIMITS.fov.min, LIMITS.fov.max);
      }
      return out.distance === undefined && out.fov === undefined ? t('act.camNone') : out;
    }
    case "background": {
      if (raw.mode === "transparent") return { type: "background", mode: "transparent" };
      if (raw.mode === "solid") {
        if (typeof raw.color !== "string" || !HEX6.test(raw.color)) return t('act.bgColor');
        return { type: "background", mode: "solid", color: raw.color.toLowerCase() };
      }
      return t('act.unkBgMode', { v: String(raw.mode) });
    }
    case "light": {
      const l = LIGHTS.find((q) => q.id === raw.name);
      return l ? { type: "light", name: l.id } : t('act.unkLight', { v: String(raw.name) });
    }
    case "pose":
      if (raw.name === "none") return { type: "pose", name: "" };
      return typeof raw.name === "string" && POSE_IDS.includes(raw.name) ? { type: "pose", name: raw.name } : t('act.unkPose', { v: String(raw.name) });
    case "select":
      return typeof raw.asset === "string" && assetIds.includes(raw.asset) ? { type: "select", asset: raw.asset } : t('act.noAsset', { v: String(raw.asset) });
    case "export":
      return EXPORT_SIZES.includes(raw.size as ExportSize) ? { type: "export", size: raw.size as ExportSize } : t('act.expSize', { v: EXPORT_SIZES.join(', ') });
    default:
      return t('act.unkAct', { v: String(raw.type) });
  }
}

/** 에이전트 출력 전체 -> 검증된 동작 목록. 형식은 {"actions":[...]} 또는 [...] */
export function parseActions(text: string, assetIds: readonly string[]): ParseResult {
  const json = extractJson(text);
  const list = Array.isArray(json) ? json : isObj(json) && Array.isArray(json.actions) ? json.actions : null;
  if (!list) throw new Error(t('act.noList'));
  const actions: Action[] = [];
  const errors: string[] = [];
  list.forEach((raw, i) => {
    const r = validateAction(raw, assetIds);
    if (typeof r === "string") errors.push(t('act.nth', { n: i + 1, why: r }));
    else actions.push(r);
  });
  return { actions, errors };
}

export type ApplyResult = { state: SceneState; exports: ExportSize[] };

/** 동작을 차례로 적용한다. 내보내기는 상태를 바꾸지 않고 요청만 모아 돌려준다. */
export function applyActions(state: SceneState, actions: readonly Action[]): ApplyResult {
  let s = state;
  const exports: ExportSize[] = [];
  for (const a of actions) {
    switch (a.type) {
      case "rotate": {
        const r = { ...s.rotation };
        for (const k of ["x", "y", "z"] as const) {
          const v = a[k];
          if (v === undefined) continue;
          r[k] = a.mode === "add" ? clampRotation(r[k] + v) : v;
        }
        s = { ...s, rotation: r };
        break;
      }
      case "preset":
        s = { ...s, rotation: { ...PRESETS.find((p) => p.id === a.name)!.rotation } };
        break;
      case "camera":
        s = { ...s, distance: a.distance ?? s.distance, fov: a.fov ?? s.fov };
        break;
      case "background":
        s = { ...s, background: a.mode === "solid" ? { mode: "solid", color: a.color! } : { mode: "transparent" } };
        break;
      case "light":
        s = { ...s, light: a.name };
        break;
      case "pose":
        s = { ...s, pose: a.name };
        break;
      case "select":
        s = { ...s, assetId: a.asset };
        break;
      case "export":
        exports.push(a.size);
        break;
    }
  }
  return { state: s, exports };
}

const ACTION_LABEL = (a: Action): string => {
  switch (a.type) {
    case "rotate":
      return t('act.dRot', { mode: t(a.mode === 'add' ? 'act.add' : 'act.set'), v: (['x', 'y', 'z'] as const).filter((k) => a[k] !== undefined).map((k) => t('act.deg', { k: k.toUpperCase(), n: a[k] as number })).join(', ') });
    case "preset":
      return t('act.dPreset', { v: PRESETS.find((p) => p.id === a.name)!.label });
    case "camera":
      return t('act.dCam', { v: [a.distance !== undefined ? t('act.dist', { n: a.distance }) : '', a.fov !== undefined ? t('act.fov', { n: a.fov }) : ''].filter(Boolean).join(', ') });
    case "background":
      return a.mode === 'solid' ? t('act.dBgSolid', { v: a.color ?? '' }) : t('act.dBgNone');
    case "light":
      return t('act.dLight', { v: LIGHTS.find((l) => l.id === a.name)!.label });
    case "pose":
      return t('act.dPose', { v: POSES.find((q) => q.id === a.name)?.label ?? t('w3.rest') });
    case "select":
      return t('act.dAsset', { v: a.asset });
    case "export":
      return t('act.dExport', { n: a.size });
  }
};
export const describeAction = ACTION_LABEL;
