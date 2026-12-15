import { describe, expect, test } from 'vitest'
import { firstThree, parsePreset, poseIssues, type Emotion } from './emotions.ts'

const base = { name: '예시', emotions: [{ id: 'hi', label: '인사', pose: { armR: 90 }, prop: 'gift' }, { id: 'ok', label: '좋음', first: true }] }

describe('프리셋 읽기', () => {
  test('최소 형식을 읽고 빠진 값은 기본으로 채운다', () => {
    const r = parsePreset(base)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.preset.emotions[0]).toMatchObject({ id: 'hi', label: '인사', face: 'smile', prop: 'gift', first: false, exclaim: false, pose: { armL: 0, armR: 90, head: 0 } })
    expect(r.preset.rig).toEqual({ armAxis: 'z', headAxis: 'z', mirrorRight: true })
  })
  test('JSON 글도 읽고 깨진 글은 json 코드', () => {
    expect(parsePreset(JSON.stringify(base)).ok).toBe(true)
    expect(parsePreset('{').ok).toBe(false)
    expect(parsePreset('{')).toEqual({ ok: false, error: { code: 'json' } })
  })
  test('어긋난 곳마다 이유 코드를 준다', () => {
    const code = (o: unknown) => (parsePreset(o) as { error: { code: string } }).error.code
    expect(code(null)).toBe('shape')
    expect(code({ name: 'x', emotions: [] })).toBe('empty')
    expect(code({ name: 'x', emotions: [{ id: 'Bad Id', label: 'a' }] })).toBe('id')
    expect(code({ name: 'x', emotions: [{ id: 'a', label: 'a' }, { id: 'a', label: 'b' }] })).toBe('dup')
    expect(code({ name: 'x', emotions: [{ id: 'a', label: '' }] })).toBe('label')
    expect(code({ name: 'x', emotions: [{ id: 'a', label: 'a', pose: { armL: 'x' } }] })).toBe('num')
    expect(code({ name: 'x', emotions: [{ id: 'a', label: 'a', frames: [{}] }] })).toBe('frames')
    expect(code({ name: 'x', emotions: Array.from({ length: 41 }, (_, i) => ({ id: `e${i}`, label: 'a' })) })).toBe('many')
  })
  test('프레임 덮어쓰기와 얼굴 표, 뼈 이름을 읽는다', () => {
    const r = parsePreset({ ...base, faces: { smile: ['EyesDot'] }, roles: { head: 'Head' }, emotions: [{ id: 'a', label: 'a', frames: [{ pose: { armL: 5 } }, {}, { scale: [1, 1, 1.2] }, { face: 'wow' }] }] })
    expect(r.ok && r.preset.faces).toEqual({ smile: ['EyesDot'] })
    expect(r.ok && r.preset.roles).toEqual({ head: 'Head' })
    expect(r.ok && r.preset.emotions[0].frames?.[2].scale).toEqual([1, 1, 1.2])
    expect(parsePreset({ ...base, faces: { smile: 'x' } }).ok).toBe(false)
  })
})

describe('가동 범위와 먼저 뽑을 3종', () => {
  test('범위 밖 부위를 알려 준다', () => {
    expect(poseIssues({ armL: 0, armR: 90, head: 10 })).toEqual([])
    expect(poseIssues({ armL: -140, armR: 90, head: 50 })).toEqual(['armL', 'head'])
  })
  test('first 표시가 앞서고 모자라면 앞에서부터 채운다', () => {
    const e = (id: string, first = false) => ({ id, first }) as Emotion
    expect(firstThree([e('a'), e('b', true), e('c'), e('d')])).toEqual(['b', 'a', 'c'])
    expect(firstThree([e('a')])).toEqual(['a'])
  })
})

describe('예시 프리셋', () => {
  test('docs/presets/example.json 이 형식에 맞는다', async () => {
    const { readFileSync } = await import('node:fs')
    const r = parsePreset(readFileSync(new URL('../../docs/presets/example.json', import.meta.url), 'utf8'))
    expect(r.ok).toBe(true)
    if (r.ok) expect(firstThree(r.preset.emotions)).toEqual(['wave', 'cheer', 'gift'])
  })
})
