// bpy 직접 방식 프롬프트에 넣는 도형 도구 안내와 예시. 도구는 scripts/shape_tools.py(출처 icons-3d/lib/common.py), 예시도 그 폴더의 아이콘 스크립트에서 build() 만 옮겼다.

/** bpy_round.py 가 스크립트에 넘겨 주는 도형 도구 이름. shape_tools.py 에 같은 이름의 함수가 있어야 한다(테스트가 확인) */
export const SHAPE_TOOLS = ["ball", "sbox", "rbox", "cyl", "torus", "tube", "handle", "lathe", "slab", "puff", "ribbon_band", "box_band", "drape", "ribbon_loop", "bow", "lidded_box", "spline", "round_poly", "move", "fuse", "stick", "hit", "subsurf"] as const;

export const shapeToolGuide = `## 도형 도구 (이미 들어 있습니다. import 없이 바로 부릅니다)
모델은 \`def build():\` 함수 하나로 씁니다. 그 안에서 아래 도구로 부품을 만들기만 하면 됩니다(바깥에서 build() 를 부르고, 합치기와 크기 맞추기도 바깥에서 합니다). bpy.ops.mesh.primitive_*_add 같은 맨 bpy 는 도구로 안 되는 모양에만 씁니다.

도형 (m 자리는 색: 그림에서 본 색을 "#RRGGBB" 로 적습니다. mat(...) 이 돌려준 재질을 넣어도 됩니다)
- ball(loc, r, m): 공. r 에 (rx, ry, rz) 를 주면 타원체.
- sbox(loc, half, m, n=3.0): 빵빵한 상자(초타원체). half 는 반폭 (x, y, z). n 이 2 면 타원체, 클수록 네모.
- rbox(loc, half, r, m): 면은 평평하고 모서리만 반지름 r 로 둥근 상자.
- cyl(loc, r, h, m, bevel=None, r_top=None): 모서리 둥근 원기둥, 원판, 원뿔대. 축은 z, loc 은 가운데. r_top 으로 위를 좁힙니다. 정면을 보게 하려면 rot=(90, 0, 0).
- torus(loc, R, r, m, squash=1.0): 고리(축 z). 세우려면 rot=(90, 0, 0).
- tube(path, r, m): 3D 점들을 따라가는 둥근 관, 양끝은 반구. 점을 (x, y, z, r) 로 주면 굵기가 변합니다. 점이 적으면 spline() 으로 먼저 늘립니다.
- handle(loc, reach, height, r, m, side=1): D 모양 손잡이(컵, 주전자, 가방). loc 은 벽 바깥 면 위 가운데 점(x 는 벽 면, z 는 손잡이 가운데 높이), side 1 은 오른쪽(+x) / -1 은 왼쪽, reach 는 벽에서 바깥 끝까지, height 는 바깥 높이, r 은 관 반지름. 구멍 둘레 살 두께는 2r 이고 구멍은 폭 reach - 2r, 높이 height - 4r 로 남습니다. 양끝은 벽에 묻힙니다.
- lathe(profile, m, loc=(0, 0, 0)): (반지름, 높이) 옆선을 z 축으로 돌린 회전체.
- slab(outline, depth, m, bevel=0.05, loc=(0, 0, 0)): (x, z) 윤곽을 앞뒤(y)로 depth 만큼 두껍게 만든 판. 가장자리가 둥글게 말립니다. 톱니, 별, 하트, 집처럼 평면 윤곽이 중요한 모양에 씁니다.
- puff(outline, depth, m, p=2.4, loc=(0, 0, 0)): (x, z) 윤곽을 쿠션처럼 부풀린 덩어리. 오목한 윤곽(별)도 됩니다. p 가 클수록 면이 평평합니다.

리본, 띠, 매듭, 뚜껑 상자 (납작한 띠는 tube 나 torus 가 아니라 이 도구로 만듭니다)
- ribbon_band(path, width, thick, m, side=(1, 0, 0), twist=0.0, crown=0.0, notch=0.0, closed=False): 3D 점들을 따라가는 납작한 띠(단면은 모서리 둥근 직사각형). side 는 띠 폭이 놓이는 방향(길과 나란하면 안 됩니다). width 와 twist(도)는 숫자, 점마다의 목록, 0~1 위치의 함수. notch 는 마지막 끝을 제비꼬리(V)로 파는 깊이.
- box_band(loc, half, r, width, thick, m, around="x"): rbox(loc, half, r) 표면을 한 바퀴 감는 닫힌 띠. 감을 상자에 준 loc, half, r 을 그대로 넣습니다. "x" 는 정면에서 세로 줄로 보이는 띠, "y" 는 옆에서 세로 줄로 보이는 띠, "z" 는 허리를 도는 가로 띠.
- drape(loc, direction, reach, drop, width, thick, m, flare=None, slant=0.0, notch=0.0): 윗면에 놓였다가 모서리를 넘어 아래로 늘어지는 리본 자락. loc 은 윗면 위 시작점, direction 은 뻗는 수평 방향 (x, y), reach 는 모서리까지 거리, drop 은 모서리 아래로 늘어지는 길이, flare 는 끝이 옆면에서 벌어지는 거리.
- ribbon_loop(loc, length, height, width, thick, m, side=1, lift=26, yaw=8): 납작한 띠를 접은 나비 고리 한 짝(정면에서 구멍과 안쪽 면이 보이는 물방울 모양). loc 은 매듭 자리, side 는 1 오른쪽 / -1 왼쪽, length 는 매듭에서 고리 끝까지, height 는 고리 바깥 높이, width 는 띠 폭(앞뒤 깊이).
- bow(loc, span, m, height=None, width=None, thick=None, knot=None, lift=26, tilt=0, tails=True, tail_reach=None, tail_drop=None, tail_spread=28): 나비 리본 한 벌(고리 둘 + 매듭 + 끝이 제비꼬리인 꼬리 둘). loc 은 리본이 앉는 윗면 위의 점, span 은 왼쪽 고리 끝에서 오른쪽 고리 끝까지. height 는 고리 바깥 높이(기본 span 의 0.4), width 는 리본의 앞뒤 깊이(0.32), knot 은 매듭 반폭 (x, y, z). tails="both" 면 앞뒤로 꼬리 넷(옆에서 양쪽으로 늘어진 자락이 보입니다), False 면 없음. tail_reach 는 매듭에서 윗면 앞 모서리까지 거리, tail_drop 은 모서리 아래로 늘어지는 길이. 부품 목록을 돌려줍니다.
- lidded_box(loc, half, m, lid=0.3, lip=None, r=None, seam=None, ribbon=None, ribbon_w=None, ribbon_t=None): 뚜껑 있는 상자. 몸통 + 몸통보다 lip 만큼 튀어나온 뚜껑 판 + seam 색을 주면 뚜껑 아래 이음 띠 + ribbon 색을 주면 몸통과 뚜껑을 감는 십자 띠. loc 과 half 는 rbox 처럼 전체의 가운데와 반폭, lid 는 전체 높이에서 뚜껑이 차지하는 비율. dict 를 돌려줍니다: top(뚜껑 윗면 z), lid_z(뚜껑 아랫면 z), lid_half(뚜껑 반폭), lid_loc, body, lid, seam, bands, parts.
  예: b = lidded_box((0, 0, 0.5), (0.5, 0.45, 0.5), "#5cc47c", lid=0.3, seam="#1f9a4a", ribbon="#ec86c4") 다음 bow((0, 0, b["top"]), 0.85, "#ec86c4", tails="both", tail_reach=b["lid_half"][1])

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

곧은 벽과 큰 모서리, 굵은 손잡이 (컵, 통, 상자 같은 물건)
- 곧은 벽에 큰 둥근 모서리는 cyl(loc, r, h, m, bevel=시트 모서리 반지름) 이나 rbox 로 한 부품에 만듭니다. 시트의 모서리 반지름(높이 대비 %)을 높이에 곱해 bevel 에 넣습니다. 한쪽 끝만 따로 둥글게 하려면 lathe 로 옆선(바닥 중심, 바닥 모서리 호, 곧은 벽, 입구)을 그립니다.
- lathe 옆선의 모서리는 각진 점 몇 개로 깎지 않습니다(면이 잘려 보입니다). round_poly(점들, 모서리 반지름, seg=10, closed=False) 로 호를 점 여러 개로 그린 뒤 넘깁니다.
- lathe 옆선의 벽 구간은 반지름 하나로 곧게 둡니다. 가운데를 부풀리거나 위가 벌어지면 술통이나 나팔이 됩니다. 손잡이 폭은 몸통을 키워 채우지 않고 손잡이로 맞춥니다.
- 손잡이는 handle() 로 만들고 r(관 반지름)을 시트의 구멍 둘레 살 두께의 절반에 맞춥니다(가늘게 만들지 않습니다). 구멍은 시트 크기로 남깁니다.

알아 둘 것
- 날카로운 모서리를 두지 않습니다. 모든 도형에 bevel 이나 둥근 값(r, n)을 줍니다.
- slab 의 bevel 폭은 윤곽에서 가장 좁은 곳의 절반보다 작아야 합니다. 넘으면 면이 꼬입니다.
- slab 윤곽은 뾰족한 점 없이 round_poly 나 spline 으로 둥글린 뒤 넘깁니다.
- 얇은 부품은 큰 부품에 조금 묻히게 둡니다. 떠 있으면 틈이 보입니다.
- 리본, 끈, 띠, 매듭, 깃발 자락처럼 납작한 천은 tube, torus, ball 로 만들지 않습니다(굵은 관, 반지, 덩어리로 보입니다). 표면을 감는 띠는 box_band, 나비 매듭은 bow, 늘어진 자락은 drape, 그 밖의 띠는 ribbon_band 를 씁니다. 그림에서 고리의 폭과 높이, 꼬리가 늘어진 길이, 옆모습에서 보이는 자락을 재서 span, height, width, tail_drop 에 넣습니다.
- 뚜껑 있는 상자는 눌린 덩어리 둘로 만들지 않습니다. lidded_box 로 만들고 모서리 반지름 r 은 작게(반폭의 0.15~0.25) 잡아, 뚜껑이 몸통보다 살짝 튀어나온 또렷한 판으로 보이게 합니다.`;

