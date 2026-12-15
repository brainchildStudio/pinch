// 시트 먼저 아이콘: 기준 그림 시트(정면·3/4·옆)와 Blender 로 찍은 모델 그림을 견주는 순수 함수.
// 마스크, 정규화, IoU 는 하네스 tools/clay/image.ts 의 maskOf, normalizeMask, iou 를 옮겨 씀(하네스는 읽기만).
export type Img = { w: number; h: number; data: Uint8Array } // RGBA
export type Mask = { w: number; h: number; on: Uint8Array }

/** 시트 한 장은 정면, 3/4, 옆 세 칸을 왼쪽부터 이어 붙인다 */
export const VIEWS = ['front', 'three', 'side'] as const
export type View = (typeof VIEWS)[number]
/** 종류: 아이콘(세 시점, 흰 바탕) | 캐릭터(다섯 방향 한 줄, 웜 오프화이트). 규칙은 docs/sheet-rules.md */
export type Kind = 'icon' | 'char'
export type ViewDef = { id: string; ko: string; yaw: number }
const ICON_VIEWS: ViewDef[] = [
  { id: 'front', ko: '정면', yaw: 0 },
  { id: 'three', ko: '3/4', yaw: -35 },
  { id: 'side', ko: '옆', yaw: -90 },
]
const CHAR_VIEWS: ViewDef[] = [
  { id: 'front', ko: '정면', yaw: 0 },
  { id: 'threeL', ko: '3/4 왼쪽', yaw: -35 },
  { id: 'side', ko: '옆', yaw: -90 },
  { id: 'threeR', ko: '3/4 오른쪽', yaw: 35 },
  { id: 'back', ko: '뒤', yaw: 180 },
]
export const viewsOf = (kind: Kind): ViewDef[] => (kind === 'char' ? CHAR_VIEWS : ICON_VIEWS)
/** 캐릭터 시트는 바탕이 흰색이 아니라서 네 귀퉁이 색을 바탕으로 본다 */
export const maskOptOf = (kind: Kind): MaskOpt => (kind === 'char' ? { corner: true } : {})
/** 멈춤 판정에 쓰는 점수: 아이콘은 평균, 캐릭터는 정면(시트끼리 어긋나면 정면 기준) */
export const stopScore = (kind: Kind, s: { views: readonly number[]; mean: number }) => (kind === 'char' ? (s.views[0] ?? 0) : s.mean)
/** 한 회차가 멈추는 점수와 최대 회차. 실루엣 겹침, 색 영역 겹침(colorScore.ts), 비율(proportion.ts)이 셋 다 넘어야 멈춘다. 기준의 근거는 PROGRESS.md 12-11 색 영역 점수 절과 비율 점수 절 */
export const STOP_IOU = 0.9
export const STOP_COLOR = 0.7
/** 줄별 폭 차이 허용(가장 넓은 폭 = 1). 비율 점수 = 1 - 가장 큰 차이라 기준은 0.95 */
export const STOP_WIDTH = 0.05
export const STOP_PROP = 1 - STOP_WIDTH
/** 구멍 점수(holes.ts, 정면 기준). 시트에 구멍이 없으면 건너뛰어 통과. 기준의 근거는 PROGRESS.md 12-11 구멍 점수 절 */
export const STOP_HOLE = 0.75
/** 모양 세부 점수(detail.ts: 몸통 벽, 모서리 둥글기, 손잡이 굵기). 세 기준을 각자 나눈 값의 최저라 0.9 면 셋 다 기준 가까이 */
export const STOP_DETAIL = 0.9
export const MAX_ROUNDS = 3
/** 한 번에 그리는 시트 수. 한도를 다른 세션과 나눠 써서 많이 뽑지 않음 */
export const SHEET_COUNT = { min: 1, max: 3, def: 2 }

export type Method = 'dsl' | 'bpy'

export function crop(img: Img, x0: number, x1: number): Img {
  const w = x1 - x0
  const data = new Uint8Array(w * img.h * 4)
  for (let y = 0; y < img.h; y++) data.set(img.data.subarray((y * img.w + x0) * 4, (y * img.w + x1) * 4), y * w * 4)
  return { w, h: img.h, data }
}

