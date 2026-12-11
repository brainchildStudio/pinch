// 구멍 점수: 물체 안에 갇힌 바탕(열쇠 고리 구멍, 머그컵 손잡이 안쪽)을 시트와 모델에서 각각 뽑아 넓이 비와 위치 겹침을 견준다.
// 실루엣 IoU 는 구멍을 메운 마스크라 구멍이 작아져도 안 깎이고, 색 영역은 같은 색 안쪽을 못 본다. 기준의 근거는 PROGRESS.md 12-11 구멍 점수 절
import { solidMask } from './colorScore.ts'
import { STOP_HOLE, fillHoles, iou, normalizeMask, rawMaskOf, type Img, type Mask, type MaskOpt } from './sheet.ts'

export const HOLE_SIZE = 128
/** 구멍으로 치는 가장 작은 덩어리(128 칸 격자의 칸 수). 그보다 작은 틈은 잡음으로 버림 */
export const HOLE_MIN_CELLS = 8
/** 시트에 구멍이 없다고 보는 넓이(물체 넓이 대비). 이보다 작으면 구멍 점수를 건너뜀 */
export const HOLE_SHARE_MIN = 0.004
/** 시트에 구멍이 없는데 모델에 생긴 구멍을 봐주는 넓이(물체 넓이 대비). 0.15 에서 0 점(선물 시트는 리본 고리 안쪽까지 분홍으로 그려 구멍이 없는데 모델 고리는 속이 비어 정면 0.056 까지 나옴, 눈으로 맞는 회차라 봐줌) */
export const HOLE_SPURIOUS_OK = 0.06
export const HOLE_SPURIOUS_ZERO = 0.15

const round3 = (v: number) => Math.round(v * 1000) / 1000

/** 이어진 덩어리 가운데 min 칸보다 작은 것을 뺀다 */
function dropSmall(m: Mask, min: number): Mask {
  const { w, h, on } = m
  const out = new Uint8Array(on)
  const seen = new Uint8Array(w * h)
  for (let s = 0; s < w * h; s++) {
    if (!on[s] || seen[s]) continue
    const comp = [s]
    seen[s] = 1
    for (let k = 0; k < comp.length; k++) {
      const i = comp[k]
      const x = i % w
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < w * h && on[j] && !seen[j]) {
          seen[j] = 1
          comp.push(j)
        }
    }
    if (comp.length < min) for (const i of comp) out[i] = 0
  }
  return { w, h, on: out }
}

/** 구멍이 뚫린 물체 마스크에서 구멍만 뽑아 size 칸 격자에 맞춘다. 칸 맞춤은 물체 바깥 기준이라 시트와 모델이 같은 틀을 쓴다. filled 는 구멍을 메운 물체의 칸 수 */
export function holesOf(solid: Mask, size = HOLE_SIZE): { holes: Mask; filled: number } {
  const f = normalizeMask(fillHoles(solid), size)
  const r = normalizeMask(solid, size)
  const on = new Uint8Array(size * size)
  let filled = 0
  for (let i = 0; i < on.length; i++) {
    if (f.on[i]) filled++
    on[i] = f.on[i] && !r.on[i] ? 1 : 0
  }
  return { holes: dropSmall({ w: size, h: size, on }, HOLE_MIN_CELLS), filled }
}

const area = (m: Mask) => m.on.reduce((p, q) => p + q, 0)

/** 한 시점의 결과. share 는 물체 넓이 대비 구멍 넓이. score 가 null 이면 건너뜀(시트에 구멍이 없고 모델도 엉뚱한 구멍이 없음) */
export type HoleView = { score: number | null; sheetShare: number; modelShare: number; ratio: number; iou: number }
export type HoleScore = { views: (number | null)[]; score: number | null; detail: HoleView[] }

/** 시트 칸과 모델 그림의 구멍 비교. 넓이 비(작은/큰)와 구멍끼리 겹침(IoU) 가운데 낮은 쪽이 점수.
 *  시트에 구멍이 없으면 건너뛰고, 모델에 엉뚱한 구멍이 생기면 깎는다 */
