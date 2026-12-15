# 출처: lab/app-ideas/icons-3d/lib/common.py (12-11 복사, 도형 도구). bpy_round.py 가 build() 에 넘겨 쓴다. run()·stage() 의 카메라와 렌더는 핀치에서 쓰지 않는다.
# icons-3d 공통 라이브러리 (Blender 헤드리스). 아이콘 스크립트는 전부 이 파일만 쓴다.
# 좌표: 정면 = -Y, 화면 오른쪽 = +X, 위 = +Z, 바닥 = z 0. 단위는 자유(끝에 가장 긴 변이 1.0 이 되게 맞춘다).
# 흐름: run(__file__, build) -> build() 안에서 부품을 만든다 -> finish() 가 한 덩어리로 합치고 크기를 맞춘다
#       -> 렌더(1024·512·256) -> glb. 자세한 사용법은 ../README.md
import bpy, bmesh, math, os, sys, time
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------------------------------------------------------------- 색
def hex_lin(h):
    """sRGB hex -> linear rgb 튜플"""
    h = h.lstrip("#")
    def f(c):
        c = int(c, 16) / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f(h[0:2]), f(h[2:4]), f(h[4:6]))

PALETTE = {
    # 펠트 계열 (마스코트와 한 가족)
    "honey": "#F5A200", "honey_deep": "#E08C0A", "cream": "#F1DCBC", "coral": "#EE6F62", "choco": "#5B3521",
    "sky": "#74C6EE", "mint": "#86DDB4", "lavender": "#B6A2F2", "red_coral": "#E5483A", "white": "#FBF7EE",
    # 클레이 계열 (살림 세트). 세트마다 main / shade / tint
    "emerald": "#6EE7B7", "emerald_shade": "#3FD49B", "emerald_tint": "#D3F7E8",
    "violet": "#7D52F4", "violet_shade": "#A897FF", "violet_tint": "#DCD5FF",
    "navy": "#4A6FD0", "navy_tint": "#D5DFF7",
    "ivory": "#FAF8F3", "grey": "#EDEDED", "ink": "#171717",
}

def color(c):
    """팔레트 이름 · '#rrggbb' · linear 튜플 -> linear rgb"""
    if isinstance(c, str):
        return hex_lin(PALETTE.get(c, c))
    return tuple(c)[:3]

# ---------------------------------------------------------------- 상태
_S = dict(preset="felt", parts=[], mats={}, set="", id="")