/** 시트를 가로 n 칸으로 자른다. 경계는 n 등분 자리지만, 그 열에 물체가 걸려 있으면(손잡이처럼 옆으로 튀어나온 부품) 가장 가까운 빈 열 구간의 가운데로 옮긴다.
 *  등분 자리로만 자르면 튀어나온 부품이 잘리고 옆 칸에 조각이 들어가 점수가 틀어진다(12-11 머그컵 시트). 빈 구간이 칸 폭의 0.4 안에 없으면 등분 자리 그대로 */
export function splitPanels(img: Img, n = 3, opt: MaskOpt = {}): Img[] {
  const cuts = Array.from({ length: n + 1 }, (_, i) => Math.floor((img.w * i) / n))
  if (n > 1 && img.w >= n * 8) {
    const m = rawMaskOf(img, opt)
    const filled = new Uint8Array(img.w)
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (m.on[y * img.w + x]) filled[x] = 1
    const reach = Math.floor((img.w / n) * 0.4)
    for (let i = 1; i < n; i++) {
      const at = cuts[i]
      if (!filled[at]) continue
      let hit = -1
      for (let d = 1; d <= reach && hit < 0; d++) hit = !filled[at - d] ? at - d : !filled[at + d] ? at + d : -1
      if (hit < 0) continue
      const dir = hit < at ? -1 : 1
      let end = hit
      while (end + dir > 0 && end + dir < img.w - 1 && !filled[end + dir] && Math.abs(end + dir - at) <= reach) end += dir
      cuts[i] = Math.round((hit + end) / 2)
    }
  }
  return Array.from({ length: n }, (_, i) => crop(img, cuts[i], cuts[i + 1]))
}