export function holeView(sheetPanel: Img, modelView: Img, sheetOpt: MaskOpt = {}): HoleView {
  const a = holesOf(rawMaskOf(sheetPanel, sheetOpt))
  const b = holesOf(solidMask(modelView))
  const sa = area(a.holes)
  const sb = area(b.holes)
  const sheetShare = round3(sa / (a.filled || 1))
  const modelShare = round3(sb / (b.filled || 1))
  if (sheetShare < HOLE_SHARE_MIN) {
    const bad = modelShare > HOLE_SPURIOUS_OK
    return { score: bad ? round3(Math.max(0, 1 - (modelShare - HOLE_SPURIOUS_OK) / (HOLE_SPURIOUS_ZERO - HOLE_SPURIOUS_OK))) : null, sheetShare, modelShare, ratio: 0, iou: 0 }
  }
  const ratio = round3(sb ? Math.min(sa, sb) / Math.max(sa, sb) : 0)
  const o = round3(iou(a.holes, b.holes))
  return { score: Math.min(ratio, o), sheetShare, modelShare, ratio, iou: o }
}

/** 판정에는 정면만 쓴다(3/4 는 각도와 원근이 시트 그림마다 달라 같은 구멍도 0.6 안팎, 옆은 구멍이 안 보임) */
export const HOLE_JUDGED = [0]

/** 판정 시점들의 점수 가운데 가장 낮은 값. 건너뛴 시점은 빼고, 다 건너뛰면 null(기본 통과) */
export function holeScore(detail: readonly HoleView[], judged: readonly number[]): HoleScore {
  const views = detail.map((d) => d.score)
  const v = judged.map((i) => views[i]).filter((x): x is number => x != null)
  return { views, score: v.length ? Math.min(...v) : null, detail: [...detail] }
}

/** 구멍 비교 칸 그림: 같이 있는 구멍 회색, 시트에만 있는 구멍 빨강, 모델에만 있는 구멍 파랑 */
export function holeCell(sheetPanel: Img, modelView: Img, cell: number, sheetOpt: MaskOpt = {}): Img {
  const a = holesOf(rawMaskOf(sheetPanel, sheetOpt))
  const b = holesOf(solidMask(modelView))
  const data = new Uint8Array(cell * cell * 4).fill(255)
  for (let y = 0; y < cell; y++)
    for (let x = 0; x < cell; x++) {
      const i = Math.floor((y * HOLE_SIZE) / cell) * HOLE_SIZE + Math.floor((x * HOLE_SIZE) / cell)
      const c = a.holes.on[i] && b.holes.on[i] ? [150, 150, 150] : a.holes.on[i] ? [235, 70, 70] : b.holes.on[i] ? [70, 110, 235] : null
      if (c) data.set(c, (y * cell + x) * 4)
    }
  return { w: cell, h: cell, data }
}

/** 프롬프트에 붙이는 구멍 글. 시트에 구멍이 없고 모델도 멀쩡하면 빈 글 */
export function holeLine(v: HoleView | undefined, score: number | null): string {
  if (!v || score == null) return ''
  const pct = (x: number) => `${Math.round(x * 100)}%`
  if (v.sheetShare < HOLE_SHARE_MIN) return `구멍(정면, 기준 ${STOP_HOLE}): 시트에는 구멍이 없는데 모델에 구멍이 있음(물체 넓이의 ${pct(v.modelShare)}). 메워야 합니다. 점수 ${score}`
  const size = v.modelShare === 0 ? '모델에 구멍이 없음' : `구멍 넓이는 시트의 ${round3(v.modelShare / v.sheetShare)}배(${v.modelShare > v.sheetShare ? '시트보다 큼, 구멍을 줄이고 둘레 부품을 굵게' : '시트보다 작음, 구멍을 키우고 둘레 부품을 가늘게'})`
  const at = v.ratio >= 0.8 && v.iou < 0.8 ? ', 위치가 어긋남(구멍 그림의 빨강과 파랑이 겹치지 않는 곳)' : ''
  return `구멍(정면, 기준 ${STOP_HOLE}): 시트 구멍은 물체 넓이의 ${pct(v.sheetShare)}, 모델 ${pct(v.modelShare)}. ${size}${at}. 점수 ${score} (넓이 비 ${v.ratio}, 위치 겹침 ${v.iou} 가운데 낮은 값)`
}
