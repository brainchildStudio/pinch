import { describe, expect, test } from 'vitest'
import { POSES, availablePoses, poseById, resolvePose } from './poses.ts'

const CLIPS = ['Idle', 'Walk', 'Run', 'Jump', 'Wave', 'Cheer', 'Look', 'Dance']

describe('poses', () => {
  test('id 가 겹치지 않고 시각이 음수가 아니다', () => {
    expect(new Set(POSES.map((p) => p.id)).size).toBe(POSES.length)
    for (const p of POSES) expect(p.time).toBeGreaterThanOrEqual(0)
  })
  test('클립이 다 있는 모델은 모든 자세를 쓴다', () => {
    expect(availablePoses(CLIPS)).toHaveLength(POSES.length)
  })
  test('클립이 없는 모델(뼈 없음)은 자세가 없다', () => {
    expect(availablePoses([])).toEqual([])
  })
  test('필요한 클립이 빠지면 그 자세만 숨긴다', () => {
    const ids = availablePoses(CLIPS.filter((c) => c !== 'Wave')).map((p) => p.id)
    expect(ids).not.toContain('wave')
    expect(ids).toContain('cheer')
  })
  test('resolvePose 는 모르는 id 와 못 쓰는 자세를 null 로', () => {
    expect(resolvePose('', CLIPS)).toBeNull()
    expect(resolvePose('nope', CLIPS)).toBeNull()
    expect(resolvePose('wave', [])).toBeNull()
    expect(resolvePose('wave', CLIPS)?.clip).toBe('Wave')
    expect(poseById('shy')?.bones?.Head).toBeDefined()
  })
})