/** 바깥과 이어지지 않은 구멍(손잡이 안쪽 같은 곳)은 채운다 */
export function fillHoles(m: Mask): Mask {
  const { w, h, on } = m
  const out = new Uint8Array(on)
  const seen = new Uint8Array(w * h)
  const stack: number[] = []
  const push = (i: number) => {
    if (!seen[i] && !on[i]) {
      seen[i] = 1
      stack.push(i)
    }
  }
  for (let x = 0; x < w; x++) {
    push(x)
    push((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    push(y * w)
    push(y * w + w - 1)
  }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % w
    const y = (i - x) / w
    if (x > 0) push(i - 1)
    if (x < w - 1) push(i + 1)
    if (y > 0) push(i - w)
    if (y < h - 1) push(i + w)
  }
  for (let i = 0; i < w * h; i++) if (!seen[i]) out[i] = 1
  return { w, h, on: out }
}

/** 알파가 있는 그림은 알파 > 96, 흰 바탕 그림은 가장자리에서 이어진 밝고 채도 낮은 영역을 바탕으로 보고 나머지가 물체 */
export type MaskOpt = { alpha?: number; bgMin?: number; bgSat?: number; corner?: boolean; tol?: number }
export const maskOf = (img: Img, opt: MaskOpt = {}): Mask => fillHoles(rawMaskOf(img, opt))
/** 둘러싸인 바탕 덩어리를 구멍으로 보는 가장 작은 넓이(그림 넓이 대비) */
const HOLE_SHARE = 0.001
/** 구멍을 채우지 않은 마스크(색 영역 점수용: 구멍 안 바탕을 물체 색으로 세지 않게) */
export function rawMaskOf(img: Img, opt: MaskOpt = {}): Mask {
  const { alpha = 96, bgMin = 238, bgSat = 18, corner = false, tol = 22 } = opt
  const n = img.w * img.h
  let transparent = 0
  for (let i = 0; i < n; i++) if (img.data[i * 4 + 3] < 250) transparent++
  const on = new Uint8Array(n)
  if (transparent > n * 0.05) {
    for (let i = 0; i < n; i++) on[i] = img.data[i * 4 + 3] >= alpha ? 1 : 0
    return { w: img.w, h: img.h, on }
  }
  // corner: 네 귀퉁이 8px 칸의 평균 색과 가까우면 바탕
  const bg = [0, 0, 0]
  if (corner) {
    const k = Math.max(1, Math.min(8, img.w, img.h))
    let c = 0
    for (const [cx, cy] of [[0, 0], [img.w - k, 0], [0, img.h - k], [img.w - k, img.h - k]])
      for (let y = cy; y < cy + k; y++)
        for (let x = cx; x < cx + k; x++) {
          for (let j = 0; j < 3; j++) bg[j] += img.data[(y * img.w + x) * 4 + j]
          c++
        }
    for (let j = 0; j < 3; j++) bg[j] /= c
  }
  const isBg = (i: number) => {
    if (corner) return Math.abs(img.data[i * 4] - bg[0]) <= tol && Math.abs(img.data[i * 4 + 1] - bg[1]) <= tol && Math.abs(img.data[i * 4 + 2] - bg[2]) <= tol
    const r = img.data[i * 4]
    const g = img.data[i * 4 + 1]
    const b = img.data[i * 4 + 2]
    return Math.min(r, g, b) >= bgMin && Math.max(r, g, b) - Math.min(r, g, b) <= bgSat
  }
  const seen = new Uint8Array(n)
  const stack: number[] = []
  const push = (i: number) => {
    if (!seen[i] && isBg(i)) {
      seen[i] = 1
      stack.push(i)
    }
  }
  for (let x = 0; x < img.w; x++) {
    push(x)
    push((img.h - 1) * img.w + x)
  }
  for (let y = 0; y < img.h; y++) {
    push(y * img.w)
    push(y * img.w + img.w - 1)
  }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % img.w
    const y = (i - x) / img.w
    if (x > 0) push(i - 1)
    if (x < img.w - 1) push(i + 1)
    if (y > 0) push(i - img.w)
    if (y < img.h - 1) push(i + img.w)
  }
  for (let i = 0; i < n; i++) on[i] = seen[i] ? 0 : 1
  // 물체에 둘러싸인 바탕(열쇠 고리 구멍, 손잡이 안쪽)도 뺀다. 가장자리와 이어지지 않아 위에서는 물체로 남는데, 그대로 두면 색 영역 점수가 구멍을 「흰색 부품」으로 센다.
  // 흰 부품과 가르는 기준: 바탕색 픽셀이 이어진 덩어리가 그림의 0.1% 이상이고 그 90% 이상이 바탕과 거의 같은 색(흰 바탕은 250 이상, corner 는 차이 6 이하)
  const strict = (i: number) => (corner ? Math.abs(img.data[i * 4] - bg[0]) <= 6 && Math.abs(img.data[i * 4 + 1] - bg[1]) <= 6 && Math.abs(img.data[i * 4 + 2] - bg[2]) <= 6 : Math.min(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]) >= 250)
  const minHole = Math.max(4, Math.round(n * HOLE_SHARE))
  for (let s = 0; s < n; s++) {
    if (seen[s] || !isBg(s)) continue
    const comp = [s]
    seen[s] = 1
    let pure = 0
    for (let k = 0; k < comp.length; k++) {
      const i = comp[k]
      if (strict(i)) pure++
      const x = i % img.w
      for (const j of [x > 0 ? i - 1 : -1, x < img.w - 1 ? i + 1 : -1, i - img.w, i + img.w])
        if (j >= 0 && j < n && !seen[j] && isBg(j)) {
          seen[j] = 1
          comp.push(j)
        }
    }
    if (comp.length >= minHole && pure >= comp.length * 0.9) for (const i of comp) on[i] = 0
  }
  return { w: img.w, h: img.h, on }
}

export function bboxOf(m: Mask): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = m.w
  let y0 = m.h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.on[y * m.w + x]) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  return x1 < 0 ? null : { x0, y0, x1, y1 }
}

/** 가장 긴 변을 size 에 맞추고 가운데로 옮긴 size x size 마스크. 구도가 달라도 모양만 비교한다 */
export function normalizeMask(m: Mask, size = 128): Mask {
  const bb = bboxOf(m)
  const on = new Uint8Array(size * size)
  if (!bb) return { w: size, h: size, on }
  const bw = bb.x1 - bb.x0 + 1
  const bh = bb.y1 - bb.y0 + 1
  const s = (size - 2) / Math.max(bw, bh)
  const ox = (size - bw * s) / 2
  const oy = (size - bh * s) / 2
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sx = Math.floor(bb.x0 + (x - ox) / s)
      const sy = Math.floor(bb.y0 + (y - oy) / s)
      if (sx >= bb.x0 && sx <= bb.x1 && sy >= bb.y0 && sy <= bb.y1) on[y * size + x] = m.on[sy * m.w + sx]
    }
  return { w: size, h: size, on }
}

export function iou(a: Mask, b: Mask): number {
  let i = 0
  let u = 0
  for (let k = 0; k < a.on.length; k++) {
    const x = a.on[k]
    const y = b.on[k]
    if (x & y) i++
    if (x | y) u++
  }
  return u ? i / u : 0
}

