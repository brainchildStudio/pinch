// 가져온 3D 파일 보관(IndexedDB). 새로 고쳐도 목록에 남는다. 파일은 Blob 그대로, 썸네일은 작은 PNG(dataURL).
export type ImportRec = {
  id: string
  name: string
  kind: 'character' | 'icon'
  blob: Blob
  thumb: string | null
  /** Blender 폴더에서 온 것이면 원본 이름 */
  inbox?: string
  added: number
}

const DB = 'pinch-imports'
const STORE = 'files'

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

/** 저장소가 막혀 있으면 빈 목록(이번 방문만 쓴다) */
export const loadImports = (): Promise<ImportRec[]> => tx('readonly', (s) => s.getAll() as IDBRequest<ImportRec[]>).catch(() => [])
export const saveImport = (r: ImportRec): Promise<void> => tx('readwrite', (s) => s.put(r)).then(() => undefined)
export const removeImport = (id: string): Promise<void> => tx('readwrite', (s) => s.delete(id)).then(() => undefined)

/** 이름 바꾸기: 앞뒤 공백을 걷고, 비면 원래 이름 */
export const cleanName = (next: string, prev: string): string => next.replace(/\s+/g, ' ').trim().slice(0, 60) || prev
