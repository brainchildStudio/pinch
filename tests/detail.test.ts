import { describe, expect, test } from 'vitest'
import { detailLines, detailMeasureText, detailOf, detailRound, detailScore, detailText } from '../src/lib/detail.ts'
import { STOP_DETAIL, reached, shouldStop, totalScore, type Mask } from '../src/lib/sheet.ts'
import { scoreLine } from '../server/sheetPrompts.ts'

/** 200x200 컵. 몸통은 x 40~140, y 20~120 의 둥근 사각형(모서리 반지름 rc). 오른쪽 손잡이는 바깥 x 180, y 40~100 의 고리(살 두께 t, 가운데 구멍) */
function mug(rc: number, t: number, barrel = 0): Mask {
  const on = new Uint8Array(200 * 200)
  const inRound = (x: number, y: number, x0: number, y0: number, x1: number, y1: number, r: number) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false
    const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x
    const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y
    return Math.hypot(x - cx, y - cy) <= r
  }
  for (let y = 0; y < 200; y++)
    for (let x = 0; x < 200; x++) {
      const bulge = barrel * Math.sin(((y - 20) / 100) * Math.PI) // 가운데만 양옆으로 부풀림
      const body = inRound(x, y, 40 - bulge, 20, 140 + bulge, 120, rc)
      const outer = inRound(x, y, 120, 40, 180, 100, 25)
      const inner = inRound(x, y, 120 + t, 40 + t, 180 - t, 100 - t, Math.max(1, 25 - t))
      on[y * 200 + x] = body || (outer && !inner) ? 1 : 0
    }
  return { w: 200, h: 200, on }
}

describe('모양 세부 실측', () => {
  const d = detailOf(mug(22, 14))!
  test('몸통 벽은 곧고, 손잡이는 오른쪽으로 튀어나온 부품으로 뺀다', () => {
    expect(d.body.slice(2, 8).every((v) => v > 0.97)).toBe(true)
    expect(d.stick?.side).toBe('right')
    expect(d.stick!.ext).toBeGreaterThan(0.3) // 손잡이가 몸통 밖으로 40/100
    expect(d.stick!.ext).toBeLessThan(0.5)
  })
  test('모서리 반지름은 높이 대비로 나온다', () => {
    expect(d.corner.top).toBeGreaterThan(0.17)
    expect(d.corner.top).toBeLessThan(0.28)
    expect(detailOf(mug(2, 14))!.corner.top).toBeLessThan(0.06)
  })
  test('구멍 둘레 살 두께는 손잡이 굵기를 따른다', () => {
    const thin = detailOf(mug(22, 7))!
    expect(d.ring!.side).toBeGreaterThan(thin.ring!.side * 1.6)
    expect(detailOf(mug(22, 14))!.ring!.up).toBeGreaterThan(0.1)
  })
  test('물체가 없으면 null, 구멍이 없으면 ring 이 null', () => {
    expect(detailOf({ w: 10, h: 10, on: new Uint8Array(100) })).toBeNull()
    const m = mug(22, 14)
    for (let y = 0; y < 200; y++) for (let x = 120; x < 200; x++) m.on[y * 200 + x] = 0
    expect(detailOf(m)!.ring).toBeNull()
  })
})

