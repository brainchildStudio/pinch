import { mkdirSync, mkdtempSync, utimesSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { exclusive, parseLine, prune } from './hq.ts'

describe('고퀄 렌더 서버', () => {
  test('한 번에 하나만: 잡으면 막히고 놓으면 다시 잡힌다', () => {
    const lock = exclusive()
    const release = lock()
    expect(release).not.toBeNull()
    expect(lock()).toBeNull()
    release!()
    expect(lock()).not.toBeNull()
  })
  test('Blender 출력 줄에서 단계와 보고를 읽는다', () => {
    expect(parseLine('PINCHSTAGE render')).toEqual({ stage: 'render' })
    expect(parseLine('PINCHHQ {"device":"GPU(Metal)","samples":48,"renderSec":4.3,"totalSec":4.5}').report?.samples).toBe(48)
    expect(parseLine('PINCHHQ {깨짐')).toEqual({})
    expect(parseLine('INFO: glTF import finished')).toEqual({})
  })
  test('오래된 결과 PNG 는 지우고 최근 것만 남긴다', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pinch-hq-test-'))
    mkdirSync(dir, { recursive: true })
    for (let i = 0; i < 5; i++) {
      const f = join(dir, `hq${i}.png`)
      writeFileSync(f, 'x')
      utimesSync(f, 1000 + i, 1000 + i)
    }
    prune(dir, 2)
    expect(readdirSync(dir).sort()).toEqual(['hq3.png', 'hq4.png'])
  })
})
