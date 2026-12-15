// webp 파일 머리만 읽어 크기, 프레임 수, 프레임 시간, 반복을 알아낸다. 스티커 규격 점검과 zip 전 파일 확인이 쓴다.
export type WebpInfo = { width: number; height: number; frames: number; durations: number[]; loop: number | null; animated: boolean; bytes: number }

const tag = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3])
const u24 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)
const u32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0

/** 읽지 못하면 null */
export function readWebp(b: Uint8Array): WebpInfo | null {
  if (b.length < 30 || tag(b, 0) !== 'RIFF' || tag(b, 8) !== 'WEBP') return null
  let width = 0
  let height = 0
  let loop: number | null = null
  const durations: number[] = []
  let still = false
  let at = 12
  while (at + 8 <= b.length) {
    const kind = tag(b, at)
    const len = u32(b, at + 4)
    const body = at + 8
    if (body + len > b.length) return null
    if (kind === 'VP8X') {
      width = u24(b, body + 4) + 1
      height = u24(b, body + 7) + 1
    } else if (kind === 'ANIM') loop = b[body + 4] | (b[body + 5] << 8)
    else if (kind === 'ANMF') durations.push(u24(b, body + 12))
    else if (kind === 'VP8 ' && !width) {
      width = (b[body + 6] | (b[body + 7] << 8)) & 0x3fff
      height = (b[body + 8] | (b[body + 9] << 8)) & 0x3fff
      still = true
    } else if (kind === 'VP8L' && !width) {
      const v = u32(b, body + 1)
      width = (v & 0x3fff) + 1
      height = ((v >> 14) & 0x3fff) + 1
      still = true
    }
    at = body + len + (len & 1)
  }
  if (!width || !height) return null
  return { width, height, frames: still ? 1 : durations.length, durations, loop, animated: durations.length > 0, bytes: b.length }
}

export type StickerCheck = { size: boolean; frames: boolean; times: boolean; kb: boolean; loop: boolean }

/** 움직이는 스티커 한 장이 규격(크기, 프레임 수와 시간, 용량, 무한 반복)에 맞는지 */
export function checkMotion(info: WebpInfo, spec: { size: number; frames: number; ms: readonly number[]; maxKb: number }): StickerCheck {
  return {
    size: info.width === spec.size && info.height === spec.size,
    frames: info.frames === spec.frames,
    times: info.durations.length === spec.ms.length && info.durations.every((d, i) => d === spec.ms[i]),
    kb: info.bytes <= spec.maxKb * 1024,
    loop: info.loop === 0,
  }
}
export const allOk = (c: StickerCheck): boolean => Object.values(c).every(Boolean)