describe('모양 세부 점수와 글', () => {
  const sheet = detailOf(mug(22, 14))
  test('같은 모양은 점수 1, 글 없음', () => {
    expect(detailScore(sheet, detailOf(mug(22, 14)))!.score).toBe(1)
    expect(detailLines(sheet, detailOf(mug(22, 14)))).toEqual([])
  })
  test('각진 모서리는 모서리 점수와 글로 걸린다', () => {
    const m = detailOf(mug(2, 14))
    expect(detailScore(sheet, m)!.corner).toBeLessThan(0.8)
    expect(detailScore(sheet, m)!.score).toBeLessThan(STOP_DETAIL)
    const lines = detailLines(sheet, m)
    expect(lines.some((l) => l.includes('모서리 둥글기') && l.includes('더 각짐'))).toBe(true)
  })
  test('가는 손잡이는 손잡이 굵기 글로 걸린다', () => {
    const m = detailOf(mug(22, 7))
    expect(detailScore(sheet, m)!.ring!).toBeLessThan(0.85)
    expect(detailLines(sheet, m).some((l) => l.includes('손잡이 굵기') && l.includes('가늘어'))).toBe(true)
  })
  test('가운데가 부푼 술통은 몸통 벽 글로 걸린다', () => {
    const lines = detailLines(sheet, detailOf(mug(22, 14, 14)))
    expect(lines.some((l) => l.includes('몸통 벽'))).toBe(true)
  })
  test('시트에만 있는 손잡이는 모델에 없다고 알린다', () => {
    const m = mug(22, 14)
    for (let y = 0; y < 200; y++) for (let x = 141; x < 200; x++) m.on[y * 200 + x] = 0
    const lines = detailLines(sheet, detailOf(m))
    expect(lines.some((l) => l.includes('튀어나온 부품') && l.includes('모델에는 없음'))).toBe(true)
    expect(lines.some((l) => l.includes('구멍부터 뚫으세요'))).toBe(true)
  })
  test('첫 회차 실측 글에 몸통, 모서리, 손잡이 숫자가 들어간다', () => {
    const t = detailText('정면', sheet)
    expect(t).toContain('몸통 높이별 폭')
    expect(t).toContain('위 모서리 반지름')
    expect(t).toContain('손잡이 굵기')
    expect(detailText('정면', null)).toBe('')
  })
})

describe('회차 판정', () => {
  const ids = [0, 1, 2]
  test('정면과 옆(90도 배수 시점)만 판정하고 가장 낮은 값을 쓴다', () => {
    const pairs = ids.map(() => [mug(22, 14), mug(2, 14)] as const)
    const r = detailRound('icon', pairs)!
    expect(r.score.score).toBeLessThan(STOP_DETAIL)
    expect(r.notes.some((n) => n.startsWith('정면:'))).toBe(true)
    expect(r.notes.some((n) => n.startsWith('3/4:'))).toBe(false)
  })
  test('캐릭터는 건너뛴다', () => {
    expect(detailRound('char', [[mug(22, 14), mug(22, 14)]])).toBeNull()
  })
  test('시트 실측 글은 아이콘의 정면과 옆에만 붙는다', () => {
    const t = detailMeasureText('icon', ids.map(() => mug(22, 14)))
    expect(t).toContain('시트 모양 실측')
    expect(t).toContain('- 정면')
    expect(detailMeasureText('char', ids.map(() => mug(22, 14)))).toBe('')
  })
})

describe('멈춤 기준과 프롬프트', () => {
  test('모양 세부 점수가 낮으면 기준을 못 넘고, 없는 옛 기록은 건너뛴다', () => {
    expect(reached(0.92, 0.8, 0.96, undefined, undefined, undefined, 0.8, undefined, 0.5)).toBe(false)
    expect(reached(0.92, 0.8, 0.96, undefined, undefined, undefined, 0.8, undefined, 0.95)).toBe(true)
    expect(reached(0.92, 0.8, 0.96)).toBe(true)
    expect(shouldStop(0.92, 0.8, 0.96, 1, undefined, undefined, undefined, 0.8, 0.5)).toBe(false)
    expect(shouldStop(0.92, 0.8, 0.96, 3, undefined, undefined, undefined, 0.8, 0.5)).toBe(true)
    expect(totalScore(0.9, 0.8, 1, 0.7, 0.5)).toBeCloseTo(0.78, 2)
  })
  test('점수 글에 모양 세부 점수와 어긋남이 붙는다', () => {
    const sheet = detailOf(mug(22, 14))
    const model = detailOf(mug(2, 7))
    const r = detailRound('icon', [[mug(22, 14), mug(2, 7)], [mug(22, 14), mug(2, 7)], [mug(22, 14), mug(2, 7)]])!
    expect(sheet && model && r).toBeTruthy()
    const prop = { views: [0.9, 0.9, 0.9], score: 0.9, detail: [0, 1, 2].map(() => ({ score: 0.9, sheet: [1], model: [1], diff: [0], over: [false] })) }
    const line = scoreLine('icon', { views: [0.9, 0.9, 0.9], mean: 0.9, color: { views: [0.8, 0.8, 0.8], mean: 0.8, regions: [[], [], []] } as never, prop: prop as never, detail: r.score, detailNotes: r.notes })
    expect(line).toContain('모양 세부:')
    expect(line).toContain('모서리 둥글기')
    expect(line).toContain('손잡이 굵기')
  })
})
