// 색 영역 겹침 점수: 실루엣이 맞아도 안쪽 모양(리본 길이, 뚜껑 띠)이 다르면 드러나게, 시트 칸과 렌더를 색 묶음으로 나눠 영역끼리 IoU 를 잰다.
// 색 묶기는 하네스 tools/clay/image.ts 의 dominantColors, oklabDist 를 옮겨 고쳤다(하네스는 읽기만). 밝기 차이는 덜 본다(같은 색의 음영이 갈리지 않게).
import { bboxOf, rawMaskOf, type Img, type Mask, type MaskOpt } from './sheet.ts'

export const COLOR_SIZE = 128
/** 묶음 거리에서 밝기에 주는 무게. 채도 있는 색끼리는 밝기를 덜 본다(밝은 초록과 그늘진 초록이 한 묶음). 흰색, 회색, 검정은 밝기로 갈린다 */
const L_WEIGHT = { chroma: 0.12, grey: 0.6 }
const GREY_CHROMA = 0.05
/** 이보다 가까운 색은 한 묶음 */
const MERGE_DIST = 0.055
/** 면적이 이보다 작은 묶음은 가까운 묶음에 넣는다 */
const MIN_SHARE = 0.03
const MAX_CLUSTERS = 5

type Lab = [number, number, number]
const lin = (v: number) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
export function rgbToOklab(r: number, g: number, b: number): Lab {
  const lr = lin(r)
  const lg = lin(g)
  const lb = lin(b)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const chroma = (p: Lab) => Math.hypot(p[1], p[2])
export const colorDist = (p: Lab, q: Lab) => Math.hypot((p[0] - q[0]) * (chroma(p) > GREY_CHROMA && chroma(q) > GREY_CHROMA ? L_WEIGHT.chroma : L_WEIGHT.grey), p[1] - q[1], p[2] - q[2])
const dist = colorDist
const hexOf = (c: readonly number[]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

/** 색 이름(프롬프트에 쓰는 한국어). 채도가 낮으면 흰색, 회색, 검정 */
export function colorName(hex: string): string {
  const [L, a, b] = rgbToOklab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))
  const c = Math.hypot(a, b)
  if (c < 0.035) return L > 0.9 ? '흰색' : L < 0.35 ? '검정' : '회색'
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360
  const hue = h < 10 || h >= 320 ? '분홍' : h < 45 ? '빨강' : h < 75 ? '주황' : h < 115 ? '노랑' : h < 170 ? '초록' : h < 215 ? '청록' : h < 275 ? '파랑' : '보라'
  return L < 0.55 ? `진한 ${hue}` : hue
}

/** 물체 둘레에 맞춰 size x size 로 옮긴 색 칸. normalizeMask 와 같은 자리 맞춤이라 실루엣 겹침과 같은 좌표다 */
export type ColorGrid = { size: number; on: Uint8Array; rgb: Uint8Array }
export function normalizeColors(img: Img, m: Mask, size = COLOR_SIZE): ColorGrid {
  const on = new Uint8Array(size * size)
  const rgb = new Uint8Array(size * size * 3)
  const bb = bboxOf(m)
  if (!bb) return { size, on, rgb }
  const bw = bb.x1 - bb.x0 + 1
  const bh = bb.y1 - bb.y0 + 1
  const s = (size - 2) / Math.max(bw, bh)
  const ox = (size - bw * s) / 2
  const oy = (size - bh * s) / 2
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sx = Math.floor(bb.x0 + (x - ox) / s)
      const sy = Math.floor(bb.y0 + (y - oy) / s)
      if (sx < bb.x0 || sx > bb.x1 || sy < bb.y0 || sy > bb.y1 || !m.on[sy * m.w + sx]) continue
      const k = y * size + x
      on[k] = 1
      for (let j = 0; j < 3; j++) rgb[k * 3 + j] = img.data[(sy * m.w + sx) * 4 + j]
    }
  return { size, on, rgb }
}

/** 렌더 그림의 물체 마스크: 불투명한 곳만. 바닥 그림자(검고 반투명)와 가장자리 번짐은 뺀다 */
export function solidMask(img: Img, alpha = 240): Mask {
  const on = new Uint8Array(img.w * img.h)
  for (let i = 0; i < on.length; i++) on[i] = img.data[i * 4 + 3] >= alpha ? 1 : 0
  return { w: img.w, h: img.h, on }
}

