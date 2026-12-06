// 웹 화면과 고퀄 렌더(Blender)가 같이 쓰는 렌더 설정. 톤매핑·노출·조명 세기는 여기서만 정한다.
import { EXPORT_SIZES, LIMITS, clamp, type LightId, type Pan, type SceneState } from "./scene.ts";

/** 웹 Canvas 의 톤매핑. 브리지 렌더도 요청에 실려 온 이 값으로 같은 식을 쓴다 */
export const TONE = { mapping: "ACESFilmic", exposure: 1 } as const;
export type ToneMapping = "ACESFilmic" | "None";
export type Tone = { mapping: ToneMapping; exposure: number };
export const TONE_MAPPINGS: ToneMapping[] = ["ACESFilmic", "None"];

/** 웹 조명 세 가지(three 광원 세기) */
export const WEB_LIGHTS: Record<LightId, { amb: number; key: number; fill: number; rim: number; env: number }> = {
  soft: { amb: 0.7, key: 1.6, fill: 0.7, rim: 0.6, env: 0.7 },
  studio: { amb: 0.35, key: 3.2, fill: 0.9, rim: 1.8, env: 0.7 },
  rim: { amb: 0.25, key: 0.8, fill: 0.2, rim: 4, env: 0.45 },
};

/**
 * Cycles 광량. soft 는 시안 (d)안으로 웹과 색 차이를 맞춘 값(월드 0.45, 키 1000, 필 200, 림 450)이고,
 * studio·rim 은 웹 세기 비율대로 늘리고 줄인 값이다(색 차이를 따로 맞추지는 않았다)
 */
const SOFT = WEB_LIGHTS.soft;
const CYCLES_SOFT = { world: 0.45, key: 1000, fill: 200, rim: 450 };
export function hqLights(id: LightId) {
  const w = WEB_LIGHTS[id];
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    world: r((CYCLES_SOFT.world * (w.amb + w.env)) / (SOFT.amb + SOFT.env)),
    key: r((CYCLES_SOFT.key * w.key) / SOFT.key),
    fill: r((CYCLES_SOFT.fill * w.fill) / SOFT.fill),
    rim: r((CYCLES_SOFT.rim * w.rim) / SOFT.rim),
  };
}

/** Cycles 렌더는 웹보다 밝아서, 시안(0.39)을 파랑 멘치까지 넣어 다시 맞춘 노출 배율(0.35~0.37 이 ΔE 최소) */
export const HQ_EXPOSURE_CAL = 0.36;

export type HqQuality = "fast" | "final";
export const HQ_SAMPLES: Record<HqQuality, number> = { fast: 48, final: 128 };

/** 웹 바닥 그림자 판 높이(three y). Blender 접지판도 같은 높이에 둔다 */
export const FLOOR_Y = -1.02;
const REF = { distance: 5.5, fov: 32, rx: 0.42, ry: 0.1 };
const scaleOf = (distance: number, fov: number) => 1 / (distance * Math.tan((fov * Math.PI) / 360));

/** 접지 그림자를 남길 발밑 타원(화면 비율, 위가 0). 시안(거리 5.5, 시야각 32)의 값을 카메라에 맞춰 늘리고 줄인 것 */
export function hqEllipse(distance: number, fov: number, pan: Pan) {
  const s = scaleOf(distance, fov);
  const k = s / scaleOf(REF.distance, REF.fov);
  return { cx: 0.5 + (pan.x * s) / 2, cy: 0.5 - ((FLOOR_Y + pan.y) * s) / 2, rx: REF.rx * k, ry: REF.ry * k };
}

/** 웹 기본 그림자 세기. 이때 Cycles 그림자를 그대로 쓰고, 슬라이더 값에 비례해 알파를 곱한다 */
export const SHADOW_BASE = 0.3;

export type HqRequest = {
  size: number;
  quality: HqQuality;
  tone: Tone;
  /** 장면 중 카메라·배경·조명·그림자만. 모델(회전·팬·색·표정·자세)은 glb 에 구워져 온다 */
  scene: Pick<SceneState, "distance" | "fov" | "pan" | "background" | "light" | "shadow">;
};

/** 브리지가 받은 요청을 검사한다. 모양이 틀리면 이유를 던진다 */
export function parseHqRequest(raw: unknown): HqRequest {
  const o = raw as Partial<HqRequest> | null;
  if (!o || typeof o !== "object" || !o.scene || !o.tone) throw new Error("요청 모양이 틀려요");
  const num = (v: unknown, name: string) => {
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${name} 가 숫자가 아니에요`);
    return v;
  };
  if (!(EXPORT_SIZES as readonly number[]).includes(o.size as number)) throw new Error(`size 는 ${EXPORT_SIZES.join(", ")} 중 하나여야 해요`);
  if (o.quality !== "fast" && o.quality !== "final") throw new Error("quality 는 fast 또는 final 이에요");
  if (!TONE_MAPPINGS.includes(o.tone.mapping)) throw new Error("모르는 톤매핑이에요");
  const exposure = clamp(num(o.tone.exposure, "exposure"), 0.05, 8);
  const s = o.scene;
  if (!(s.light in WEB_LIGHTS)) throw new Error("모르는 조명이에요");
  const bg = s.background;
  if (!bg || (bg.mode !== "transparent" && !(bg.mode === "solid" && /^#[0-9a-fA-F]{6}$/.test(bg.color)))) throw new Error("배경이 틀려요");
  return {
    size: o.size as number,
    quality: o.quality,
    tone: { mapping: o.tone.mapping, exposure },
    scene: {
      distance: clamp(num(s.distance, "distance"), LIMITS.distance.min, LIMITS.distance.max),
      fov: clamp(num(s.fov, "fov"), LIMITS.fov.min, LIMITS.fov.max),
      pan: { x: clamp(num(s.pan?.x, "pan.x"), LIMITS.pan.min, LIMITS.pan.max), y: clamp(num(s.pan?.y, "pan.y"), LIMITS.pan.min, LIMITS.pan.max) },
      background: bg,
      light: s.light,
      shadow: clamp(num(s.shadow, "shadow"), LIMITS.shadow.min, LIMITS.shadow.max),
    },
  };
}

/** scripts/hq_render.py 에 넘기는 값(Blender 쪽은 계산 없이 그대로 쓴다) */
export function blenderParams(req: HqRequest) {
  const { scene, tone } = req;
  return {
    size: req.size,
    samples: HQ_SAMPLES[req.quality],
    distance: scene.distance,
    fov: scene.fov,
    pan: scene.pan,
    floorY: FLOOR_Y,
    lights: hqLights(scene.light),
    tone: { mapping: tone.mapping, exposure: tone.exposure * HQ_EXPOSURE_CAL },
    background: scene.background.mode === "solid" ? scene.background.color : null,
    shadowGain: scene.shadow / SHADOW_BASE,
    ellipse: hqEllipse(scene.distance, scene.fov, scene.pan),
  };
}
