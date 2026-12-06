import { describe, expect, it } from 'vitest'
import { AXIS_ENDS, dragDistance, dragPan, dragRotation, lerpRotation, projectAxis } from './gizmo.ts'
import { LIMITS, PRESETS, matchPreset } from './scene.ts'

describe('기즈모 계산', () => {
  it('끝 원은 그 끝이 카메라를 보게 한다', () => {
    for (const e of AXIS_ENDS) {
      const p = projectAxis(e.rotation, e.axis, e.sign)
      expect(p.depth).toBeCloseTo(1, 5)
      expect(Math.abs(p.x) + Math.abs(p.y)).toBeCloseTo(0, 5)
    }
  })
  it('정면, 옆, 뒤, 위에서는 각도 프리셋과 같은 값', () => {
    const by = (id: string) => AXIS_ENDS.find((e) => e.id === id)!.rotation
    expect(matchPreset(by('+z'))).toBe('front')
    expect(matchPreset(by('-x'))).toBe('side')
    expect(matchPreset(by('-z'))).toBe('back')
    expect(matchPreset(by('+y'))).toBe('top')
    expect(by('-x')).toEqual(PRESETS.find((p) => p.id === 'side')!.rotation)
  })
  it('정면에서 X 는 오른쪽, Y 는 위쪽', () => {
    const r = { x: 0, y: 0, z: 0 }
    expect(projectAxis(r, 'x', 1)).toMatchObject({ x: 1, y: 0 })
    expect(projectAxis(r, 'y', 1)).toMatchObject({ x: 0, y: 1 })
  })
  it('끌기는 화면 끌기 회전과 같은 비율이고 -180..180 에 머문다', () => {
    expect(dragRotation({ x: 0, y: 0, z: 5 }, 20, 10)).toEqual({ x: 5, y: 10, z: 5 })
    expect(dragRotation({ x: 0, y: 170, z: 0 }, 40, 0).y).toBe(-170)
  })
  it('위로 끌면 확대, 한계를 넘지 않는다', () => {
    expect(dragDistance(5.5, -30)).toBeLessThan(5.5)
    expect(dragDistance(5.5, 30)).toBeGreaterThan(5.5)
    expect(dragDistance(3, -1000)).toBe(LIMITS.distance.min)
    expect(dragDistance(11, 1000)).toBe(LIMITS.distance.max)
  })
  it('손 끌기: 오른쪽으로 끌면 x 가 늘고 아래로 끌면 y 가 준다', () => {
    const p = dragPan({ pan: { x: 0, y: 0 }, distance: 5.5, fov: 32 }, 50, 50, 500)
    expect(p.x).toBeGreaterThan(0)
    expect(p.y).toBeLessThan(0)
    expect(dragPan({ pan: { x: 5.9, y: 0 }, distance: 12, fov: 60 }, 9999, 0, 100).x).toBe(LIMITS.pan.max)
  })
  it('넘어가는 중간 각도는 가까운 쪽으로 돌고 끝은 목표 그대로', () => {
    expect(lerpRotation({ x: 0, y: 170, z: 0 }, { x: 0, y: -170, z: 0 }, 0.5).y).toBe(180)
    expect(lerpRotation({ x: 0, y: 0, z: 0 }, { x: 0, y: 180, z: 0 }, 1)).toEqual({ x: 0, y: 180, z: 0 })
  })
})
