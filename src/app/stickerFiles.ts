import { useEffect, useState } from 'react'
import { fetchSticker } from '../lib/bridge.ts'
import type { Cell } from '../lib/pack.ts'
import { checkMotion, readWebp, type StickerCheck, type WebpInfo } from '../lib/webp.ts'
import { STICKER } from '../lib/sticker.ts'

export type Kind = 'motion' | 'still'
export type File = { url: string; bytes: Uint8Array; info: WebpInfo | null }

const cache = new Map<string, Promise<File>>()
const keyOf = (pack: string, id: string, kind: Kind, c: Cell) => `${pack}/${c.model}/${id}/${kind}/${c.at ?? 0}/${kind === 'motion' ? c.kb : c.kbStill}`

/** 칸 하나의 결과 파일. 같은 칸을 다시 뽑으면(at 이 바뀜) 새로 받는다 */
export function loadSticker(pack: string, id: string, kind: Kind, c: Cell): Promise<File> {
  const k = keyOf(pack, id, kind, c)
  let hit = cache.get(k)
  if (!hit) {
    hit = fetchSticker(pack, c.model ?? 0, id, kind).then(async (b) => {
      const bytes = new Uint8Array(await b.arrayBuffer())
      return { url: URL.createObjectURL(b), bytes, info: readWebp(bytes) }
    })
    cache.set(k, hit)
    hit.catch(() => cache.delete(k))
  }
  return hit
}

/** 화면용: 받는 동안 null, 못 받으면 'error' */
export function useSticker(pack: string, id: string | null, kind: Kind, c: Cell | undefined): File | null | 'error' {
  const [got, setGot] = useState<{ k: string; f: File | 'error' } | null>(null)
  const k = id && c && c.status === 'done' ? keyOf(pack, id, kind, c) : null
  useEffect(() => {
    if (!k || !id || !c) return
    let live = true
    loadSticker(pack, id, kind, c).then((f) => live && setGot({ k, f }), () => live && setGot({ k, f: 'error' }))
    return () => {
      live = false
    }
    // c 의 값은 k 에 들어 있다
  }, [k])
  return k && got?.k === k ? got.f : null
}

export const checkFile = (f: File): StickerCheck | null => (f.info ? checkMotion(f.info, STICKER) : null)