/** 예시: [이름, 요청과 겹치는지 보는 정규식, build() 코드, 이 말이 요청에 있으면 앞에 놓는 정규식]. 색 이름은 원본 팔레트 값을 hex 로 풀어 적었다 */
const EXAMPLES: [string, RegExp, string, RegExp?][] = [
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
    "선물 상자 (뚜껑 상자와 십자 띠, 납작한 띠를 접은 나비 리본과 앞뒤로 늘어진 꼬리)",
    /선물|상자|gift|present|box/i,
    `def build():
    b = lidded_box((0, 0, 0.36), (0.36, 0.36, 0.36), "#F1DCBC", lid=0.3, seam="#D9BE93", ribbon="#EE6F62")
    bow((0, 0, b["top"]), 0.62, "#EE6F62", tails="both", tail_reach=b["lid_half"][1], tail_drop=0.15, tilt=8)`,
  ],
  [
    "리본 단 화환 (세운 고리, 아래에 납작한 띠 나비 리본, 따로 늘어뜨린 꼬리 둘은 끝이 제비꼬리인 띠)",
    /화환|리스|wreath/i,
    `def build():
    torus((0, 0, 0.56), 0.4, 0.13, "#86DDB4", rot=(90, 0, 0), name="ring")
    for k in range(3):
        a = math.radians(30 + 60 * k)
        ball((0.4 * math.cos(a), -0.12, 0.56 + 0.4 * math.sin(a)), 0.05, "#E5483A", name="berry")
    # 리본은 고리 아래 앞면에 얹는다. 꼬리는 얹을 윗면이 없어 bow 의 꼬리를 끄고 ribbon_band 로 따로 늘어뜨린다
    bow((0, -0.14, 0.1), 0.5, "#EE6F62", tails=False)
    for s in (-1, 1):
        path = spline([(s * 0.03, -0.17, 0.15), (s * 0.1, -0.19, 0.08), (s * 0.19, -0.18, 0.0)], 24)
        ribbon_band(path, [0.07, 0.11, 0.12], 0.035, "#EE6F62", side=(1, 0, 0.4 * s), notch=0.05, name="tail")`,
    /리본|띠|끈|매듭|bow|ribbon|band|knot/i,
  ],
];

/** 요청한 물건과 같은 예시는 뺀다(그대로 베끼지 않게). docs/sheet-rules.md 1절과 같은 이유. 요청에 리본, 띠 같은 말이 있으면 그 부품을 쓴 예시를 앞에 놓는다 */
export function shapeExamples(request: string, n = 2): string {
  const rest = EXAMPLES.filter(([, re]) => !re.test(request));
  const picked = [...rest.filter(([, , , when]) => when?.test(request)), ...rest.filter(([, , , when]) => !when?.test(request))].slice(0, n);
  return `## 좋은 예 (도구 쓰는 법만 참고합니다. 모양과 색은 기준 시트를 따릅니다)\n${picked.map(([title, , code]) => `### ${title}\n\`\`\`python\n${code}\n\`\`\``).join("\n\n")}`;
}
