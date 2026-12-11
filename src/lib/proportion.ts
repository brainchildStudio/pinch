// 비율 점수: 시트와 모델의 높이별 폭(위에서 아래로 줄, 가장 넓은 폭 = 1)을 줄마다 견준다.
// 실루엣 IoU 는 몸통이 10% 좁아도 몇 % 만 깎여서, 부위별 폭 차이를 따로 본다. 기준의 근거는 PROGRESS.md 12-11 비율 점수 절
import { STOP_WIDTH, bboxOf, measureMask, viewsOf, type Img, type Kind, type Mask } from './sheet.ts'

/** 견주는 줄 수 */
export const PROP_ROWS = 10
/** 세로 어긋남 허용: 0.3 줄(10 줄일 때 높이의 3%, 실루엣 0.9 와 같은 어긋남). 폭이 급히 바뀌는 줄(뚜껑 경계, 둥근 바닥)은 이만큼 위아래로 밀려도 봐준다 */
export const PROP_SLACK = 0.3

/** 한 시점의 결과. over 는 허용을 뺀 줄별 폭 차이(모델 - 시트, 양수 = 모델이 넓음), score = 1 - 가장 큰 |over| */
export type PropView = { score: number; sheet: number[]; model: number[]; over: number[]; aspect: number; sheetAspect: number }
export type PropScore = { views: number[]; score: number; detail: PropView[] }

const round3 = (v: number) => Math.round(v * 1000) / 1000

/** 시트 마스크와 모델 마스크의 높이별 폭 비교 */
export function proportionOf(sheet: Mask, model: Mask, rows = PROP_ROWS): PropView {
  const a = measureMask(sheet, rows)
  const b = measureMask(model, rows)
  if (!a || !b) return { score: 0, sheet: a?.widths ?? [], model: b?.widths ?? [], over: [], aspect: b?.aspect ?? 0, sheetAspect: a?.aspect ?? 0 }
  const s = a.widths
  const over = b.widths.map((w, k) => {
    const d = w - s[k]
    const slope = Math.max(k > 0 ? Math.abs(s[k] - s[k - 1]) : 0, k < rows - 1 ? Math.abs(s[k + 1] - s[k]) : 0)
    return round3(Math.sign(d) * Math.max(0, Math.abs(d) - PROP_SLACK * slope))
  })
  return { score: round3(1 - Math.max(...over.map(Math.abs))), sheet: s, model: b.widths, over, aspect: b.aspect, sheetAspect: a.aspect }
}

/** 판정에 쓰는 시점: 아이콘은 정면과 옆(3/4 는 시트 그림의 각도와 원근이 일정하지 않아 뺌), 캐릭터는 정면 */
export const judgedViews = (kind: Kind): number[] => (kind === 'char' ? [0] : viewsOf(kind).flatMap((v, i) => (v.yaw % 90 === 0 ? [i] : [])))

/** 비율 점수: 판정 시점 가운데 가장 낮은 값(줄 하나라도 기준을 넘게 어긋나면 걸린다) */
export function proportionScore(kind: Kind, detail: PropView[]): PropScore {
  const views = detail.map((d) => d.score)
  return { views, score: Math.min(1, ...judgedViews(kind).map((i) => views[i] ?? 0)), detail }
}

const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`
const mean = (v: number[]) => Math.round((v.reduce((p, q) => p + q, 0) / v.length) * 100) / 100

/** 프롬프트에 붙이는 한 시점의 비율 글. 기준을 넘은 줄을 이어진 것끼리 묶어 자리 이름과 함께 적는다 */
export function proportionLine(v: PropView, limit = STOP_WIDTH): string {
  const n = v.over.length
  const bits: string[] = []
  for (let a = 0; a < n; a++) {
    if (Math.abs(v.over[a]) <= limit) continue
    let b = a
    while (b + 1 < n && Math.abs(v.over[b + 1]) > limit && Math.sign(v.over[b + 1]) === Math.sign(v.over[a])) b++
    const m = mean(v.model.slice(a, b + 1))
    const s = mean(v.sheet.slice(a, b + 1))
    const wide = v.over[a] > 0
    const mid = (a + b + 1) / 2 / n
    const where = a === b ? (a === 0 ? '맨 위 줄' : a === n - 1 ? '맨 아래 줄' : `위에서 ${a + 1}줄`) : `${mid < 0.35 ? '위쪽' : mid < 0.65 ? '가운데' : '아래쪽'}(위에서 ${a + 1}~${b + 1}줄)`
    const round = a === b && a === n - 1 ? (wide ? ', 바닥 모서리 덜 둥긂' : ', 바닥 모서리 더 둥긂') : ''
    bits.push(`${where} 폭 ${m}, 시트 ${s}, ${pct(m / s - 1)} ${wide ? '넓음' : '좁음'}${round}`)
    a = b
  }
  const ar = v.sheetAspect ? v.aspect / v.sheetAspect - 1 : 0
  if (Math.abs(ar) >= limit) bits.push(`전체 가로/세로 ${v.aspect}, 시트 ${v.sheetAspect}, ${pct(ar)} ${ar > 0 ? '넓음' : '좁음'}`)
  return bits.length ? bits.join(' / ') : '줄별 폭 차이 기준 안'
}

/** 비교판의 폭 비교 칸. 두 실루엣의 높이별 폭을 높이와 가장 넓은 폭에 맞춰 가운데로 모아 겹친 그림.
 *  회색 = 같이 찬 폭, 빨강 = 시트가 더 넓은 곳, 파랑 = 모델이 더 넓은 곳. 왼쪽 검은 눈금 = 기준을 넘은 줄 */
export function proportionCell(sheet: Mask, model: Mask, cell: number, v?: PropView, limit = STOP_WIDTH): Img {
  const data = new Uint8Array(cell * cell * 4).fill(255)
  const pad = Math.round(cell * 0.08)
  const h = cell - pad * 2
  if (!bboxOf(sheet) || !bboxOf(model)) return { w: cell, h: cell, data }
  const a = measureMask(sheet, h)!.widths
  const b = measureMask(model, h)!.widths
  for (let y = 0; y < h; y++) {
    const ha = (a[y] * h) / 2
    const hb = (b[y] * h) / 2
    for (let x = 0; x < cell; x++) {
      const dx = Math.abs(x + 0.5 - cell / 2)
      const c = dx <= Math.min(ha, hb) ? [150, 150, 150] : dx <= ha ? [235, 70, 70] : dx <= hb ? [70, 110, 235] : null
      if (c) data.set(c, ((pad + y) * cell + x) * 4)
    }
    const row = v ? Math.min(v.over.length - 1, Math.floor((y * v.over.length) / h)) : -1
    if (row >= 0 && Math.abs(v!.over[row]) > limit) for (let x = 2; x < 6; x++) data.set([40, 40, 40], ((pad + y) * cell + x) * 4)
  }
  return { w: cell, h: cell, data }
}