export type Score = { views: number[]; mean: number }
const round3 = (v: number) => Math.round(v * 1000) / 1000

/** 시트 세 칸과 모델 세 시점의 겹침 점수. 시점마다 IoU, 평균은 세 시점 평균 */
export function scoreViews(sheetPanels: Img[], modelViews: Img[], sheetOpt: MaskOpt = {}): Score {
  const views = sheetPanels.map((p, i) => round3(iou(normalizeMask(maskOf(p, sheetOpt)), normalizeMask(maskOf(modelViews[i])))))
  return { views, mean: round3(views.reduce((a, b) => a + b, 0) / (views.length || 1)) }
}

/** 시트 픽셀 실측: 실루엣 가로/세로 비율과 높이별 폭(위에서 아래로 rows 줄, 가장 넓은 폭 = 1). 한 줄의 폭은 그 줄에 든 픽셀 줄들의 평균(둥근 모서리가 값에 드러남) */
export type Measure = { aspect: number; widths: number[] }
export function measureMask(m: Mask, rows = 8): Measure | null {
  const bb = bboxOf(m)
  if (!bb) return null
  const bw = bb.x1 - bb.x0 + 1
  const bh = bb.y1 - bb.y0 + 1
  const raw = Array.from({ length: rows }, (_, r) => {
    const ya = bb.y0 + Math.floor((r * bh) / rows)
    const yb = Math.max(ya + 1, bb.y0 + Math.floor(((r + 1) * bh) / rows))
    let sum = 0
    for (let y = ya; y < yb; y++) {
      let x0 = -1
      let x1 = -1
      for (let x = bb.x0; x <= bb.x1; x++)
        if (m.on[y * m.w + x]) {
          if (x0 < 0) x0 = x
          x1 = x
        }
      if (x0 >= 0) sum += x1 - x0 + 1
    }
    return sum / (yb - ya)
  })
  const max = Math.max(1, ...raw)
  return { aspect: Math.round((bw / bh) * 100) / 100, widths: raw.map((w) => Math.round((w / max) * 100) / 100) }
}

type Opt = number | null | undefined
/** 기준을 넘었는지: 실루엣, 색 영역, 비율, 구멍, 모양 세부 다섯 다. 점수가 없는 옛 기록과 건너뛴 점수(null)는 있는 것만 본다 */
export const reached = (sil: number, color: Opt, prop?: Opt, target = STOP_IOU, colorTarget = STOP_COLOR, propTarget = STOP_PROP, hole?: Opt, holeTarget = STOP_HOLE, detail?: Opt, detailTarget = STOP_DETAIL) =>
  sil >= target && (color == null || color >= colorTarget) && (prop == null || prop >= propTarget) && (hole == null || hole >= holeTarget) && (detail == null || detail >= detailTarget)
/** 멈춤 판정: 점수들이 기준을 넘었거나 회차를 다 썼다 */
export const shouldStop = (sil: number, color: Opt, prop: Opt, rounds: number, max = MAX_ROUNDS, target = STOP_IOU, colorTarget = STOP_COLOR, hole?: Opt, detail?: Opt) => reached(sil, color, prop, target, colorTarget, STOP_PROP, hole, STOP_HOLE, detail) || rounds >= max
/** 종합 점수: 실루엣, 색 영역, 비율, 구멍, 모양 세부의 평균. 가장 좋은 회차를 고를 때 쓴다. 없는 점수는 빼고 평균 */
export function totalScore(sil: number, color: Opt, prop?: Opt, hole?: Opt, detail?: Opt): number {
  const v = [sil, color, prop, hole, detail].filter((x): x is number => x != null)
  return Math.round((v.reduce((p, q) => p + q, 0) / v.length) * 1000) / 1000
}

/** 점수가 가장 높은 회차 번호(같으면 나중 것) */
export function bestRound(scores: readonly number[]): number {
  let b = 0
  scores.forEach((s, i) => {
    if (s >= scores[b]) b = i
  })
  return b
}

