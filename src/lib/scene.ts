// 장면 상태와 그 한계값. 화면, AI 동작, 내보내기가 모두 이 모양을 쓴다.

export type Rotation = { x: number; y: number; z: number };
export type LightId = "soft" | "studio" | "rim";
export type Background = { mode: "transparent" } | { mode: "solid"; color: string };
export type Finish = "clay" | "gloss" | "glass";
/** 캐릭터의 재질 결. original 은 glb 에 든 재질 그대로 */
export type CharFinish = "original" | Finish;
export type Pan = { x: number; y: number };

export type SceneState = {
  assetId: string;
  rotation: Rotation;
  distance: number;
  fov: number;
  background: Background;
  light: LightId;
  finish: Finish;
  charFinish: CharFinish;
  /** 화면 이동(월드 단위). 0,0 이 원위치 */
  pan: Pan;
  /** 주색 바꾸기. 빈 문자열이면 파일 색 그대로 */
  tint: string;
  /** 마스코트 표정(face.ts 의 FACES id). 표정 부품이 없는 파일에는 쓰이지 않음 */
  face: string;
};

export const LIMITS = {
  rotation: { min: -180, max: 180 },
  distance: { min: 2.5, max: 12 },
  fov: { min: 15, max: 60 },
  pan: { min: -6, max: 6 },
} as const;

export const EXPORT_SIZES = [512, 1024, 2048] as const;
export type ExportSize = (typeof EXPORT_SIZES)[number];

export type PresetId = "front" | "three-quarter" | "side" | "back" | "top";
export const PRESETS: { id: PresetId; label: string; rotation: Rotation }[] = [
  { id: "front", label: "정면", rotation: { x: 0, y: 0, z: 0 } },
  { id: "three-quarter", label: "3/4", rotation: { x: 8, y: 35, z: 0 } },
  { id: "side", label: "옆", rotation: { x: 0, y: 90, z: 0 } },
  { id: "back", label: "뒤", rotation: { x: 0, y: 180, z: 0 } },
  { id: "top", label: "위에서", rotation: { x: 90, y: 0, z: 0 } },
];

export const LIGHTS: { id: LightId; label: string }[] = [
  { id: "soft", label: "부드러운 빛" },
  { id: "studio", label: "스튜디오" },
  { id: "rim", label: "뒤쪽 빛" },
];

export const FINISHES: { id: Finish; label: string }[] = [
  { id: "clay", label: "클레이" },
  { id: "gloss", label: "글로시" },
  { id: "glass", label: "글래스" },
];

export const CHAR_FINISHES: { id: CharFinish; label: string }[] = [{ id: "original", label: "원본" }, ...FINISHES];

export const DEFAULT_STATE: SceneState = {
  assetId: "boomchi",
  rotation: { x: 0, y: 0, z: 0 },
  distance: 5.5,
  fov: 32,
  background: { mode: "transparent" },
  light: "soft",
  finish: "clay",
  charFinish: "original",
  pan: { x: 0, y: 0 },
  tint: "",
  face: "smile",
};

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export const clampRotation = (n: number) => clamp(n, LIMITS.rotation.min, LIMITS.rotation.max);

/** 회전을 -180..180 로 감는다. 드래그로 여러 바퀴 돌려도 슬라이더 범위에 머물게 한다. */
export function wrapDegrees(n: number): number {
  const m = (((n + 180) % 360) + 360) % 360;
  return m - 180;
}

/** 현재 회전이 프리셋과 같으면 그 id, 아니면 null */
export function matchPreset(r: Rotation): PresetId | null {
  const hit = PRESETS.find((p) => p.rotation.x === Math.round(r.x) && p.rotation.y === Math.round(r.y) && p.rotation.z === Math.round(r.z));
  return hit ? hit.id : null;
}

/** 내보내기 파일명의 각도 부분. 프리셋이면 이름, 아니면 y35x8z0 꼴 */
export function angleSlug(r: Rotation): string {
  const preset = matchPreset(r);
  if (preset) return preset;
  const f = (n: number) => String(Math.round(n)).replace("-", "m");
  return `y${f(r.y)}x${f(r.x)}z${f(r.z)}`;
}

export const exportFileName = (assetId: string, r: Rotation) => `${assetId}-${angleSlug(r)}.png`;
