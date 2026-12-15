import { describe, expect, test } from 'vitest'
import { parsePreset, type Preset } from './emotions.ts'
import { cleanPrefix, framesFor, hasProp, motionName, parseStickerRequest, stillName, stickerSpec, zipName } from './sticker.ts'

const p = parsePreset({ name: 'x', emotions: [{ id: 'hi', label: '인사', pose: { armL: 40, armR: 90, head: 5 }, face: 'joy', prop: 'gift' }, { id: 'odd', label: '특이', prop: 'wand', exclaim: true }] })
const preset = (p.ok ? p.preset : null) as Preset
const roles = { armL: 'ArmL', armR: 'ArmR', head: 'Head' }

describe('프레임 만들기', () => {
  test('네 프레임이고 이름은 id-번호', () => {
    const f = framesFor(preset.emotions[0], preset, roles)
    expect(f.map((x) => x.name)).toEqual(['hi-1', 'hi-2', 'hi-3', 'hi-4'])
    expect(f.every((x) => x.face === 'joy')).toBe(true)
  })
  test('오른팔은 거울 부호, 팔 축 z 기본', () => {
    const f = framesFor(preset.emotions[0], preset, roles)[0]
    expect(f.bones).toEqual({ ArmL: [0, 0, 40], ArmR: [0, 0, -90], Head: [0, 0, 5] })
  })
  test('움직임: 웅크림과 살짝 뜸', () => {
    const f = framesFor(preset.emotions[0], preset, roles)
    expect(f[0].scale).toBeUndefined()
    expect(f[1].scale).toEqual([1.04, 1.04, 0.93])
    expect(f[2].loc).toEqual([0, 0, 0.14])
  })
  test('모델에 없는 부위는 건너뛴다', () => {
    expect(Object.keys(framesFor(preset.emotions[0], preset, { head: 'Head' })[0].bones)).toEqual(['Head'])
    expect(framesFor(preset.emotions[0], preset, {})[0].bones).toEqual({})
  })
  test('소품은 라이브러리에 있을 때만 붙고 없으면 비운다', () => {
    expect(framesFor(preset.emotions[0], preset, roles)[0].props?.[0].kind).toBe('gift')
    expect(framesFor(preset.emotions[1], preset, roles)[0].props).toBeUndefined()
    expect(hasProp('wand')).toBe(false)
    expect(hasProp(null)).toBe(true)
    expect(framesFor(preset.emotions[1], preset, roles)[0].exclaim).toBeDefined()
  })
  test('프리셋의 프레임 값이 기본 움직임보다 앞선다', () => {
    const q = parsePreset({ name: 'x', emotions: [{ id: 'a', label: 'a', pose: { armL: 10 }, frames: [{}, { scale: [1, 1, 1] }, { pose: { armL: 50 }, face: 'wow' }, {}] }] })
    const f = framesFor((q as { preset: Preset }).preset.emotions[0], (q as { preset: Preset }).preset, roles)
    expect(f[1].scale).toEqual([1, 1, 1])
    expect(f[2].bones.ArmL).toEqual([0, 0, 50])
    expect(f[2].face).toBe('wow')
  })
})

describe('파일 이름', () => {
  test('머리말을 정리하고 이름 규칙을 지킨다', () => {
    expect(cleanPrefix(' My Pack!! ')).toBe('my-pack')
    expect(cleanPrefix('팩')).toBe('sticker')
    expect(motionName('sol', 'hi')).toBe('sol-hi.webp')
    expect(stillName('sol', 'hi')).toBe('sol-hi-still.webp')
    expect(zipName('sol', 15)).toBe('sol-pack-15.zip')
  })
})

describe('브리지 요청 검사', () => {
  const body = () => ({ pack: 'abcd1234', version: 2, roles, stickers: [stickerSpec(preset.emotions[0], preset, roles)] })
  test('정상 요청은 기본값을 채워 통과', () => {
    const r = parseStickerRequest(body())
    expect(r).toMatchObject({ pack: 'abcd1234', version: 2, size: 640, samples: 64 })
    expect(r.stickers[0].frames).toHaveLength(4)
  })
  test('경로가 섞인 팩 번호, 모르는 소품, 범위 밖 값은 거절', () => {
    expect(() => parseStickerRequest({ ...body(), pack: '../x' })).toThrow()
    expect(() => parseStickerRequest({ ...body(), version: 0 })).toThrow()
    expect(() => parseStickerRequest({ ...body(), roles: { head: '../h' } })).toThrow()
    const bad = body()
    ;(bad.stickers[0].frames[0] as { props: unknown }).props = [{ kind: 'rm', attach: 'hands', off: [0, 0, 0], scale: 1 }]
    expect(() => parseStickerRequest(bad)).toThrow()
    const far = body()
    far.stickers[0].frames[0].scale = [9, 9, 9]
    expect(() => parseStickerRequest(far)).toThrow()
    expect(() => parseStickerRequest({ ...body(), stickers: [] })).toThrow()
  })
  test('프레임이 네 장이 아니거나 이름이 어긋나면 거절', () => {
    const b = body()
    b.stickers[0].frames.pop()
    expect(() => parseStickerRequest(b)).toThrow()
    const c = body()
    c.stickers[0].frames[1].name = 'other-2'
    expect(() => parseStickerRequest(c)).toThrow()
  })
  test('자르기 값은 받는다', () => {
    expect(parseStickerRequest({ ...body(), crop: { side: 600, cx: 320, cy: 336 } }).crop).toEqual({ side: 600, cx: 320, cy: 336 })
  })
})