/** 그림을 size x size 칸 안에 비율 맞춰 넣고(흰 바탕) 면적 평균으로 줄인다 */
export function fitCell(img: Img, size: number): Img {
  const out = new Uint8Array(size * size * 4).fill(255)
  const s = Math.min(size / img.w, size / img.h)
  const w = Math.max(1, Math.round(img.w * s))
  const h = Math.max(1, Math.round(img.h * s))
  const ox = Math.floor((size - w) / 2)
  const oy = Math.floor((size - h) / 2)
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * img.h) / h)
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.h) / h))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * img.w) / w)
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.w) / w))
      let r = 0
      let g = 0
      let b = 0
      let n = 0
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * img.w + xx) * 4
          const a = img.data[i + 3] / 255
          r += img.data[i] * a + 255 * (1 - a)
          g += img.data[i + 1] * a + 255 * (1 - a)
          b += img.data[i + 2] * a + 255 * (1 - a)
          n++
        }
      const o = ((oy + y) * size + ox + x) * 4
      out[o] = Math.round(r / n)
      out[o + 1] = Math.round(g / n)
      out[o + 2] = Math.round(b / n)
    }
  }
  return { w: size, h: size, data: out }
}

/** 물체 둘레만 남기고 자른다(둘레 여백 8%). 비교판에서 물체가 칸을 채우게 */
export function cropToMask(img: Img, m: Mask): Img {
  const bb = bboxOf(m)
  if (!bb) return img
  const pad = Math.round(Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * 0.08)
  const x0 = Math.max(0, bb.x0 - pad)
  const x1 = Math.min(img.w, bb.x1 + 1 + pad)
  const y0 = Math.max(0, bb.y0 - pad)
  const y1 = Math.min(img.h, bb.y1 + 1 + pad)
  const c = crop(img, x0, x1)
  return { w: c.w, h: y1 - y0, data: c.data.subarray(y0 * c.w * 4, y1 * c.w * 4) }
}

/** 겹침 칸: 같이 찬 곳 회색, 시트에만 있는 곳 빨강, 모델에만 있는 곳 파랑 */
export function overlayCell(a: Mask, b: Mask): Img {
  const data = new Uint8Array(a.w * a.h * 4).fill(255)
  for (let i = 0; i < a.on.length; i++) {
    const c = a.on[i] && b.on[i] ? [150, 150, 150] : a.on[i] ? [235, 70, 70] : b.on[i] ? [70, 110, 235] : null
    if (c) data.set(c, i * 4)
  }
  return { w: a.w, h: a.h, data }
}

/** 비교판. 에이전트와 사람이 같이 본다.
 *  기본(아이콘): 시점마다 한 줄, 왼쪽부터 시트 | 모델 | 겹침.
 *  across(캐릭터): 시점마다 한 칸씩 가로로, 위부터 시트 줄 | 모델 줄 | 겹침 줄
 *  extra 는 더 붙이는 칸 종류들(색 영역 칸, 폭 비교 칸). 종류마다 시점별 그림(cell x cell) */
export function composeBoard(sheetPanels: Img[], modelViews: Img[], cell = 256, o: { across?: boolean; sheetOpt?: MaskOpt; extra?: Img[][] } = {}): Img {
  const n = sheetPanels.length
  const kinds = 3 + (o.extra?.length ?? 0)
  const cols = o.across ? n : kinds
  const rows = o.across ? kinds : n
  const w = cell * cols
  const h = cell * rows
  const out = new Uint8Array(w * h * 4).fill(255)
  const put = (img: Img, kindIdx: number, viewIdx: number) => {
    const col = o.across ? viewIdx : kindIdx
    const row = o.across ? kindIdx : viewIdx
    for (let y = 0; y < cell; y++) out.set(img.data.subarray(y * cell * 4, (y + 1) * cell * 4), ((row * cell + y) * w + col * cell) * 4)
  }
  sheetPanels.forEach((p, r) => {
    const a = maskOf(p, o.sheetOpt)
    const b = maskOf(modelViews[r])
    put(fitCell(cropToMask(p, a), cell), 0, r)
    put(fitCell(cropToMask(modelViews[r], b), cell), 1, r)
    put(overlayCell(normalizeMask(a, cell), normalizeMask(b, cell)), 2, r)
    o.extra?.forEach((imgs, j) => put(imgs[r], 3 + j, r))
  })
  // 칸 사이 가는 선
  for (let i = 1; i < cols; i++) for (let y = 0; y < h; y++) out.set([210, 210, 210, 255], (y * w + i * cell) * 4)
  for (let r = 1; r < rows; r++) for (let x = 0; x < w; x++) out.set([210, 210, 210, 255], (r * cell * w + x) * 4)
  return { w, h, data: out }
}

