// 모양 세부 실측: 몸통 벽(손잡이 같은 튀어나온 부품을 뺀 높이별 폭), 튀어나온 부품 길이, 위·아래 모서리 둥글기, 구멍 둘레 살 두께(손잡이 굵기).
// 비율 점수는 손잡이까지 합친 전체 폭을 줄별로 견줘서, 손잡이가 가늘면 에이전트가 몸통을 불룩하게 만들어 폭을 채우는 일이 있었다(12-15 머그 run-mxo1x6z6 술통).
// 모서리 둥글기와 손잡이 굵기는 기존 점수 어디에도 없었다. 여기서는 시트와 모델에 같은 잣대를 대 어긋난 부위와 고칠 방향을 글로 돌려준다.
import { judgedViews } from './proportion.ts'
import { bboxOf, fillHoles, viewsOf, type Kind, type Mask } from './sheet.ts'

/** 몸통 벽을 재는 줄 수(비율 점수와 같음) */
export const DETAIL_ROWS = 10
/** 이보다 작은 튀어나옴은 없다고 본다(몸통 폭 대비) */
const STICK_MIN = 0.04
/** 구멍으로 치는 가장 작은 넓이(물체 넓이 대비) */
const RING_HOLE_MIN = 0.004

export type Detail = {
  /** 높이별 몸통 폭(몸통 가장 넓은 곳 = 1). 한쪽으로 튀어나온 부품은 뺀다 */
  body: number[]
  /** 몸통 가장 넓은 폭 / 물체 높이 */
  bodyAspect: number
  /** 한쪽으로 튀어나온 부품(손잡이)이 몸통 밖으로 나온 길이(몸통 가장 넓은 폭 대비). 없으면 null */
  stick: { side: 'left' | 'right'; ext: number } | null
  /** 위·아래 모서리 반지름(물체 높이 대비). 왼쪽과 오른쪽 가운데 더 각진 쪽 */
  corner: { top: number; bottom: number }
  /** 구멍 둘레 살 두께(물체 높이 대비). 구멍이 없으면 null. side 는 왼쪽과 오른쪽 가운데 얇은 쪽 */
  ring: { up: number; down: number; side: number } | null
}

const round3 = (v: number) => Math.round(v * 1000) / 1000
const at = (m: Mask, x: number, y: number) => (x >= 0 && y >= 0 && x < m.w && y < m.h ? m.on[y * m.w + x] : 0)
type Box = { x0: number; y0: number; x1: number; y1: number }

/** 구멍을 메운 마스크에서 줄(밴드)별 왼쪽 끝과 오른쪽 끝(평균). 밴드는 물체 높이를 rows 등분 */
function edges(f: Mask, bb: Box, rows: number): { l: number[]; r: number[] } {
  const bh = bb.y1 - bb.y0 + 1
  const l: number[] = []
  const r: number[] = []
  for (let k = 0; k < rows; k++) {
    const ya = bb.y0 + Math.floor((k * bh) / rows)
    const yb = Math.max(ya + 1, bb.y0 + Math.floor(((k + 1) * bh) / rows))
    let sl = 0
    let sr = 0
    let n = 0
    for (let y = ya; y < yb; y++) {
      let x0 = -1
      let x1 = -1
      for (let x = bb.x0; x <= bb.x1; x++)
        if (f.on[y * f.w + x]) {
          if (x0 < 0) x0 = x
          x1 = x
        }
      if (x0 >= 0) {
        sl += x0
        sr += x1 + 1
        n++
      }
    }
    l.push(n ? sl / n : bb.x0)
    r.push(n ? sr / n : bb.x0)
  }
  return { l, r }
}

/** 모서리 한 곳의 반지름(픽셀). 바깥 모서리에서 대각선으로 들어가 처음 물체를 만나는 거리 s 로 잰다. 반지름 r 인 둥근 모서리는 s = r(1 - 1/√2) */
function cornerRadius(f: Mask, bb: Box, cx: 0 | 1, cy: 0 | 1): number {
  const half = Math.min(bb.x1 - bb.x0 + 1, bb.y1 - bb.y0 + 1) / 2
  const x = cx ? bb.x1 : bb.x0
  const y = cy ? bb.y1 : bb.y0
  let s = 0
  while (s < half && !at(f, cx ? x - s : x + s, cy ? y - s : y + s)) s++
  return Math.min(half, s / (1 - Math.SQRT1_2))
}

