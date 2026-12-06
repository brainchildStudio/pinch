import { t } from '../i18n/index.ts'
// 고정 자세. 마스코트 glb 는 뼈 이름이 같고(Root, Hips, Spine, Head, ArmL/R, LegL/R) 클립도 같은 이름이라,
// 자세 = 클립 한 프레임을 얼린 것 + 머리·몸통 뼈 보정(회전 도, 엉덩이 들기). 팔다리 뼈는 모델마다 기준 회전이 달라 건드리지 않고 클립 값만 쓴다.
export type BoneName = 'Head' | 'Spine' | 'Hips'
export type PoseDef = {
  id: string
  label: string
  /** 얼릴 클립 이름과 시각(초) */
  clip: string
  time: number
  /** 기준 회전 위에 곱하는 보정, 도 [x, y, z] */
  bones?: Partial<Record<BoneName, readonly [number, number, number]>>
  /** 엉덩이를 위로 올리는 양(뼈 단위) */
  lift?: number
}

export const POSES: readonly PoseDef[] = [
  { id: 'wave', get label() { return t('pose.wave') }, clip: 'Wave', time: 0.45 },
  { id: 'cheer', get label() { return t('pose.cheer') }, clip: 'Cheer', time: 0.4 },
  { id: 'jump', get label() { return t('pose.jump') }, clip: 'Jump', time: 0.33, lift: 0.12 },
  { id: 'run', get label() { return t('pose.run') }, clip: 'Run', time: 0.13 },
  { id: 'walk', get label() { return t('pose.walk') }, clip: 'Walk', time: 0.4 },
  { id: 'dance', get label() { return t('pose.dance') }, clip: 'Dance', time: 0.3 },
  { id: 'curious', get label() { return t('pose.curious') }, clip: 'Look', time: 0.69 },
  { id: 'lookup', get label() { return t('pose.lookup') }, clip: 'Idle', time: 0, bones: { Head: [-22, 0, 0], Spine: [-4, 0, 0] } },
  { id: 'shy', get label() { return t('pose.shy') }, clip: 'Idle', time: 0, bones: { Head: [18, 0, -12], Spine: [6, 0, 0] } },
]

export const POSE_IDS: readonly string[] = POSES.map((p) => p.id)

export const poseById = (id: string): PoseDef | undefined => POSES.find((p) => p.id === id)

/** 이 모델에서 쓸 수 있는 자세. 클립 이름이 다 있어야 한다(뼈 없는 모델은 클립도 없어 빈 배열) */
export const availablePoses = (clipNames: readonly string[]): PoseDef[] => POSES.filter((p) => clipNames.includes(p.clip))

/** 장면 값에 든 자세를 이 모델에서 실제로 쓸 수 있는 것으로 풀어낸다. 없거나 못 쓰면 null(기본 자세) */
export const resolvePose = (id: string, clipNames: readonly string[]): PoseDef | null => {
  const p = poseById(id)
  return p && clipNames.includes(p.clip) ? p : null
}