// ---- 요청 검사 ----
export type SheetRequest = { prompt: string; count: number; kind: Kind; base: string }
const parseKind = (v: unknown): Kind => {
  if (v === undefined || v === 'icon') return 'icon'
  if (v === 'char') return 'char'
  throw new Error('kind 는 icon 또는 char 여야 해요')
}

/** 시트 그리기 요청 검사. 후보 수는 1~3, 기본 2 */
export function parseSheetRequest(body: unknown): SheetRequest {
  const b = (body ?? {}) as { prompt?: unknown; count?: unknown; kind?: unknown; base?: unknown }
  const prompt = typeof b.prompt === 'string' ? b.prompt.replace(/\s+/g, ' ').trim() : ''
  if (!prompt) throw new Error('prompt 가 비었어요')
  if (prompt.length > 200) throw new Error('prompt 는 200자 이하여야 해요')
  const n = Math.round(Number(b.count ?? SHEET_COUNT.def))
  if (!Number.isFinite(n)) throw new Error('count 는 숫자여야 해요')
  // base: 캐릭터의 확정 그림(올린 그림 주소). 있으면 정면을 그 그림과 똑같이 그리게 한다
  const base = b.base === undefined || b.base === '' ? '' : typeof b.base === 'string' && SHEET_URL.test(b.base) ? b.base : null
  if (base === null) throw new Error('base 주소가 올바르지 않아요')
  return { prompt, count: Math.min(SHEET_COUNT.max, Math.max(SHEET_COUNT.min, n)), kind: parseKind(b.kind), base }
}

/** 모델 이름 검사. 빈칸은 CLI 기본 모델. 영숫자로 시작하고 영숫자, 점, 하이픈만(명령 옵션으로 읽히지 않게) */
export function parseModelName(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (typeof v !== 'string') throw new Error('model 은 글자여야 해요')
  const name = v.trim()
  if (!name) return ''
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/.test(name)) throw new Error('model 이름은 영숫자, 점, 하이픈만 쓸 수 있어요')
  return name
}

export type ModelRequest = { agent: 'claude' | 'codex'; kind: Kind; model: string; prompt: string; method: Method; sheet: string; rounds: number; target: number; colorTarget: number; note: string }

export const SHEET_URL = /^\/models\/generated\/sheets\/[\w-]+\/[\w-]+\.png$/

/** 모델링 요청 검사. sheet 는 브리지가 저장한 시트 주소만 */
export function parseModelRequest(body: unknown): ModelRequest {
  const b = (body ?? {}) as Record<string, unknown>
  if (b.agent !== 'claude' && b.agent !== 'codex') throw new Error('agent 는 claude 또는 codex 여야 해요')
  const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : ''
  if (!prompt) throw new Error('prompt 가 비었어요')
  if (b.method !== 'dsl' && b.method !== 'bpy') throw new Error('method 는 dsl 또는 bpy 여야 해요')
  const kind = parseKind(b.kind)
  if (kind === 'char' && b.method !== 'bpy') throw new Error('캐릭터는 bpy 직접 방식만 돼요')
  if (typeof b.sheet !== 'string' || !SHEET_URL.test(b.sheet)) throw new Error('sheet 주소가 올바르지 않아요')
  const rounds = Math.min(MAX_ROUNDS, Math.max(1, Math.round(Number(b.rounds ?? MAX_ROUNDS)) || MAX_ROUNDS))
  const t = Number(b.target ?? STOP_IOU)
  const target = Number.isFinite(t) ? Math.min(0.99, Math.max(0.5, t)) : STOP_IOU
  const ct = Number(b.colorTarget ?? STOP_COLOR)
  const colorTarget = Number.isFinite(ct) ? Math.min(0.99, Math.max(0, ct)) : STOP_COLOR
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 300) : ''
  return { agent: b.agent, kind, model: parseModelName(b.model), prompt, method: b.method, sheet: b.sheet, rounds, target, colorTarget, note }
}

/**
 * 에이전트가 쓴 Blender 파이썬을 돌리기 전 검사.
 * 이 검사는 문자열 규칙이라 파이썬을 아는 사람이 마음먹으면 돌아갈 수 있다(보안 보고서 H1 우회 9종은 아래에서 막지만 같은 종류가 더 있을 수 있다).
 * 진짜 방어선은 실행 쪽 샌드박스(server/sheetflow.ts sandboxProfile)다. 여기서는 흔한 실수와 쉬운 우회를 일찍 걸러 에이전트에게 고쳐 쓰게 하는 데 목적이 있다.
 * 방침은 허용 목록: import 는 아래 모듈만, bpy.ops 는 아래 이름공간만 쓴다.
 */
