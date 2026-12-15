import { describe, expect, test } from 'vitest'
import { findRoles, glbBoneNames, resolveRoles, skeletonOk } from './rig.ts'

/** 뼈 이름 목록으로 glb 머리글만 만든다(그림 데이터 없음) */
function glb(names: string[], skinned = true): ArrayBuffer {
  const json = JSON.stringify({ asset: { version: '2.0' }, nodes: names.map((name) => ({ name })), skins: skinned ? [{ joints: names.map((_, i) => i) }] : [] })
  const body = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4, ' '))
  const out = new ArrayBuffer(20 + body.length)
  const dv = new DataView(out)
  dv.setUint32(0, 0x46546c67, true)
  dv.setUint32(4, 2, true)
  dv.setUint32(8, out.byteLength, true)
  dv.setUint32(12, body.length, true)
  dv.setUint32(16, 0x4e4f534a, true)
  new Uint8Array(out, 20).set(body)
  return out
}

describe('뼈대 읽기', () => {
  test('glb 에서 뼈 이름을 얻는다', () => {
    expect(glbBoneNames(glb(['Hips', 'ArmL', 'ArmR']))).toEqual(['Hips', 'ArmL', 'ArmR'])
  })
  test('뼈대가 없거나 glb 가 아니면 빈 목록', () => {
    expect(glbBoneNames(glb(['A', 'B'], false))).toEqual([])
    expect(glbBoneNames(new ArrayBuffer(40))).toEqual([])
  })
  test('이름으로 팔, 머리, 허리를 짐작한다', () => {
    expect(findRoles(['Root', 'Spine', 'Head', 'ArmL', 'ArmR'])).toEqual({ armL: 'ArmL', armR: 'ArmR', head: 'Head', spine: 'Spine' })
    expect(findRoles(['mixamorig:LeftArm', 'mixamorig:RightArm', 'mixamorig:LeftForeArm', 'mixamorig:Head', 'mixamorig:HeadTop_End'])).toEqual({ armL: 'mixamorig:LeftArm', armR: 'mixamorig:RightArm', head: 'mixamorig:Head' })
    expect(findRoles(['upper_arm.L', 'upper_arm.R'])).toEqual({ armL: 'upper_arm.L', armR: 'upper_arm.R' })
  })
  test('정해 준 이름이 모델에 있으면 그것을 쓴다', () => {
    const names = ['Spine', 'Head', 'ArmL', 'ArmR', 'WingL']
    expect(resolveRoles(names, { armL: 'WingL', head: '없는뼈' })).toMatchObject({ armL: 'WingL', head: 'Head' })
  })
  test('팔 둘과 머리가 있어야 뼈대 통과', () => {
    expect(skeletonOk({ armL: 'a', armR: 'b', head: 'c' })).toBe(true)
    expect(skeletonOk({ armL: 'a', head: 'c' })).toBe(false)
  })
})
