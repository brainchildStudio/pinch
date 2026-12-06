// Blender 폴더(브리지가 지켜보는 폴더)를 읽는 쪽. 브리지가 꺼져 있으면 null.
import { BRIDGE } from './bridge.ts'

export type InboxFile = { name: string; from: 'glb' | 'blend'; mtime: number; size: number }
export type InboxInfo = { dir: string; shown: string; files: InboxFile[]; converting: string[]; errors: Record<string, string>; blender: boolean }

export async function readInbox(): Promise<InboxInfo | null> {
  try {
    const res = await fetch(`${BRIDGE}/api/inbox`, { signal: AbortSignal.timeout(1500), cache: 'no-store' })
    return res.ok ? ((await res.json()) as InboxInfo) : null
  } catch {
    return null
  }
}

export async function fetchInboxFile(name: string): Promise<Blob> {
  const res = await fetch(`${BRIDGE}/api/inbox/file?name=${encodeURIComponent(name)}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`${res.status}`)
  return res.blob()
}

/** 화면 목록 id. 같은 이름이면 같은 자산 */
export const inboxId = (name: string): string => `inbox-${name.toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-+|-+$/g, '') || 'file'}`

/** 이미 반영한 수정 시각(seen)보다 새 파일만 */
export const changedFiles = (files: InboxFile[], seen: Record<string, number>): InboxFile[] => files.filter((f) => (seen[f.name] ?? 0) < f.mtime)

/** 파일 이름 첫 마디가 아이콘 id(bell, gift ...)와 같으면 아이콘 탭, 아니면 캐릭터 탭. bell-fable-v2 -> icon */
export const inboxKind = (name: string, iconIds: readonly string[]): 'character' | 'icon' => {
  const base = name.toLowerCase().split(/[-_\s.]+/)[0]
  return iconIds.includes(base) ? 'icon' : 'character'
}

/** 전에 반영했는데(seen) 폴더에서 사라진 파일 이름. 목록에서도 뺀다 */
export const goneFiles = (files: InboxFile[], seen: Record<string, number>): string[] => Object.keys(seen).filter((n) => !files.some((f) => f.name === n))