export type Cluster = { hex: string; share: number }
/** 칸 안 픽셀을 색 묶음으로 나눈다. label 은 픽셀마다 묶음 번호(빈 곳 -1), 묶음은 면적 큰 순서 */
export function clusterColors(g: ColorGrid): { clusters: Cluster[]; label: Int8Array } {
  const n = g.size * g.size
  const bins = new Map<number, { r: number; g: number; b: number; n: number }>()
  let total = 0
  for (let i = 0; i < n; i++) {
    if (!g.on[i]) continue
    const r = g.rgb[i * 3]
    const gg = g.rgb[i * 3 + 1]
    const b = g.rgb[i * 3 + 2]
    const key = ((r >> 4) << 8) | ((gg >> 4) << 4) | (b >> 4)
    const e = bins.get(key) ?? { r: 0, g: 0, b: 0, n: 0 }
    e.r += r
    e.g += gg
    e.b += b
    e.n++
    bins.set(key, e)
    total++
  }
  const label = new Int8Array(n).fill(-1)
  if (!total) return { clusters: [], label }
  // 많은 칸부터 씨앗으로 삼고, 이미 고른 묶음과 가까우면 그 묶음에 더한다
  type Seed = { lab: Lab; r: number; g: number; b: number; n: number }
  const seeds: Seed[] = []
  for (const e of [...bins.values()].sort((p, q) => q.n - p.n)) {
    const lab = rgbToOklab(e.r / e.n, e.g / e.n, e.b / e.n)
    const near = seeds.find((s) => dist(s.lab, lab) < MERGE_DIST)
    if (near) {
      near.r += e.r
      near.g += e.g
      near.b += e.b
      near.n += e.n
    } else seeds.push({ lab, r: e.r, g: e.g, b: e.b, n: e.n })
  }
  const kept = seeds.filter((s) => s.n / total >= MIN_SHARE).slice(0, MAX_CLUSTERS)
  if (!kept.length) kept.push(seeds[0])
  const count = new Array<number>(kept.length).fill(0)
  for (let i = 0; i < n; i++) {
    if (!g.on[i]) continue
    const lab = rgbToOklab(g.rgb[i * 3], g.rgb[i * 3 + 1], g.rgb[i * 3 + 2])
    let best = 0
    for (let k = 1; k < kept.length; k++) if (dist(kept[k].lab, lab) < dist(kept[best].lab, lab)) best = k
    label[i] = best
    count[best]++
  }
  // 면적 큰 순서로 번호를 다시 매긴다
  const order = kept.map((_, k) => k).sort((p, q) => count[q] - count[p])
  const rank = new Array<number>(kept.length)
  order.forEach((k, i) => (rank[k] = i))
  for (let i = 0; i < n; i++) if (label[i] >= 0) label[i] = rank[label[i]]
  return { clusters: order.map((k) => ({ hex: hexOf([kept[k].r / kept[k].n, kept[k].g / kept[k].n, kept[k].b / kept[k].n]), share: count[k] / total })), label }
}

/** 시트 칸들에서 뽑은 주요색(도형 정의 방식에 넘김). 시점마다 묶고, 앞 시점부터 면적 큰 순서로 더하되 이미 있는 색과 가까우면 건너뜀. 최대 max 개 */
export function sheetPalette(panels: readonly Img[], sheetOpt: MaskOpt = {}, max = 4): Cluster[] {
  const out: Cluster[] = []
  for (const p of panels)
    for (const c of clusterColors(normalizeColors(p, rawMaskOf(p, sheetOpt))).clusters)
      if (out.length < max && !out.some((o) => hexDist(o.hex, c.hex) < MERGE_DIST)) out.push(c)
  return out
}

/** 한 색 영역의 결과. miss 는 시트에는 있는데 모델에 없는 넓이, over 는 모델에만 있는 넓이(둘 다 시트 영역 넓이 대비). At 은 그게 몰린 자리 */
export type Region = { hex: string; name: string; share: number; iou: number; modelHex: string | null; delta?: number; match?: number; miss: number; over: number; missAt: string; overAt: string }
export type ColorView = { iou: number; regions: Region[] }
/** 비교판 칸을 그릴 때 쓰는 자세한 결과. a 는 시트 묶음 번호, b 는 모델 픽셀이 짝지어진 시트 묶음 번호(짝 없는 모델 묶음 -2, 빈 곳 -1) */
export type ColorDetail = ColorView & { size: number; a: Int8Array; b: Int8Array; palette: string[] }

