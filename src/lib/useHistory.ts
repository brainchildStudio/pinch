import { useCallback, useEffect, useRef, useState } from 'react'
import { canRedo, canUndo, endGroup, initHistory, pushHistory, redo, undo, type History } from './history.ts'

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['range', 'checkbox'].includes((t as HTMLInputElement).type)))

/**
 * 문서 한 벌의 되돌리기 기록(3D, 스튜디오, 아이콘 작업대 공통).
 * 같은 묶음 이름은 한 단계로 합치고, 입력 멈춤 0.5초, 칸을 떠남, 포인터를 뗌, (입력 칸 밖에서) 키를 놓으면 묶음을 끝낸다.
 * 글 입력 칸에서는 단축키를 건드리지 않아 칸의 기본 되돌리기가 동작한다.
 */
export function useHistory<T>() {
  const [hist, setHist] = useState<History<T | null>>(() => initHistory<T | null>(null))
  const pointerDown = useRef(false)
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const reset = useCallback((doc: T) => setHist(initHistory<T | null>(doc)), [])
  /** 문서를 고친다. group 이 있으면 같은 이름끼리 한 단계로 합친다 */
  const commit = useCallback((fn: (d: T) => T, group: string | null = null) => {
    setHist((h) => (h.present ? pushHistory(h, fn(h.present), group) : h))
    clearTimeout(idle.current)
    if (group) idle.current = setTimeout(() => !pointerDown.current && setHist(endGroup), 500)
  }, [])
  const doUndo = useCallback(() => setHist((h) => undo(h)), [])
  const doRedo = useCallback(() => setHist((h) => redo(h)), [])

  useEffect(() => {
    const down = () => (pointerDown.current = true)
    const end = () => {
      pointerDown.current = false
      setHist(endGroup)
    }
    // 슬라이더를 키로 움직이다 키를 놓으면 끝. 글 입력 중에는 칸을 떠나거나 0.5초 멈출 때까지 한 묶음
    const keyEnd = (e: KeyboardEvent) => !typing(e.target) && end()
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || typing(e.target)) return
      const k = e.key.toLowerCase()
      if (k === 'z' || k === 'y') {
        e.preventDefault()
        setHist((h) => (k === 'y' || e.shiftKey ? redo(h) : undo(h)))
      }
    }
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('focusout', end)
    window.addEventListener('keyup', keyEnd)
    window.addEventListener('keydown', key)
    return () => {
      clearTimeout(idle.current)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('focusout', end)
      window.removeEventListener('keyup', keyEnd)
      window.removeEventListener('keydown', key)
    }
  }, [])

  return { doc: hist.present, reset, commit, undo: doUndo, redo: doRedo, canUndo: canUndo(hist), canRedo: canRedo(hist) }
}
