import { unzipSync } from 'fflate'
import { describe, expect, test } from 'vitest'
import { addVersion, newPack, setCell, toggleChosen, type Pack } from './pack.ts'
import { buildZip, zipFile, zipPlan } from './packZip.ts'

const ORDER = ['a', 'b', 'c']
const ready = (): Pack => {
  let p = newPack({ id: 'pack0001', name: 'n', prefix: 'sol', char: { key: 'k', name: 'n', thumb: null }, version: { note: '', at: 1 }, at: 1 })
  for (const id of ORDER) p = toggleChosen(p, id)
  for (const id of ['a', 'c']) p = setCell(p, id, { status: 'done', model: 1 })
  return p
}

describe('zip 구성', () => {
  test('전체는 뽑은 칸의 움직임과 정지, 순서는 프리셋 순서', () => {
    expect(zipPlan(ready(), ORDER, 'all').map((i) => i.name)).toEqual(['sol-a.webp', 'sol-a-still.webp', 'sol-c.webp', 'sol-c-still.webp'])
  })
  test('움직임만, 정지만', () => {
    expect(zipPlan(ready(), ORDER, 'motion').map((i) => i.kind)).toEqual(['motion', 'motion'])
    expect(zipPlan(ready(), ORDER, 'still').map((i) => i.name)).toEqual(['sol-a-still.webp', 'sol-c-still.webp'])
  })
  test('머리말을 바꾸면 파일 이름과 zip 이름이 따라간다', () => {
    expect(zipPlan(ready(), ORDER, 'motion', 'x')[0].name).toBe('x-a.webp')
    expect(zipFile(ready(), ORDER, 'x')).toBe('x-pack-2.zip')
  })
  test('모델 바뀜 칸, 안 뽑은 칸은 들어가지 않는다', () => {
    const p = addVersion(ready(), { note: '', at: 2 })
    expect(zipPlan(p, ORDER, 'all')).toEqual([])
    expect(zipFile(p, ORDER)).toBe('sol-pack-0.zip')
  })
  test('묶은 zip 을 풀면 같은 파일이 나온다', () => {
    const files = { 'sol-a.webp': new Uint8Array([1, 2, 3]), 'sol-a-still.webp': new Uint8Array([4, 5]) }
    const back = unzipSync(buildZip(files))
    expect(Object.keys(back).sort()).toEqual(Object.keys(files).sort())
    expect([...back['sol-a.webp']]).toEqual([1, 2, 3])
  })
})
