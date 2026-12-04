// AI 가 돌려주는 장면 동작. 에이전트 출력(글)에서 JSON 을 꺼내고, 검증하고, 상태에 적용한다. 순수 함수만 둔다.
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

export type Action =
  | { type: "rotate"; x?: number; y?: number; z?: number; mode: "set" | "add" }
  | { type: "preset"; name: PresetId }
  | { type: "camera"; distance?: number; fov?: number }
  | { type: "background"; mode: "transparent" | "solid"; color?: string }
  | { type: "light"; name: LightId }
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
  throw new Error("답변에서 JSON 을 찾지 못했어요");
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 동작 하나를 검증한다. 못 쓰면 이유를 문자열로 돌려준다. 범위를 넘는 숫자는 범위 안으로 맞춘다. */
export function validateAction(raw: unknown, assetIds: readonly string[]): Action | string {
  if (!isObj(raw)) return "동작이 객체가 아니에요";
  switch (raw.type) {
    case "rotate": {
      const out: Action = { type: "rotate", mode: raw.mode === "add" ? "add" : "set" };
      let any = false;
      for (const k of ["x", "y", "z"] as const) {
        if (raw[k] === undefined) continue;
        if (!isNum(raw[k])) return `rotate.${k} 가 숫자가 아니에요`;
        out[k] = out.mode === "add" ? clamp(raw[k], -360, 360) : clampRotation(raw[k]);
        any = true;
      }
      return any ? out : "rotate 에 x, y, z 가 하나도 없어요";
    }
    case "preset": {
      const p = PRESETS.find((q) => q.id === raw.name);
      return p ? { type: "preset", name: p.id } : `모르는 프리셋이에요: ${String(raw.name)}`;
    }
    case "camera": {
      const out: Action = { type: "camera" };
      if (raw.distance !== undefined) {
        if (!isNum(raw.distance)) return "camera.distance 가 숫자가 아니에요";
        out.distance = clamp(raw.distance, LIMITS.distance.min, LIMITS.distance.max);
      }
      if (raw.fov !== undefined) {
        if (!isNum(raw.fov)) return "camera.fov 가 숫자가 아니에요";
        out.fov = clamp(raw.fov, LIMITS.fov.min, LIMITS.fov.max);
      }
      return out.distance === undefined && out.fov === undefined ? "camera 에 distance, fov 가 없어요" : out;
    }
    case "background": {
      if (raw.mode === "transparent") return { type: "background", mode: "transparent" };
      if (raw.mode === "solid") {
        if (typeof raw.color !== "string" || !HEX6.test(raw.color)) return "background.color 는 #rrggbb 여야 해요";
        return { type: "background", mode: "solid", color: raw.color.toLowerCase() };
      }
      return `background.mode 를 몰라요: ${String(raw.mode)}`;
    }
    case "light": {
      const l = LIGHTS.find((q) => q.id === raw.name);
      return l ? { type: "light", name: l.id } : `모르는 조명이에요: ${String(raw.name)}`;
    }
    case "select":
      return typeof raw.asset === "string" && assetIds.includes(raw.asset) ? { type: "select", asset: raw.asset } : `없는 자산이에요: ${String(raw.asset)}`;
    case "export":
      return EXPORT_SIZES.includes(raw.size as ExportSize) ? { type: "export", size: raw.size as ExportSize } : `export.size 는 ${EXPORT_SIZES.join(", ")} 중 하나여야 해요`;
    default:
      return `모르는 동작이에요: ${String(raw.type)}`;
  }
}

/** 에이전트 출력 전체 -> 검증된 동작 목록. 형식은 {"actions":[...]} 또는 [...] */
export function parseActions(text: string, assetIds: readonly string[]): ParseResult {
  const json = extractJson(text);
  const list = Array.isArray(json) ? json : isObj(json) && Array.isArray(json.actions) ? json.actions : null;
  if (!list) throw new Error("actions 배열이 없어요");
  const actions: Action[] = [];
  const errors: string[] = [];
  list.forEach((raw, i) => {
    const r = validateAction(raw, assetIds);
    if (typeof r === "string") errors.push(`${i + 1}번째 동작: ${r}`);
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
      return `회전 ${a.mode === "add" ? "더하기" : "맞추기"}: ${(["x", "y", "z"] as const).filter((k) => a[k] !== undefined).map((k) => `${k.toUpperCase()} ${a[k]}도`).join(", ")}`;
    case "preset":
      return `각도 프리셋: ${PRESETS.find((p) => p.id === a.name)!.label}`;
    case "camera":
      return `카메라: ${[a.distance !== undefined ? `거리 ${a.distance}` : "", a.fov !== undefined ? `시야각 ${a.fov}도` : ""].filter(Boolean).join(", ")}`;
    case "background":
      return a.mode === "solid" ? `배경: 단색 ${a.color}` : "배경: 투명";
    case "light":
      return `조명: ${LIGHTS.find((l) => l.id === a.name)!.label}`;
    case "select":
      return `자산 선택: ${a.asset}`;
    case "export":
      return `PNG 내보내기: ${a.size}px`;
  }
};
export const describeAction = ACTION_LABEL;