/** 가장 큰 구멍(물체 안에 갇힌 바탕)의 무게중심. 없거나 작으면 null */
function biggestHole(m: Mask, f: Mask): { cx: number; cy: number } | null {
  const hole = new Uint8Array(m.w * m.h)
  let solid = 0
  for (let i = 0; i < hole.length; i++) {
    if (f.on[i]) solid++
    hole[i] = f.on[i] && !m.on[i] ? 1 : 0
  }
  const seen = new Uint8Array(hole.length)
  let best: { cx: number; cy: number; n: number } | null = null
  for (let s = 0; s < hole.length; s++) {
    if (!hole[s] || seen[s]) continue
    const comp = [s]
    seen[s] = 1
    let sx = 0
    let sy = 0
    for (let k = 0; k < comp.length; k++) {
      const i = comp[k]
      const x = i % m.w
      sx += x
      sy += (i - x) / m.w
      for (const j of [x > 0 ? i - 1 : -1, x < m.w - 1 ? i + 1 : -1, i - m.w, i + m.w])
        if (j >= 0 && j < hole.length && hole[j] && !seen[j]) {
          seen[j] = 1
          comp.push(j)
        }
    }
    if (comp.length >= solid * RING_HOLE_MIN && (!best || comp.length > best.n)) best = { cx: Math.round(sx / comp.length), cy: Math.round(sy / comp.length), n: comp.length }
  }
  return best
}

/** 구멍 중심에서 한 방향으로 걸어 구멍을 벗어난 뒤 물체가 이어지는 길이(픽셀). 바탕으로 나가지 못하면 null */
function thickness(m: Mask, x: number, y: number, dx: number, dy: number): number | null {
  let px = x
  let py = y
  while (px >= 0 && py >= 0 && px < m.w && py < m.h && !m.on[py * m.w + px]) {
    px += dx
    py += dy
  }
  if (px < 0 || py < 0 || px >= m.w || py >= m.h) return null
  let n = 0
  while (px >= 0 && py >= 0 && px < m.w && py < m.h && m.on[py * m.w + px]) {
    n++
    px += dx
    py += dy
  }
  return n
}

/** 구멍을 안 메운 마스크(시트는 rawMaskOf, 모델은 solidMask)에서 모양 세부를 잰다. 물체가 없으면 null */
export function detailOf(m: Mask, rows = DETAIL_ROWS): Detail | null {
  const f = fillHoles(m)
  const bb = bboxOf(f)
  if (!bb) return null
  const bh = bb.y1 - bb.y0 + 1
  // 몸통 축: 맨 위 줄과 맨 아래 줄의 가운데(손잡이는 보통 그 사이에 있어 축을 안 끌고 감. 줄별 가운데의 중앙값은 손잡이가 줄의 절반을 넘으면 틀렸음)
  const { l, r } = edges(f, bb, rows)
  const axis = (l[0] + r[0] + l[rows - 1] + r[rows - 1]) / 4
  const half = l.map((v, k) => Math.max(0, Math.min(axis - v, r[k] - axis)))
  const hmax = Math.max(1, ...half)
  const body = half.map((v) => round3(v / hmax))
  // 튀어나온 부품: 어느 줄에서든 한쪽이 몸통 가장자리보다 더 나간 길이의 최대
  let ext = 0
  let side: 'left' | 'right' = 'right'
  l.forEach((v, k) => {
    const outL = axis - v - half[k]
    const outR = r[k] - axis - half[k]
    if (outL > ext) {
      ext = outL
      side = 'left'
    }
    if (outR > ext) {
      ext = outR
      side = 'right'
    }
  })
  const stickShare = ext / (2 * hmax)
  const radius = (cx: 0 | 1, cy: 0 | 1) => cornerRadius(f, bb, cx, cy)
  const corner = { top: round3(Math.min(radius(0, 0), radius(1, 0)) / bh), bottom: round3(Math.min(radius(0, 1), radius(1, 1)) / bh) }
  const hole = biggestHole(m, f)
  let ring: Detail['ring'] = null
  if (hole) {
    const t = (dx: number, dy: number) => thickness(m, hole.cx, hole.cy, dx, dy)
    const up = t(0, -1)
    const down = t(0, 1)
    const lr = [t(-1, 0), t(1, 0)].filter((v): v is number => v != null)
    if (up != null && down != null && lr.length) ring = { up: round3(up / bh), down: round3(down / bh), side: round3(Math.min(...lr) / bh) }
  }
  return { body, bodyAspect: round3((2 * hmax) / bh), stick: stickShare >= STICK_MIN ? { side, ext: round3(stickShare) } : null, corner, ring }
}

