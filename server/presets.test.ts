import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { listPresets, readPreset } from './presets.ts'

describe('프리셋 폴더', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pinch-presets-'))
  writeFileSync(join(dir, 'a.json'), '{"x":1}')
  writeFileSync(join(dir, 'b.txt'), 'no')
  test('json 만 목록에 오르고 폴더가 없으면 빈 목록', () => {
    expect(listPresets(dir)).toEqual(['a.json'])
    expect(listPresets(join(dir, 'none'))).toEqual([])
  })
  test('목록에 있는 이름만 읽는다', () => {
    expect(readPreset(dir, 'a.json')).toBe('{"x":1}')
    for (const n of ['b.txt', '../a.json', '.hidden.json', 'zz.json', '']) expect(readPreset(dir, n)).toBeNull()
  })
})
