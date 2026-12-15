// 캐릭터 팩 한 개의 상태: 버전, 고른 감정, 칸별 진행. 규칙만 두고 화면과 저장 방식은 모른다.
import type { Pose } from './emotions.ts'
import type { Crop } from './sticker.ts'
import { PACK_ID } from './sticker.ts'

export type Step = 1 | 2 | 3 | 4 | 5
export const STEPS: Step[] = [1, 2, 3, 4, 5]
export type CellStatus = 'idle' | 'running' | 'done' | 'failed'
/** 화면에 보이는 칸 상태. stale 은 「모델 바뀜」: 뽑은 뒤 채택 버전이 바뀐 칸 */
export type CellView = 'idle' | 'running' | 'done' | 'failed' | 'stale'

export type Cell = { status: CellStatus; model?: number; kb?: number; kbStill?: number; error?: string; flag?: boolean; skip?: boolean; at?: number }
/** 한 버전이 쓰는 모델 파일. url 은 주소로 읽는 것, key 는 이 기기에 가져온 파일 */
export type Version = { n: number; url?: string; key?: string; note: string; at: number }
/** 감정별로 이 팩에서만 바꾼 값. 프리셋 파일은 건드리지 않는다 */
export type Tweak = { pose?: Partial<Pose>; face?: string; prop?: string | null }
export type Pack = {
  id: string
  name: string
  prefix: string
  char: { key: string; name: string; thumb: string | null }
  /** 그림에서 만든 캐릭터면 AI 작업 번호. 같이 고치기가 이어서 쓴다 */
  runId?: string
  versions: Version[]
  adopted: number
  presetName: string | null
  chosen: string[]
  cells: Record<string, Cell>
  crop?: Crop
  tweaks?: Record<string, Tweak>
  updated: number
}

const STORE = 'pinch:packs'
const NO_CELL: Cell = { status: 'idle' }

export const newPackId = (): string => Math.random().toString(36).slice(2, 10).padEnd(8, '0')

export function newPack(o: { id: string; name: string; prefix: string; char: Pack['char']; version: Omit<Version, 'n'>; runId?: string; at: number }): Pack {
  return { id: o.id, name: o.name, prefix: o.prefix, char: o.char, runId: o.runId, versions: [{ ...o.version, n: 1 }], adopted: 1, presetName: null, chosen: [], cells: {}, updated: o.at }
}

export const cellOf = (p: Pack, id: string): Cell => p.cells[id] ?? NO_CELL

export function cellView(p: Pack, id: string): CellView {
  const c = cellOf(p, id)
  if (c.status === 'done' && c.model !== p.adopted) return 'stale'
  return c.status
}

export type Counts = { chosen: number; usable: number; skipped: number; stale: number; failed: number; idle: number; running: number; flagged: number; drawn: number }

/** 고른 감정만 센다. usable = 팩에 들어가는 칸, drawn = 뽑은 칸(제외 포함) */
export function counts(p: Pack, order: readonly string[]): Counts {
  const c: Counts = { chosen: 0, usable: 0, skipped: 0, stale: 0, failed: 0, idle: 0, running: 0, flagged: 0, drawn: 0 }
  for (const id of order) {
    if (!p.chosen.includes(id)) continue
    c.chosen++
    const v = cellView(p, id)
    if (v === 'done') cellOf(p, id).skip ? c.skipped++ : c.usable++
    else if (v === 'stale') c.stale++
    else if (v === 'failed') c.failed++
    else if (v === 'running') c.running++
    else c.idle++
    if (v === 'done' || v === 'stale') c.drawn++
    if (cellOf(p, id).flag) c.flagged++
  }
  return c
}

/** 팩에 들어갈 감정(순서는 프리셋 순서) */
export const usableIds = (p: Pack, order: readonly string[]): string[] => order.filter((id) => p.chosen.includes(id) && cellView(p, id) === 'done' && !cellOf(p, id).skip)

/** 아직 안 뽑은 칸(남은 종 뽑기) */
export const pendingIds = (p: Pack, order: readonly string[]): string[] => order.filter((id) => p.chosen.includes(id) && cellView(p, id) === 'idle')

/** 다시 뽑을 칸: 실패, 모델 바뀜, 마음에 안 듦 표시 */
export const redrawIds = (p: Pack, order: readonly string[]): string[] =>
  order.filter((id) => {
    if (!p.chosen.includes(id)) return false
    const v = cellView(p, id)
    return v === 'failed' || v === 'stale' || (v === 'done' && !cellOf(p, id).skip && !!cellOf(p, id).flag)
  })

