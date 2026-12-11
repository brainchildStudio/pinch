import { describe, expect, test } from 'vitest'
import { clusterColors, colorCell, colorName, colorRegions, colorScore, colorView, normalizeColors, regionLine, solidMask } from './colorScore.ts'
import { composeBoard, rawMaskOf, reached, shouldStop, totalScore, type Img } from './sheet.ts'

type Rect = [x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]]
const GREEN: [number, number, number] = [79, 177, 110]
const PINK: [number, number, number] = [223, 126, 181]
/** 흰 바탕(시트) 또는 투명 바탕(렌더)에 색 네모를 차례로 칠한 그림 */
function paint(w: number, h: number, rects: Rect[], clear = false): Img {
  const data = new Uint8Array(w * h * 4).fill(clear ? 0 : 255)
  for (const [x0, y0, x1, y1, c] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * w + x) * 4)
  return { w, h, data }
}
/** 초록 상자에 분홍 세로 리본. len 은 리본이 위에서 내려오는 길이 */
const gift = (len: number, clear = false) => paint(100, 100, [[20, 10, 80, 90, GREEN], [44, 10, 56, 10 + len, PINK]], clear)

describe('색 묶음', () => {
  test('색 둘을 면적 큰 순서로 나누고 음영은 같은 묶음으로 본다', () => {
    const img = paint(100, 100, [[20, 10, 80, 90, GREEN], [20, 60, 80, 90, [60, 140, 85]], [44, 10, 56, 90, PINK]])
    const c = clusterColors(normalizeColors(img, rawMaskOf(img)))
    expect(c.clusters.length).toBe(2)
    expect(colorName(c.clusters[0].hex)).toBe('초록')
    expect(colorName(c.clusters[1].hex)).toBe('분홍')
    expect(c.clusters[0].share).toBeCloseTo(0.8, 1)
  })
  test('물체에 둘러싸인 바탕(고리 구멍)은 색 영역으로 세지 않고, 둘러싸인 흰 부품은 센다', () => {
    const YELLOW: [number, number, number] = [233, 182, 39]
    // 노란 고리 안쪽이 바탕색 그대로 뚫려 있음
    const ring = paint(100, 100, [[20, 20, 80, 80, YELLOW], [40, 40, 60, 60, [255, 255, 255]]])
    const raw = rawMaskOf(ring)
    expect(raw.on[50 * 100 + 50]).toBe(0)
    expect(clusterColors(normalizeColors(ring, raw)).clusters.length).toBe(1)
    // 구멍이 같은 모델과 견주면 1, 구멍을 메운 모델은 깎인다
    const model = (hole: boolean) => paint(100, 100, [[20, 20, 80, 80, YELLOW], ...(hole ? [[40, 40, 60, 60, [0, 0, 0]] as Rect] : [])], true)
    const open = model(true)
    for (let y = 40; y < 60; y++) for (let x = 40; x < 60; x++) open.data[(y * 100 + x) * 4 + 3] = 0
    expect(colorView(ring, open).iou).toBe(1)
    expect(colorView(ring, model(false)).iou).toBeLessThan(0.9)
    // 오프화이트 부품(#f4f4f4)은 바탕보다 어두워 부품으로 남는다
    const label = paint(100, 100, [[20, 20, 80, 80, YELLOW], [40, 40, 60, 60, [244, 244, 244]]])
    expect(rawMaskOf(label).on[50 * 100 + 50]).toBe(1)
    expect(clusterColors(normalizeColors(label, rawMaskOf(label))).clusters.length).toBe(2)
  })
  test('흰색과 회색은 밝기로 갈린다', () => {
    const img = paint(100, 100, [[20, 10, 80, 50, [244, 244, 244]], [20, 50, 80, 90, [150, 150, 150]]], true)
    expect(clusterColors(normalizeColors(img, solidMask(img))).clusters.length).toBe(2)
    expect(colorName('#f4f4f4')).toBe('흰색')
    expect(colorName('#969696')).toBe('회색')
    expect(colorName('#1f562c')).toBe('진한 초록')
  })
  test('렌더 그림자(검고 반투명)는 물체로 세지 않는다', () => {
    const img = gift(80, true)
    for (let y = 90; y < 96; y++) for (let x = 10; x < 90; x++) img.data.set([0, 0, 0, 120], (y * 100 + x) * 4)
    expect(solidMask(img).on.reduce((a, b) => a + b, 0)).toBe(60 * 80)
  })
})

