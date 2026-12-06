// 버전과 보관한 장면 저장(IndexedDB pinch-snaps). 기기 밖으로 나가지 않는다. 저장소가 막히면 빈 목록(이번 방문만).
import type { Snap } from './snaps.ts'

const DB = 'pinch-snaps'
const STORE = 'snaps'

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise<T>((ok, fail) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
  }).finally(() => db.close())
}

export const loadSnaps = (): Promise<Snap[]> => tx('readonly', (s) => s.getAll() as IDBRequest<Snap[]>).catch(() => [])
export const saveSnap = (r: Snap): Promise<void> => tx('readwrite', (s) => s.put(r)).then(() => undefined, () => undefined)
export const removeSnap = (id: string): Promise<void> => tx('readwrite', (s) => s.delete(id)).then(() => undefined, () => undefined)
