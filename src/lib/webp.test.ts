import { describe, expect, test } from 'vitest'
import { allOk, checkMotion, readWebp } from './webp.ts'
import { STICKER } from './sticker.ts'

const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >> (8 * i)) & 255)
const chunk = (tag: string, body: number[]) => [...[...tag].map((c) => c.charCodeAt(0)), ...le(body.length, 4), ...body, ...(body.length % 2 ? [0] : [])]

/** 규격 확인용으로 머리글만 흉내 낸 움직이는 webp. 프레임 그림은 비어 있다 */
function anim(size: number, ms: number[], loop = 0): Uint8Array {
  const parts = [
    ...chunk('VP8X', [0x12, 0, 0, 0, ...le(size - 1, 3), ...le(size - 1, 3)]),
    ...chunk('ANIM', [0, 0, 0, 0, ...le(loop, 2)]),
    ...ms.flatMap((d) => chunk('ANMF', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...le(d, 3), 0, ...new Array(8).fill(0)])),
  ]
  const body = [...'WEBP'].map((c) => c.charCodeAt(0)).concat(parts)
  return new Uint8Array([...[...'RIFF'].map((c) => c.charCodeAt(0)), ...le(body.length, 4), ...body])
}

describe('webp 읽기', () => {
  test('크기, 프레임 시간, 반복을 읽는다', () => {
    const info = readWebp(anim(320, [320, 260, 320, 260]))
    expect(info).toMatchObject({ width: 320, height: 320, frames: 4, durations: [320, 260, 320, 260], loop: 0, animated: true })
  })
  test('규격에 맞으면 모두 통과', () => {
    const c = checkMotion(readWebp(anim(320, [320, 260, 320, 260]))!, STICKER)
    expect(allOk(c)).toBe(true)
  })
  test('어긋난 항목만 꺼진다', () => {
    const c = checkMotion(readWebp(anim(256, [320, 260, 320]))!, STICKER)
    expect(c).toMatchObject({ size: false, frames: false, times: false, kb: true })
    expect(checkMotion(readWebp(anim(320, [320, 260, 320, 260], 3))!, STICKER).loop).toBe(false)
  })
  test('webp 가 아니면 null', () => {
    expect(readWebp(new Uint8Array(40))).toBeNull()
    expect(readWebp(new Uint8Array([1, 2]))).toBeNull()
  })
})
