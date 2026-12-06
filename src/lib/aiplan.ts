// AI 작업을 보내기 전 요약(예상)과 진행 단계, 장면 동작이 건드리는 구역. 순수 함수만 둔다.
import type { Action } from './actions.ts'

export type StepId = 'write' | 'preview' | 'pick' | 'review' | 'build' | 'add'
/** 자기 검토에서 고치는 최대 횟수. 서버와 같은 값 */
export const MAX_FIXES = 2
/** 이 PC 에서 잰 대략 값(초). 요약의 예상 시간에만 쓴다 */
export const EST = { agentSec: 50, renderSec: 14, buildSec: 20 } as const

export type IconPlan = { candidates: number; review: boolean; rounds: number; agentCalls: number; renders: number; minutes: number; steps: StepId[] }

const toMinutes = (sec: number) => Math.max(1, Math.round(sec / 60))

/** 새 아이콘. 후보는 에이전트를 나란히 불러 한 번 기다리는 시간으로 센다 */
export function planIcon(opts: { candidates: number; review: boolean }): IconPlan {
  const candidates = Math.min(3, Math.max(1, Math.round(opts.candidates)))
  const rounds = opts.review ? MAX_FIXES : 0
  const previews = candidates > 1 ? candidates : 0
  const reviewRenders = opts.review ? rounds + 1 : 0
  const sec = EST.agentSec + previews * EST.renderSec + rounds * EST.agentSec + reviewRenders * EST.renderSec + EST.buildSec
  const steps: StepId[] = ['write']
  if (candidates > 1) steps.push('preview', 'pick')
  if (opts.review) steps.push('review')
  steps.push('build', 'add')
  return { candidates, review: opts.review, rounds, agentCalls: candidates + rounds, renders: previews + reviewRenders, minutes: toMinutes(sec), steps }
}

export const planScene = () => ({ agentCalls: 1, renders: 0, minutes: toMinutes(EST.agentSec) })

/** 후보를 고르기 전까지와 고른 뒤로 단계를 나눈다 */
export const stepsBeforePick = (steps: StepId[]) => steps.slice(0, steps.indexOf('pick') + 1)
export const stepsAfterPick = (steps: StepId[]) => steps.slice(steps.indexOf('pick') + 1)

export type Target = 'angle' | 'camera' | 'bg' | 'light' | 'asset' | 'pose' | 'export'

/** 장면 동작이 건드리는 오른쪽 구역(화면에서 반짝일 곳). 중복 없이 */
export function actionTargets(actions: readonly Action[]): Target[] {
  const map: Record<Action['type'], Target> = { rotate: 'angle', preset: 'angle', camera: 'camera', background: 'bg', light: 'light', select: 'asset', pose: 'pose', export: 'export' }
  return [...new Set(actions.map((a) => map[a.type]))]
}
