import { useSyncExternalStore } from 'react'
import { en } from './en.ts'
import { ko } from './ko.ts'

export type Lang = 'en' | 'ko'
export type Key = keyof typeof ko

const STORE = 'pinch:lang'
const DICT: Record<Lang, Record<Key, string>> = { en, ko }
const subs = new Set<() => void>()

function read(): Lang {
  try {
    const v = localStorage.getItem(STORE)
    if (v === 'en' || v === 'ko') return v
  } catch {
    /* 저장소 막힘: 기본값 */
  }
  return 'en'
}

let lang: Lang = typeof localStorage === 'undefined' ? 'en' : read()
if (typeof document !== 'undefined') document.documentElement.lang = lang

export const getLang = () => lang

export function setLang(next: Lang) {
  if (next === lang) return
  lang = next
  try {
    localStorage.setItem(STORE, next)
  } catch {
    /* 저장소 막힘: 이번 방문만 */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = next
  subs.forEach((f) => f())
}

/** 현재 언어로 문구를 가져온다. {name} 자리는 vars 로 채운다 */
export function t(key: Key, vars?: Record<string, string | number>): string {
  const s = DICT[lang][key] ?? DICT.ko[key] ?? key
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}

/** 언어가 바뀌면 이 훅을 쓰는 컴포넌트가 다시 그려진다 */
export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => lang,
  )
}
