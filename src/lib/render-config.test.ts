import { describe, expect, test } from 'vitest'
import { FLOOR_Y, HQ_EXPOSURE_CAL, HQ_SAMPLES, TONE, blenderParams, hqEllipse, hqLights, parseHqRequest, type HqRequest } from './render-config.ts'
import { DEFAULT_STATE, hqFileName } from './scene.ts'

const req = (over: Partial<HqRequest['scene']> = {}, extra: Partial<HqRequest> = {}): HqRequest => {
  const s = DEFAULT_STATE
  return { size: 1024, quality: 'fast', tone: { mapping: TONE.mapping, exposure: TONE.exposure }, scene: { distance: s.distance, fov: s.fov, pan: s.pan, background: s.background, light: s.light, shadow: s.shadow, ...over }, ...extra }
}

describe('render-config', () => {
  test('soft 조명은 시안 (d)안 값 그대로', () => {
    expect(hqLights('soft')).toEqual({ world: 0.45, key: 1000, fill: 200, rim: 450 })
  })
  test('studio 와 rim 은 웹 세기 비율대로', () => {
    expect(hqLights('studio')).toEqual({ world: 0.34, key: 2000, fill: 257.14, rim: 1350 })
    expect(hqLights('rim')).toEqual({ world: 0.23, key: 500, fill: 57.14, rim: 3000 })
  })
  test('시안 구도에서 접지 타원은 시안 값(0.5, 0.83, 0.42, 0.10)', () => {
    const e = hqEllipse(5.5, 32, { x: 0, y: 0 })
    expect(e.cx).toBeCloseTo(0.5, 6)
    expect(e.cy).toBeCloseTo(0.8234, 3)
    expect(e.rx).toBeCloseTo(0.42, 6)
    expect(e.ry).toBeCloseTo(0.1, 6)
  })
  test('가까이 가면 타원이 커지고, 팬을 올리면 위로 간다', () => {
    expect(hqEllipse(4, 32, { x: 0, y: 0 }).rx).toBeGreaterThan(0.42)
    expect(hqEllipse(5.5, 32, { x: 0, y: 1 }).cy).toBeLessThan(hqEllipse(5.5, 32, { x: 0, y: 0 }).cy)
    expect(hqEllipse(5.5, 32, { x: 1, y: 0 }).cx).toBeGreaterThan(0.5)
  })
  test('Blender 값: 샘플, 노출 배율, 그림자 곱, 배경', () => {
    const p = blenderParams(req({ background: { mode: 'solid', color: '#ffeedd' }, shadow: 0.6 }, { quality: 'final' }))
    expect(p.samples).toBe(HQ_SAMPLES.final)
    expect(p.tone.exposure).toBeCloseTo(TONE.exposure * HQ_EXPOSURE_CAL, 6)
    expect(p.tone.mapping).toBe(TONE.mapping)
    expect(p.shadowGain).toBeCloseTo(2, 6)
    expect(p.background).toBe('#ffeedd')
    expect(p.floorY).toBe(FLOOR_Y)
    expect(blenderParams(req()).background).toBeNull()
    expect(blenderParams(req({ shadow: 0 })).shadowGain).toBe(0)
  })
  test('요청 검사: 모양이 틀리면 던지고 범위는 맞춘다', () => {
    expect(() => parseHqRequest(null)).toThrow()
    expect(() => parseHqRequest({ ...req(), size: 999 })).toThrow('size')
    expect(() => parseHqRequest({ ...req(), quality: 'ultra' })).toThrow('quality')
    expect(() => parseHqRequest({ ...req(), tone: { mapping: 'Filmic', exposure: 1 } })).toThrow('톤')
    expect(() => parseHqRequest(req({ background: { mode: 'solid', color: 'red' } }))).toThrow('배경')
    expect(() => parseHqRequest(req({ light: 'disco' as never }))).toThrow('조명')
    expect(parseHqRequest(req({ distance: 99, shadow: 7 })).scene).toMatchObject({ distance: 12, shadow: 1 })
  })
  test('고퀄 파일명', () => {
    expect(hqFileName('menchi', { x: 0, y: 0, z: 0 })).toBe('menchi-front-hq.png')
    expect(hqFileName('bell', { x: 8, y: 35, z: 0 })).toBe('bell-three-quarter-hq.png')
    expect(hqFileName('bell', { x: 3, y: -20, z: 0 })).toBe('bell-ym20x3z0-hq.png')
  })
})