// ---- 견주기 ----

/** 몸통 폭 줄별 차이 허용(몸통 가장 넓은 폭 = 1) */
export const BODY_TOL = 0.05
/** 모서리 반지름 차이 허용(물체 높이 대비) */
export const CORNER_TOL = 0.05
/** 손잡이 굵기(구멍 둘레 살 두께) 비율 허용: 작은/큰 이 값 이상 */
export const RING_TOL = 0.85

export type DetailScore = { wall: number; corner: number; ring: number | null; score: number }

/** 시트와 모델의 세부 점수. wall = 1 - 몸통 폭 줄별 차이 최대, corner = 1 - 위·아래 반지름 차이 최대 / 0.2, ring = 둘레 살 두께 비(작은/큰) 가운데 가장 낮은 값(시트에 구멍이 없으면 null).
 *  score 는 셋을 각자 기준으로 나눈 값 가운데 가장 낮은 것(1 로 자름). 1 이면 세 기준을 다 넘음 */
export function detailScore(sheet: Detail | null, model: Detail | null): DetailScore | null {
  if (!sheet || !model) return null
  const wall = round3(1 - Math.max(...sheet.body.map((v, k) => Math.abs(v - (model.body[k] ?? 0)))))
  const corner = round3(Math.max(0, 1 - Math.max(Math.abs(sheet.corner.top - model.corner.top), Math.abs(sheet.corner.bottom - model.corner.bottom)) / 0.2))
  let ring: number | null = null
  if (sheet.ring) {
    const q = (a: number, b: number) => (Math.max(a, b) > 0 ? Math.min(a, b) / Math.max(a, b) : 1)
    ring = model.ring ? round3(Math.min(q(sheet.ring.up, model.ring.up), q(sheet.ring.down, model.ring.down), q(sheet.ring.side, model.ring.side))) : 0
  }
  const parts = [wall / (1 - BODY_TOL), corner / (1 - CORNER_TOL / 0.2), ...(ring == null ? [] : [ring / RING_TOL])]
  return { wall, corner, ring, score: round3(Math.min(1, ...parts)) }
}

const pct = (v: number) => `${Math.round(v * 100)}%`

/** 줄 묶음 이름 */
function rowSpan(a: number, b: number, n: number): string {
  if (a === b) return a === 0 ? '맨 위 줄' : a === n - 1 ? '맨 아래 줄' : `위에서 ${a + 1}줄`
  const mid = (a + b + 1) / 2 / n
  return `${mid < 0.35 ? '위쪽' : mid < 0.65 ? '가운데' : '아래쪽'}(위에서 ${a + 1}~${b + 1}줄)`
}