export const BPY_IMPORT_OK = ['bpy', 'bmesh', 'math', 'mathutils']
export const BPY_OPS_OK = ['mesh', 'object', 'curve', 'surface', 'transform', 'material', 'collection']
const FORBIDDEN = [
  /\bimport\s+(os|sys|subprocess|socket|shutil|pathlib|urllib|requests|http|ctypes|importlib|pickle|webbrowser)\b/,
  /\bfrom\s+(os|sys|subprocess|socket|shutil|pathlib|urllib|http|ctypes|importlib)\b/,
  /\b__(?!(name|main)__\b)\w+__/, // __import__, __builtins__, __class__, __subclasses__ ... 던더 전부(if __name__ == "__main__" 만 봐줌)
  /\bbuiltins\b/,
  /\b(getattr|setattr|delattr|globals|locals|vars|breakpoint|input)\s*\(/,
  /\b(open|eval|exec|compile|execfile)\s*\(/,
  /\bexecfile\b/,
  /\b(FileIO|BufferedReader|BufferedWriter|TextIOWrapper)\b/,
  /\.(os|sys|io|subprocess|builtins|importlib|shutil|socket|ctypes|pathlib)\b/, // bpy.utils.os 처럼 bpy 가 들고 있는 모듈로 돌아가기
  /\.(texts|as_module|load|reload|save|save_render|write|unpack|filepath|driver_add|expression)\b/, // 텍스트 블록 실행, 파일 읽기와 쓰기, 드라이버 식
  /\bbpy\s*\.\s*(utils|app|msgbus)\b/,
  /\bbpy\s*\.\s*context\s*\.\s*preferences\b/,
  /\bbpy\s*\.\s*data\s*\.\s*libraries\b/,
]
/** import 문이 부르는 최상위 모듈 이름들(줄 잇기, 콤마, as, from 모두). 읽을 수 없는 꼴은 이름 대신 원문을 돌려 허용 목록에 못 들게 한다 */
export function importedModules(src: string): string[] {
  const flat = src.replace(/\\\r?\n/g, ' ')
  const mods: string[] = []
  const rest = flat.replace(/\bfrom\s+([\w.]+)\s+import\b/g, (_m, mod: string) => {
    mods.push(mod)
    return ' '
  })
  for (const m of rest.matchAll(/\bimport\b([^\n;]*)/g)) {
    for (const item of m[1].split(',')) {
      const name = item.trim().split(/\s+as\s+/)[0].trim()
      if (name) mods.push(name)
    }
  }
  return mods.map((x) => (/^[A-Za-z_]\w*(\.\w+)*$/.test(x) ? x.split('.')[0] : x))
}
export function checkBpyScript(src: string): string[] {
  const out: string[] = []
  if (!src.trim()) return ['스크립트가 비었어요']
  if (src.length > 40_000) out.push('스크립트가 너무 길어요')
  for (const re of FORBIDDEN) if (re.test(src)) out.push(`쓸 수 없는 코드가 있어요: ${re.source.slice(0, 40)}`)
  for (const m of importedModules(src)) if (!BPY_IMPORT_OK.includes(m)) out.push(`쓸 수 없는 import 예요: ${m.slice(0, 30)}`)
  // bpy.ops 는 도형 만들기 이름공간만. 별칭(o = bpy.ops, from bpy import ops)과 그 밖 이름공간(wm, export_scene, script ...)을 막는다
  const ops = new RegExp(`\\bbpy\\s*\\.\\s*ops\\b(?!\\s*\\.\\s*(${BPY_OPS_OK.join('|')})\\s*\\.)`)
  if (ops.test(src) || /\bops\b/.test(src.replace(/\bbpy\s*\.\s*ops\b/g, ''))) out.push('bpy.ops 는 mesh, object, curve, surface, transform, material, collection 만 쓸 수 있어요')
  return out
}

/** 답에서 파이썬 코드를 꺼낸다. 코드펜스가 있으면 그 안, 없으면 통째로 */
export function extractPython(raw: string): string {
  const m = /```(?:python|py)?\s*\n([\s\S]*?)```/.exec(raw)
  return (m ? m[1] : raw).trim()
}
