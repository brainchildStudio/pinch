import { describe, expect, test } from 'vitest'
import { changedFiles, goneFiles, inboxId, inboxKind } from './inbox.ts'
import { cleanName } from './imports.ts'

describe('Blender 폴더 반영', () => {
  test('같은 이름은 같은 id', () => {
    expect(inboxId('Rocket Ship')).toBe(inboxId('rocket-ship'))
    expect(inboxId('호치 v2')).toBe('inbox-호치-v2')
    expect(inboxId('///')).toBe('inbox-file')
  })
  test('수정 시각이 새로운 파일만 고른다', () => {
    const f = (name: string, mtime: number) => ({ name, from: 'glb' as const, mtime, size: 1 })
    expect(changedFiles([f('a', 5), f('b', 9), f('c', 3)], { a: 5, b: 4 }).map((x) => x.name)).toEqual(['b', 'c'])
  })
  test('첫 마디가 아이콘 id 면 아이콘 탭', () => {
    const ids = ['bell', 'gift', 'coin']
    expect(inboxKind('bell-fable-v2', ids)).toBe('icon')
    expect(inboxKind('Gift_v3', ids)).toBe('icon')
    expect(inboxKind('dandi-fable', ids)).toBe('character')
    expect(inboxKind('bellboy', ids)).toBe('character')
  })
  test('폴더에서 사라진 파일을 고른다', () => {
    const f = (name: string) => ({ name, from: 'glb' as const, mtime: 1, size: 1 })
    expect(goneFiles([f('a')], { a: 1, b: 2 })).toEqual(['b'])
  })
  test('이름 바꾸기는 공백을 정리하고 비면 원래 이름', () => {
    expect(cleanName('  내   로켓 ', 'x')).toBe('내 로켓')
    expect(cleanName('   ', '원래')).toBe('원래')
    expect(cleanName('a'.repeat(100), 'x')).toHaveLength(60)
  })
})