def reset(preset="felt"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _S.update(preset=preset, parts=[], mats={})

# ---------------------------------------------------------------- 재질
def _bsdf(name, rgb, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough
    m["rgb"] = rgb
    return m, m.node_tree, b

def _set(b, **kw):
    for k, v in kw.items():
        k = k.replace("_", " ")
        if k in b.inputs: b.inputs[k].default_value = v

def _felt_old(c, bump=1.0):
    """펠트 클레이: 고운 섬유 결(범프) + 거칠기 1.0 + 보풀(sheen). 질감 크기는 완성 크기 1.0 기준"""
    key = ("felt_old", str(c), bump)
    if key in _S["mats"]: return _S["mats"][key]
    rgb = color(c)
    m, nt, b = _bsdf("felt_%s" % c, rgb, 1.0); L = nt.links.new
    _set(b, Sheen_Weight=0.25, Sheen_Roughness=0.45, Subsurface_Weight=0.12, Subsurface_Scale=0.02, Specular_IOR_Level=0.2)
    if "Sheen Tint" in b.inputs: b.inputs["Sheen Tint"].default_value = (*[min(1, x * 0.6 + 0.4) for x in rgb], 1)
    co = nt.nodes.new("ShaderNodeTexCoord")
    def N(kind, **kw):
        n = nt.nodes.new(kind)
        for k, v in kw.items():
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L(v, n.inputs[k])
        return n
    def math_(op, a, b=None):
        n = nt.nodes.new("ShaderNodeMath"); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L(v, n.inputs[i])
        return n.outputs[0]
    def fibers(scale, off):
        # 노이즈의 등고선 = 가늘고 구불구불한 실. |fac - 0.5| 가 0 에 가까운 곳만 남긴다
        mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Location"].default_value = (off, off * 0.7, -off)
        L(co.outputs["Object"], mp.inputs["Vector"])
        n = N("ShaderNodeTexNoise", Scale=scale, Detail=2.0, Roughness=0.5, Distortion=1.6); L(mp.outputs[0], n.inputs["Vector"])
        d = math_("ABSOLUTE", math_("SUBTRACT", n.outputs["Fac"], 0.5))
        r = nt.nodes.new("ShaderNodeMapRange"); r.interpolation_type = "SMOOTHSTEP"
        r.inputs["From Min"].default_value = 0.0; r.inputs["From Max"].default_value = 0.045
        r.inputs["To Min"].default_value = 1.0; r.inputs["To Max"].default_value = 0.0
        L(d, r.inputs["Value"]); return r.outputs[0]
    lines = math_("MAXIMUM", math_("MAXIMUM", fibers(26, 0.0), fibers(41, 3.7)), math_("MULTIPLY", fibers(63, 9.1), 0.7))
    grain = N("ShaderNodeTexNoise", Scale=240, Detail=4.0, Roughness=0.6); L(co.outputs["Object"], grain.inputs["Vector"])
    height = math_("ADD", math_("MULTIPLY", lines, 0.55), math_("MULTIPLY", grain.outputs["Fac"], 0.45))
    bn = nt.nodes.new("ShaderNodeBump"); bn.inputs["Strength"].default_value = 0.8 * bump; bn.inputs["Distance"].default_value = 0.011
    L(height, bn.inputs["Height"]); L(bn.outputs["Normal"], b.inputs["Normal"])
    # 실이 지나가는 자리는 살짝 밝게
    hsv = nt.nodes.new("ShaderNodeHueSaturation"); hsv.inputs["Color"].default_value = (*rgb, 1)
    L(math_("ADD", math_("MULTIPLY", lines, 0.11), 0.95), hsv.inputs["Value"]); L(hsv.outputs["Color"], b.inputs["Base Color"])
    _S["mats"][key] = m
    return m

def felt(c, bump=1.0):
    """양모 펠트: 반사 없는 무광 면 + 낮고 부드러운 섬유 결 + 가장자리 보풀. 질감 크기는 완성 크기 1.0 기준"""
    if os.environ.get("ICON_FELT") == "old": return _felt_old(c, bump)      # 옛 결과 비교용
    key = ("felt", str(c), bump)
    if key in _S["mats"]: return _S["mats"][key]
    rgb = color(c)
    m, nt, b = _bsdf("felt_%s" % c, rgb, 1.0); L = nt.links.new
    _set(b, Sheen_Weight=0.3, Sheen_Roughness=0.7, Subsurface_Weight=0.10, Subsurface_Scale=0.025, Specular_IOR_Level=0.0)
    if "Sheen Tint" in b.inputs: b.inputs["Sheen Tint"].default_value = (*[min(1, x * 0.7 + 0.3) for x in rgb], 1)
    if "Subsurface Radius" in b.inputs: b.inputs["Subsurface Radius"].default_value = (1.0, 0.7, 0.5)
    co = nt.nodes.new("ShaderNodeTexCoord")
    def math_(op, a, b=None):
        n = nt.nodes.new("ShaderNodeMath"); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L(v, n.inputs[i])
        return n.outputs[0]
    def fibers(scale, off, width):
        # 노이즈의 등고선 = 길고 구불구불한 실. 폭을 넓게, 가장자리를 흐리게 잡아 눌린 양모처럼 보이게 한다
        mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Location"].default_value = (off, off * 0.7, -off)
        L(co.outputs["Object"], mp.inputs["Vector"])
        n = nt.nodes.new("ShaderNodeTexNoise"); L(mp.outputs[0], n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 1.0
        n.inputs["Roughness"].default_value = 0.4; n.inputs["Distortion"].default_value = 2.2
        d = math_("ABSOLUTE", math_("SUBTRACT", n.outputs["Fac"], 0.5))
        r = nt.nodes.new("ShaderNodeMapRange"); r.interpolation_type = "SMOOTHERSTEP"
        r.inputs["From Min"].default_value = 0.0; r.inputs["From Max"].default_value = width
        r.inputs["To Min"].default_value = 1.0; r.inputs["To Max"].default_value = 0.0
        L(d, r.inputs["Value"]); return r.outputs[0]
    lines = math_("MULTIPLY", math_("ADD", math_("ADD", fibers(15, 0.0, 0.09), fibers(23, 3.7, 0.08)), math_("ADD", fibers(36, 9.1, 0.07), math_("MULTIPLY", fibers(58, 5.3, 0.07), 0.8))), 0.36)
    nap = nt.nodes.new("ShaderNodeTexNoise"); L(co.outputs["Object"], nap.inputs["Vector"])        # 보풀: 잔 모래알이 아니라 부드러운 솜결
    nap.inputs["Scale"].default_value = 75; nap.inputs["Detail"].default_value = 1.5; nap.inputs["Roughness"].default_value = 0.45
    height = math_("ADD", math_("MULTIPLY", lines, 0.6), math_("MULTIPLY", nap.outputs["Fac"], 0.4))
    bn = nt.nodes.new("ShaderNodeBump"); bn.inputs["Strength"].default_value = 0.6 * bump; bn.inputs["Distance"].default_value = 0.008
    L(height, bn.inputs["Height"]); L(bn.outputs["Normal"], b.inputs["Normal"])
    # 색: 팔레트 값 그대로. 실 자리만 2~3% 밝게, 옆으로 돌아가는 가장자리는 보풀처럼 살짝 밝고 옅게
    lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    base_v = 0.86 - 0.35 * max(0.0, lum - 0.45)          # 밝은 색(크림·흰색)은 키 조명에 하얗게 날아가서 조금 눌러 둔다
    lw = nt.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.35
    rim = math_("POWER", lw.outputs["Facing"], 2.5)
    hsv = nt.nodes.new("ShaderNodeHueSaturation"); hsv.inputs["Color"].default_value = (*rgb, 1)
    L(math_("ADD", math_("ADD", math_("MULTIPLY", lines, 0.12), base_v), math_("MULTIPLY", rim, 0.06)), hsv.inputs["Value"])
    L(math_("SUBTRACT", 1.0, math_("MULTIPLY", rim, 0.08)), hsv.inputs["Saturation"])
    L(hsv.outputs["Color"], b.inputs["Base Color"])
    _S["mats"][key] = m
    return m

def clay(c, bump=1.0):
    """무광 폴리머 클레이: 매끈하고 손자국 같은 느린 굴곡만 조금. 광택 없음"""
    key = ("clay", str(c), bump)
    if key in _S["mats"]: return _S["mats"][key]
    rgb = color(c)
    m, nt, b = _bsdf("clay_%s" % c, rgb, 0.82); L = nt.links.new
    _set(b, Subsurface_Weight=0.10, Subsurface_Scale=0.03, Specular_IOR_Level=0.25, Sheen_Weight=0.08, Sheen_Roughness=0.6)
    co = nt.nodes.new("ShaderNodeTexCoord")
    slow = nt.nodes.new("ShaderNodeTexNoise"); slow.inputs["Scale"].default_value = 7; slow.inputs["Detail"].default_value = 2
    fine = nt.nodes.new("ShaderNodeTexNoise"); fine.inputs["Scale"].default_value = 260; fine.inputs["Detail"].default_value = 3
    L(co.outputs["Object"], slow.inputs["Vector"]); L(co.outputs["Object"], fine.inputs["Vector"])
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = 0.04
    add = nt.nodes.new("ShaderNodeMath"); add.operation = "ADD"
    L(fine.outputs["Fac"], mul.inputs[0]); L(mul.outputs[0], add.inputs[0]); L(slow.outputs["Fac"], add.inputs[1])
    bn = nt.nodes.new("ShaderNodeBump"); bn.inputs["Strength"].default_value = 0.22 * bump; bn.inputs["Distance"].default_value = 0.03
    L(add.outputs[0], bn.inputs["Height"]); L(bn.outputs["Normal"], b.inputs["Normal"])
    _S["mats"][key] = m
    return m

def plain(c, rough=0.55):
    """질감 없는 매끈한 재질 (눈·작은 포인트용)"""
    key = ("plain", str(c), rough)
    if key not in _S["mats"]: _S["mats"][key] = _bsdf("plain_%s" % c, color(c), rough)[0]
    return _S["mats"][key]

PRESETS = {"felt": felt, "clay": clay, "plain": plain}

def mat(m):
    """색 이름·hex -> 지금 프리셋의 재질. 재질을 직접 줘도 된다(felt('honey'), clay('#6ee7b7'))"""
    return m if isinstance(m, bpy.types.Material) else PRESETS[_S["preset"]](m)

# ---------------------------------------------------------------- 곡선 도우미
def spline(pts, n=64):
    """Catmull-Rom 으로 점들을 부드럽게 잇는다. 점은 길이가 같은 튜플(2D·3D·반지름 포함 4D 다 됨)"""
    v = np.array(pts, dtype=float)
    v = np.concatenate([[2 * v[0] - v[1]], v, [2 * v[-1] - v[-2]]]); out = []
    for q in np.linspace(0, len(pts) - 1, n):
        i = min(int(q), len(pts) - 2); t = q - i; p0, p1, p2, p3 = v[i:i + 4]
        out.append(tuple(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)))
    return out

def round_poly(pts, r, seg=8, closed=True):
    """2D 다각형의 모서리를 반지름 r 로 둥글린다(볼록·오목 다). r 은 숫자 하나 또는 모서리별 리스트"""
    P = [Vector((p[0], p[1])) for p in pts]; n = len(P); out = []
    rs = r if isinstance(r, (list, tuple)) else [r] * n
    for i in range(n):
        if not closed and i in (0, n - 1): out.append(tuple(P[i])); continue
        a, c, b = P[i - 1], P[i], P[(i + 1) % n]
        d1, d2 = (a - c), (b - c); l1, l2 = d1.length, d2.length
        d1.normalize(); d2.normalize()
        ang = d1.angle(d2)
        if rs[i] <= 0 or ang > math.pi - 1e-3: out.append(tuple(c)); continue
        t = min(rs[i] / math.tan(ang / 2), l1 * 0.5, l2 * 0.5); rr = t * math.tan(ang / 2)
        bis = (d1 + d2).normalized(); cen = c + bis * (rr / math.sin(ang / 2))
        v1 = c + d1 * t - cen; v2 = c + d2 * t - cen
        sweep = math.atan2(v1.x * v2.y - v1.y * v2.x, v1.dot(v2))
        for k in range(seg + 1):
            s = sweep * k / seg; cs, sn = math.cos(s), math.sin(s)
            out.append((cen.x + v1.x * cs - v1.y * sn, cen.y + v1.x * sn + v1.y * cs))
    return out

def _resample(pts, n):
    P = np.array(pts, dtype=float); Q = np.vstack([P, P[:1]])
    d = np.linalg.norm(np.diff(Q, axis=0), axis=1); s = np.concatenate([[0], np.cumsum(d)])
    t = np.linspace(0, s[-1], n, endpoint=False)
    return np.stack([np.interp(t, s, Q[:, 0]), np.interp(t, s, Q[:, 1])], axis=1)

# ---------------------------------------------------------------- 부품 만들기
def _xf(ob, loc, rot):
    ob.location = loc; ob.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
    return ob

def _new(bm, name, m, loc=(0, 0, 0), rot=(0, 0, 0), recalc=True):
    if recalc: bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat(m)); _S["parts"].append(ob)
    return _xf(ob, loc, rot)

def _v3(r):
    return (r, r, r) if isinstance(r, (int, float)) else tuple(r)

def ball(loc, r, m, rot=(0, 0, 0), seg=48, name="ball"):
    """공·타원체. r 은 숫자 또는 (rx, ry, rz)"""
    rx, ry, rz = _v3(r); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    for v in bm.verts: v.co = Vector((v.co.x * rx, v.co.y * ry, v.co.z * rz))
    return _new(bm, name, m, loc, rot)

def sbox(loc, half, m, n=3.0, rot=(0, 0, 0), seg=72, name="sbox"):
    """빵빵한 상자(슈퍼타원체). half = 반폭 (x, y, z), n 이 2 면 타원체, 클수록 네모"""
    hx, hy, hz = _v3(half); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    for v in bm.verts:
        d = v.co.normalized()
        k = (abs(d.x) ** n + abs(d.y) ** n + abs(d.z) ** n) ** (-1.0 / n)
        v.co = Vector((d.x * k * hx, d.y * k * hy, d.z * k * hz))
    return _new(bm, name, m, loc, rot)

def rbox(loc, half, r, m, rot=(0, 0, 0), cuts=20, name="rbox"):
    """모서리 둥근 상자(면은 평평). half = 반폭 (x, y, z), r = 모서리 반지름"""
    h = Vector(_v3(half)); r = min(r, min(h)); bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        q = Vector((v.co.x * h.x, v.co.y * h.y, v.co.z * h.z))
        inner = Vector([max(-(h[i] - r), min(h[i] - r, q[i])) for i in range(3)])
        d = q - inner
        v.co = inner + d.normalized() * r if d.length > 1e-9 else q
    return _new(bm, name, m, loc, rot)

def lathe(profile, m, loc=(0, 0, 0), rot=(0, 0, 0), seg=64, closed=False, name="lathe"):
    """(r, z) 단면을 Z 축으로 돌린 회전체. 끝점의 r 이 0 이면 뾰족점으로 닫고, 아니면 평평하게 막는다.
    closed=True 는 단면 자체가 닫힌 고리(도넛·띠)"""
    prof = [(float(a), float(b)) for a, b in profile]
    if not closed:
        if prof[0][0] > 1e-6: prof.insert(0, (0.0, prof[0][1]))
        if prof[-1][0] > 1e-6: prof.append((0.0, prof[-1][1]))
    bm = bmesh.new(); rows = []
    for r, z in prof:
        if r <= 1e-6 and not closed: rows.append(bm.verts.new((0, 0, z)))
        else: rows.append([bm.verts.new((r * math.cos(2 * math.pi * j / seg), r * math.sin(2 * math.pi * j / seg), z)) for j in range(seg)])
    pairs = list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if closed else [])
    for a, b in pairs:
        la, lb = isinstance(a, list), isinstance(b, list)
        for j in range(seg):
            k = (j + 1) % seg
            if la and lb: bm.faces.new((a[j], a[k], b[k], b[j]))
            elif la: bm.faces.new((a[j], a[k], b))
            elif lb: bm.faces.new((a, b[k], b[j]))
    return _new(bm, name, m, loc, rot)

