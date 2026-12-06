import { t } from '../i18n/index.ts'
// 보기 기즈모의 순수 계산. 카메라가 아니라 모델 각도를 바꾸는 장면에 맞춘다.
import { LIMITS, clamp, wrapDegrees, type Pan, type Rotation, type SceneState } from './scene.ts'

export type AxisId = 'x' | 'y' | 'z'
export type AxisEnd = { id: string; axis: AxisId; sign: 1 | -1; label: string; rotation: Rotation }

/** 끝 원 여섯. 그 끝이 카메라를 보게 하는 각도. 옆·정면·뒤·위에서는 각도 프리셋과 같은 값 */
export const AXIS_ENDS: AxisEnd[] = [
  { id: '+x', axis: 'x', sign: 1, get label() { return t('gz.right') }, rotation: { x: 0, y: -90, z: 0 } },
  { id: '-x', axis: 'x', sign: -1, get label() { return t('gz.side') }, rotation: { x: 0, y: 90, z: 0 } },
  { id: '+y', axis: 'y', sign: 1, get label() { return t('gz.top') }, rotation: { x: 90, y: 0, z: 0 } },
  { id: '-y', axis: 'y', sign: -1, get label() { return t('gz.bottom') }, rotation: { x: -90, y: 0, z: 0 } },
  { id: '+z', axis: 'z', sign: 1, get label() { return t('gz.front') }, rotation: { x: 0, y: 0, z: 0 } },
  { id: '-z', axis: 'z', sign: -1, get label() { return t('gz.back') }, rotation: { x: 0, y: 180, z: 0 } },
]

/** 끌기 한 번의 화면 이동(픽셀)을 각도로. 화면 끌기 회전과 같은 비율 */
export const DEG_PER_PX = 0.5

export function dragRotation(r: Rotation, dx: number, dy: number): Rotation {
  return { ...r, y: Math.round(wrapDegrees(r.y + dx * DEG_PER_PX)), x: Math.round(wrapDegrees(r.x + dy * DEG_PER_PX)) }
}

const rad = (d: number) => (d * Math.PI) / 180

/**
 * 모델 축 끝(±1)이 화면 어디에 놓이는지. 회전 순서는 뷰어와 같은 YXZ.
 * x 는 오른쪽, y 는 위쪽이 양수, depth 는 카메라 쪽이 양수.
 */
export function projectAxis(r: Rotation, axis: AxisId, sign: 1 | -1): { x: number; y: number; depth: number } {
  const v: [number, number, number] = axis === 'x' ? [sign, 0, 0] : axis === 'y' ? [0, sign, 0] : [0, 0, sign]
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rad(r.x)), Math.sin(rad(r.x)), Math.cos(rad(r.y)), Math.sin(rad(r.y)), Math.cos(rad(r.z)), Math.sin(rad(r.z))]
  // Rz, Rx, Ry 순으로 벡터에 곱한다(R = Ry * Rx * Rz)
  const a = [v[0] * cz - v[1] * sz, v[0] * sz + v[1] * cz, v[2]]
  const b = [a[0], a[1] * cx - a[2] * sx, a[1] * sx + a[2] * cx]
  const c = [b[0] * cy + b[2] * sy, b[1], -b[0] * sy + b[2] * cy]
  const z = (n: number) => Math.round(n * 1e6) / 1e6 + 0 // -0 을 0 으로
  return { x: z(c[0]), y: z(c[1]), depth: z(c[2]) }
}

/** 확대·축소 끌기: 위로 끌면 확대(거리 감소). 거리 한계 안에 머문다 */
export function dragDistance(distance: number, dy: number): number {
  const d = distance * Math.exp(dy * 0.008)
  return Math.round(clamp(d, LIMITS.distance.min, LIMITS.distance.max) * 100) / 100
}

/** 화면 이동 끌기. 화면 한 픽셀이 월드에서 얼마인지는 세로 시야 기준 */
export function dragPan(s: Pick<SceneState, 'pan' | 'distance' | 'fov'>, dx: number, dy: number, frameHeightPx: number): Pan {
  const perPx = (2 * s.distance * Math.tan(rad(s.fov) / 2)) / Math.max(frameHeightPx, 1)
  const lim = LIMITS.pan
  return { x: Math.round(clamp(s.pan.x + dx * perPx, lim.min, lim.max) * 1000) / 1000, y: Math.round(clamp(s.pan.y - dy * perPx, lim.min, lim.max) * 1000) / 1000 }
}

/** 부드럽게 넘어갈 때 중간 각도. 각 축을 가까운 쪽으로 돌고, t=1 은 목표 그대로 */
export function lerpRotation(from: Rotation, to: Rotation, t: number): Rotation {
  if (t >= 1) return { ...to }
  const f = (a: number, b: number) => Math.round(a + wrapDegrees(b - a) * t)
  return { x: f(from.x, to.x), y: f(from.y, to.y), z: f(from.z, to.z) }
}