const ROWS = ['위', '가운데', '아래']
const COLS = ['왼쪽', '가운데', '오른쪽']
/** 픽셀 묶음이 3x3 칸 가운데 어디에 몰렸는지. 20% 넘게 든 칸을 많은 순서로 둘까지. 없으면 여러 곳 */
function whereOf(cells: readonly number[]): string {
  const total = cells.reduce((p, q) => p + q, 0)
  if (!total) return ''
  const top = cells
    .map((v, k) => [v / total, k])
    .filter(([v]) => v >= 0.2)
    .sort((p, q) => q[0] - p[0])
    .slice(0, 2)
  return top.length ? top.map(([, k]) => (k === 4 ? '한가운데' : `${ROWS[Math.floor(k / 3)]} ${COLS[k % 3]}`)).join(', ') : '여러 곳'
}

const hexLab = (h: string) => rgbToOklab(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16))
const hexDist = (a: string, b: string) => dist(hexLab(a), hexLab(b))
/** 짝지은 묶음의 색 일치도(0~1). 거리(colorDist)가 MATCH_OK 이하면 1, MATCH_ZERO 이상이면 0, 사이는 직선으로 내린다 */
export const MATCH_OK = 0.03
export const MATCH_ZERO = 0.07
export const matchOf = (d: number) => Math.min(1, Math.max(0, (MATCH_ZERO - d) / (MATCH_ZERO - MATCH_OK)))

const round3 = (v: number) => Math.round(v * 1000) / 1000

/** 시트 칸과 모델 칸의 색 영역 겹침. 묶음은 그림마다 따로 나누고, 겹치는 넓이가 큰 것끼리 짝짓는다(색이 조금 달라도 같은 부품이면 짝이 된다).
 *  점수는 묶음별 IoU 의 면적 가중 평균. 짝 없는 묶음은 0 점으로 들어간다 */
export function colorRegions(sheet: ColorGrid, model: ColorGrid): ColorDetail {
  const size = sheet.size
  const n = size * size
  const A = clusterColors(sheet)
  const B = clusterColors(model)
  const na = A.clusters.length
  const nb = B.clusters.length
  const inter = Array.from({ length: na }, () => new Array<number>(nb).fill(0))
  const ca = new Array<number>(na).fill(0)
  const cb = new Array<number>(nb).fill(0)
  for (let i = 0; i < n; i++) {
    const p = A.label[i]
    const q = B.label[i]
    if (p >= 0) ca[p]++
    if (q >= 0) cb[q]++
    if (p >= 0 && q >= 0) inter[p][q]++
  }
  // 겹침 IoU 가 큰 쌍부터 하나씩 짝짓는다
  const pairs: [number, number, number][] = []
  for (let p = 0; p < na; p++) for (let q = 0; q < nb; q++) if (inter[p][q]) pairs.push([inter[p][q] / (ca[p] + cb[q] - inter[p][q]), p, q])
  pairs.sort((x, y) => y[0] - x[0])
  const aToB = new Array<number>(na).fill(-1)
  const bToA = new Array<number>(nb).fill(-1)
  for (const [, p, q] of pairs)
    if (aToB[p] < 0 && bToA[q] < 0) {
      aToB[p] = q
      bToA[q] = p
    }
  const b = new Int8Array(n).fill(-1)
  for (let i = 0; i < n; i++) if (B.label[i] >= 0) b[i] = bToA[B.label[i]] >= 0 ? bToA[B.label[i]] : -2
  const regions: Region[] = A.clusters.map((c, p) => {
    const missCells = new Array<number>(9).fill(0)
    const overCells = new Array<number>(9).fill(0)
    let hit = 0
    let miss = 0
    let over = 0
    for (let i = 0; i < n; i++) {
      const inA = A.label[i] === p
      const inB = b[i] === p
      if (!inA && !inB) continue
      if (inA && inB) hit++
      else {
        const x = i % size
        const cell = Math.min(2, Math.floor((((i - x) / size) * 3) / size)) * 3 + Math.min(2, Math.floor((x * 3) / size))
        if (inA) {
          miss++
          missCells[cell]++
        } else {
          over++
          overCells[cell]++
        }
      }
    }
    const area = ca[p] || 1
    const dl = aToB[p] >= 0 ? round3(hexDist(c.hex, B.clusters[aToB[p]].hex)) : 0
    const mt = aToB[p] >= 0 ? matchOf(dl) : 0
    return { hex: c.hex, name: colorName(c.hex), share: round3(c.share), iou: round3((hit / (hit + miss + over || 1)) * mt), modelHex: aToB[p] >= 0 ? B.clusters[aToB[p]].hex : null, delta: dl, match: mt, miss: round3(miss / area), over: round3(over / area), missAt: whereOf(missCells), overAt: whereOf(overCells) }
  })
  // 가중 평균: 시트 묶음은 시트 면적 비율, 짝 없는 모델 묶음은 모델 면적 비율만큼 0 점
  let wsum = 0
  let acc = 0
  regions.forEach((r) => {
    wsum += r.share
    acc += r.share * r.iou
  })
  B.clusters.forEach((c, q) => {
    if (bToA[q] < 0) wsum += c.share
  })
  return { iou: wsum ? round3(acc / wsum) : 0, regions, size, a: A.label, b, palette: A.clusters.map((c) => c.hex) }
}

