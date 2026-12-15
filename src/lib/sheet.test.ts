import { describe, expect, test } from 'vitest'
import { bestRound, checkBpyScript, composeBoard, extractPython, importedModules, iou, maskOf, normalizeMask, maskOptOf, measureMask, parseModelName, parseModelRequest, stopScore, viewsOf, parseSheetRequest, scoreViews, shouldStop, splitPanels, type Img } from './sheet.ts'
import { decodePng, encodePng } from '../../server/png.ts'

/** 흰 바탕 w x h 에 (x0,y0)-(x1,y1) 사각형 */
function box(w: number, h: number, x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number] = [200, 60, 60]): Img {
  const data = new Uint8Array(w * h * 4).fill(255)
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...rgb, 255], (y * w + x) * 4)
  return { w, h, data }
}

describe('겹침 점수', () => {
  test('같은 모양은 크기와 자리가 달라도 1', () => {
    const a = normalizeMask(maskOf(box(100, 100, 10, 10, 50, 50)))
    const b = normalizeMask(maskOf(box(300, 200, 100, 40, 220, 160)))
    expect(iou(a, b)).toBeGreaterThan(0.97)
  })
  test('가로 막대와 세로 막대는 많이 다르다', () => {
    const a = normalizeMask(maskOf(box(100, 100, 0, 40, 100, 60)))
    const b = normalizeMask(maskOf(box(100, 100, 40, 0, 60, 100)))
    expect(iou(a, b)).toBeLessThan(0.3)
  })
  test('투명 바탕 그림도 알파로 마스크를 만든다', () => {
    const img = box(50, 50, 10, 10, 40, 40)
    for (let i = 0; i < 2500; i++) if (img.data[i * 4] === 255) img.data[i * 4 + 3] = 0
    const m = maskOf(img)
    expect(m.on.reduce((a, b) => a + b, 0)).toBe(900)
  })
  test('물체 안의 구멍은 채운다', () => {
    const img = box(60, 60, 10, 10, 50, 50)
    for (let y = 25; y < 35; y++) for (let x = 25; x < 35; x++) img.data.set([255, 255, 255, 255], (y * 60 + x) * 4)
    expect(maskOf(img).on[30 * 60 + 30]).toBe(1)
  })
})

describe('시트 나누기와 점수', () => {
  test('가로 세 칸으로 자른다', () => {
    const p = splitPanels({ w: 301, h: 10, data: new Uint8Array(301 * 10 * 4) })
    expect(p.map((x) => x.w)).toEqual([100, 100, 101])
  })
  test('경계에 물체가 걸리면 가까운 빈 열 구간의 가운데에서 자른다', () => {
    // 첫 물체가 등분 자리(100)를 넘어 119 까지 튀어나옴. 빈 열은 120~139
    const img = box(300, 40, 20, 5, 120, 35)
    for (let y = 5; y < 35; y++) for (let x = 140; x < 190; x++) img.data.set([200, 60, 60, 255], (y * 300 + x) * 4)
    for (let y = 5; y < 35; y++) for (let x = 220; x < 280; x++) img.data.set([200, 60, 60, 255], (y * 300 + x) * 4)
    const p = splitPanels(img)
    expect(p.map((x) => x.w)).toEqual([130, 70, 100])
    // 잘린 조각이 없다: 칸마다 물체 폭이 그대로
    expect(p.map((x) => measureMask(maskOf(x))!.aspect)).toEqual([3.33, 1.67, 2])
    // 빈 열이 가까이 없으면 등분 자리 그대로
    expect(splitPanels(box(300, 40, 10, 5, 290, 35)).map((x) => x.w)).toEqual([100, 100, 100])
  })
  test('세 시점 평균', () => {
    const same = [box(90, 90, 10, 10, 60, 70), box(90, 90, 20, 20, 70, 80), box(90, 90, 5, 5, 50, 50)]
    const s = scoreViews(same, same)
    expect(s.views).toEqual([1, 1, 1])
    expect(s.mean).toBe(1)
    const off = scoreViews(same, [box(90, 90, 0, 40, 90, 50), same[1], same[2]])
    expect(off.views[0]).toBeLessThan(0.5)
    expect(off.mean).toBeLessThan(0.9)
  })
  test('멈춤 판정과 최고 회차', () => {
    expect(shouldStop(0.91, null, null, 1)).toBe(true)
    expect(shouldStop(0.7, null, null, 3)).toBe(true)
    expect(shouldStop(0.7, null, null, 2)).toBe(false)
    expect(bestRound([0.7, 0.85, 0.8])).toBe(1)
  })
  test('웜 오프화이트 바탕은 귀퉁이 색으로 가린다', () => {
    const warm = box(60, 60, 20, 10, 40, 50)
    for (let i = 0; i < 60 * 60; i++) if (warm.data[i * 4] === 255) warm.data.set([246, 241, 234, 255], i * 4)
    const m = maskOf(warm, maskOptOf('char'))
    expect(m.on.reduce((a, b) => a + b, 0)).toBe(20 * 40)
    // 흰 바탕 기준으로는 바탕까지 물체로 읽힌다
    expect(maskOf(warm).on.reduce((a, b) => a + b, 0)).toBe(60 * 60)
  })
  test('실측: 가로/세로 비율과 높이별 폭', () => {
    // 위 절반은 폭 20, 아래 절반은 폭 40 인 모양
    const img = box(100, 100, 30, 10, 70, 90)
    for (let y = 10; y < 50; y++) for (let x = 30; x < 40; x++) img.data.set([255, 255, 255, 255], (y * 100 + x) * 4)
    for (let y = 10; y < 50; y++) for (let x = 60; x < 70; x++) img.data.set([255, 255, 255, 255], (y * 100 + x) * 4)
    expect(measureMask(maskOf(img), 4)).toEqual({ aspect: 0.5, widths: [0.5, 0.5, 1, 1] })
    expect(measureMask(maskOf(box(10, 10, 0, 0, 0, 0)))).toBeNull()
  })
  test('캐릭터 비교판은 가로로 다섯 칸, 세 줄', () => {
    const v = Array.from({ length: 5 }, () => box(90, 90, 10, 10, 60, 70))
    const board = composeBoard(v, v, 32, { across: true })
    expect([board.w, board.h]).toEqual([160, 96])
  })
  test('비교판은 시점 수만큼 줄을 갖고 PNG 로 오간다', () => {
    const v = [box(90, 90, 10, 10, 60, 70), box(90, 90, 20, 20, 70, 80), box(90, 90, 5, 5, 50, 50)]
    const board = composeBoard(v, v, 64)
    expect([board.w, board.h]).toEqual([192, 192])
    const back = decodePng(encodePng(board))
    expect([back.w, back.h]).toEqual([192, 192])
    expect(Array.from(back.data.subarray(0, 64))).toEqual(Array.from(board.data.subarray(0, 64)))
  })
})

