import { describe, expect, test } from 'vitest'
import { PROP_ROWS, judgedViews, proportionCell, proportionLine, proportionOf, proportionScore } from './proportion.ts'
import { STOP_PROP, composeBoard, measureMask, reached, shouldStop, totalScore, type Img, type Mask } from './sheet.ts'

/** 100칸 높이 마스크. rows 는 [시작 줄, 끝 줄, 폭] 묶음(가운데 정렬) */
function shape(rows: [y0: number, y1: number, w: number][]): Mask {
  const on = new Uint8Array(100 * 100)
  for (const [y0, y1, w] of rows) for (let y = y0; y < y1; y++) on.fill(1, y * 100 + 50 - w / 2, y * 100 + 50 + w / 2)
  return { w: 100, h: 100, on }
}
/** 뚜껑(폭 80)이 위 30칸, 몸통이 아래 70칸인 상자 */
const box = (body: number) => shape([[0, 30, 80], [30, 100, body]])

describe('높이별 폭', () => {
  test('한 줄의 폭은 그 줄에 든 픽셀 줄들의 평균', () => {
    expect(measureMask(shape([[0, 5, 40], [5, 20, 80]]), 2)).toEqual({ aspect: 4, widths: [0.75, 1] })
  })
})

describe('비율 점수', () => {
  test('같은 모양은 1, 몸통이 10% 좁으면 그 줄들이 걸린다', () => {
    expect(proportionOf(box(70), box(70)).score).toBe(1)
    const v = proportionOf(box(70), box(62))
    expect(v.sheet.slice(3)).toEqual(Array(7).fill(0.88))
    expect(v.model.slice(3)).toEqual(Array(7).fill(0.78))
    expect(v.score).toBeLessThan(STOP_PROP)
    expect(v.over[0]).toBe(0)
    expect(v.over[9]).toBe(-0.1)
  })
  test('폭이 급히 바뀌는 줄은 세로로 조금 밀려도 봐준다', () => {
    // 경계가 3칸(높이의 3%) 내려간 모델: 넷째 줄만 0.036 넓어지고, 허용(0.3 줄 x 기울기 0.12)에 들어간다
    const v = proportionOf(box(70), shape([[0, 33, 80], [33, 100, 70]]))
    expect(v.model[3]).toBeGreaterThan(v.sheet[3])
    expect(v.score).toBe(1)
  })
  test('판정 시점: 아이콘은 정면과 옆, 캐릭터는 정면', () => {
    expect(judgedViews('icon')).toEqual([0, 2])
    expect(judgedViews('char')).toEqual([0])
    const good = proportionOf(box(70), box(70))
    const bad = proportionOf(box(70), box(56))
    expect(proportionScore('icon', [good, bad, good]).score).toBe(1)
    expect(proportionScore('icon', [good, good, bad]).score).toBe(bad.score)
    expect(proportionScore('char', [good, bad, bad, bad, bad]).score).toBe(1)
  })
  test('글: 이어진 줄을 묶어 자리, 폭, 시트 값, 몇 % 좁은지', () => {
    const line = proportionLine(proportionOf(box(70), box(62)))
    expect(line).toBe('아래쪽(위에서 4~10줄) 폭 0.78, 시트 0.88, 11% 좁음')
    expect(proportionLine(proportionOf(box(70), box(70)))).toBe('줄별 폭 차이 기준 안')
    // 맨 아래 줄만 넓으면 바닥 모서리, 전체 비율이 다르면 가로/세로
    const round = shape([[0, 90, 80], [90, 100, 60]])
    expect(proportionLine(proportionOf(round, shape([[0, 100, 80]])))).toBe('맨 아래 줄 폭 1, 시트 0.75, 33% 넓음, 바닥 모서리 덜 둥긂')
    expect(proportionLine(proportionOf(box(70), shape([[0, 15, 80], [15, 50, 70]])))).toContain('전체 가로/세로 1.6, 시트 0.8, 100% 넓음')
    expect(line).not.toContain(String.fromCharCode(0x2014))
  })
  test('빈 마스크는 0 점', () => {
    expect(proportionOf(box(70), shape([])).score).toBe(0)
  })
})

describe('폭 비교 칸', () => {
  const px = (img: Img, x: number, y: number) => [...img.data.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 3)]
  test('같은 폭은 회색, 시트가 넓은 곳은 빨강, 기준을 넘은 줄에 눈금', () => {
    const v = proportionOf(box(70), box(56))
    const c = proportionCell(box(70), box(56), 100, v)
    expect([c.w, c.h]).toEqual([100, 100])
    expect(px(c, 50, 70)).toEqual([150, 150, 150])
    expect(px(c, 50 - 33, 70)).toEqual([235, 70, 70])
    expect(px(c, 50, 15)).toEqual([150, 150, 150])
    expect(px(c, 3, 70)).toEqual([40, 40, 40])
    expect(px(c, 3, 15)).toEqual([255, 255, 255])
    expect(v.over.length).toBe(PROP_ROWS)
  })
  test('비교판에 칸이 둘 더 붙는다', () => {
    const img: Img = { w: 20, h: 20, data: new Uint8Array(20 * 20 * 4).fill(255) }
    for (let y = 4; y < 16; y++) for (let x = 4; x < 16; x++) img.data.set([0, 0, 0, 255], (y * 20 + x) * 4)
    const cell: Img = { w: 32, h: 32, data: new Uint8Array(32 * 32 * 4).fill(255) }
    const board = composeBoard([img], [img], 32, { extra: [[cell], [cell]] })
    expect([board.w, board.h]).toEqual([160, 32])
  })
})

describe('멈춤 판정', () => {
  test('실루엣, 색 영역, 비율이 모두 넘어야 멈춘다', () => {
    expect(reached(0.92, 0.71, 0.96)).toBe(true)
    expect(reached(0.92, 0.71, 0.91)).toBe(false)
    expect(reached(0.92, 0.71, null)).toBe(true)
    expect(shouldStop(0.92, 0.71, 0.91, 1)).toBe(false)
    expect(shouldStop(0.92, 0.71, 0.91, 3)).toBe(true)
    expect(shouldStop(0.92, 0.71, 0.95, 1)).toBe(true)
    expect(totalScore(0.9, 0.6, 0.9)).toBe(0.8)
  })
})
