import { describe, expect, it } from 'vitest'
import { hexToHsl, hslToHex, planTint, retintVertex } from './tint.ts'

describe('planTint', () => {
  it('주색이 고른 색이 되고 같은 계열은 명암 차이를 지킨다', () => {
    const plan = planTint(
      [
        { key: 'body', hex: '#e2677f', weight: 900, name: 'body' },
        { key: 'knob', hex: '#c94e68', weight: 100, name: 'knob' },
      ],
      '#2b6cff',
    )
    expect(plan.get('body')).toBe('#2b6cff')
    const knob = hexToHsl(plan.get('knob')!)
    expect(knob.l).toBeLessThan(hexToHsl('#2b6cff').l)
    expect(Math.abs(knob.h - hexToHsl('#2b6cff').h)).toBeLessThan(10)
  })

  it('흰색, 다른 계열 강조색, 얼굴 부품은 그대로 둔다', () => {
    const plan = planTint(
      [
        { key: 'card', hex: '#2b6cff', weight: 800, name: 'card' },
        { key: 'chip', hex: '#e9c46a', weight: 50, name: 'chip' },
        { key: 'white', hex: '#ffffff', weight: 300, name: 'w' },
        { key: 'cheek', hex: '#3060ee', weight: 20, name: 'Cheek' },
      ],
      '#e2677f',
    )
    expect([...plan.keys()]).toEqual(['card'])
  })

  it('한 계열이 여러 색으로 나뉘어도 계열 넓이로 주색을 고른다', () => {
    const plan = planTint(
      [
        { key: 'box', hex: '#d6b84f', weight: 6.4, name: 'box' },
        { key: 'lid', hex: '#e2c765', weight: 4.6, name: 'lid' },
        { key: 'ribbon', hex: '#e2677f', weight: 7.1, name: 'ribbon' },
      ],
      '#2b6cff',
    )
    expect(plan.get('box')).toBe('#2b6cff')
    expect(plan.has('lid')).toBe(true)
    expect(plan.has('ribbon')).toBe(false)
  })

  it('잘못된 색이나 채도 있는 재질이 없으면 바꾸지 않는다', () => {
    expect(planTint([{ key: 'a', hex: '#e2677f', weight: 1, name: 'a' }], 'red').size).toBe(0)
    expect(planTint([{ key: 'a', hex: '#cccccc', weight: 1, name: 'a' }], '#2b6cff').size).toBe(0)
  })

  it('hsl 왕복', () => {
    for (const h of ['#e2677f', '#2b6cff', '#62b58b', '#000000', '#ffffff']) expect(hslToHex(hexToHsl(h))).toBe(h)
  })

  it('꼭짓점 색 그라데이션도 주색을 따라가고 명암 차이는 지킨다', () => {
    // 풍선 결: 아래 진한 분홍(deep) -> 위 연한 분홍(soft). 대표색은 평균
    const deep = '#d883c2'
    const soft = '#f0c0e2'
    const mean = '#e4a2d2'
    const plan = planTint([{ key: 'balloon', hex: mean, weight: 10, name: 'grad-secondary' }], '#2b6cff')
    const to = plan.get('balloon')!
    expect(to).toBe('#2b6cff')
    expect(retintVertex(mean, mean, to)).toBe('#2b6cff')
    const d = hexToHsl(retintVertex(deep, mean, to))
    const s = hexToHsl(retintVertex(soft, mean, to))
    expect(Math.abs(d.h - hexToHsl(to).h)).toBeLessThan(12)
    expect(Math.abs(s.h - hexToHsl(to).h)).toBeLessThan(12)
    expect(d.l).toBeLessThan(s.l)
  })

  it('꼭짓점 색 중 흰색, 회색, 다른 계열은 그대로 둔다', () => {
    const from = '#e4a2d2'
    for (const keep of ['#ffffff', '#c4c4c4', '#53bd83']) expect(retintVertex(keep, from, '#2b6cff')).toBe(keep)
  })
})