def cyl(loc, r, h, m, bevel=None, r_top=None, rot=(0, 0, 0), seg=64, name="cyl"):
    """모서리 둥근 원기둥·원판·원뿔대. 축은 Z, 중심이 loc. 정면을 보게 하려면 rot=(90, 0, 0)"""
    r_top = r if r_top is None else r_top
    bevel = min(h, r, r_top) * 0.45 if bevel is None else bevel
    prof = round_poly([(0, -h / 2), (r, -h / 2), (r_top, h / 2), (0, h / 2)], bevel, seg=8, closed=False)
    return lathe(prof, m, loc, rot, seg, name=name)

def torus(loc, R, r, m, rot=(0, 0, 0), seg=64, rseg=20, squash=1.0, name="torus"):
    """도넛. 고리는 XY 평면(축 Z). squash 는 단면의 Z 방향 배율. 세우려면 rot=(90, 0, 0)"""
    prof = [(R + r * math.cos(2 * math.pi * k / rseg), r * squash * math.sin(2 * math.pi * k / rseg)) for k in range(rseg)]
    return lathe(prof, m, loc, rot, seg, closed=True, name=name)

def tube(path, r, m, seg=24, up=None, name="tube"):
    """점들을 따라가는 둥근 관. 양끝은 반구. r 은 숫자 또는 점마다의 리스트. 점이 적으면 spline() 으로 먼저 늘린다.
    path 가 (x, y, z, r) 이면 r 인자는 무시된다. up 을 주면 단면 축을 고정한다"""
    if len(path[0]) == 4: rs = [p[3] for p in path]; pts = [Vector(p[:3]) for p in path]
    else: pts = [Vector(p) for p in path]; rs = list(r) if isinstance(r, (list, tuple)) else [r] * len(pts)
    n = len(pts); bm = bmesh.new(); rings = []
    tan = [(pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(n)]
    a = tan[0].orthogonal().normalized() if up is None else tan[0].cross(Vector(up)).normalized()
    for i in range(n):
        if up is not None: a = tan[i].cross(Vector(up)).normalized()
        elif i: a = (tan[i - 1].rotation_difference(tan[i]) @ a).normalized()
        b = a.cross(tan[i]).normalized()
        rings.append([bm.verts.new(pts[i] + (a * math.cos(2 * math.pi * j / seg) + b * math.sin(2 * math.pi * j / seg)) * rs[i]) for j in range(seg)])
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(seg): bm.faces.new((r0[j], r0[(j + 1) % seg], r1[(j + 1) % seg], r1[j]))
    for row, i, sgn in ((rings[0], 0, -1), (rings[-1], n - 1, 1)):
        t = tan[i] * sgn; prev = row
        for k in range(1, 6):
            an = math.pi / 2 * k / 6
            cur = [bm.verts.new(pts[i] + (v.co - pts[i]) * math.cos(an) + t * rs[i] * math.sin(an)) for v in row]
            for j in range(seg): bm.faces.new((prev[j], prev[(j + 1) % seg], cur[(j + 1) % seg], cur[j]))
            prev = cur
        pole = bm.verts.new(pts[i] + t * rs[i])
        for j in range(seg): bm.faces.new((prev[j], prev[(j + 1) % seg], pole))
    return _new(bm, name, m)

def handle(loc, reach, height, r, m, side=1, sink=None, name="handle"):
    """D 모양 손잡이(컵, 주전자, 가방). loc 은 벽 바깥 면 위 손잡이 가운데 점(x 는 벽 면, z 는 손잡이 가운데 높이).
    side 는 1 오른쪽(+x) / -1 왼쪽. reach 는 벽에서 손잡이 바깥 끝까지, height 는 손잡이 바깥 높이, r 은 관 반지름(구멍 둘레 살 두께 = 2r).
    구멍은 폭 reach - 2r, 높이 height - 4r 이 남는다. 양끝은 벽 안에 sink 만큼 묻힌다"""
    sink = r * 0.8 if sink is None else sink
    pr, hh = max(reach - r, r), max((height - 2 * r) / 2, r)
    pts = round_poly([(-sink, hh), (pr, hh), (pr, -hh), (-sink, -hh)], min(pr, hh) * 0.95, seg=10, closed=False)
    return tube([(loc[0] + side * x, loc[1], loc[2] + z, r) for x, z in pts], r, m, name=name)

def slab(outline, depth, m, bevel=0.05, loc=(0, 0, 0), rot=(0, 0, 0), n=360, prof=8, name="slab"):
    """2D 외곽선 (x, z) 을 앞뒤(Y)로 두껍게 뽑은 판. 정면이 -Y, y 는 -depth/2 ~ +depth/2.
    bevel = 둥글림. 숫자 하나 또는 (안쪽으로 깎는 폭, 앞뒤로 깎는 깊이). 깎는 폭은 모양에서 가장 좁은 곳
    반폭보다 작게 잡는다(넘으면 양쪽 면이 서로 뚫고 지나간다). 뾰족한 모서리는 알아서 둥글게 물러난다. 톱니·별·하트·집 모양처럼 평면 윤곽이 중요한 것에 쓴다"""
    bw, bd = (bevel, bevel) if isinstance(bevel, (int, float)) else bevel
    bd = min(bd, depth / 2)
    P = _resample(outline, n)
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    if area < 0: P = P[::-1]
    T = np.roll(P, -1, axis=0) - np.roll(P, 1, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    N = np.stack([T[:, 1], -T[:, 0]], axis=1)          # 바깥 법선(반시계 기준)
    # 안쪽 고리는 조금씩 밀면서 매번 살짝 펴고 다시 고르게 나눈다. 한 번에 밀면 좁은 모서리에서 꼬인다
    step = float(np.linalg.norm(P[1] - P[0])); half = depth / 2
    insets = [bw * (1 - math.cos(math.pi / 2 * k / prof)) for k in range(prof + 1)]      # 옆면(0) -> 뚜껑(bw)
    insets.append(bw + max(0.004, step))        # 뚜껑 안쪽에 고리 하나 더: 평평한 뚜껑의 법선이 기울지 않게
    Q = P.copy(); cur = 0.0; inner = []
    for target in insets:
        while cur < target - 1e-9:
            d = min(step * 0.5, target - cur)
            T = np.roll(Q, -1, axis=0) - np.roll(Q, 1, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
            Q = Q - np.stack([T[:, 1], -T[:, 0]], axis=1) * d
            for _ in range(6): Q = 0.5 * Q + 0.25 * (np.roll(Q, 1, axis=0) + np.roll(Q, -1, axis=0))
            Q = _resample(Q, n); cur += d
        inner.append(Q.copy())
    bm = bmesh.new(); rings = []
    ks = list(range(prof + 1, -1, -1))                 # 앞 뚜껑 -> 앞 옆면
    order = [(k, -1) for k in ks] + [(k, 1) for k in (reversed(ks) if half - bd > 1e-6 else list(reversed(ks))[1:])]
    for k, sgn in order:
        y = sgn * (half - bd + bd * math.sin(math.pi / 2 * min(k, prof) / prof))
        rings.append([bm.verts.new((q[0], y, q[1])) for q in inner[k]])
    side = []
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(n): side.append(bm.faces.new((r0[j], r0[(j + 1) % n], r1[(j + 1) % n], r1[j])))
    # 면 방향은 직접 맞춘다(가는 삼각형이 많아 자동 계산이 틀린다)
    bm.normal_update()
    if sum(f.normal.y * f.calc_area() for f in side[:n]) > 0:
        for f in side: f.normal_flip()
    from mathutils.geometry import tessellate_polygon
    for ring, sgn in ((rings[0], -1), (rings[-1], 1)):
        for tri in tessellate_polygon([[v.co for v in ring]]):       # 오목한 윤곽도 바르게 메운다
            if len(set(tri)) < 3: continue
            try: f = bm.faces.new([ring[i] for i in tri])
            except ValueError: continue
            f.normal_update()
            if f.normal.y * sgn < 0: f.normal_flip()
    return _new(bm, name, m, loc, rot, recalc=False)

# ---------------------------------------------------------------- 리본·띠 (12-11 핀치에서 더함. 손작업 선물 gift.py 의 sweep_band·rrect_path·build_bow 를 일반화)
def _band_profile(w, h, crown, sides=8, edge=5):
    """납작한 띠 단면: 반폭 w, 반두께 h, 양옆은 반원. crown 은 폭 가운데에서 더 부푸는 반두께"""
    h = max(min(h, w), 1e-5); f = w - h; out = []
    for j in range(sides + 1): out.append((-f + 2 * f * j / sides, h))
    for j in range(1, edge):
        al = math.pi / 2 - math.pi * j / edge; out.append((f + h * math.cos(al), h * math.sin(al)))
    for j in range(sides + 1): out.append((f - 2 * f * j / sides, -h))
    for j in range(1, edge):
        al = -math.pi / 2 - math.pi * j / edge; out.append((-f + h * math.cos(al), h * math.sin(al)))
    return [(u, v * (1 + crown / h * (1 - (u / w) ** 2))) for u, v in out]

def _along(v):
    """숫자 · 점마다의 목록 · s(0..1) 의 함수 -> s 의 함수"""
    if callable(v): return v
    if isinstance(v, (list, tuple)):
        L = [float(x) for x in v]
        return lambda s: float(np.interp(s, np.linspace(0, 1, len(L)), L))
    return lambda s: v

def ribbon_band(path, width, thick, m, side=(1, 0, 0), closed=False, twist=0.0, crown=0.0, notch=0.0, name="band"):
    """3D 점들을 따라가는 납작한 띠(단면은 모서리 둥근 직사각형). 리본, 끈, 손잡이, 늘어진 자락.
    side = 띠 폭이 놓이는 방향(길과 나란하면 안 된다). width·twist(도)는 숫자, 점마다의 목록, 0..1 위치의 함수.
    crown = 폭 가운데가 더 부푸는 양. notch = 마지막 끝을 제비꼬리(V)로 파는 깊이. closed=True 면 닫힌 고리.
    점이 적으면 spline() 으로 먼저 늘린다"""
    pts = [Vector(p[:3]) for p in path]; n = len(pts)
    wf, tf = _along(width), _along(twist); side = Vector(side).normalized(); h = thick / 2
    arc = [0.0]
    for a, b in zip(pts, pts[1:]): arc.append(arc[-1] + (b - a).length)
    total = arc[-1] or 1.0
    frames = []; B = None
    for i, p in enumerate(pts):
        s = i / (n if closed else n - 1)
        a, b = (pts[(i - 1) % n], pts[(i + 1) % n]) if closed else (pts[max(i - 1, 0)], pts[min(i + 1, n - 1)])
        T = (b - a).normalized()
        Bn = side - T * side.dot(T)
        B = Bn.normalized() if Bn.length > 1e-4 else (B if B is not None else T.orthogonal().normalized())
        Bt = Matrix.Rotation(math.radians(tf(s)), 3, T) @ B
        f = 0.0 if (closed or notch <= 0) else max(0.0, min(1.0, 1 - (total - arc[i]) / (1.5 * notch)))
        frames.append((p, T, Bt, T.cross(Bt).normalized(), max(wf(s) / 2, 1e-4), f))
    bm = bmesh.new(); rings = []
    def ring(p, T, Bv, N, w, hh, f):
        return [bm.verts.new(p + Bv * u + N * v - T * (notch * f * (1 - abs(u) / w))) for u, v in _band_profile(w, hh, crown * hh / h)]
    def cap(fr, sgn, ks):
        p, T, Bv, N, w, f = fr
        for k in ks:        # 끝을 두께 방향으로 둥글게 만다
            al = math.pi / 2 * k / 3.4
            rings.append(ring(p + T * (sgn * min(h, w) * math.sin(al)), T, Bv, N, w - min(h, w) * (1 - math.cos(al)), h * math.cos(al), f))
    if not closed: cap(frames[0], -1, (3, 2, 1))
    for p, T, Bv, N, w, f in frames: rings.append(ring(p, T, Bv, N, w, h, f))
    if not closed: cap(frames[-1], 1, (1, 2, 3))
    k = len(rings[0])
    for r0, r1 in list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else []):
        for j in range(k): bm.faces.new((r0[j], r0[(j + 1) % k], r1[(j + 1) % k], r1[j]))
    if not closed:        # 끝 막기: 윗줄과 아랫줄을 짝지어 잇는다(통짜 면 하나로 막으면 제비꼬리 홈이 메워진다)
        sd, ed = 8, 5
        for rg in (rings[0], rings[-1]):
            bot = lambda j: rg[sd + ed + sd - j]
            for j in range(sd): bm.faces.new((rg[j], rg[j + 1], bot(j + 1), bot(j)))
            bm.faces.new(rg[sd:sd + ed + 1]); bm.faces.new(rg[2 * sd + ed:] + rg[:1])
    return _new(bm, name, m)

def box_band(loc, half, r, width, thick, m, around="x", at=0.0, sink=0.25, name="band"):
    """rbox(loc, half, r) 와 같은 상자의 표면을 한 바퀴 감는 닫힌 띠. loc·half·r 은 감을 상자에 준 값을 그대로 넣는다.
    around="x": 정면에서 세로 줄로 보이는 띠(앞 -> 위 -> 뒤 -> 바닥), "y": 옆에서 세로 줄로 보이는 띠(왼쪽 -> 위 -> 오른쪽 -> 바닥),
    "z": 허리를 도는 가로 띠. at = 띠를 폭 방향으로 옮기는 거리. sink = 띠 두께 가운데 표면에 묻는 비율"""
    hx, hy, hz = _v3(half); x, y, z = loc; off = thick * (0.5 - sink)
    a, b = {"x": (hy, hz), "y": (hx, hz), "z": (hx, hy)}[around]
    rr = min(r, hx, hy, hz) + off
    P = _resample(round_poly([(-a - off, -b - off), (a + off, -b - off), (a + off, b + off), (-a - off, b + off)], rr, seg=10), 160)
    to3 = {"x": lambda u, v: (x + at, y + u, z + v), "y": lambda u, v: (x + u, y + at, z + v), "z": lambda u, v: (x + u, y + v, z + at)}[around]
    side = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}[around]
    return ribbon_band([to3(u, v) for u, v in P], width, thick, m, side=side, closed=True, name=name)

def drape(loc, direction, reach, drop, width, thick, m, flare=None, slant=0.0, taper=0.6, notch=0.0, sink=0.3, name="drape"):
    """평평한 윗면에 놓였다가 모서리를 넘어 아래로 늘어지는 리본 자락. loc = 윗면 위 시작점, direction = 뻗는 수평 방향 (x, y),
    reach = 시작점에서 모서리까지 거리, drop = 모서리 아래로 늘어지는 길이, flare = 끝이 옆면에서 바깥으로 벌어지는 거리(0 이면 옆면에 붙는다).
    slant = 가면서 옆으로 기우는 각도(도, direction 을 바라보고 왼쪽이 +). taper = 시작 폭 비율(끝이 1), notch = 끝을 V 로 파는 깊이"""
    d = Vector((direction[0], direction[1], 0)).normalized(); left = Vector((-d.y, d.x, 0)); up = Vector((0, 0, 1))
    F = drop * 0.15 if flare is None else flare
    g = thick * (0.5 - sink); rr = min(max(thick, drop * 0.12), reach * 0.5, drop * 0.5); c = (rr + g) * math.sqrt(0.5)
    q = spline([(0, g), ((reach - rr) * 0.5, g), (reach - rr, g), (reach - rr + c, c - rr), (reach + g, -rr),
                (reach + g + F * 0.6, -rr - (drop - rr) * 0.5), (reach + g + F, -drop)], 40)
    run = 0.0; tn = math.tan(math.radians(slant)); pts = []
    for i, (u, v) in enumerate(q):
        if i: run += math.hypot(u - q[i - 1][0], v - q[i - 1][1])
        pts.append(Vector(loc) + d * u + up * v + left * (tn * run))
    return ribbon_band(pts, lambda s: width * (taper + (1 - taper) * s ** 0.7), thick, m, side=left, notch=notch, name=name)

def ribbon_loop(loc, length, height, width, thick, m, side=1, lift=26.0, yaw=8.0, pinch=0.55, twist=10.0, crown=None, name="loop"):
    """납작한 띠를 접은 나비 고리 한 짝(물방울 모양, 정면에서 구멍과 안쪽 면이 보인다). loc = 매듭 자리(고리가 나가고 돌아오는 점),
    side = 1 오른쪽(+x) · -1 왼쪽, length = 매듭에서 고리 바깥 끝까지, height = 고리 바깥 높이(구멍 + 띠 두께 둘), width = 띠 폭(앞뒤 깊이).
    lift = 고리가 위로 들린 각도, yaw = 고리 끝이 앞으로 도는 각도, pinch = 매듭 쪽 폭 비율, twist = 길 따라 비트는 각도, crown = 폭 가운데 부풀림"""
    Lc = max(length - thick / 2, thick); Hc = max(height - thick, thick * 0.5)
    ctrl = [(0, 0.06), (0.3, 0.46), (0.68, 0.5), (0.94, 0.28), (1, 0), (0.94, -0.28), (0.68, -0.46), (0.3, -0.36), (0, -0.06)]
    la = math.radians(lift); R = Matrix.Rotation(math.radians(-side * yaw), 3, "Z")
    A = Vector((side * math.cos(la), 0, math.sin(la))); U = Vector((-side * math.sin(la), 0, math.cos(la)))
    pts = [Vector(loc) + R @ (A * (a * Lc) + U * (u * Hc)) for a, u in spline(ctrl, 56)]
    return ribbon_band(pts, lambda s: width * (pinch + (1 - pinch) * math.sin(math.pi * s) ** 0.5), thick, m, side=R @ Vector((0, 1, 0)),
                       twist=lambda s: side * twist * math.sin(2 * math.pi * s), crown=thick * 0.15 if crown is None else crown, name=name)

def bow(loc, span, m, height=None, width=None, thick=None, knot=None, lift=26.0, yaw=8.0, tilt=0.0,
        tails=True, tail_reach=None, tail_drop=None, tail_spread=28.0, tail_flare=None, name="bow"):
    """나비 리본 한 벌: 고리 둘 + 매듭 + 꼬리 둘. loc = 리본이 앉는 윗면 위의 점(매듭 밑), span = 왼쪽 고리 끝에서 오른쪽 고리 끝까지.
    height = 고리 바깥 높이(기본 span 의 0.4), width = 띠 폭이자 리본의 앞뒤 깊이(0.32), thick = 띠 두께(height 의 0.3),
    knot = 매듭 반폭 (x, y, z). tilt = 고리와 매듭을 앞으로 숙이는 각도. tails = True 앞으로 꼬리 둘 · "both" 앞뒤로 넷 · False 없음.
    tail_reach = 매듭에서 윗면 앞 모서리까지 거리(뚜껑이면 뚜껑 반깊이), tail_drop = 모서리 아래로 늘어지는 길이,
    tail_spread = 꼬리가 옆으로 벌어지는 각도. 만든 부품 목록을 돌려준다"""
    height = span * 0.4 if height is None else height; width = span * 0.32 if width is None else width
    thick = height * 0.3 if thick is None else thick
    kx, ky, kz = (span * 0.115, width * 0.56, span * 0.14) if knot is None else _v3(knot)
    x, y, z = loc; K = (x, y, z + kz * 0.85)
    top = [ribbon_loop(K, span / 2, height, width, thick, m, side=s, lift=lift, yaw=yaw, name=name + "_loop") for s in (-1, 1)]
    top.append(sbox(K, (kx, ky, kz), m, n=3.2, name=name + "_knot"))
    if tilt: move(top, rot=(tilt, 0, 0), pivot=loc)
    parts = list(top)
    if tails:
        reach = span * 0.5 if tail_reach is None else tail_reach; dr = span * 0.24 if tail_drop is None else tail_drop
        tw = width * 0.62
        for dy in ((-1, 1) if tails == "both" else (-1,)):
            for s in (-1, 1):
                parts.append(drape((x + s * kx * 0.5, y + dy * ky * 0.3, z), (0, dy), max(reach - ky * 0.3, thick), dr, tw, thick * 0.6, m,
                                   flare=tail_flare, slant=-s * dy * tail_spread, notch=tw * 0.4, taper=0.5, name=name + "_tail"))
    return parts

def lidded_box(loc, half, m, lid=0.3, lip=None, r=None, seam=None, ribbon=None, ribbon_w=None, ribbon_t=None, name="box"):
    """뚜껑 있는 상자: 몸통 + 몸통보다 살짝 튀어나온 뚜껑 판 + (seam 색을 주면) 뚜껑 아래 이음 띠 + (ribbon 색을 주면) 십자 리본 띠.
    loc·half 는 rbox 처럼 몸통 기준 전체의 가운데와 반폭 (x, y, z). lid = 전체 높이에서 뚜껑이 차지하는 비율, lip = 뚜껑이 몸통 밖으로 나오는 거리,
    r = 모서리 반지름(작게 잡아야 판처럼 또렷하다). 리본 띠는 몸통과 뚜껑을 따로 감아 뚜껑에서 한 단 튀어나온다.
    돌려주는 것: dict(body, lid, seam, bands, parts = 전부, top = 뚜껑 윗면 z, lid_z = 뚜껑 아랫면 z, lid_half = 뚜껑 반폭 (x, y, z), lid_loc = 뚜껑 가운데)"""
    hx, hy, hz = _v3(half); x, y, z = loc; mn = min(hx, hy)
    lid_h = 2 * hz * lid; body_h = 2 * hz - lid_h; z0, z1 = z - hz, z + hz
    lip = mn * 0.07 if lip is None else lip
    r = mn * 0.22 if r is None else r
    rb = min(r, body_h * 0.4); rl = min(r, lid_h * 0.42)
    b_loc, b_half = (x, y, z0 + (body_h + lid_h * 0.5) / 2), (hx, hy, (body_h + lid_h * 0.5) / 2)      # 몸통은 뚜껑 속까지 올라가 이음매에서 폭이 줄지 않는다
    l_loc, l_half = (x, y, z1 - lid_h / 2), (hx + lip, hy + lip, lid_h / 2)
    out = dict(body=rbox(b_loc, b_half, rb, m, name=name + "_body"), lid=rbox(l_loc, l_half, rl, m, name=name + "_lid"), seam=None, bands=[],
               top=z1, lid_z=z1 - lid_h, lid_half=l_half, lid_loc=l_loc)
    if seam is not None:
        sh = hz * 0.07
        out["seam"] = rbox((x, y, z1 - lid_h - sh * 0.6), (hx + lip * 0.45, hy + lip * 0.45, sh), sh * 0.9, seam, name=name + "_seam")
    if ribbon is not None:
        w = mn * 0.42 if ribbon_w is None else ribbon_w; t = mn * 0.07 if ribbon_t is None else ribbon_t
        for ax in ("x", "y"):
            out["bands"].append(box_band(b_loc, b_half, rb, w, t, ribbon, around=ax, name=name + "_band"))
            out["bands"].append(box_band(l_loc, l_half, rl, w, t, ribbon, around=ax, name=name + "_band_lid"))
    out["parts"] = [out["body"], out["lid"]] + ([out["seam"]] if out["seam"] else []) + out["bands"]
    return out

# ---------------------------------------------------------------- 부품 다루기
def puff(outline, depth, m, p=2.4, nt=20, n=320, loc=(0, 0, 0), rot=(0, 0, 0), ysurf=None, name="puff"):
    """가운데에서 테두리가 다 보이는 외곽선 (x, z) 을 쿠션처럼 부풀린 덩어리. 정면 -Y, 두께 depth.
    가운데에서 테두리로 부채꼴 격자를 짜서 오목한 외곽선(별)도 면이 깨지지 않는다.
    p 가 클수록 면이 평평하고 테두리만 둥글다. ysurf(x, z) 를 주면 그 곡면 위에 얹는다"""
    P = _resample(outline, n); c = P.mean(0); h = depth / 2; bm = bmesh.new()
    def vert(q, t, y):
        x, z = c[0] + t * (q[0] - c[0]), c[1] + t * (q[1] - c[1])
        return bm.verts.new((x, y + (ysurf(x, z) if ysurf else 0.0), z))
    rows = [vert(c, 0, -h)]
    ts = [math.sin(math.pi / 2 * i / nt) for i in range(1, nt + 1)]
    for t in ts: rows.append([vert(q, t, -h * (1 - t ** p) ** (1 / p)) for q in P])
    for t in reversed(ts[:-1]): rows.append([vert(q, t, h * (1 - t ** p) ** (1 / p)) for q in P])
    rows.append(vert(c, 0, h))
    for a, b in zip(rows, rows[1:]):
        la, lb = isinstance(a, list), isinstance(b, list)
        for j in range(n):
            k = (j + 1) % n
            if la and lb: bm.faces.new((a[j], a[k], b[k], b[j]))
            elif la: bm.faces.new((a[j], a[k], b))
            else: bm.faces.new((a, b[k], b[j]))
    return _new(bm, name, m, loc, rot)

def move(obs, loc=(0, 0, 0), rot=(0, 0, 0), pivot=(0, 0, 0)):
    """부품(들)을 pivot 기준으로 돌리고 옮긴다. rot 은 도"""
    obs = obs if isinstance(obs, (list, tuple)) else [obs]
    R = Euler([math.radians(a) for a in rot], "XYZ").to_matrix().to_4x4()
    T = Matrix.Translation(Vector(loc) + Vector(pivot)) @ R @ Matrix.Translation(-Vector(pivot))
    for ob in obs:
        ob.matrix_basis = T @ ob.matrix_basis
    return obs

def subsurf(ob, levels=2):
    md = ob.modifiers.new("subsurf", "SUBSURF"); md.levels = md.render_levels = levels
    return ob

def _baked(ob):
    """모디파이어·변환을 다 먹인 메시 사본"""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.transform(ob.matrix_basis)
    return me

def _merge(obs, name):
    bm = bmesh.new(); mats = []
    for ob in obs:
        me = _baked(ob); start = len(bm.faces)
        bm.from_mesh(me); bm.faces.ensure_lookup_table()
        idx = []
        for s in ob.material_slots:
            if s.material not in mats: mats.append(s.material)
            idx.append(mats.index(s.material))
        for f in bm.faces[start:]:
            f.material_index = idx[min(f.material_index, len(idx) - 1)] if idx else 0
            f.smooth = True
        bpy.data.meshes.remove(me)
    for ob in obs:
        if ob in _S["parts"]: _S["parts"].remove(ob)
        bpy.data.objects.remove(ob)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m_ in mats: me.materials.append(m_)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob

def fuse(obs, voxel=0.015, smooth=6, m=None, name="fused"):
    """부품들을 한 덩어리 점토처럼 녹여 붙인다(복셀 리메시 + 스무스). 이음매가 부드럽게 이어진다.
    voxel 은 모델 단위 기준 격자 크기(작을수록 곱고 무겁다), smooth 는 반복 횟수. 재질은 하나가 된다"""
    first = obs[0].material_slots[0].material
    ob = _merge(list(obs), name)
    ob.data.materials.clear(); ob.data.materials.append(mat(m) if m else first)
    for p in ob.data.polygons: p.material_index = 0
    rm = ob.modifiers.new("remesh", "REMESH"); rm.mode = "VOXEL"; rm.voxel_size = voxel; rm.use_smooth_shade = True
    if smooth:
        sm = ob.modifiers.new("smooth", "SMOOTH"); sm.factor = 0.5; sm.iterations = smooth
    _S["parts"].append(ob)
    return ob

def hit(target, origin, direction):
    """target 표면에 광선을 쏴서 (맞은 점, 법선) 을 돌려준다. 안 맞으면 None"""
    me = _baked(target); bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    tree = BVHTree.FromBMesh(bm)
    p, n, _i, _d = tree.ray_cast(Vector(origin), Vector(direction).normalized())
    bm.free()
    if p is None: return None
    if n.dot(Vector(direction)) > 0: n = -n
    return p, n

def stick(ob, target, x, z, sink=0.0):
    """원점에서 -Y 를 보게 만든 부품을 target 의 정면 표면 (x, z) 자리에 법선 방향으로 붙인다.
    sink 만큼 표면 안으로 밀어 넣는다(음수면 띄운다)"""
    h = hit(target, (x, -50, z), (0, 1, 0))
    if h is None: raise RuntimeError("stick: (%.2f, %.2f) 에 표면이 없음" % (x, z))
    p, n = h
    ob.rotation_mode = "QUATERNION"; ob.rotation_quaternion = Vector((0, -1, 0)).rotation_difference(n)
    ob.location = p - n * sink
    return ob

# ---------------------------------------------------------------- 마무리·무대·렌더
def finish(name, turn=0.0):
    """부품을 전부 하나로 합치고, Z 로 turn 도 돌린 뒤, 가장 긴 변 1.0 · 바닥 가운데가 원점이 되게 맞춘다"""
    ob = _merge(list(_S["parts"]), name); me = ob.data
    me.transform(Matrix.Rotation(math.radians(turn), 4, "Z"))
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    lo, hi = co.min(0), co.max(0); s = 1.0 / float((hi - lo).max())
    me.transform(Matrix.Scale(s, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    me.update()
    return ob

CAM_YAW, CAM_ELEV, FILL = 20.0, 11.0, 0.75      # 모든 아이콘 공통: 오른쪽으로 20도, 위로 11도, 정사각의 75%

def stage(ob, samples=96, res=1024, elev=None):
    """공통 조명·카메라·그림자 바닥. ob 는 finish() 가 돌려준 것(가장 긴 변 1.0, 바닥 z 0)"""
    sc = bpy.context.scene
    world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 0.5
    tgt = bpy.data.objects.new("tgt", None); sc.collection.objects.link(tgt); tgt.location = (0, 0, 0.45)
    def light(loc, energy, size):
        d = bpy.data.lights.new("L", "AREA"); d.energy = energy; d.size = size
        o = bpy.data.objects.new("L", d); sc.collection.objects.link(o); o.location = loc
        c = o.constraints.new("TRACK_TO"); c.target = tgt
    light((-1.6, -2.6, 4.4), 480, 6.0)       # 키: 왼쪽 위 앞
    light((3.0, -2.0, 1.2), 70, 5.0)         # 필: 오른쪽
    light((0.5, 3.0, 2.5), 60, 4.0)          # 뒤 테두리
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    floor = bpy.context.object; floor.name = "shadow_floor"; floor.is_shadow_catcher = True
    # 카메라: 직교, 방향 고정, 화면에 비친 외곽 상자 기준으로 가운데·크기 맞춤
    yaw, el = math.radians(CAM_YAW), math.radians(CAM_ELEV if elev is None else elev)
    d = Vector((math.sin(yaw) * math.cos(el), -math.cos(yaw) * math.cos(el), math.sin(el)))
    right = (-d).cross(Vector((0, 0, 1))).normalized(); upv = right.cross(-d).normalized()
    me = ob.data; co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    u = co @ np.array(right); w = co @ np.array(upv)
    cu, cw = (u.min() + u.max()) / 2, (w.min() + w.max()) / 2
    cd = bpy.data.cameras.new("cam"); cd.type = "ORTHO"; cd.ortho_scale = max(u.max() - u.min(), w.max() - w.min()) / FILL
    cd.clip_start = 0.1; cd.clip_end = 100
    cam = bpy.data.objects.new("cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    M = Matrix((right, upv, d)).transposed().to_4x4(); M.translation = right * cu + upv * cw + d * 20
    cam.matrix_world = M
    sc.render.engine = "CYCLES"
    try:
        pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "METAL"; pr.get_devices()
        for dv in pr.devices: dv.use = True
        sc.cycles.device = "GPU"
    except Exception as e:
        print("GPU 없음, CPU 로 렌더:", e)
    sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.use_adaptive_sampling = True
    sc.cycles.max_bounces = 6
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
    try: sc.view_settings.view_transform = "Standard"
    except TypeError: pass
    sc.view_settings.look = "None"; sc.view_settings.exposure = 0.0
    return cam

def _clean_shadow(png, cut=0.05, gain=1.15, cap=0.5):
    """그림자 바닥은 화면 전체에 옅은 안개를 남긴다. 물체만 한 번 더 찍어 그림자를 따로 떼어 내고,
    옅은 부분은 0 으로 자르고 화면 가장자리에서 사라지게 한 뒤 다시 합친다"""
    sc = bpy.context.scene; a = load_img(png)
    floor = bpy.data.objects["shadow_floor"]; floor.hide_render = True
    keep = (sc.cycles.samples, sc.cycles.use_denoising, sc.render.filepath)
    sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.render.filepath = png + ".mask.png"
    bpy.ops.render.render(write_still=True)
    ao = load_img(sc.render.filepath)[..., 3:]; os.remove(sc.render.filepath)
    sc.cycles.samples, sc.cycles.use_denoising, sc.render.filepath = keep; floor.hide_render = False
    A = a[..., 3:]; ao = np.minimum(ao, A)
    sh = np.clip((A - ao) / np.maximum(1 - ao, 1e-4), 0, 1)                 # 그림자만의 알파
    sh = np.clip((sh - cut) * gain, 0, cap)
    h, w = A.shape[:2]; yy, xx = np.mgrid[0:h, 0:w]
    edge = np.minimum(np.minimum(xx, w - 1 - xx) / w, np.minimum(yy, h - 1 - yy) / h)[..., None]
    t = np.clip(edge / 0.14, 0, 1); sh = sh * t * t * (3 - 2 * t)
    A2 = ao + (1 - ao) * sh
    a[..., :3] = np.clip(a[..., :3] * A / np.maximum(A2, 1e-4), 0, 1); a[..., 3:] = A2      # 그림자는 검정이라 색은 물체 것만 남는다
    return a

# ---------------------------------------------------------------- 그림 (PIL 없이 numpy 로)
def load_img(path):
    """PNG -> (H, W, 4) float 배열, 위가 0 행"""
    img = bpy.data.images.load(path); w, h = img.size
    a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1].copy()

def save_img(arr, path):
    h, w = arr.shape[:2]
    img = bpy.data.images.new("out", w, h, alpha=True)
    img.pixels.foreach_set(np.ascontiguousarray(arr[::-1], dtype=np.float32).ravel())
    img.filepath_raw = path; img.file_format = "PNG"; img.save(); bpy.data.images.remove(img)

def resize(arr, w, h):
    """알파를 곱한 채로 줄여서 가장자리에 색이 번지지 않는다"""
    H, W = arr.shape[:2]
    pm = arr.copy(); pm[..., :3] *= pm[..., 3:]
    if W % w == 0 and H % h == 0:
        fx, fy = W // w, H // h
        pm = pm.reshape(h, fy, w, fx, 4).mean(axis=(1, 3))
    else:
        while W >= w * 2 and H >= h * 2 and W % 2 == 0 and H % 2 == 0:      # 크게 줄일 때 먼저 반씩
            pm = pm.reshape(H // 2, 2, W // 2, 2, 4).mean(axis=(1, 3)); H, W = H // 2, W // 2
        img = bpy.data.images.new("rs", W, H, alpha=True, float_buffer=True)
        img.pixels.foreach_set(np.ascontiguousarray(pm[::-1]).ravel()); img.scale(w, h)
        pm = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(pm); pm = pm.reshape(h, w, 4)[::-1].copy()
        bpy.data.images.remove(img)
    a = np.maximum(pm[..., 3:], 1e-6)
    pm[..., :3] = np.clip(pm[..., :3] / a, 0, 1)
    return pm

def over(bg, fg, x=0, y=0):
    """fg(알파 있음)를 bg 의 (x, y) 에 얹는다"""
    h, w = fg.shape[:2]
    a = fg[..., 3:]
    bg[y:y + h, x:x + w, :3] = fg[..., :3] * a + bg[y:y + h, x:x + w, :3] * (1 - a)
    bg[y:y + h, x:x + w, 3:] = a + bg[y:y + h, x:x + w, 3:] * (1 - a)
    return bg

# ---------------------------------------------------------------- glb
GLB_TRIS = 14000      # 이 삼각형 수 아래로 줄여서 400 KB 안쪽에 들게 한다

def export_glb(ob, path, tris=GLB_TRIS):
    """질감 노드를 떼고 단색 재질로 바꿔서 한 개체로 내보낸다. 원점은 바닥 가운데"""
    me = ob.data
    for i, m in enumerate(list(me.materials)):
        p = bpy.data.materials.new(m.name.split("_", 1)[-1]); p.use_nodes = True
        b = next(n for n in p.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (*m["rgb"], 1); b.inputs["Roughness"].default_value = 1.0
        _set(b, Specular_IOR_Level=0.2)
        me.materials[i] = p
    me.calc_loop_triangles(); cur = len(me.loop_triangles)
    if cur > tris:
        md = ob.modifiers.new("dec", "DECIMATE"); md.ratio = tris / cur
        new = _baked(ob); ob.modifiers.clear()
        old = ob.data; ob.data = new; bpy.data.meshes.remove(old)
        for p in ob.data.polygons: p.use_smooth = True
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True,
                              export_texcoords=False, export_animations=False)
    return os.path.getsize(path)

# ---------------------------------------------------------------- 실행
def _args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    o = dict(samples=96, res=1024, glb=True, blend=False, out=None, preset=None)
    i = 0
    while i < len(a):
        k = a[i]
        if k == "--samples": o["samples"] = int(a[i + 1]); i += 1
        elif k == "--res": o["res"] = int(a[i + 1]); i += 1
        elif k == "--out": o["out"] = a[i + 1]; i += 1
        elif k == "--preset": o["preset"] = a[i + 1]; i += 1
        elif k == "--no-glb": o["glb"] = False
        elif k == "--blend": o["blend"] = True
        i += 1
    return o

def run(file, build, preset="felt", turn=0.0, elev=None):
    """아이콘 스크립트 맨 끝에서 부른다: run(__file__, build, preset='felt', turn=0). elev = 카메라 올려다보는 각도(기본 11도)
    세트 이름 = 스크립트가 든 폴더 이름, id = 파일 이름. 결과는 out/<세트>/<id>.*"""
    t0 = time.time(); o = _args()
    file = os.path.abspath(file)
    set_, id_ = os.path.basename(os.path.dirname(file)), os.path.splitext(os.path.basename(file))[0]
    out = o["out"] or os.path.join(ROOT, "out", set_); os.makedirs(out, exist_ok=True)
    reset(o["preset"] or preset); _S.update(set=set_, id=id_)
    build()
    ob = finish(id_, turn)
    stage(ob, o["samples"], o["res"], elev)
    sc = bpy.context.scene; png = os.path.join(out, id_ + ".png")
    sc.render.filepath = png
    t1 = time.time(); bpy.ops.render.render(write_still=True)
    a = _clean_shadow(png); save_img(a, png); t2 = time.time()
    if o["res"] == 1024:
        for s in (512, 256): save_img(resize(a, s, s), os.path.join(out, "%s@%d.png" % (id_, s)))
    if o["blend"]: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, id_ + ".blend"), compress=True)
    kb = export_glb(ob, os.path.join(out, id_ + ".glb")) / 1024 if o["glb"] else 0
    print("ICON %s/%s  build %.1fs  render %.1fs  total %.1fs  glb %.0f KB" % (set_, id_, t1 - t0, t2 - t1, time.time() - t0, kb))
