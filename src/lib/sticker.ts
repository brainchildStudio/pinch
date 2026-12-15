// 스티커 한 칸의 규격과 프레임 만들기, 브리지에 보내는 요청 검사. 감정 자체는 프리셋(emotions.ts)에서 온다.
import { FRAME_COUNT, type Emotion, type Preset, type Roles, type Vec3 } from './emotions.ts'

export const STICKER = { size: 320, frames: FRAME_COUNT, ms: [320, 260, 320, 260], maxKb: 150 } as const
export const RENDER = { size: 640, samples: 64 } as const
/** 라이브러리에 든 소품. 이 밖의 이름은 「소품 만들어야 함」 */
export const PROP_KINDS = ['block', 'gift', 'notebook', 'pencil', 'envelope', 'glass', 'ball'] as const
export type PropKind = (typeof PROP_KINDS)[number]
export const hasProp = (kind: string | null): boolean => kind === null || (PROP_KINDS as readonly string[]).includes(kind)

export type PropSpec = { kind: PropKind; attach: 'hands'; off: Vec3; scale: number }
export type StickerFrame = { name: string; face: string; bones: Record<string, Vec3>; loc?: Vec3; rot?: Vec3; scale?: Vec3; exclaim?: { loc: Vec3; scale: number }; props?: PropSpec[] }
export type StickerSpec = { id: string; frames: StickerFrame[] }
export type Crop = { side: number; cx: number; cy: number }

/** 기본 움직임: 숨 쉬듯 웅크렸다 살짝 뜬다. 프리셋이 프레임마다 값을 주면 그것이 앞선다 */
const MOTION: { scale: Vec3; lift: number; arm: number }[] = [
  { scale: [1, 1, 1], lift: 0, arm: 0 },
  { scale: [1.04, 1.04, 0.93], lift: 0, arm: 0 },
  { scale: [1, 1, 1], lift: 0.14, arm: 6 },
  { scale: [1.02, 1.02, 0.96], lift: 0, arm: 3 },
]

const axisVec = (axis: 'x' | 'y' | 'z', deg: number): Vec3 => (axis === 'x' ? [deg, 0, 0] : axis === 'y' ? [0, deg, 0] : [0, 0, deg])
const round = (n: number) => Math.round(n * 100) / 100

/** 감정 하나를 네 프레임의 렌더 값으로 푼다. 모델에 없는 부위(roles 에 없음)는 건너뛴다 */
export function framesFor(e: Emotion, preset: Pick<Preset, 'rig'>, roles: Roles): StickerFrame[] {
  const { rig } = preset
  return MOTION.map((m, i) => {
    const tw = e.frames?.[i]
    const pose = { ...e.pose, ...tw?.pose }
    const sign = rig.mirrorRight ? -1 : 1
    /** 팔은 올린 쪽으로 조금 더 올렸다 내린다. 오른팔은 거울 부호 */
    const arm = (v: number, s: 1 | -1, fixed: boolean) => axisVec(rig.armAxis, round((fixed ? v : v + Math.sign(v) * m.arm) * s))
    const bones: Record<string, Vec3> = {}
    if (roles.armL) bones[roles.armL] = arm(pose.armL, 1, tw?.pose?.armL !== undefined)
    if (roles.armR) bones[roles.armR] = arm(pose.armR, sign, tw?.pose?.armR !== undefined)
    if (roles.head) bones[roles.head] = axisVec(rig.headAxis, pose.head)
    const f: StickerFrame = { name: `${e.id}-${i + 1}`, face: tw?.face ?? e.face, bones }
    const loc = tw?.loc ?? (m.lift ? ([0, 0, m.lift] as Vec3) : undefined)
    if (loc) f.loc = loc
    if (tw?.rot) f.rot = tw.rot
    const scale = tw?.scale ?? (m.scale.some((x) => x !== 1) ? m.scale : undefined)
    if (scale) f.scale = scale
    if (e.exclaim) f.exclaim = { loc: [0, 0, 2.0], scale: 1 }
    if (e.prop && hasProp(e.prop)) f.props = [{ kind: e.prop as PropKind, attach: 'hands', off: [0, -0.3, -0.15], scale: 1.2 }]
    return f
  })
}

export const stickerSpec = (e: Emotion, preset: Pick<Preset, 'rig'>, roles: Roles): StickerSpec => ({ id: e.id, frames: framesFor(e, preset, roles) })

// ---- 파일 이름 ----
/** 머리말: 영문 소문자, 숫자, 하이픈만. 비면 sticker */
export const cleanPrefix = (s: string): string => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'sticker'
export const motionName = (prefix: string, id: string) => `${prefix}-${id}.webp`
export const stillName = (prefix: string, id: string) => `${prefix}-${id}-still.webp`
export const zipName = (prefix: string, n: number) => `${prefix}-pack-${n}.zip`

// ---- 브리지 요청 ----
export type StickerRequest = { pack: string; version: number; size: number; samples: number; roles: Roles; faces: Record<string, string[]>; crop?: Crop; stickers: StickerSpec[] }