describe('요청 검사', () => {
  test('시트 요청: 기본 2장, 1~3 으로 맞춤', () => {
    expect(parseSheetRequest({ prompt: ' 분홍  리본 선물 상자 ' })).toEqual({ prompt: '분홍 리본 선물 상자', count: 2, kind: 'icon', base: '' })
    expect(parseSheetRequest({ prompt: 'a', count: 9 }).count).toBe(3)
    expect(parseSheetRequest({ prompt: 'a', count: 0 }).count).toBe(1)
    expect(() => parseSheetRequest({ prompt: '  ' })).toThrow()
    expect(() => parseSheetRequest({ prompt: 'x'.repeat(201) })).toThrow()
  })
  test('종류: 캐릭터는 다섯 방향, bpy 직접만, 정면 점수로 멈춤', () => {
    expect(parseSheetRequest({ prompt: 'a', kind: 'char', base: '/models/generated/sheets/up1/s0.png' })).toMatchObject({ kind: 'char', base: '/models/generated/sheets/up1/s0.png' })
    expect(() => parseSheetRequest({ prompt: 'a', kind: 'x' })).toThrow()
    expect(() => parseSheetRequest({ prompt: 'a', base: '/etc/passwd' })).toThrow()
    expect(viewsOf('icon').map((v) => v.id)).toEqual(['front', 'three', 'side'])
    expect(viewsOf('char').map((v) => v.id)).toEqual(['front', 'threeL', 'side', 'threeR', 'back'])
    const m = { agent: 'claude', prompt: '캐릭터', sheet: '/models/generated/sheets/b1/s0.png', kind: 'char' }
    expect(() => parseModelRequest({ ...m, method: 'dsl' })).toThrow()
    expect(parseModelRequest({ ...m, method: 'bpy' }).kind).toBe('char')
    const s = { views: [0.95, 0.7, 0.7, 0.7, 0.7], mean: 0.75 }
    expect(stopScore('char', s)).toBe(0.95)
    expect(stopScore('icon', s)).toBe(0.75)
  })
  const ok = { agent: 'claude', prompt: '선물', method: 'dsl', sheet: '/models/generated/sheets/b1/s0.png' }
  test('모델링 요청: 시트 주소는 저장한 것만', () => {
    expect(parseModelRequest(ok)).toMatchObject({ method: 'dsl', rounds: 3, target: 0.9, note: '' })
    expect(() => parseModelRequest({ ...ok, sheet: '/etc/passwd' })).toThrow()
    expect(() => parseModelRequest({ ...ok, sheet: '/models/generated/sheets/../x.png' })).toThrow()
    expect(() => parseModelRequest({ ...ok, method: 'x' })).toThrow()
    expect(() => parseModelRequest({ ...ok, agent: 'gpt' })).toThrow()
    expect(parseModelRequest({ ...ok, rounds: 9 }).rounds).toBe(3)
  })
  test('모델 이름: 빈칸은 기본, 영숫자와 점과 하이픈만', () => {
    expect(parseModelRequest(ok).model).toBe('')
    expect(parseModelRequest({ ...ok, model: ' gpt-5.1-codex ' }).model).toBe('gpt-5.1-codex')
    expect(parseModelName('sonnet')).toBe('sonnet')
    for (const bad of ['--dangerously-skip', '-m', 'a b', 'x;rm', 'a/b', 'x'.repeat(65), 3]) expect(() => parseModelName(bad)).toThrow()
  })
})