/** 프롬프트에 붙이는 모양 세부 글. 시트와 어긋난 것만, 어디를 어떻게 고칠지까지. 다 맞으면 빈 배열 */
export function detailLines(sheet: Detail | null, model: Detail | null): string[] {
  if (!sheet || !model) return []
  const out: string[] = []
  // 몸통 벽
  const n = sheet.body.length
  const d = sheet.body.map((v, k) => (model.body[k] ?? 0) - v)
  const bits: string[] = []
  for (let a = 0; a < n; a++) {
    if (Math.abs(d[a]) <= BODY_TOL) continue
    let b = a
    while (b + 1 < n && Math.abs(d[b + 1]) > BODY_TOL && Math.sign(d[b + 1]) === Math.sign(d[a])) b++
    const avg = (v: number[]) => Math.round((v.slice(a, b + 1).reduce((p, q) => p + q, 0) / (b - a + 1)) * 100) / 100
    bits.push(`${rowSpan(a, b, n)} 모델 ${avg(model.body)}, 시트 ${avg(sheet.body)} (${pct(Math.abs(d[a]))} ${d[a] > 0 ? '넓음' : '좁음'})`)
    a = b
  }
  if (bits.length) {
    const mid = d.slice(2, n - 2)
    const ends = d.slice(0, 2).concat(d.slice(n - 2))
    const bulge = mid.length > 0 && mid.every((v) => v > 0) && ends.some((v) => v < -BODY_TOL / 2)
    const flare = d.slice(0, 2).some((v) => v > BODY_TOL) && d.slice(3, n - 2).every((v) => v <= BODY_TOL)
    const fix = bulge ? ' 가운데만 불룩한 술통 모양입니다. 벽을 위아래와 같은 반지름으로 곧게 세우세요.' : flare ? ' 위쪽(입구 테두리)이 밖으로 벌어졌습니다. 테두리를 몸통 벽 안으로 당기세요.' : ' 그 높이의 몸통 폭을 시트 값에 맞추세요.'
    out.push(`몸통 벽(손잡이처럼 한쪽으로 튀어나온 부품을 뺀 높이별 폭, 가장 넓은 폭 = 1): ${bits.join(' / ')}.${fix}`)
  }
  if (Math.abs(model.bodyAspect / sheet.bodyAspect - 1) > BODY_TOL * 2) out.push(`몸통 폭/높이: 모델 ${model.bodyAspect}, 시트 ${sheet.bodyAspect} (${model.bodyAspect > sheet.bodyAspect ? '모델이 더 퍼짐' : '모델이 더 홀쭉'}). 높이는 그대로 두고 몸통 반지름을 시트의 ${pct(sheet.bodyAspect / model.bodyAspect)} 배율로 바꾸세요.`)
  // 튀어나온 부품(손잡이)
  if (sheet.stick) {
    if (!model.stick) out.push(`튀어나온 부품: 시트는 한쪽 옆으로 몸통 폭의 ${pct(sheet.stick.ext)} 만큼 나온 부품(손잡이 같은 것)이 있는데 모델에는 없음.`)
    else if (Math.abs(model.stick.ext / sheet.stick.ext - 1) > 0.2) out.push(`튀어나온 부품: 몸통 바깥으로 나온 길이가 몸통 폭의 ${pct(model.stick.ext)}, 시트 ${pct(sheet.stick.ext)}. ${model.stick.ext > sheet.stick.ext ? '짧게' : '길게'} 하세요.`)
  } else if (model.stick) out.push(`튀어나온 부품: 시트에는 몸통 옆으로 나온 부품이 없는데 모델에 몸통 폭의 ${pct(model.stick.ext)} 만큼 나옴.`)
  // 모서리 둥글기
  const cs: string[] = []
  for (const [name, a, b] of [['위', sheet.corner.top, model.corner.top], ['아래', sheet.corner.bottom, model.corner.bottom]] as const) {
    if (Math.abs(a - b) > CORNER_TOL) cs.push(`${name} 모서리 반지름 모델 ${pct(b)}, 시트 ${pct(a)} (물체 높이 대비, 모델이 ${b < a ? '더 각짐' : '더 둥긂'})`)
  }
  if (cs.length) out.push(`모서리 둥글기: ${cs.join(' / ')}. 곧은 벽은 그대로 두고 모서리 반지름만 시트 값에 맞추세요(cyl 의 bevel, rbox 의 r, lathe 옆선의 모서리 호).`)
  // 손잡이 굵기(구멍 둘레 살 두께)
  if (sheet.ring) {
    if (!model.ring) out.push('구멍 둘레 살 두께: 모델에 구멍(손잡이 안쪽)이 없어 못 잼. 구멍부터 뚫으세요.')
    else {
      const rs: string[] = []
      for (const [name, a, b] of [['위', sheet.ring.up, model.ring.up], ['아래', sheet.ring.down, model.ring.down], ['옆(손잡이 쪽)', sheet.ring.side, model.ring.side]] as const) {
        if (Math.max(a, b) > 0 && Math.min(a, b) / Math.max(a, b) < RING_TOL) rs.push(`${name} 모델 ${pct(b)}, 시트 ${pct(a)}`)
      }
      if (rs.length) {
        const thin = model.ring.up + model.ring.down + model.ring.side < sheet.ring.up + sheet.ring.down + sheet.ring.side
        out.push(`구멍 둘레 살 두께(손잡이 굵기, 물체 높이 대비): ${rs.join(' / ')}. 모델이 ${thin ? '가늘어 보임: 손잡이 관 반지름을 키우되 구멍은 시트 크기로 유지(바깥 윤곽을 같이 키움)' : '두꺼움: 손잡이 관 반지름을 줄임'}.`)
      }
    }
  }
  return out
}

