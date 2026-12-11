import { describe, expect, test } from 'vitest'
import { holeCell, holeLine, holeScore, holeView, holesOf } from '../src/lib/holes.ts'
import { STOP_HOLE, rawMaskOf, reached, shouldStop, totalScore, type Img } from '../src/lib/sheet.ts'
import { solidMask } from '../src/lib/colorScore.ts'

/** 200x200. 반지름 R 노란 원판 가운데에 반지름 hole 의 구멍. 시트는 흰 바탕, 모델은 구멍과 바탕이 투명 */
function disc(hole: number, alpha: boolean, hx = 100): Img {
  const data = new Uint8Array(200 * 200 * 4)
  for (let y = 0; y < 200; y++)
    for (let x = 0; x < 200; x++) {
      const on = Math.hypot(x - 100, y - 100) <= 80 && Math.hypot(x - hx, y - 100) > hole
      data.set(on ? [240, 190, 40, 255] : alpha ? [0, 0, 0, 0] : [255, 255, 255, 255], (y * 200 + x) * 4)
    }
  return { w: 200, h: 200, data }
}

describe('구멍 뽑기', () => {
  test('원판 가운데 구멍을 뽑고, 바깥 바탕은 구멍이 아니다', () => {
    const { holes, filled } = holesOf(solidMask(disc(40, true)))
    const share = holes.on.reduce((p, q) => p + q, 0) / filled
    expect(share).toBeGreaterThan(0.2) // (40/80)^2 = 0.25
    expect(share).toBeLessThan(0.3)
    expect(holesOf(solidMask(disc(0, true))).holes.on.some((v) => v)).toBe(false)
  })
  test('시트 마스크도 같은 구멍을 뽑는다(흰 바탕)', () => {
    const { holes } = holesOf(rawMaskOf(disc(40, false)))
    expect(holes.on.reduce((p, q) => p + q, 0)).toBeGreaterThan(300)
  })
})

describe('구멍 점수', () => {
  test('같은 구멍은 1 에 가깝다', () => {
    expect(holeView(disc(40, false), disc(40, true)).score).toBeGreaterThan(0.95)
  })
  test('구멍 넓이가 절반이면 기준 아래, 넓이 비가 글로 나온다', () => {
    const v = holeView(disc(40, false), disc(28, true)) // 넓이 (28/40)^2 = 0.49
    expect(v.ratio).toBeGreaterThan(0.45)
    expect(v.ratio).toBeLessThan(0.55)
    expect(v.score!).toBeLessThan(STOP_HOLE)
    expect(holeLine(v, v.score)).toContain('0.49배')
    expect(holeLine(v, v.score)).toContain('작음')
  })
  test('구멍이 크기만 비슷하고 자리가 어긋나도 걸린다', () => {
    expect(holeView(disc(20, false), disc(20, true, 130)).score!).toBeLessThan(STOP_HOLE)
  })
  test('구멍이 없는 모델이면 0 점', () => {
    expect(holeView(disc(40, false), disc(0, true)).score).toBe(0)
  })
  test('시트에 구멍이 없으면 건너뛴다(기본 통과), 모델에 큰 구멍이 생기면 깎는다', () => {
    const skip = holeView(disc(0, false), disc(0, true))
    expect(skip.score).toBeNull()
    expect(holeLine(skip, skip.score)).toBe('')
    const bad = holeView(disc(0, false), disc(60, true))
    expect(bad.score!).toBeLessThan(STOP_HOLE)
    expect(holeLine(bad, bad.score)).toContain('시트에는 구멍이 없는데')
  })
  test('판정은 지정한 시점의 가장 낮은 값, 다 건너뛰면 null', () => {
    const good = holeView(disc(40, false), disc(40, true))
    const bad = holeView(disc(40, false), disc(28, true))
    expect(holeScore([good, bad], [0]).score).toBe(good.score)
    expect(holeScore([good, bad], [0, 1]).score).toBe(bad.score)
    const skip = holeView(disc(0, false), disc(0, true))
    expect(holeScore([skip], [0]).score).toBeNull()
  })
  test('비교 칸 그림은 칸 크기 그대로', () => {
    const c = holeCell(disc(40, false), disc(28, true), 64)
    expect([c.w, c.h, c.data.length]).toEqual([64, 64, 64 * 64 * 4])
  })
})

describe('멈춤 조건에 구멍', () => {
  test('구멍 점수가 기준 아래면 다른 점수가 높아도 안 멈춘다', () => {
    expect(reached(0.92, 0.9, 0.99, undefined, undefined, undefined, STOP_HOLE - 0.01)).toBe(false)
    expect(reached(0.92, 0.9, 0.99, undefined, undefined, undefined, STOP_HOLE)).toBe(true)
    expect(reached(0.92, 0.9, 0.99, undefined, undefined, undefined, null)).toBe(true)
    expect(shouldStop(0.92, 0.9, 0.99, 1, 3, undefined, undefined, 0.5)).toBe(false)
    expect(shouldStop(0.92, 0.9, 0.99, 3, 3, undefined, undefined, 0.5)).toBe(true)
  })
  test('종합 점수는 구멍이 있을 때만 평균에 든다', () => {
    expect(totalScore(0.9, 0.6, 0.9)).toBe(0.8)
    expect(totalScore(0.9, 0.6, 0.9, 0.5)).toBe(0.725)
    expect(totalScore(0.9, 0.6, 0.9, null)).toBe(0.8)
  })
})
