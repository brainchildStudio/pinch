// 모델의 뼈대 읽기. glb 파일 머리글만 읽어 뼈 이름을 얻고, 팔과 머리가 어느 뼈인지 이름으로 짐작한다.
import type { Roles } from './emotions.ts'

/** glb(바이너리)에서 skin 에 든 뼈 이름들. 뼈대가 없거나 읽지 못하면 빈 목록 */
export function glbBoneNames(buf: ArrayBuffer): string[] {
  try {
    const dv = new DataView(buf)
    if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) return []
    const len = dv.getUint32(12, true)
    if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + len > buf.byteLength) return []
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))) as { nodes?: { name?: string }[]; skins?: { joints?: number[] }[] }
    const joints = new Set<number>()
    for (const s of json.skins ?? []) for (const j of s.joints ?? []) joints.add(j)
    return [...joints].map((i) => json.nodes?.[i]?.name).filter((n): n is string => typeof n === 'string' && !!n)
  } catch {
    return []
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** 이름에서 왼쪽, 오른쪽을 가린다: left, right 가 들어 있거나 끝이 l, r */
const side = (raw: string): 'L' | 'R' | null => {
  const n = norm(raw)
  if (/left|(?<=[a-z])l$/.test(n)) return 'L'
  if (/right|(?<=[a-z])r$/.test(n)) return 'R'
  return null
}

const shortest = (names: string[]) => [...names].sort((a, b) => a.length - b.length)[0]

/** 뼈 이름으로 팔(왼, 오른), 머리, 허리 뼈를 짐작한다. 못 찾은 것은 비운다 */
export function findRoles(names: readonly string[]): Roles {
  const out: Roles = {}
  const arms = names.filter((n) => /arm|shoulder/i.test(n) && !/fore|lower|hand|twist/i.test(n))
  const l = arms.filter((n) => side(n) === 'L')
  const r = arms.filter((n) => side(n) === 'R')
  if (l.length) out.armL = shortest(l)
  if (r.length) out.armR = shortest(r)
  const heads = names.filter((n) => /head/i.test(n) && !/top|end/i.test(n))
  if (heads.length) out.head = shortest(heads)
  const spines = names.filter((n) => /spine|chest|torso/i.test(n))
  if (spines.length) out.spine = shortest(spines)
  return out
}

/** 사용자가 정해 준 이름이 모델에 있으면 그것을, 없으면 짐작한 이름을 쓴다 */
export function resolveRoles(names: readonly string[], given: Roles = {}): Roles {
  const guess = findRoles(names)
  const out: Roles = {}
  for (const k of ['armL', 'armR', 'head', 'spine'] as const) {
    const g = given[k]
    const pick = g && names.includes(g) ? g : guess[k]
    if (pick) out[k] = pick
  }
  return out
}

/** 감정 포즈에 필요한 세 부위가 모두 있나 */
export const skeletonOk = (roles: Roles): boolean => !!(roles.armL && roles.armR && roles.head)
