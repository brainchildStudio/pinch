import { describe, expect, test } from 'vitest'
import { addVersion, adopt, cellView, counts, firstDone, newPack, packOfChar, pendingIds, readPacks, redrawIds, setCell, stepStates, toggleChosen, unlocked, usableIds, writePacks, type Pack } from './pack.ts'

const ORDER = ['a', 'b', 'c', 'd', 'e']
const mk = (): Pack => newPack({ id: 'pack0001', name: '예시 팩', prefix: 'ex', char: { key: 'c1', name: '예시', thumb: null }, version: { url: '/m.glb', note: '', at: 1 }, at: 1 })
const done = (p: Pack, id: string, model = 1) => setCell(p, id, { status: 'done', model, kb: 40, kbStill: 9 })
const choose = (p: Pack, ids: string[]) => ids.reduce(toggleChosen, p)

describe('칸 상태', () => {
  test('채택 버전과 같은 때 뽑은 칸만 사용, 바뀌면 모델 바뀜', () => {
    let p = choose(mk(), ['a', 'b', 'c'])
    p = done(done(p, 'a'), 'b')
    expect(cellView(p, 'a')).toBe('done')
    expect(counts(p, ORDER)).toMatchObject({ chosen: 3, usable: 2, idle: 1, stale: 0 })
    p = addVersion(p, { url: '/m2.glb', note: '팔 길게', at: 2 })
    expect(p.adopted).toBe(2)
    expect(cellView(p, 'a')).toBe('stale')
    expect(counts(p, ORDER)).toMatchObject({ usable: 0, stale: 2, drawn: 2 })
    expect(usableIds(p, ORDER)).toEqual([])
  })
  test('이전 버전을 다시 채택하면 그 때 뽑은 칸이 되살아난다', () => {
    let p = done(choose(mk(), ['a']), 'a')
    p = adopt(addVersion(p, { url: '/m2.glb', note: '', at: 2 }), 1)
    expect(cellView(p, 'a')).toBe('done')
    expect(adopt(p, 9).adopted).toBe(1)
  })
  test('고르지 않은 칸은 세지 않는다', () => {
    const p = done(mk(), 'a')
    expect(counts(p, ORDER).chosen).toBe(0)
    expect(usableIds(p, ORDER)).toEqual([])
  })
  test('다시 뽑을 칸: 실패, 모델 바뀜, 마음에 안 듦', () => {
    let p = choose(mk(), ['a', 'b', 'c', 'd'])
    p = setCell(done(done(done(p, 'a'), 'b'), 'c'), 'd', { status: 'failed', error: 'x' })
    p = setCell(p, 'b', { flag: true })
    expect(redrawIds(p, ORDER)).toEqual(['b', 'd'])
    p = addVersion(p, { note: '', at: 3 })
    expect(redrawIds(p, ORDER)).toEqual(['a', 'b', 'c', 'd'])
    expect(counts(p, ORDER).flagged).toBe(1)
  })
  test('안 뽑은 칸만 남은 종', () => {
    const p = done(choose(mk(), ['a', 'b', 'c']), 'a')
    expect(pendingIds(p, ORDER)).toEqual(['b', 'c'])
  })
  test('먼저 뽑을 칸이 모두 끝나면 3종 먼저 끝', () => {
    let p = choose(mk(), ['a', 'b', 'c', 'd'])
    expect(firstDone(p, ['a', 'b', 'c'])).toBe(false)
    p = done(done(done(p, 'a'), 'b'), 'c')
    expect(firstDone(p, ['a', 'b', 'c'])).toBe(true)
    expect(firstDone(p, [])).toBe(false)
  })
})

describe('팩 제외', () => {
  test('제외한 칸은 팩에 안 들어가고 다시 뽑을 칸에도 안 뜸', () => {
    let p = done(done(choose(mk(), ['a', 'b']), 'a'), 'b')
    p = setCell(setCell(p, 'a', { skip: true }), 'b', { flag: true })
    expect(usableIds(p, ORDER)).toEqual(['b'])
    expect(counts(p, ORDER)).toMatchObject({ usable: 1, skipped: 1, drawn: 2 })
    expect(redrawIds(p, ORDER)).toEqual(['b'])
    p = setCell(p, 'a', { flag: true })
    expect(redrawIds(p, ORDER)).toEqual(['b'])
  })
})

describe('단계 잠금', () => {
  test('고르기 전에는 5단계가 잠기고 뽑으면 열린다', () => {
    let p: Pack | null = null
    expect(stepStates(p, 1, ORDER)).toEqual(['now', 'lock', 'lock', 'lock', 'lock'])
    p = mk()
    expect(unlocked(p, 3, ORDER)).toBe(true)
    expect(unlocked(p, 4, ORDER)).toBe(false)
    p = choose(p, ['a'])
    expect(stepStates(p, 3, ORDER)).toEqual(['done', 'done', 'now', 'next', 'lock'])
    p = done(p, 'a')
    expect(unlocked(p, 5, ORDER)).toBe(true)
  })
  test('캐릭터 하나에 팩 하나', () => {
    expect(packOfChar([mk()], 'c1')?.id).toBe('pack0001')
    expect(packOfChar([mk()], 'zz')).toBeUndefined()
  })
})

describe('저장', () => {
  const fake = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
  }
  test('쓰고 읽으면 같다, 뽑는 중이던 칸은 대기로', () => {
    const s = fake()
    writePacks([setCell(choose(mk(), ['a', 'b']), 'a', { status: 'running' })], s)
    const back = readPacks(s)
    expect(back).toHaveLength(1)
    expect(back[0].cells.a.status).toBe('idle')
  })
  test('깨진 저장값은 빈 목록', () => {
    const s = fake()
    s.setItem('pinch:packs', '{not json')
    expect(readPacks(s)).toEqual([])
    s.setItem('pinch:packs', JSON.stringify([{ id: '../x' }, { nope: 1 }]))
    expect(readPacks(s)).toEqual([])
  })
})
