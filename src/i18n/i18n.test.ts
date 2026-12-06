import { afterEach, describe, expect, test } from 'vitest'
import { en } from './en'
import { ko } from './ko'
import { getLang, setLang, t } from './index'

afterEach(() => setLang('en'))

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')

describe('i18n', () => {
  test('ko 와 en 은 같은 키를 갖는다', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ko).sort())
  })
  test('두 언어의 {변수} 가 같다', () => {
    for (const k of Object.keys(ko) as (keyof typeof ko)[]) expect([k, vars(en[k])]).toEqual([k, vars(ko[k])])
  })
  test('em-dash 를 쓰지 않는다', () => {
    for (const d of [ko, en]) for (const v of Object.values(d)) expect(v).not.toContain(String.fromCharCode(0x2014))
  })
  test('en 에는 한글이 없다', () => {
    expect(Object.entries(en).filter(([, v]) => /[가-힣]/.test(v)).map(([k]) => k)).toEqual([])
  })
  test('언어를 바꾸면 t 가 따라간다', () => {
    setLang('ko')
    expect(getLang()).toBe('ko')
    expect(t('p.export')).toBe(ko['p.export'])
    setLang('en')
    expect(t('p.export')).toBe(en['p.export'])
  })
})