const ID = /^[a-z][a-z0-9-]{0,23}$/
export const PACK_ID = /^[a-z0-9]{4,24}$/
const NAME = /^[\w.\- ]{1,64}$/
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const finite = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const vec = (v: unknown, lo: number, hi: number): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => finite(x, lo, hi))

function readFrame(f: unknown, id: string, i: number): StickerFrame {
  if (!isObj(f)) throw new Error('bad frame')
  if (f.name !== `${id}-${i + 1}`) throw new Error('bad frame name')
  if (typeof f.face !== 'string' || !NAME.test(f.face)) throw new Error('bad face')
  if (!isObj(f.bones)) throw new Error('bad bones')
  const bones: Record<string, Vec3> = {}
  for (const [k, v] of Object.entries(f.bones)) {
    if (!NAME.test(k) || !vec(v, -360, 360)) throw new Error('bad bone')
    bones[k] = v
  }
  const out: StickerFrame = { name: f.name, face: f.face, bones }
  for (const [k, lo, hi] of [['loc', -10, 10], ['rot', -360, 360], ['scale', 0.1, 5]] as const) {
    if (f[k] === undefined) continue
    const a = f[k]
    if (!vec(a, lo, hi)) throw new Error(`bad ${k}`)
    out[k] = a
  }
  if (f.exclaim !== undefined) {
    const x = f.exclaim
    if (!isObj(x) || !vec(x.loc, -10, 10) || !finite(x.scale, 0.1, 5)) throw new Error('bad exclaim')
    out.exclaim = { loc: x.loc, scale: x.scale }
  }
  if (f.props !== undefined) {
    if (!Array.isArray(f.props) || f.props.length > 3) throw new Error('bad props')
    out.props = f.props.map((p) => {
      if (!isObj(p) || !(PROP_KINDS as readonly unknown[]).includes(p.kind) || p.attach !== 'hands' || !vec(p.off, -5, 5) || !finite(p.scale, 0.1, 5)) throw new Error('bad prop')
      return { kind: p.kind as PropKind, attach: 'hands', off: p.off, scale: p.scale }
    })
  }
  return out
}

/** 화면이 보낸 스티커 요청을 검사한다. 파일 경로나 명령은 받지 않는다(모델 파일은 브리지가 정한다) */
export function parseStickerRequest(raw: unknown): StickerRequest {
  if (!isObj(raw)) throw new Error('bad body')
  if (typeof raw.pack !== 'string' || !PACK_ID.test(raw.pack)) throw new Error('bad pack')
  if (!Number.isInteger(raw.version) || (raw.version as number) < 1 || (raw.version as number) > 999) throw new Error('bad version')
  const size = raw.size === undefined ? RENDER.size : raw.size
  const samples = raw.samples === undefined ? RENDER.samples : raw.samples
  if (!finite(size, 320, 1024) || !finite(samples, 8, 128)) throw new Error('bad size')
  const roles: Roles = {}
  if (raw.roles !== undefined) {
    if (!isObj(raw.roles)) throw new Error('bad roles')
    for (const k of ['armL', 'armR', 'head', 'spine'] as const) {
      const n = raw.roles[k]
      if (n === undefined) continue
      if (typeof n !== 'string' || !NAME.test(n)) throw new Error('bad roles')
      roles[k] = n
    }
  }
  const faces: Record<string, string[]> = {}
  if (raw.faces !== undefined) {
    if (!isObj(raw.faces)) throw new Error('bad faces')
    for (const [k, list] of Object.entries(raw.faces)) {
      if (!NAME.test(k) || !Array.isArray(list) || list.length > 8 || !list.every((s) => typeof s === 'string' && NAME.test(s))) throw new Error('bad faces')
      faces[k] = list as string[]
    }
  }
  let crop: Crop | undefined
  if (raw.crop !== undefined) {
    const c = raw.crop
    if (!isObj(c) || !finite(c.side, 16, 8192) || !finite(c.cx, -8192, 8192) || !finite(c.cy, -8192, 8192)) throw new Error('bad crop')
    crop = { side: c.side, cx: c.cx, cy: c.cy }
  }
  if (!Array.isArray(raw.stickers) || !raw.stickers.length || raw.stickers.length > 20) throw new Error('bad stickers')
  const seen = new Set<string>()
  const stickers = raw.stickers.map((s): StickerSpec => {
    if (!isObj(s) || typeof s.id !== 'string' || !ID.test(s.id) || seen.has(s.id)) throw new Error('bad sticker id')
    seen.add(s.id)
    if (!Array.isArray(s.frames) || s.frames.length !== STICKER.frames) throw new Error('bad frames')
    return { id: s.id, frames: s.frames.map((f, i) => readFrame(f, s.id as string, i)) }
  })
  return { pack: raw.pack, version: raw.version as number, size, samples, roles, faces, crop, stickers }
}