/** 3종 먼저 뽑기가 끝났나: 먼저 뽑을 칸이 모두 뽑혔고(실패 없이) */
export const firstDone = (p: Pack, first: readonly string[]): boolean => first.length > 0 && first.every((id) => !p.chosen.includes(id) || cellView(p, id) === 'done')

export function setCell(p: Pack, id: string, patch: Partial<Cell>, at = Date.now()): Pack {
  return { ...p, cells: { ...p.cells, [id]: { ...cellOf(p, id), ...patch } }, updated: at }
}

export function toggleChosen(p: Pack, id: string): Pack {
  return { ...p, chosen: p.chosen.includes(id) ? p.chosen.filter((x) => x !== id) : [...p.chosen, id], updated: Date.now() }
}

/** 같이 고친 새 버전을 더하고 바로 채택한다. 채택이 바뀌면 이미 뽑은 칸은 stale 이 된다(자동으로 다시 뽑지 않는다) */
export function addVersion(p: Pack, v: Omit<Version, 'n'>): Pack {
  const n = Math.max(0, ...p.versions.map((x) => x.n)) + 1
  return { ...p, versions: [...p.versions, { ...v, n }], adopted: n, updated: Date.now() }
}

export function adopt(p: Pack, n: number): Pack {
  return p.versions.some((v) => v.n === n) ? { ...p, adopted: n, updated: Date.now() } : p
}

export const adoptedVersion = (p: Pack): Version => p.versions.find((v) => v.n === p.adopted) ?? p.versions[0]

/** 캐릭터 하나에 팩 하나 */
export const packOfChar = (packs: readonly Pack[], charKey: string): Pack | undefined => packs.find((p) => p.char.key === charKey)

export function unlocked(p: Pack | null, step: Step, order: readonly string[]): boolean {
  if (step === 1) return true
  if (!p) return false
  if (step <= 3) return p.versions.length > 0
  if (step === 4) return p.chosen.length > 0
  return usableIds(p, order).length > 0
}

export type StepState = 'now' | 'done' | 'next' | 'lock'
export function stepStates(p: Pack | null, cur: Step, order: readonly string[]): StepState[] {
  return STEPS.map((s) => (s === cur ? 'now' : !unlocked(p, s, order) ? 'lock' : s < cur ? 'done' : 'next'))
}

// ---- 저장(이 기기) ----
type Store = Pick<Storage, 'getItem' | 'setItem'>

const okCell = (c: unknown): c is Cell => typeof c === 'object' && c !== null && ['idle', 'running', 'done', 'failed'].includes((c as Cell).status)

/** 깨진 항목은 버린다. 뽑는 중이던 칸은 화면이 새로 열렸으니 대기로 돌린다 */
export function readPacks(store: Store | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): Pack[] {
  if (!store) return []
  try {
    const raw = JSON.parse(store.getItem(STORE) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw
      .filter((p): p is Pack => typeof p === 'object' && p !== null && PACK_ID.test((p as Pack).id) && Array.isArray((p as Pack).versions) && (p as Pack).versions.length > 0 && Array.isArray((p as Pack).chosen) && typeof (p as Pack).cells === 'object')
      .map((p) => ({ ...p, cells: Object.fromEntries(Object.entries(p.cells).filter(([, c]) => okCell(c)).map(([id, c]) => [id, c.status === 'running' ? { ...c, status: 'idle' as const } : c])) }))
  } catch {
    return []
  }
}

export function writePacks(packs: readonly Pack[], store: Store | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  try {
    store?.setItem(STORE, JSON.stringify(packs))
  } catch {
    /* 저장소 막힘: 이번 방문만 */
  }
}

/** 이 팩에서 바꾼 값을 프리셋 감정 위에 덮는다 */
export function withTweak<E extends { id: string; pose: Pose; face: string; prop: string | null }>(p: Pack, e: E): E {
  const t = p.tweaks?.[e.id]
  return t ? { ...e, pose: { ...e.pose, ...t.pose }, face: t.face ?? e.face, prop: t.prop === undefined ? e.prop : t.prop } : e
}

/** 값을 바꾸면 이미 뽑은 칸은 다시 뽑을 칸(표시)이 된다 */
export function setTweak(p: Pack, id: string, patch: Tweak, reset = false): Pack {
  const cur = reset ? {} : p.tweaks?.[id] ?? {}
  const next: Tweak = { ...cur, ...patch, pose: patch.pose ? { ...cur.pose, ...patch.pose } : cur.pose }
  const tweaks = { ...p.tweaks, [id]: next }
  if (reset) delete tweaks[id]
  const c = p.cells[id]
  const cells = c?.status === 'done' ? { ...p.cells, [id]: { ...c, flag: true } } : p.cells
  return { ...p, tweaks, cells, updated: Date.now() }
}