describe('bpy 스크립트 검사', () => {
  test('도형 만들기만 하는 글은 통과', () => {
    expect(checkBpyScript('import bpy, math\nbpy.ops.mesh.primitive_cube_add(size=2)\n')).toEqual([])
  })
  test.each(['import os', 'import subprocess', 'open("/etc/hosts")', 'exec("x")', 'bpy.ops.wm.quit_blender()', '__import__("os")', 'from os import path'])('막는다: %s', (s) => {
    expect(checkBpyScript(s).length).toBeGreaterThan(0)
  })
  // 보안 보고서 H1: 예전 정규식을 통과한 우회 9종. 진짜 방어선은 샌드박스지만 쉬운 우회는 여기서 걸러 에이전트가 고쳐 쓰게 한다
  const BYPASS: Record<string, string> = {
    '콤마 import': 'import bpy, subprocess\nbpy.ops.mesh.primitive_cube_add()\n',
    '줄 잇기 import': 'import bpy\nimport \\\n os\nos.system("id")\n',
    'getattr(builtins) 문자열 이어붙이기': 'import bpy, builtins\ngetattr(builtins, "op" + "en")("/etc/hosts")\n',
    'io.FileIO': 'import bpy, io\nio.FileIO("/etc/hosts")\n',
    '__builtins__ 인덱싱': 'import bpy\n__builtins__["__imp" + "ort__"]("os")\n',
    'bpy.data.texts.load': 'import bpy\nbpy.data.texts.load("/tmp/x.py")\n',
    'texts.new().as_module()': 'import bpy\nt = bpy.data.texts.new("x")\nt.write("import os")\nt.as_module()\n',
    'bpy.utils.execfile': 'import bpy\nbpy.utils.execfile("/tmp/x.py")\n',
    'bpy.ops 별칭': 'import bpy\no = bpy.ops\no.wm.save_as_mainfile(filepath="/tmp/a.blend")\n',
    'bpy.ops getattr': 'import bpy\ngetattr(bpy, "ops").wm.quit_blender()\n',
    'from bpy import ops': 'from bpy import ops\nops.wm.quit_blender()\n',
    'bpy.utils.os 로 돌아가기': 'import bpy\nbpy.utils.os.system("id")\n',
    'import 허용 목록 밖(random 도 아님)': 'import bpy\nimport json\n',
    'as 별칭 import': 'import bpy\nimport os as o\n',
  }
  test.each(Object.entries(BYPASS))('우회를 막는다: %s', (_name, src) => {
    expect(checkBpyScript(src).length).toBeGreaterThan(0)
  })
  test('보고서 대조군과 정상 글은 그대로 통과', () => {
    expect(checkBpyScript('import bpy\nimport bmesh, math\nfrom mathutils import Vector\nbpy.ops.object.select_all(action="DESELECT")\nbpy.ops.mesh.primitive_uv_sphere_add(radius=1)\nbpy.ops.transform.translate(value=(0, 0, 1))\n')).toEqual([])
    expect(checkBpyScript('def build():\n    ball(1.0, "#53bd83")\n')).toEqual([])
    expect(importedModules('import bpy, math as m\nfrom mathutils import (Vector,\n  Matrix)\nimport a.b.c')).toEqual(['mathutils', 'bpy', 'math', 'a'])
  })
  test('코드펜스 안을 꺼낸다', () => {
    expect(extractPython('설명\n```python\nimport bpy\n```\n끝')).toBe('import bpy')
    expect(extractPython('import bpy')).toBe('import bpy')
  })
})