/** 첫 회차에 주는 시트 실측 글(모델 점검과 같은 잣대로 잰 값). 눈대중 대신 이 숫자로 몸통, 모서리, 손잡이를 잡게 한다 */
export function detailText(label: string, d: Detail | null): string {
  if (!d) return ''
  const bits = [`몸통 높이별 폭(손잡이 등 튀어나온 부품을 뺀, 가장 넓은 폭 = 1, 위에서 아래로) ${d.body.join(' ')}`, `몸통 가장 넓은 폭/높이 ${d.bodyAspect}`]
  if (d.stick) bits.push(`${d.stick.side === 'left' ? '왼쪽' : '오른쪽'}으로 튀어나온 부품(손잡이)이 몸통 밖으로 몸통 폭의 ${pct(d.stick.ext)}`)
  bits.push(`위 모서리 반지름 높이의 ${pct(d.corner.top)}, 아래 모서리 ${pct(d.corner.bottom)}`)
  if (d.ring) bits.push(`구멍 둘레 살 두께(손잡이 굵기) 위 ${pct(d.ring.up)}, 아래 ${pct(d.ring.down)}, 옆 ${pct(d.ring.side)} (물체 높이 대비)`)
  return `- ${label}: ${bits.join(', ')}`
}

/** 한 회차의 모양 세부: 판정 시점(정면, 옆)마다 시트와 모델을 견줘 가장 낮은 점수와 시점별 어긋남 글. 아이콘만(캐릭터는 null) */
export function detailRound(kind: Kind, pairs: readonly (readonly [Mask, Mask])[]): { score: DetailScore; notes: string[] } | null {
  if (kind === 'char') return null
  const vs = viewsOf(kind)
  let worst: DetailScore | null = null
  const notes: string[] = []
  for (const i of judgedViews(kind)) {
    const pair = pairs[i]
    if (!pair) continue
    const sheet = detailOf(pair[0])
    const model = detailOf(pair[1])
    const sc = detailScore(sheet, model)
    if (!sc) continue
    if (!worst || sc.score < worst.score) worst = sc
    for (const line of detailLines(sheet, model)) notes.push(`${vs[i].ko}: ${line}`)
  }
  return worst ? { score: worst, notes } : null
}

/** 첫 회차 프롬프트에 붙이는 시트 실측(판정 시점마다). 아이콘만 */
export function detailMeasureText(kind: Kind, sheets: readonly Mask[]): string {
  if (kind === 'char') return ''
  const vs = viewsOf(kind)
  const lines = judgedViews(kind).map((i) => (sheets[i] ? detailText(vs[i].ko, detailOf(sheets[i])) : '')).filter(Boolean)
  return lines.length ? `## 시트 모양 실측 (손잡이를 뺀 몸통 벽, 모서리 둥글기, 손잡이 굵기. 이 숫자에 맞추세요)\n${lines.join('\n')}\n` : ''
}
