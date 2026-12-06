import { mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { CONVERTED, pendingBlends, resolveInside, safeName, scanInbox } from '../server/inbox.ts'

const mk = () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinch-inbox-'))
  mkdirSync(join(dir, CONVERTED))
  return dir
}
const put = (path: string, secondsAgo: number, body = 'x') => {
  writeFileSync(path, body)
  const t = (Date.now() - secondsAgo * 1000) / 1000
  utimesSync(path, t, t)
}

describe('지켜보는 폴더 경로 검사', () => {
  test('폴더 밖으로 나가는 이름은 거절', () => {
    for (const n of ['../a', 'a/b', '..', '.hidden', '', 'a\\b']) expect(safeName(n)).toBe(false)
    expect(safeName('mesh 1')).toBe(true)
  })
  test('resolveInside 는 밖으로 못 나감', () => {
    const dir = mk()
    expect(resolveInside(dir, 'a.glb')).toBe(join(dir, 'a.glb'))
    expect(() => resolveInside(dir, '..', 'x')).toThrow()
  })
  test('절대 경로는 폴더 밖이면 거절', () => {
    const dir = mk()
    expect(() => resolveInside(dir, '/etc/passwd')).toThrow()
  })
})

describe('scanInbox', () => {
  test('glb 와 변환본을 이름으로 합치고, 최근 것을 고른다', () => {
    const dir = mk()
    put(join(dir, 'a.glb'), 10)
    put(join(dir, 'b.glb'), 20)
    put(join(dir, CONVERTED, 'b.glb'), 5)
    put(join(dir, CONVERTED, 'c.glb'), 5)
    const got = scanInbox(dir)
    expect(got.map((f) => `${f.name}:${f.from}`)).toEqual(['a:glb', 'b:blend', 'c:blend'])
  })
  test('막 쓰이는 파일, 빈 파일, 점 파일, 다른 확장자는 뺌', () => {
    const dir = mk()
    put(join(dir, 'new.glb'), 0)
    put(join(dir, 'empty.glb'), 10, '')
    put(join(dir, '.tmp.glb'), 10)
    put(join(dir, 'x.png'), 10)
    expect(scanInbox(dir)).toEqual([])
  })
  test('없는 폴더는 빈 목록', () => {
    expect(scanInbox(join(tmpdir(), 'pinch-none-xyz'))).toEqual([])
  })
  test('바깥을 가리키는 심볼릭 링크 폴더 안 파일은 목록 이름만 쓰고 읽기 경로는 resolveInside 가 막음', () => {
    const dir = mk()
    const out = mkdtempSync(join(tmpdir(), 'pinch-out-'))
    put(join(out, 'evil.glb'), 10)
    symlinkSync(join(out, 'evil.glb'), join(dir, 'evil.glb'))
    // 링크는 이 폴더 안의 이름이라 목록엔 보이지만 isFile 이 아니므로 빠진다
    expect(scanInbox(dir).map((f) => f.name)).toEqual([])
  })
})

describe('pendingBlends', () => {
  test('변환본이 없거나 .blend 가 더 최근이면 변환 대상', () => {
    const dir = mk()
    put(join(dir, 'a.blend'), 10)
    put(join(dir, 'b.blend'), 10)
    put(join(dir, CONVERTED, 'b.glb'), 20)
    put(join(dir, 'c.blend'), 10)
    put(join(dir, CONVERTED, 'c.glb'), 2)
    put(join(dir, 'd.blend'), 0)
    expect(pendingBlends(dir).map((b) => b.name).sort()).toEqual(['a', 'b'])
  })
})
