import { describe, expect, test } from 'vitest'
import { parsePreset, type Emotion } from './emotions.ts'
import { adopt, addVersion, cellView, newPack, setCell, toggleChosen, type Pack } from './pack.ts'
import { applyResult, batchIds, buildRequest, cropFor, failRunning, markRunning, missingProps } from './packFlow.ts'
import { hasProp } from './sticker.ts'
import example from '../../docs/presets/example.json'

const preset = (() => {
  const r = parsePreset(example)
  if (!r.ok) throw new Error('example')
  return r.preset
})()
const ems: Emotion[] = preset.emotions
const base = (): Pack => {
  let p = newPack({ id: 'abcd1234', name: 'x', prefix: 'x', char: { key: 'c', name: 'c', thumb: null }, version: { note: '', at: 1, url: '/a.glb' }, at: 1 })
  for (const e of ems) p = toggleChosen(p, e.id)
  return p
}
const ok = (id: string, kb = 20) => ({ id, ok: true, kb, kbStill: 5 })

describe('팩 뽑기 규칙', () => {
  test('3종 먼저는 기본 3종 중 아직 안 뽑은 칸, 나머지는 남은 종', () => {
    const p = base()
    expect(batchIds(p, ems, 'first')).toEqual(['wave', 'cheer', 'gift'])
    const q = applyResult(markRunning(p, ['wave', 'cheer', 'gift']), [ok('wave'), ok('cheer'), ok('gift')], 1, { side: 400, cx: 1, cy: 2 }, false)
    expect(batchIds(q, ems, 'first')).toEqual(['oops'])
    expect(batchIds(q, ems, 'rest')).toEqual(['oops'])
  })
  test('기본 3종을 하나도 안 골랐으면 고른 것 앞 3칸', () => {
    let p = base()
    for (const id of ['wave', 'cheer', 'gift']) p = toggleChosen(p, id)
    expect(batchIds(p, ems, 'first')).toEqual(['oops'])
  })
  test('결과가 칸에 들어가고 실패는 실패로 남는다', () => {
    const p = applyResult(markRunning(base(), ['wave', 'oops']), [ok('wave', 33), { id: 'oops', ok: false, error: 'x' }], 1, undefined, false)
    expect(cellView(p, 'wave')).toBe('done')
    expect(p.cells.wave.kb).toBe(33)
    expect(cellView(p, 'oops')).toBe('failed')
    expect(batchIds(p, ems, 'redo')).toEqual(['oops'])
  })
  test('채택 버전이 바뀌면 뽑은 칸은 모델 바뀜이고 자르기 값도 버린다', () => {
    let p = applyResult(markRunning(base(), ['wave']), [ok('wave')], 1, { side: 400, cx: 1, cy: 2 }, false)
    expect(cropFor(p)).toEqual({ side: 400, cx: 1, cy: 2 })
    p = addVersion(p, { note: 'n', at: 2, url: '/b.glb' })
    expect(cellView(p, 'wave')).toBe('stale')
    expect(cropFor(p)).toBeUndefined()
    expect(batchIds(p, ems, 'redo')).toEqual(['wave'])
    p = adopt(p, 1)
    expect(cellView(p, 'wave')).toBe('done')
  })
  test('이미 있던 자르기 값은 이번 배치가 덮지 않는다', () => {
    const p = applyResult(setCell(base(), 'wave', { status: 'running' }), [ok('wave')], 1, { side: 999, cx: 0, cy: 0 }, true)
    expect(p.crop).toBeUndefined()
  })
  test('응답이 오지 않은 뽑는 중 칸만 실패로 돌린다', () => {
    const p = failRunning(markRunning(base(), ['wave', 'oops']), ['wave', 'oops'], 'busy')
    expect(p.cells.wave.error).toBe('busy')
    expect(cellView(failRunning(applyResult(markRunning(base(), ['wave']), [ok('wave')], 1, undefined, false), ['wave'], 'x'), 'wave')).toBe('done')
  })
  test('소품이 라이브러리에 없는 감정을 알려 준다', () => {
    expect(missingProps([{ ...ems[0], prop: 'unicorn' }, { ...ems[1], prop: 'gift' }], hasProp)).toEqual([{ id: ems[0].id, prop: 'unicorn' }])
  })
  test('요청은 고른 칸만 4프레임으로 담는다', () => {
    const req = buildRequest({ pack: base(), emotions: ems, ids: ['wave', 'nope'], preset, roles: { armL: 'ArmL', armR: 'ArmR', head: 'Head' }, version: 1 })
    expect(req.stickers.map((s) => s.id)).toEqual(['wave'])
    expect(req.stickers[0].frames).toHaveLength(4)
    expect(req.pack).toBe('abcd1234')
  })
})

describe('감정별 값 바꾸기', () => {
  test('바꾼 값은 프리셋 위에 덮이고 뽑은 칸은 다시 뽑을 칸이 된다', async () => {
    const { setTweak, withTweak } = await import('./pack.ts')
    let p = applyResult(markRunning(base(), ['wave']), [ok('wave')], 1, undefined, false)
    p = setTweak(p, 'wave', { pose: { armL: 90 }, face: 'wow' })
    const e = withTweak(p, ems[0])
    expect(e.pose.armL).toBe(90)
    expect(e.pose.armR).toBe(ems[0].pose.armR)
    expect(e.face).toBe('wow')
    expect(batchIds(p, ems, 'redo')).toEqual(['wave'])
    p = setTweak(p, 'wave', {}, true)
    expect(withTweak(p, ems[0])).toEqual(ems[0])
  })
})
