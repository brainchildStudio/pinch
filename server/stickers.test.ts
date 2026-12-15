import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseStickerRequest } from '../src/lib/sticker.ts'
import { QUALITY_STEPS, blenderArgs, blenderSpec, cwebpArgs, ffmpegArgs, img2webpArgs, missingTools, parseStickerLine, stickerDir, stickerFile } from './stickers.ts'

const frame = (id: string, i: number) => ({ name: `${id}-${i}`, face: 'smile', bones: { ArmL: [0, 0, 10] } })
const req = parseStickerRequest({ pack: 'abcd1234', version: 2, stickers: [{ id: 'wave', frames: [1, 2, 3, 4].map((i) => frame('wave', i)) }] })

describe('스티커 서버: 명령 조립', () => {
  test('img2webp 는 프레임마다 시간을 주고 무한 반복(-loop 0)으로 만든다', () => {
    const a = img2webpArgs(['a.png', 'b.png', 'c.png', 'd.png'], [320, 260, 320, 260], 75, 'o.webp')
    expect(a.slice(0, 5)).toEqual(['-lossy', '-q', '75', '-loop', '0'])
    expect(a.slice(5)).toEqual(['-d', '320', 'a.png', '-d', '260', 'b.png', '-d', '320', 'c.png', '-d', '260', 'd.png', '-o', 'o.webp'])
  })
  test('ffmpeg 는 320 정사각으로 줄이고 cwebp 는 조용히 화질 80', () => {
    expect(ffmpegArgs('i.png', 'o.png', 320)).toContain('scale=320:320:flags=lanczos')
    expect(cwebpArgs('i.png', 'o.webp')).toEqual(['-quiet', '-q', '80', 'i.png', '-o', 'o.webp'])
  })
  test('Blender 는 스크립트 뒤 -- 로 spec 과 폴더를 받는다', () => {
    expect(blenderArgs('s.py', 'spec.json', 'out')).toEqual(['-b', '-P', 's.py', '--', 'spec.json', 'out'])
  })
  test('화질 단계는 내려가기만 한다', () => {
    expect([...QUALITY_STEPS]).toEqual([...QUALITY_STEPS].sort((a, b) => b - a))
  })
  test('spec 의 모델 경로는 요청이 아니라 브리지가 넣는다', () => {
    const s = blenderSpec(req, '/x/model.glb')
    expect(s.model).toBe('/x/model.glb')
    expect(s.stickers[0].id).toBe('wave')
  })
  test('Blender 출력 줄에서 단계와 자르기 값을 읽는다', () => {
    expect(parseStickerLine('PINCHSTAGE wave')).toEqual({ stage: 'wave' })
    expect(parseStickerLine('PINCHCROP {"side": 448, "cx": 245.5, "cy": 202.96}').crop).toEqual({ side: 448, cx: 245.5, cy: 202.96 })
    expect(parseStickerLine('PINCHCROP {깨짐')).toEqual({})
    expect(parseStickerLine('PINCHCROP {"side": "a", "cx": 1, "cy": 2}')).toEqual({})
  })
  test('없는 도구 이름을 알려 준다', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pinch-stk-'))
    expect(missingTools({ blender: join(dir, 'no'), ffmpeg: dir, img2webp: dir, cwebp: join(dir, 'no2') })).toEqual(['blender', 'cwebp'])
  })
})

describe('스티커 서버: 결과 파일 주소', () => {
  test('모양이 맞는 주소만 폴더 안 파일로 바꾼다', () => {
    expect(stickerFile('/b', '/api/sticker/abcd1234/2/wave/motion.webp')).toBe(join(stickerDir('/b', 'abcd1234', 2), 'webp', 'wave.webp'))
    expect(stickerFile('/b', '/api/sticker/abcd1234/2/wave/still.webp')).toBe(join(stickerDir('/b', 'abcd1234', 2), 'webp', 'wave-still.webp'))
  })
  test('상위 폴더 이동이나 엉뚱한 이름은 막는다', () => {
    for (const p of ['/api/sticker/abcd1234/2/../../x/motion.webp', '/api/sticker/ab/2/wave/motion.webp', '/api/sticker/abcd1234/2/Wave/motion.webp', '/api/sticker/abcd1234/2/wave/other.webp', '/api/sticker/abcd1234/2/wave/motion.webp/x']) {
      expect(stickerFile('/b', p)).toBeNull()
    }
  })
})
