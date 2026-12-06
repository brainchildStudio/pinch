import { describe, expect, test } from 'vitest'
import { applyPreset, makePreset, matchesPreset, readPresets, stripLocked } from './presets.ts'
import { DEFAULT_STATE } from './scene.ts'

const s = { ...DEFAULT_STATE, finish: 'glass' as const, light: 'rim' as const, tint: '#ff0000', rotation: { x: 8, y: 35, z: 0 } }

describe('세트 프리셋', () => {
  test('만들고 덮으면 자산과 표정은 두고 나머지를 옮긴다', () => {
    const p = makePreset('p1', '  My   set ', s)
    expect(p.name).toBe('My set')
    const out = applyPreset({ ...DEFAULT_STATE, assetId: 'bell', face: 'wink' }, p.values)
    expect(out.assetId).toBe('bell')
    expect(out.face).toBe('wink')
    expect(out.finish).toBe('glass')
    expect(out.rotation).toEqual({ x: 8, y: 35, z: 0 })
    expect(matchesPreset(out, p.values)).toBe(true)
  })
  test('프리셋은 원본 장면과 참조를 공유하지 않는다', () => {
    const p = makePreset('p1', 'a', s)
    const out = applyPreset(DEFAULT_STATE, p.values)
    out.rotation.y = 99
    expect(p.values.rotation.y).toBe(35)
  })
  test('잠기면 잠긴 값 변경만 걸러진다', () => {
    expect(stripLocked({ assetId: 'x', light: 'soft', rotation: { x: 0, y: 0, z: 0 } }, true)).toEqual({ assetId: 'x' })
    expect(stripLocked({ light: 'soft' }, false)).toEqual({ light: 'soft' })
  })
  test('읽기: 깨진 값은 빈 값, 없는 프리셋 잠금은 풀림', () => {
    expect(readPresets('x').list).toEqual([])
    const p = makePreset('p1', 'a', s)
    expect(readPresets({ list: [p], active: 'p1', locked: true }).locked).toBe(true)
    expect(readPresets({ list: [p], active: 'zz', locked: true })).toMatchObject({ active: null, locked: false })
    expect(readPresets({ list: [{ id: 'q', name: 'n', values: { light: 'rim' } }], active: null, locked: false }).list[0].values.distance).toBe(DEFAULT_STATE.distance)
  })
})
