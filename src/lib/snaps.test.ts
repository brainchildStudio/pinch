import { describe, expect, test } from 'vitest'
import { DEFAULT_STATE } from './scene.ts'
import { addVersion, filterLib, lastAi, versionsOf, type LibItem, type Snap } from './snaps.ts'

const snap = (id: string, at: number, over: Partial<Snap> = {}, dist = 5.5): Snap => ({ id, type: 'version', source: 'manual', name: id, label: id, at, state: { ...DEFAULT_STATE, distance: dist }, thumb: null, ...over })

describe('버전 목록', () => {
  test('같은 장면·출처가 이어지면 넣지 않는다', () => {
    const a = addVersion([], snap('a', 1)).list
    expect(addVersion(a, snap('b', 2)).list).toHaveLength(1)
    expect(addVersion(a, snap('c', 2, { source: 'ai' })).list).toHaveLength(2)
  })
  test('한도를 넘으면 오래된 버전을 떨구고 장면 저장은 남긴다', () => {
    let list: Snap[] = [snap('s', 0, { type: 'scene', source: 'scene' })]
    let dropped: Snap[] = []
    for (let i = 1; i <= 5; i++) {
      const r = addVersion(list, snap(`v${i}`, i, {}, 3 + i), 3)
      list = r.list
      dropped = dropped.concat(r.dropped)
    }
    expect(versionsOf(list).map((v) => v.id)).toEqual(['v5', 'v4', 'v3'])
    expect(list.some((s) => s.id === 's')).toBe(true)
    expect(dropped.map((d) => d.id)).toEqual(['v1', 'v2'])
  })
  test('lastAi 는 가장 최근 AI 버전', () => {
    const list = [snap('a', 1, { source: 'ai', before: DEFAULT_STATE }, 4), snap('b', 2, {}, 5), snap('c', 3, { source: 'ai', before: DEFAULT_STATE }, 6)]
    expect(lastAi(list)?.id).toBe('c')
    expect(lastAi([snap('m', 1)])).toBeUndefined()
  })
})

describe('보관함 걸러내기', () => {
  const now = 40 * 86_400_000
  const items: LibItem[] = [
    { key: 'a', kind: 'icon', name: 'Rocket', thumb: null, finishes: ['clay', 'gloss'], at: now - 3600_000 },
    { key: 'b', kind: 'candidate', name: 'Heart', thumb: null, finishes: ['clay'], at: now - 3 * 86_400_000 },
    { key: 'c', kind: 'scene', name: 'rocket scene', thumb: null, finishes: ['glass'], at: now - 20 * 86_400_000 },
    { key: 'd', kind: 'icon', name: 'Old', thumb: null, finishes: ['clay'], at: null },
  ]
  const base = { q: '', kind: 'all', finish: 'all', range: 'all' } as const
  test('검색어', () => expect(filterLib(items, { ...base, q: 'rocket' }, now).map((i) => i.key)).toEqual(['a', 'c']))
  test('종류와 결', () => {
    expect(filterLib(items, { ...base, kind: 'icon' }, now).map((i) => i.key)).toEqual(['a', 'd'])
    expect(filterLib(items, { ...base, finish: 'gloss' }, now).map((i) => i.key)).toEqual(['a'])
  })
  test('기간은 날짜를 모르는 항목을 뺀다', () => {
    expect(filterLib(items, { ...base, range: 'day' }, now).map((i) => i.key)).toEqual(['a'])
    expect(filterLib(items, { ...base, range: 'week' }, now).map((i) => i.key)).toEqual(['a', 'b'])
    expect(filterLib(items, base, now).map((i) => i.key)).toEqual(['a', 'b', 'c', 'd'])
  })
})
