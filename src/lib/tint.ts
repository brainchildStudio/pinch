// 3D 모델의 주색 바꾸기. 하네스 아이콘처럼 주색 계열만 옮기고 흰색, 회색, 검정, 다른 계열 강조색은 그대로 둔다.
// 주색은 채도 있는 재질 가운데 겉넓이가 가장 큰 것. 같은 계열의 재질은 주색과의 명암 차이를 지킨 채 따라간다.

export type TintMaterial = { key: string; hex: string; weight: number; name: string }

type Hsl = { h: number; s: number; l: number }

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

export function hexToHsl(hex: string): Hsl {
  const v = hex.replace('#', '')
  const r = parseInt(v.slice(0, 2), 16) / 255
  const g = parseInt(v.slice(2, 4), 16) / 255
  const b = parseInt(v.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: (h * 60 + 360) % 360, s, l }
}

export function hslToHex({ h, s, l }: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  const to = (n: number) => Math.round(clamp01(n + m) * 255).toString(16).padStart(2, '0')
  return `#${to(r)}${to(g)}${to(b)}`
}

/** 표정, 볼, 눈 같은 얼굴 부품은 색을 바꾸지 않는다 */
const KEEP_NAME = /face|eye|cheek|mouth|brow|pupil|blush|볼|눈|입/i

/** 주색 계열로 볼 만큼 채도가 있는지. 흰색, 회색, 검정은 빠진다 */
const colored = (c: Hsl) => c.s >= 0.25 && c.l >= 0.1 && c.l <= 0.92

const hueGap = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180)

/** 같은 계열로 볼 색상각 거리 */
export const FAMILY_DEG = 40

/** 고른 색으로 바꿀 재질과 새 색. 바꿀 것이 없으면 빈 Map */
export function planTint(mats: TintMaterial[], tint: string): Map<string, string> {
  const out = new Map<string, string>()
  if (!/^#[0-9a-f]{6}$/i.test(tint)) return out
  const cands = mats.filter((m) => !KEEP_NAME.test(m.name)).map((m) => ({ ...m, hsl: hexToHsl(m.hex) })).filter((m) => colored(m.hsl))
  if (cands.length === 0) return out
  // 같은 계열(색상각 가까운 재질)끼리 넓이를 합쳐 가장 넓은 계열을 고르고, 그 안에서 가장 넓은 색을 주색으로 본다
  const family = (h: number) => cands.filter((c) => hueGap(c.hsl.h, h) <= FAMILY_DEG).reduce((n, c) => n + c.weight, 0)
  const top = cands.map((c) => ({ c, f: family(c.hsl.h) })).reduce((a, b) => (b.f > a.f || (b.f === a.f && b.c.weight > a.c.weight) ? b : a)).c
  const main = cands.filter((c) => hueGap(c.hsl.h, top.hsl.h) <= FAMILY_DEG).reduce((a, b) => (b.weight > a.weight ? b : a)).hsl
  const t = hexToHsl(tint)
  for (const m of cands) {
    if (hueGap(m.hsl.h, main.h) > FAMILY_DEG) continue
    out.set(m.key, hslToHex(shiftHsl(m.hsl, main, t)))
  }
  return out
}

/** 주색 main 이 t 로 옮겨 가는 만큼 c 를 옮긴다(색상각 차, 채도 비, 명도 차) */
function shiftHsl(c: Hsl, main: Hsl, t: Hsl): Hsl {
  return { h: (c.h + (t.h - main.h) + 360) % 360, s: clamp01(c.s * (main.s > 0 ? t.s / main.s : 1)), l: clamp01(c.l + (t.l - main.l)) }
}

/**
 * 꼭짓점 색(풍선 결의 그라데이션 같은 것) 하나를 옮긴다. from 은 그 재질의 대표색(꼭짓점 색 평균), to 는 planTint 가 정한 새 대표색.
 * 재질 하나와 같은 규칙: 같은 계열이고 채도가 있는 꼭짓점만 from -> to 가 옮겨 가는 만큼 따라가고, 흰색, 회색, 다른 계열은 그대로 둔다.
 */
export function retintVertex(hex: string, from: string, to: string): string {
  const c = hexToHsl(hex)
  const f = hexToHsl(from)
  if (!colored(c) || hueGap(c.h, f.h) > FAMILY_DEG) return hex
  return hslToHex(shiftHsl(c, f, hexToHsl(to)))
}
