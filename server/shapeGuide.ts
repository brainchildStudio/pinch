// bpy 직접 방식 프롬프트에 넣는 도형 도구 안내와 예시. 도구는 scripts/shape_tools.py(출처 icons-3d/lib/common.py), 예시도 그 폴더의 아이콘 스크립트에서 build() 만 옮겼다.

/** bpy_round.py 가 스크립트에 넘겨 주는 도형 도구 이름. shape_tools.py 에 같은 이름의 함수가 있어야 한다(테스트가 확인) */
export const SHAPE_TOOLS = ["ball", "sbox", "rbox", "cyl", "torus", "tube", "lathe", "slab", "puff", "spline", "round_poly", "move", "fuse", "stick", "hit", "subsurf"] as const;

export const shapeToolGuide = `## 도형 도구 (이미 들어 있습니다. import 없이 바로 부릅니다)
모델은 \`def build():\` 함수 하나로 씁니다. 그 안에서 아래 도구로 부품을 만들기만 하면 됩니다(바깥에서 build() 를 부르고, 합치기와 크기 맞추기도 바깥에서 합니다). bpy.ops.mesh.primitive_*_add 같은 맨 bpy 는 도구로 안 되는 모양에만 씁니다.

도형 (m 자리는 색: 그림에서 본 색을 "#RRGGBB" 로 적습니다. mat(...) 이 돌려준 재질을 넣어도 됩니다)
- ball(loc, r, m): 공. r 에 (rx, ry, rz) 를 주면 타원체.
- sbox(loc, half, m, n=3.0): 빵빵한 상자(초타원체). half 는 반폭 (x, y, z). n 이 2 면 타원체, 클수록 네모.
- rbox(loc, half, r, m): 면은 평평하고 모서리만 반지름 r 로 둥근 상자.
- cyl(loc, r, h, m, bevel=None, r_top=None): 모서리 둥근 원기둥, 원판, 원뿔대. 축은 z, loc 은 가운데. r_top 으로 위를 좁힙니다. 정면을 보게 하려면 rot=(90, 0, 0).
- torus(loc, R, r, m, squash=1.0): 고리(축 z). 세우려면 rot=(90, 0, 0).
- tube(path, r, m): 3D 점들을 따라가는 둥근 관, 양끝은 반구. 점을 (x, y, z, r) 로 주면 굵기가 변합니다. 점이 적으면 spline() 으로 먼저 늘립니다.
- lathe(profile, m, loc=(0, 0, 0)): (반지름, 높이) 옆선을 z 축으로 돌린 회전체.
- slab(outline, depth, m, bevel=0.05, loc=(0, 0, 0)): (x, z) 윤곽을 앞뒤(y)로 depth 만큼 두껍게 만든 판. 가장자리가 둥글게 말립니다. 톱니, 별, 하트, 집처럼 평면 윤곽이 중요한 모양에 씁니다.
- puff(outline, depth, m, p=2.4, loc=(0, 0, 0)): (x, z) 윤곽을 쿠션처럼 부풀린 덩어리. 오목한 윤곽(별)도 됩니다. p 가 클수록 면이 평평합니다.
- spline(pts, n=64): 점들을 부드러운 곡선으로 이은 점 목록(2D, 3D, 반지름 포함 4D). round_poly(pts, r): 2D 다각형의 모서리를 반지름 r(숫자 하나 또는 모서리별 목록)로 둥글린 윤곽.
- 도형마다 rot=(x, y, z) 로 각도(도)를 줄 수 있고, name="..." 으로 이름을 붙입니다. 만든 부품(Blender 오브젝트)을 돌려줍니다.

부품 다루기
- move(obs, loc, rot, pivot): 부품 여럿을 pivot 기준으로 한꺼번에 돌리고 옮깁니다.
- fuse(obs, voxel=0.015, smooth=6): 부품들을 한 덩어리 점토처럼 녹여 이음매를 없앱니다(색은 하나가 됩니다).
- stick(ob, target, x, z, sink=0.0): 원점에서 -y 를 보게 만든 부품을 target 정면 표면의 (x, z) 자리에 법선 방향으로 붙입니다. sink 만큼 표면 안으로 묻습니다.
- hit(target, origin, direction): 광선이 닿는 (점, 법선). subsurf(ob, levels=2): 면을 더 곱게.

좌표
- 앞이 -y(카메라가 -y 쪽에서 봅니다), 오른쪽이 +x, 위가 +z, 바닥은 z = 0. 물체를 바닥 위, x 와 y 는 원점 가운데에 세웁니다.
- 크기는 자유입니다(바깥에서 긴 변을 맞춥니다). 높이나 폭 하나를 1.0 으로 두면 편합니다.

알아 둘 것
- 날카로운 모서리를 두지 않습니다. 모든 도형에 bevel 이나 둥근 값(r, n)을 줍니다.
- slab 의 bevel 폭은 윤곽에서 가장 좁은 곳의 절반보다 작아야 합니다. 넘으면 면이 꼬입니다.
- slab 윤곽은 뾰족한 점 없이 round_poly 나 spline 으로 둥글린 뒤 넘깁니다.
- 얇은 부품은 큰 부품에 조금 묻히게 둡니다. 떠 있으면 틈이 보입니다.`;

