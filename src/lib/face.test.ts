import { describe, expect, it } from 'vitest'
import { availableFaces, faceVisibility } from './face.ts'

describe('기본 표정', () => {
  it('표정 부품이 여럿이면 점 눈과 웃는 입만 켠다', () => {
    const v = faceVisibility(['Menchi', 'Brows', 'EyesArc', 'EyesDot', 'EyesShut', 'MouthO', 'MouthSmile', 'MouthWavy'])!
    expect([...v].filter(([, on]) => on).map(([n]) => n)).toEqual(['EyesDot', 'MouthSmile'])
    expect(v.get('Brows')).toBe(false)
    expect(v.has('Menchi')).toBe(false)
  })
  it('표정 부품 구성이 아니면 손대지 않는다', () => {
    expect(faceVisibility(['body', 'eye', 'eye.001'])).toBeNull()
    expect(faceVisibility(['EyesDot', 'Brows'])).toBeNull()
  })
})

describe('표정 고르기', () => {
  const all = ['Menchi', 'Brows', 'EyesArc', 'EyesDot', 'EyesShut', 'EyesWink', 'MouthO', 'MouthOpen', 'MouthSmile', 'MouthWavy']
  const on = (v: Map<string, boolean>) => [...v].filter(([, o]) => o).map(([n]) => n)
  it('부품이 다 있으면 일곱 표정을 다 고를 수 있다', () => {
    expect(availableFaces(all)).toEqual(['smile', 'joy', 'wow', 'happy', 'glee', 'wink', 'sad'])
  })
  it('고른 표정의 부품만 켠다', () => {
    expect(on(faceVisibility(all, 'wink')!)).toEqual(['EyesWink', 'MouthOpen'])
    expect(on(faceVisibility(all, 'sad')!)).toEqual(['Brows', 'EyesDot', 'MouthWavy'])
  })
  it('없는 부품이 필요한 표정은 목록에서 빠지고, 고르면 기본 표정', () => {
    const few = ['EyesDot', 'MouthSmile', 'MouthO']
    expect(availableFaces(few)).toEqual(['smile', 'wow'])
    expect(on(faceVisibility(few, 'wink')!)).toEqual(['EyesDot', 'MouthSmile'])
  })
  it('표정 부품이 없는 파일은 고를 것이 없다', () => {
    expect(availableFaces(['body'])).toEqual([])
  })
})
