import { describe, expect, test } from 'vitest'
import { actionTargets, planIcon, planScene, stepsAfterPick, stepsBeforePick } from './aiplan.ts'

describe('planIcon', () => {
  test('후보 3, 검토 켬: 단계와 횟수', () => {
    const p = planIcon({ candidates: 3, review: true })
    expect(p.steps).toEqual(['write', 'preview', 'pick', 'review', 'build', 'add'])
    expect(p.agentCalls).toBe(5)
    expect(p.renders).toBe(6)
    expect(p.rounds).toBe(2)
    expect(p.minutes).toBeGreaterThanOrEqual(3)
  })
  test('후보 1, 검토 끔: 고르기 단계가 없음', () => {
    const p = planIcon({ candidates: 1, review: false })
    expect(p.steps).toEqual(['write', 'build', 'add'])
    expect(p.agentCalls).toBe(1)
    expect(p.renders).toBe(0)
  })
  test('후보 수는 1~3 으로 맞춤', () => {
    expect(planIcon({ candidates: 9, review: false }).candidates).toBe(3)
    expect(planIcon({ candidates: 0, review: false }).candidates).toBe(1)
  })
  test('고르기 앞뒤로 나눔', () => {
    const s = planIcon({ candidates: 2, review: true }).steps
    expect(stepsBeforePick(s)).toEqual(['write', 'preview', 'pick'])
    expect(stepsAfterPick(s)).toEqual(['review', 'build', 'add'])
  })
  test('장면은 에이전트 한 번, 렌더 없음', () => {
    expect(planScene()).toMatchObject({ agentCalls: 1, renders: 0 })
  })
})

describe('actionTargets', () => {
  test('동작별 구역, 중복 제거', () => {
    expect(
      actionTargets([
        { type: 'rotate', y: 10, mode: 'add' },
        { type: 'preset', name: 'front' },
        { type: 'light', name: 'soft' },
        { type: 'background', mode: 'transparent' },
      ]),
    ).toEqual(['angle', 'light', 'bg'])
    expect(actionTargets([])).toEqual([])
  })
})