/** 예시: [이름, 요청과 겹치는지 보는 정규식, build() 코드]. 색 이름은 원본 팔레트 값을 hex 로 풀어 적었다 */
const EXAMPLES: [string, RegExp, string][] = [
  [
    "돼지 저금통 (공, 초타원체, 회전체 귀, 원기둥 다리, 고리와 원판으로 만든 동전)",
    /돼지|저금|pig/i,
    `def build():
    ball((0, 0, 0.47), (0.49, 0.45, 0.44), "#EE6F62", name="body")
    sbox((-0.46, 0, 0.42), (0.1, 0.21, 0.17), "#F1DCBC", n=2.7, name="snout")
    for y in (-0.08, 0.08):
        ball((-0.558, y, 0.42), (0.03, 0.034, 0.062), "#F5A200", name="nostril")
    cone = spline([(0, 0.23), (0.055, 0.21), (0.115, 0.13), (0.155, 0.03), (0.13, -0.03), (0, -0.05)], 28)
    for s in (-1, 1):
        ear = lathe([(max(r, 0), z) for r, z in cone], "#EE6F62", loc=(-0.19, s * 0.27, 0.74), rot=(-s * 30, -38, 0), seg=40, name="ear")
        ear.scale = (0.42, 1, 1)
    for x in (-0.25, 0.25):
        for y in (-0.21, 0.21):
            cyl((x, y, 0.085), 0.115, 0.17, "#EE6F62", bevel=0.075, name="leg")
    # 등에 꽂힌 동전: 도톰한 테(고리) + 몸(원판) + 살짝 들어간 면
    loc, r, t, rot = (0.04, 0, 0.99), 0.2, 0.1, (90, 0, -32)
    torus(loc, r - t / 2, t / 2, "#F5A200", rot=rot, name="coin_rim")
    cyl(loc, r - t / 2, t * 0.74, "#F5A200", bevel=0.02, rot=rot, name="coin")
    cyl(loc, r * 0.6, t * 0.74 + 0.016, "#F1DCBC", bevel=0.012, rot=rot, name="coin_face")`,
  ],
  [
    "집 (윤곽을 두껍게 만든 판 몸통과 ㅅ 모양 지붕, 둥근 상자 굴뚝, 앞면에 묻힌 문과 창)",
    /집|home|house/i,
    `def build():
    body = round_poly([(-0.5, 0), (0.5, 0), (0.5, 0.62), (0, 1.0), (-0.5, 0.62)], [0.19, 0.19, 0.1, 0.1, 0.1])
    slab(body, 0.72, "#F1DCBC", bevel=0.14, name="body")
    # 지붕: 두꺼운 ㅅ 모양 판. 바깥 꼭대기 A, 처마 끝 E, 두께 T
    A, E, T = (0.0, 1.26), (0.76, 0.66), 0.25
    L = math.hypot(E[0], E[1] - A[1]); nx, nz = (E[1] - A[1]) / L * T, -E[0] / L * T
    ia = (0.0, A[1] - T * L / E[0])
    roof = [(-E[0], E[1]), (-E[0] - nx, E[1] + nz), ia, (E[0] + nx, E[1] + nz), E, A]
    slab(round_poly(roof, [0.12, 0.12, 0.1, 0.12, 0.12, 0.2]), 0.94, "#EE6F62", bevel=0.11, name="roof")
    rbox((0.38, -0.06, 1.15), (0.125, 0.125, 0.23), 0.1, "#EE6F62", name="chimney")
    door = [(-0.17, -0.05), (0.17, -0.05)] + [(0.17 * math.cos(math.pi * k / 24), 0.36 + 0.17 * math.sin(math.pi * k / 24)) for k in range(25)]
    slab(door, 0.12, "#F5A200", bevel=0.05, loc=(-0.19, -0.36, 0.04), name="door")
    cyl((0.25, -0.36, 0.4), 0.13, 0.12, "#F5A200", bevel=0.055, rot=(90, 0, 0), name="window")`,
  ],
  [
    "선물 상자 (둥근 상자 몸통과 뚜껑, 십자 리본 띠, 타원체 리본 고리와 매듭)",
    /선물|상자|gift|present|box/i,
    `def build():
    rbox((0, 0, 0.27), (0.36, 0.36, 0.27), 0.07, "#F1DCBC", name="box")
    rbox((0, 0, 0.61), (0.405, 0.405, 0.115), 0.07, "#F1DCBC", name="lid")
    for hx, hy in ((0.095, 1.0), (1.0, 0.095)):
        rbox((0, 0, 0.275), (0.375 if hx == 1.0 else hx, 0.375 if hy == 1.0 else hy, 0.27), 0.05, "#EE6F62", name="band")
        rbox((0, 0, 0.615), (0.42 if hx == 1.0 else hx, 0.42 if hy == 1.0 else hy, 0.125), 0.05, "#EE6F62", name="band_lid")
    for s in (-1, 1):
        ball((s * 0.215, 0, 0.86), (0.20, 0.115, 0.125), "#EE6F62", rot=(0, s * 24, 0), name="loop")
        ball((s * 0.235, -0.085, 0.865), (0.10, 0.05, 0.055), "#D95A50", rot=(0, s * 24, 0), name="loop_in")
    ball((0, 0, 0.80), (0.105, 0.115, 0.10), "#EE6F62", name="knot")`,
  ],
];

/** 요청한 물건과 같은 예시는 뺀다(그대로 베끼지 않게). docs/sheet-rules.md 1절과 같은 이유 */
export function shapeExamples(request: string, n = 2): string {
  const picked = EXAMPLES.filter(([, re]) => !re.test(request)).slice(0, n);
  return `## 좋은 예 (도구 쓰는 법만 참고합니다. 모양과 색은 기준 시트를 따릅니다)\n${picked.map(([title, , code]) => `### ${title}\n\`\`\`python\n${code}\n\`\`\``).join("\n\n")}`;
}
