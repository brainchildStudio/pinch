// 팩 받기: 받을 파일 목록과 zip 묶기. 파일 바이트는 화면이 브리지에서 받아 넣는다.
import { zipSync } from 'fflate'
import { usableIds, type Pack } from './pack.ts'
import { motionName, stillName, zipName } from './sticker.ts'

export type ZipRange = 'all' | 'motion' | 'still'
export type ZipItem = { id: string; kind: 'motion' | 'still'; name: string }

/** 받을 파일 목록. 팩에 들어가는 칸(뽑았고 모델이 같은 칸)만, 프리셋 순서로 */
export function zipPlan(p: Pack, order: readonly string[], range: ZipRange, prefix = p.prefix): ZipItem[] {
  const out: ZipItem[] = []
  for (const id of usableIds(p, order)) {
    if (range !== 'still') out.push({ id, kind: 'motion', name: motionName(prefix, id) })
    if (range !== 'motion') out.push({ id, kind: 'still', name: stillName(prefix, id) })
  }
  return out
}

/** 칸 수는 팩 종 수(움직임과 정지를 한 종으로 센다) */
export const zipFile = (p: Pack, order: readonly string[], prefix = p.prefix): string => zipName(prefix, usableIds(p, order).length)

/** 이미 압축된 webp 라 저장만 한다(level 0) */
export const buildZip = (files: Record<string, Uint8Array>): Uint8Array => zipSync(files, { level: 0 })
