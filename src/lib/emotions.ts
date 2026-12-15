// 감정 프리셋 읽기. 18종 감정과 이름은 저장소 밖 JSON 파일에서 온다(형식은 docs/emotion-preset.md).
// 이 파일에는 읽고 검사하는 코드만 있고, 어떤 캐릭터의 감정 목록도 들어 있지 않다.

export type Pose = { armL: number; armR: number; head: number }
export type Roles = { armL?: string; armR?: string; head?: string; spine?: string }
export type Vec3 = [number, number, number]
/** 네 프레임 중 한 장의 덮어쓰기. 빠진 값은 기본 움직임을 따른다 */
export type FrameTweak = { pose?: Partial<Pose>; scale?: Vec3; loc?: Vec3; rot?: Vec3; face?: string }
export type Emotion = { id: string; label: string; first: boolean; pose: Pose; face: string; prop: string | null; exclaim: boolean; frames?: FrameTweak[] }
export type Rig = { armAxis: 'x' | 'y' | 'z'; headAxis: 'x' | 'y' | 'z'; mirrorRight: boolean }
export type Preset = { name: string; emotions: Emotion[]; faces: Record<string, string[]>; roles: Roles; rig: Rig }

export const MAX_EMOTIONS = 40
/** 팔은 이 각도 안, 고개 기울기는 이 각도 안만 움직일 수 있다고 본다 */
export const LIMITS = { arm: 130, head: 35 } as const
/** 감정마다 네 프레임 */
export const FRAME_COUNT = 4

export type PresetError = { code: 'json' | 'shape' | 'empty' | 'many' | 'dup' | 'id' | 'label' | 'num' | 'frames'; detail?: string }
export type PresetResult = { ok: true; preset: Preset } | { ok: false; error: PresetError }

const ID = /^[a-z][a-z0-9-]{0,23}$/
const NAME = /^[\w.\- ]{1,64}$/
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const fail = (code: PresetError['code'], detail?: string): PresetResult => ({ ok: false, error: { code, detail } })
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null)

function vec3(v: unknown, lo: number, hi: number): Vec3 | null {
  if (!Array.isArray(v) || v.length !== 3) return null
  const out = v.map((x) => num(x, lo, hi))
  return out.every((x) => x !== null) ? (out as Vec3) : null
}

function readTweak(v: unknown): FrameTweak | null {
  if (!isObj(v)) return null
  const t: FrameTweak = {}
  if (v.pose !== undefined) {
    if (!isObj(v.pose)) return null
    t.pose = {}
    for (const k of ['armL', 'armR', 'head'] as const) {
      if (v.pose[k] === undefined) continue
      const n = num(v.pose[k], -360, 360)
      if (n === null) return null
      t.pose[k] = n
    }
  }
  for (const k of ['scale', 'loc', 'rot'] as const) {
    if (v[k] === undefined) continue
    const a = vec3(v[k], k === 'rot' ? -360 : -10, k === 'rot' ? 360 : 10)
    if (!a) return null
    t[k] = a
  }
  if (v.face !== undefined) {
    if (typeof v.face !== 'string' || !NAME.test(v.face)) return null
    t.face = v.face
  }
  return t
}

/** 프리셋 JSON(글 또는 이미 읽은 값)을 검사해 돌려준다. 어긋나면 이유 코드를 준다 */
export function parsePreset(raw: unknown): PresetResult {
  let v = raw
  if (typeof raw === 'string') {
    try {
      v = JSON.parse(raw)
    } catch {
      return fail('json')
    }
  }
  if (!isObj(v) || typeof v.name !== 'string' || !Array.isArray(v.emotions)) return fail('shape')
  if (!v.emotions.length) return fail('empty')
  if (v.emotions.length > MAX_EMOTIONS) return fail('many', String(MAX_EMOTIONS))
  const seen = new Set<string>()
  const emotions: Emotion[] = []
  for (const [i, e] of v.emotions.entries()) {
    if (!isObj(e)) return fail('shape', String(i + 1))
    if (typeof e.id !== 'string' || !ID.test(e.id)) return fail('id', String(e.id ?? i + 1))
    if (seen.has(e.id)) return fail('dup', e.id)
    seen.add(e.id)
    if (typeof e.label !== 'string' || !e.label.trim() || e.label.length > 20) return fail('label', e.id)
    const p = isObj(e.pose) ? e.pose : {}
    const armL = num(p.armL ?? 0, -360, 360)
    const armR = num(p.armR ?? 0, -360, 360)
    const head = num(p.head ?? 0, -360, 360)
    if (armL === null || armR === null || head === null) return fail('num', e.id)
    const face = e.face === undefined ? 'smile' : e.face
    if (typeof face !== 'string' || !NAME.test(face)) return fail('shape', e.id)
    const prop = e.prop === undefined || e.prop === null ? null : e.prop
    if (prop !== null && (typeof prop !== 'string' || !NAME.test(prop))) return fail('shape', e.id)
    let frames: FrameTweak[] | undefined
    if (e.frames !== undefined) {
      if (!Array.isArray(e.frames) || e.frames.length !== FRAME_COUNT) return fail('frames', e.id)
      frames = []
      for (const f of e.frames) {
        const tw = readTweak(f)
        if (!tw) return fail('frames', e.id)
        frames.push(tw)
      }
    }
    emotions.push({ id: e.id, label: e.label.trim(), first: e.first === true, pose: { armL, armR, head }, face, prop, exclaim: e.exclaim === true, frames })
  }
  const faces: Record<string, string[]> = {}
  if (v.faces !== undefined) {
    if (!isObj(v.faces)) return fail('shape', 'faces')
    for (const [k, list] of Object.entries(v.faces)) {
      if (!NAME.test(k) || !Array.isArray(list) || list.length > 8 || !list.every((s) => typeof s === 'string' && NAME.test(s))) return fail('shape', `faces.${k}`)
      faces[k] = list as string[]
    }
  }
  const roles: Roles = {}
  if (v.roles !== undefined) {
    if (!isObj(v.roles)) return fail('shape', 'roles')
    for (const k of ['armL', 'armR', 'head', 'spine'] as const) {
      const n = v.roles[k]
      if (n === undefined) continue
      if (typeof n !== 'string' || !NAME.test(n)) return fail('shape', `roles.${k}`)
      roles[k] = n
    }
  }
  const r = isObj(v.rig) ? v.rig : {}
  const axis = (x: unknown): 'x' | 'y' | 'z' => (x === 'x' || x === 'y' ? x : 'z')
  const rig: Rig = { armAxis: axis(r.armAxis), headAxis: axis(r.headAxis), mirrorRight: r.mirrorRight !== false }
  return { ok: true, preset: { name: v.name.trim().slice(0, 40) || 'preset', emotions, faces, roles, rig } }
}

/** 가동 범위 밖인 부분. 비어 있으면 괜찮다 */
export function poseIssues(p: Pose): (keyof Pose)[] {
  const out: (keyof Pose)[] = []
  if (Math.abs(p.armL) > LIMITS.arm) out.push('armL')
  if (Math.abs(p.armR) > LIMITS.arm) out.push('armR')
  if (Math.abs(p.head) > LIMITS.head) out.push('head')
  return out
}

/** 먼저 뽑는 3종. first 표시가 있으면 그것(최대 3), 모자라면 앞에서부터 채운다 */
export function firstThree(emotions: readonly Emotion[]): string[] {
  const marked = emotions.filter((e) => e.first).map((e) => e.id)
  const rest = emotions.map((e) => e.id).filter((id) => !marked.includes(id))
  return [...marked, ...rest].slice(0, 3)
}