describe('색 영역 겹침', () => {
  test('같은 그림은 1, 색이 조금 달라도 같은 부품이면 짝이 된다', () => {
    expect(colorView(gift(80), gift(80, true)).iou).toBe(1)
    const tinted = paint(100, 100, [[20, 10, 80, 90, [93, 175, 116]], [44, 10, 56, 90, [216, 133, 184]]], true)
    const d = colorView(gift(80), tinted)
    expect(d.iou).toBe(1)
    expect(d.regions[1].modelHex).toBe('#d885b8')
  })
  test('실루엣은 같아도 리본이 짧으면 분홍 영역 점수가 낮고 빠진 자리가 아래로 나온다', () => {
    const d = colorView(gift(80), gift(35, true))
    const pink = d.regions.find((r) => r.name === '분홍')!
    expect(pink.iou).toBeLessThan(0.5)
    expect(pink.miss).toBeGreaterThan(0.5)
    expect(pink.missAt).toContain('아래')
    expect(d.iou).toBeLessThan(0.9)
    expect(d.iou).toBeGreaterThan(pink.iou)
    const line = regionLine(d)
    expect(line).toContain('분홍')
    expect(line).toContain('빠진 곳')
    expect(line).not.toContain(String.fromCharCode(0x2014))
  })
  test('모델에 없는 색 영역은 0 점, 모델에만 있는 색 묶음은 평균을 깎는다', () => {
    const plain = paint(100, 100, [[20, 10, 80, 90, GREEN]], true)
    const d = colorView(gift(80), plain)
    expect(d.regions.find((r) => r.name === '분홍')).toMatchObject({ iou: 0, modelHex: null })
    expect(regionLine(d)).toContain('모델에 이 색 영역이 없음')
    const extra = colorRegions(normalizeColors(plain, solidMask(plain)), normalizeColors(gift(80, true), solidMask(gift(80, true))))
    expect(extra.iou).toBeLessThan(extra.regions[0].iou)
  })
  test('시점 평균과 비교판 넷째 칸', () => {
    const details = [colorView(gift(80), gift(80, true)), colorView(gift(80), gift(35, true))]
    const s = colorScore(details)
    expect(s.views[0]).toBe(1)
    expect(s.mean).toBeCloseTo((1 + s.views[1]) / 2, 2)
    expect(s.regions.length).toBe(2)
    const cell = colorCell(details[1], 64)
    expect([cell.w, cell.h]).toEqual([64, 64])
    const board = composeBoard([gift(80), gift(80)], [gift(80, true), gift(35, true)], 64, { extra: [details.map((d) => colorCell(d, 64))] })
    expect([board.w, board.h]).toEqual([256, 128])
    // 리본이 빠진 자리(아래 가운데)는 진한 분홍, 맞은 자리(위 가운데)는 연한 분홍
    const px = (x: number, y: number) => Array.from(cell.data.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 3))
    expect(px(32, 50)[0]).toBeLessThan(px(32, 12)[0])
  })
})

describe('멈춤 기준', () => {
  test('실루엣과 색 영역이 둘 다 넘어야 멈춘다', () => {
    expect(reached(0.91, 0.75)).toBe(true)
    expect(reached(0.91, 0.5)).toBe(false)
    expect(reached(0.8, 0.9)).toBe(false)
    expect(reached(0.91, null)).toBe(true)
    expect(shouldStop(0.91, 0.5, null, 1)).toBe(false)
    expect(shouldStop(0.91, 0.5, null, 3)).toBe(true)
    expect(shouldStop(0.91, 0.75, null, 1)).toBe(true)
    expect(totalScore(0.9, 0.6)).toBe(0.75)
    expect(totalScore(0.9, undefined)).toBe(0.9)
  })
  test('색상이 다른 단색 모델은 모양이 같아도 깎이고, 음영 차이는 안 깎인다', () => {
    const sheet = paint(100, 100, [[20, 20, 80, 80, [233, 182, 39]]])
    const model = (c: [number, number, number]) => paint(100, 100, [[20, 20, 80, 80, c]], true)
    expect(colorView(sheet, model([226, 183, 66])).iou).toBeGreaterThan(0.95)
    const wrong = colorView(sheet, model([157, 142, 226]))
    expect(wrong.iou).toBe(0)
    expect(wrong.regions[0].match).toBe(0)
    expect(regionLine(wrong)).toContain('색이 다름: 시트 노랑, 모델 보라')
  })

})
