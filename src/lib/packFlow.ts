// 스티커 뽑기 한 번(배치)의 규칙: 어떤 칸을 뽑을지, 결과를 팩에 어떻게 넣을지. 화면과 브리지는 모른다.
import { cellView, pendingIds, redrawIds, setCell, usableIds, type Pack } from './pack.ts'
import { firstThree, type Emotion, type Preset, type Roles } from './emotions.ts'
import { RENDER, stickerSpec, type Crop, type StickerRequest } from './sticker.ts'

export type BatchKind = 'first' | 'rest' | 'redo'

/** 이번에 뽑을 칸. first 는 기본 3종(고른 것 중 아직 안 뽑은 것), 없으면 고른 것 앞의 3칸 */
export function batchIds(p: Pack, emotions: readonly Emotion[], kind: BatchKind): string[] {
  const order = emotions.map((e) => e.id)
  if (kind === 'rest') return pendingIds(p, order)
  if (kind === 'redo') return redrawIds(p, order)
  const pending = pendingIds(p, order)
  const base = firstThree(emotions).filter((id) => pending.includes(id))
  return base.length ? base : pending.slice(0, 3)
}

/** 칸 위치(자르기) 값은 지금 모델로 뽑은 칸이 있을 때만 이어 쓴다. 모델이 바뀌었으면 새로 잰다 */
export const cropFor = (p: Pack): Crop | undefined => (usableIds(p, Object.keys(p.cells)).length ? p.crop : undefined)

export const markRunning = (p: Pack, ids: readonly string[]): Pack => ids.reduce((acc, id) => setCell(acc, id, { status: 'running', error: undefined }), p)

export type CellOutcome = { id: string; ok: boolean; kb?: number; kbStill?: number; error?: string }

/** 브리지 결과를 팩에 넣는다. 이번 배치가 새로 잰 자르기 값은 이어 쓸 값이 없을 때만 저장한다 */
export function applyResult(p: Pack, cells: readonly CellOutcome[], model: number, crop: Crop | undefined, hadCrop: boolean): Pack {
  let next = p
  for (const c of cells) {
    next = c.ok ? setCell(next, c.id, { status: 'done', model, kb: c.kb, kbStill: c.kbStill, error: undefined, flag: false, skip: false, at: Date.now() }) : setCell(next, c.id, { status: 'failed', error: c.error })
  }
  return { ...next, crop: hadCrop ? next.crop : crop ?? next.crop }
}

/** 요청 중 응답이 오지 않은 칸을 실패로 돌린다(브리지 오류, 끊김) */
export const failRunning = (p: Pack, ids: readonly string[], error: string): Pack => ids.reduce((acc, id) => (cellView(acc, id) === 'running' ? setCell(acc, id, { status: 'failed', error }) : acc), p)

export type PropNeed = { id: string; prop: string }
/** 소품이 필요한데 라이브러리에 없는 감정은 소품 없이 뽑힌다. 화면이 「소품 만들어야 함」 으로 알린다 */
export const missingProps = (emotions: readonly Emotion[], has: (kind: string | null) => boolean): PropNeed[] => emotions.filter((e) => e.prop && !has(e.prop)).map((e) => ({ id: e.id, prop: e.prop as string }))

/** 한 배치를 브리지 요청으로 만든다 */
export function buildRequest(o: { pack: Pack; emotions: readonly Emotion[]; ids: readonly string[]; preset: Pick<Preset, 'rig' | 'faces'>; roles: Roles; version: number; crop?: Crop }): StickerRequest {
  const stickers = o.ids.map((id) => o.emotions.find((e) => e.id === id)).filter((e): e is Emotion => !!e).map((e) => stickerSpec(e, o.preset, o.roles))
  return { pack: o.pack.id, version: o.version, size: RENDER.size, samples: RENDER.samples, roles: o.roles, faces: o.preset.faces, crop: o.crop, stickers }
}
