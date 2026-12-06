import { describe, expect, test } from 'vitest'
import { autofix, openChecks, runChecks, scoreOf } from './checks.ts'
import { DEFAULT_STATE } from './scene.ts'

const palette = ['#f4f4f4', '#0e0e0e', '#00a061']
const sevs = (s = DEFAULT_STATE, size = 1024) => Object.fromEntries(runChecks(s, size, palette).map((c) => [c.id, c.sev]))

describe('3D 점검', () => {
  test('기본 장면은 모두 통과해 100점', () => {
    const c = runChecks(DEFAULT_STATE, 1024, palette)
    expect(openChecks(c)).toEqual([])
    expect(scoreOf(c)).toBe(100)
  })
  test('기준 밖 배경은 꼭 고칠 것, 기준 색과 투명은 통과', () => {
    expect(sevs({ ...DEFAULT_STATE, background: { mode: 'solid', color: '#ff00ff' } }).bg).toBe('err')
    expect(sevs({ ...DEFAULT_STATE, background: { mode: 'solid', color: '#F4F4F4' } }).bg).toBe('ok')
    expect(sevs({ ...DEFAULT_STATE, background: { mode: 'transparent' } }).bg).toBe('ok')
  })
  test('정면이 아니면 살펴볼 것', () => {
    expect(sevs({ ...DEFAULT_STATE, rotation: { x: 8, y: 35, z: 0 } }).front).toBe('warn')
  })
  test('그림자 0.4 까지 통과, 0.41 부터 살펴볼 것', () => {
    expect(sevs({ ...DEFAULT_STATE, shadow: 0.4 }).shadow).toBe('ok')
    expect(sevs({ ...DEFAULT_STATE, shadow: 0.41 }).shadow).toBe('warn')
  })
  test('내보내기 1024 미만은 꼭 고칠 것', () => {
    expect(sevs(DEFAULT_STATE, 512).size).toBe('err')
    expect(sevs(DEFAULT_STATE, 2048).size).toBe('ok')
  })
  test('점수는 꼭 고칠 것 -10, 살펴볼 것 -7', () => {
    expect(scoreOf(runChecks({ ...DEFAULT_STATE, shadow: 0.6 }, 512, palette))).toBe(83)
  })
  test('안전한 고침은 걸린 것만 되돌려 100점이 된다', () => {
    const bad = { ...DEFAULT_STATE, shadow: 0.9, rotation: { x: 0, y: 90, z: 0 }, background: { mode: 'solid' as const, color: '#123456' } }
    const r = autofix(bad, 512, palette)
    expect(r.fixed).toBe(4)
    expect(scoreOf(runChecks(r.state, r.size, palette))).toBe(100)
    expect(r.state.background).toEqual({ mode: 'solid', color: '#f4f4f4' })
    expect(autofix(DEFAULT_STATE, 1024, palette).fixed).toBe(0)
  })
})
