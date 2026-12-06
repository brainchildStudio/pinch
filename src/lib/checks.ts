// 3D 작업대의 점검 규칙. 화면 작업대의 점수·어긋남과 같은 자리에 쓴다.
import { t } from '../i18n/index.ts'
import { DEFAULT_STATE, PRESETS, matchPreset, type ExportSize, type SceneState } from './scene.ts'

export type CheckSev = 'ok' | 'warn' | 'err'

export interface Check<I extends string = 'bg' | 'front' | 'shadow' | 'size'> {
  id: I
  label: string
  sev: CheckSev
  /** 오른쪽에 보이는 값. 통과면 「통과」 */
  value: string
  /** 안전한 고침이 있는지(통과면 false) */
  fixable: boolean
}

export const MAX_SHADOW = 0.4
export const MIN_SIZE = 1024

export const colorEq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

const angleText = (s: SceneState) => {
  const id = matchPreset(s.rotation)
  return id ? PRESETS.find((p) => p.id === id)!.label : `Y ${Math.round(s.rotation.y)}° X ${Math.round(s.rotation.x)}°`
}

/** palette 는 스타일 기준의 색. 배경은 투명이거나 이 안의 색이어야 한다 */
export function runChecks(state: SceneState, size: number, palette: readonly string[]): Check[] {
  const bgOk = state.background.mode === 'transparent' || palette.some((c) => colorEq(c, (state.background as { color: string }).color))
  const front = matchPreset(state.rotation) === 'front'
  const shadowOk = state.shadow <= MAX_SHADOW + 1e-9
  const sizeOk = size >= MIN_SIZE
  const pass = t('b3c.pass')
  return [
    { id: 'bg', label: t('b3c.bg'), sev: bgOk ? 'ok' : 'err', value: bgOk ? pass : t('b3c.outside'), fixable: !bgOk },
    { id: 'front', label: t('b3c.front'), sev: front ? 'ok' : 'warn', value: front ? pass : angleText(state), fixable: !front },
    { id: 'shadow', label: t('b3c.shadow', { n: MAX_SHADOW }), sev: shadowOk ? 'ok' : 'warn', value: shadowOk ? pass : state.shadow.toFixed(2), fixable: !shadowOk },
    { id: 'size', label: t('b3c.size', { n: MIN_SIZE }), sev: sizeOk ? 'ok' : 'err', value: sizeOk ? pass : String(size), fixable: !sizeOk },
  ]
}

/** 꼭 고칠 것 -10, 살펴볼 것 -7 */
export const scoreOf = (checks: readonly Pick<Check<string>, 'sev'>[]) => Math.max(0, 100 - checks.filter((c) => c.sev === 'err').length * 10 - checks.filter((c) => c.sev === 'warn').length * 7)

export const openChecks = <C extends Pick<Check<string>, 'sev'>>(checks: readonly C[]): C[] => checks.filter((c) => c.sev !== 'ok')

/** 걸린 항목만 안전한 값으로 되돌린다. 배경은 기준 색의 첫 색 */
export function autofix(state: SceneState, size: ExportSize | number, palette: readonly string[]): { state: SceneState; size: number; fixed: number } {
  let s = state
  let sz = size
  let fixed = 0
  for (const c of runChecks(state, size, palette)) {
    if (!c.fixable) continue
    fixed++
    if (c.id === 'bg') s = { ...s, background: palette[0] ? { mode: 'solid', color: palette[0] } : { mode: 'transparent' } }
    if (c.id === 'front') s = { ...s, rotation: { ...DEFAULT_STATE.rotation } }
    if (c.id === 'shadow') s = { ...s, shadow: MAX_SHADOW }
    if (c.id === 'size') sz = MIN_SIZE
  }
  return { state: s, size: sz, fixed }
}

/** 내보내기가 끝난 장면을 가리는 표시. 이 값이 달라지면 다시 내보내야 한다 */
export const signatureOf = (state: SceneState, size: number, angles: readonly string[], checked: readonly string[]) => JSON.stringify([state, size, angles, checked])
