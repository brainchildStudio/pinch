import { describe, expect, test } from 'vitest'
import { bpyFixPrompt, bpyPrompt, charSheetPrompt, dslFixPrompt, measureText, pickStyleRefs, sheetPrompt } from '../server/sheetPrompts.ts'

describe('시트 프롬프트', () => {
  test('세 시점, 흰 바탕, 그림자 없음, 요청을 담는다', () => {
    const p = sheetPrompt('분홍 리본 선물 상자')
    expect(p).toContain('분홍 리본 선물 상자')
    expect(p).toMatch(/front view/)
    expect(p).toMatch(/three-quarter/)
    expect(p).toMatch(/side view/)
    expect(p).toContain('#ffffff')
    expect(p).toContain('NO ground shadow')
    expect(p).toContain('sheet.png')
  })
  test('결 기준 그림은 요청한 물건과 같은 것을 뺀다', () => {
    expect(pickStyleRefs('분홍 리본 선물 상자')).toEqual(['bell', 'piggy'])
    expect(pickStyleRefs('알림 종')).toEqual(['piggy', 'home'])
    expect(pickStyleRefs('돼지 저금통')).not.toContain('piggy')
  })
  test('캐릭터 시트: 다섯 방향, 웜 오프화이트, 규칙 문장', () => {
    const p = charSheetPrompt('남산 타워 모자를 쓴 캐릭터', true)
    for (const w of ['front', 'three-quarter', 'side', 'back', '#f6f1ea', 'felt', 'EXACTLY', 'layout guide', 'no face', 'short and thick', '남산 타워']) expect(p).toContain(w)
    expect(charSheetPrompt('a', false)).not.toContain('EXACTLY')
    expect(p).not.toContain(String.fromCharCode(0x2014))
  })
  test('실측 글과 캐릭터 bpy 글', () => {
    const m = measureText('icon', [{ aspect: 0.8, widths: [0.5, 1] }, null, { aspect: 0.7, widths: [1, 1] }])
    expect(m).toContain('정면: 가로/세로 0.8')
    expect(m).not.toContain('3/4:')
    expect(measureText('icon', [null])).toBe('')
    const c = bpyPrompt('캐릭터', 'char', m)
    expect(c).toContain('3/4 오른쪽')
    expect(c).toContain('법선 방향으로 반쯤')
    expect(c).toContain('시트 실측')
    expect(bpyFixPrompt('캐릭터', 'x', 2, 3, { views: [0.9, 0.8, 0.8, 0.8, 0.8], mean: 0.82 }, '', 'char')).toContain('뒤 0.8')
  })
  test('고침 글은 점수와 메모를 담고 em-dash 가 없다', () => {
    const s = { views: [0.8, 0.7, 0.6], mean: 0.7 }
    const d = dslFixPrompt('선물', '{}', 2, 3, s, '리본을 더 굵게')
    expect(d).toContain('평균 0.7')
    expect(d).toContain('리본을 더 굵게')
    const b = bpyFixPrompt('선물', 'import bpy', 2, 3, s, '')
    expect(b).not.toContain('사용자 메모')
    for (const x of [d, b, bpyPrompt('선물'), sheetPrompt('a')]) expect(x).not.toContain(String.fromCharCode(0x2014))
  })
  test('고침 글은 색 영역 점수와 묶음별 빠진 곳을 담는다', () => {
    const region = { hex: '#df7eb5', name: '분홍', share: 0.3, iou: 0.41, modelHex: '#d885b8', miss: 0.45, over: 0.02, missAt: '아래 가운데', overAt: '' }
    const color = { views: [0.6, 0.5, 0.55], mean: 0.55, regions: [[region], [], []] }
    const b = bpyFixPrompt('선물', 'x', 2, 3, { views: [0.9, 0.9, 0.9], mean: 0.9, color }, '')
    for (const w of ['실루엣 겹침', '색 영역 겹침', '평균 0.55', '분홍 #df7eb5(면적 30%) 0.41', '빠진 곳 45%(아래 가운데)', '색 영역 그림']) expect(b).toContain(w)
    expect(b).not.toContain('넘친 곳 2%')
    expect(b).not.toContain(String.fromCharCode(0x2014))
  })
})