/** 시트 칸 하나와 모델 그림 하나의 색 영역 결과. 시트는 바탕을, 모델은 그림자를 뺀다 */
export function colorView(sheetPanel: Img, modelView: Img, sheetOpt: MaskOpt = {}, size = COLOR_SIZE): ColorDetail {
  return colorRegions(normalizeColors(sheetPanel, rawMaskOf(sheetPanel, sheetOpt), size), normalizeColors(modelView, solidMask(modelView), size))
}

export type ColorScore = { views: number[]; mean: number; regions: Region[][] }
export function colorScore(details: readonly ColorView[]): ColorScore {
  const views = details.map((d) => d.iou)
  return { views, mean: round3(views.reduce((p, q) => p + q, 0) / (views.length || 1)), regions: details.map((d) => d.regions) }
}

/** 비교판의 색 영역 칸. 연한 색 = 시트와 모델이 같은 색 영역, 진한 색 = 시트는 그 색인데 모델은 다른 색이거나 빈 곳, 짙은 회색 = 시트에는 없는데 모델만 찬 곳 */
export function colorCell(d: ColorDetail, cell: number): Img {
  const data = new Uint8Array(cell * cell * 4)
  const pal = d.palette.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)])
  for (let y = 0; y < cell; y++)
    for (let x = 0; x < cell; x++) {
      const i = Math.floor((y * d.size) / cell) * d.size + Math.floor((x * d.size) / cell)
      const p = d.a[i]
      const q = d.b[i]
      let c = [238, 238, 238]
      if (p >= 0) c = p === q ? pal[p].map((v) => v + (255 - v) * 0.62) : pal[p].map((v) => v * 0.78)
      else if (q !== -1) c = [70, 70, 70]
      data.set([Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), 255], (y * cell + x) * 4)
    }
  return { w: cell, h: cell, data }
}

/** 프롬프트에 붙이는 한 시점의 색 영역 글 */
export function regionLine(v: ColorView): string {
  const pct = (x: number) => `${Math.round(x * 100)}%`
  return v.regions
    .map((r) => {
      const bits = [`${r.name} ${r.hex}(면적 ${pct(r.share)}) ${r.iou}`]
      if (!r.modelHex) bits.push('모델에 이 색 영역이 없음')
      else {
        if ((r.delta ?? 0) > MATCH_OK) bits.push(`색이 다름: 시트 ${r.name}, 모델 ${colorName(r.modelHex)}(색 일치 ${round3(r.match ?? 0)}, 점수에 곱함)`)
        if (r.miss >= 0.05) bits.push(`빠진 곳 ${pct(r.miss)}${r.missAt ? `(${r.missAt})` : ''}`)
        if (r.over >= 0.05) bits.push(`넘친 곳 ${pct(r.over)}${r.overAt ? `(${r.overAt})` : ''}`)
      }
      return bits.join(', ')
    })
    .join(' / ')
}
