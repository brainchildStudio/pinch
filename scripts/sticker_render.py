# 캐릭터 팩 스티커 프레임을 Blender 헤드리스로 그린다. 모델 하나, 감정 여러 개, 감정마다 4프레임.
# 실행: blender -b -P sticker_render.py -- <spec.json> <outdir>
# spec: {"model": glb 경로, "size": 640, "samples": 64, "roles": {"armL","armR","head","spine": 뼈 이름},
#        "faces": {표정: [켜 둘 메시 이름]}, "clip": 기준 자세 동작 이름(선택), "crop": {"side","cx","cy"}(선택),
#        "stickers": [{"id", "frames": [{"name","face","bones":{뼈:[x,y,z도]},"loc","rot","scale","exclaim","props"}]}]}
# 결과: <outdir>/<프레임 이름>.png (잘라 낸 정사각). 줄 신호: PINCHSTAGE <id>, PINCHCROP <json>, PINCHSTICKERS <개수>
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Euler, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hq_post  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
spec = json.load(open(args[0]))
outdir = args[1]
SIZE = int(spec.get("size", 640))
SAMPLES = int(spec.get("samples", 64))
FILL = 0.8  # 캐릭터가 잘라 낸 정사각 한 변에서 차지하는 비율
os.makedirs(outdir, exist_ok=True)
FOV = 32
DIST = 5.6

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=spec["model"])
imported = []
for o in list(bpy.data.objects):
    if o.name.startswith("Icosphere") and o.type == "MESH" and not o.data.materials:  # glTF 가져오기가 만드는 뼈 모양 도형
        bpy.data.objects.remove(o)
    else:
        imported.append(o)
arm = next((o for o in imported if o.type == "ARMATURE"), None)
meshes = [o for o in imported if o.type == "MESH"]
bpy.context.view_layer.update()

# 키: 긴 변이 2.0 이 되게 맞추고, 발바닥 가운데를 원점에 둔다
lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        lo = Vector((min(lo[i], w[i]) for i in range(3)))
        hi = Vector((max(hi[i], w[i]) for i in range(3)))
K = 2.0 / max(max(hi[i] - lo[i] for i in range(3)), 1e-6)
HEIGHT = (hi.z - lo.z) * K
CZ = float(spec.get("cz", HEIGHT / 2))

root = bpy.data.objects.new("Root", None)
fit = bpy.data.objects.new("Fit", None)
sc.collection.objects.link(root)
sc.collection.objects.link(fit)
fit.parent = root
fit.location = (-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)
for o in imported:
    if o.parent is None:
        o.parent = fit

ROLES = spec.get("roles", {})
FACES = spec.get("faces", {})
face_names = {n for names in FACES.values() for n in names}
face_objs = {o.name: o for o in meshes if o.name in face_names}

cam = bpy.data.cameras.new("c")
cam.sensor_fit = "VERTICAL"
cam.angle_y = math.radians(FOV)
cam.clip_start, cam.clip_end = 0.1, 100
co = bpy.data.objects.new("cam", cam)
sc.collection.objects.link(co)
co.location = (0, -DIST, CZ)
co.rotation_euler = (math.radians(90), 0, 0)
sc.camera = co

w = bpy.data.worlds.new("w")
w.use_nodes = True
sc.world = w
nt = w.node_tree
for n in list(nt.nodes):
    nt.nodes.remove(n)
tc = nt.nodes.new("ShaderNodeTexCoord")
sep = nt.nodes.new("ShaderNodeSeparateXYZ")
ramp = nt.nodes.new("ShaderNodeValToRGB")
bg = nt.nodes.new("ShaderNodeBackground")
out = nt.nodes.new("ShaderNodeOutputWorld")
nt.links.new(tc.outputs["Generated"], sep.inputs[0])
nt.links.new(sep.outputs["Z"], ramp.inputs[0])
ramp.color_ramp.elements[0].position = 0.25
ramp.color_ramp.elements[0].color = (0.8, 0.79, 0.81, 1)
ramp.color_ramp.elements[1].position = 0.85
ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1)
bg.inputs["Strength"].default_value = 0.45
nt.links.new(ramp.outputs[0], bg.inputs[0])
nt.links.new(bg.outputs[0], out.inputs[0])


def area(loc, size, energy, nm):
    l = bpy.data.lights.new(nm, "AREA")
    l.shape = "RECTANGLE"
    l.size, l.size_y, l.energy = size[0], size[1], energy
    o = bpy.data.objects.new(nm, l)
    sc.collection.objects.link(o)
    o.location = (loc[0], loc[1], loc[2] + CZ)
    o.rotation_euler = (Vector((0, 0, CZ)) - Vector(o.location)).to_track_quat("-Z", "Y").to_euler()


# 고퀄 렌더(hq_render.py)의 soft 조명과 같은 자리: 키 1000, 필 200, 림 450
area((-3, -5, 4), (5, 3), 1000, "key")
area((4, -3, 1.5), (3, 4), 200, "fill")
area((2, 5, 3), (3, 3), 450, "rim")

bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
bpy.context.object.is_shadow_catcher = True

# ---- 느낌표(exclaim)와 소품. 간단한 도형만 쓴다 ----
yel = bpy.data.materials.new("Yellow")
yel.use_nodes = True
pb = next(n for n in yel.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
pb.inputs["Base Color"].default_value = (1.0, 0.72, 0.05, 1)
pb.inputs["Roughness"].default_value = 0.45
excl = None
if any("exclaim" in f for s in spec["stickers"] for f in s["frames"]):
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.11, radius2=0.17, depth=0.55, location=(0, 0, 0.275))
    body = bpy.context.object
    bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.105, location=(0, 0, -0.14))
    dot = bpy.context.object
    bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.17, location=(0, 0, 0.55))
    cap = bpy.context.object
    cap.scale = (1, 1, 0.5)
    bpy.ops.object.shade_smooth()
    for o in (body, dot, cap):
        o.data.materials.append(yel)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (body, dot, cap):
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    excl = bpy.context.object
    excl.name = "Exclaim"
    excl.hide_render = True

COL = {
    "cream": (0.80, 0.60, 0.34, 1), "cream2": (0.66, 0.46, 0.24, 1), "pink": (0.92, 0.42, 0.52, 1), "pink2": (0.78, 0.28, 0.40, 1),
    "brown": (0.30, 0.14, 0.07, 1), "yellow": (1.0, 0.76, 0.08, 1), "blue": (0.62, 0.80, 0.93, 1), "white": (0.88, 0.80, 0.66, 1),
}
_matc = {}


def pmat(name, rough=0.7):
    if name in _matc:
        return _matc[name]
    m = bpy.data.materials.new("P_" + name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = COL[name]
    b.inputs["Roughness"].default_value = rough
    _matc[name] = m
    return m


def _fin(o, col, bevel=0.0):
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.data.materials.clear()
    o.data.materials.append(pmat(col))
    if bevel:
        md = o.modifiers.new("b", "BEVEL")
        md.width = bevel
        md.segments = 3
        bpy.ops.object.modifier_apply(modifier="b")
    bpy.ops.object.shade_smooth()
    return o


def box(size, col, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=[math.radians(a) for a in rot])
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    return _fin(o, col, bevel)


def cyl(r, h, col, loc=(0, 0, 0), rot=(0, 0, 0), r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=40, location=loc, rotation=[math.radians(a) for a in rot])
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=h, vertices=40, location=loc, rotation=[math.radians(a) for a in rot])
    return _fin(bpy.context.object, col)


def ball(r, col, loc=(0, 0, 0), sc_=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=32, ring_count=16, location=loc)
    o = bpy.context.object
    o.scale = sc_
    bpy.ops.object.transform_apply(scale=True)
    return _fin(o, col)


def torus(R, r, col, loc=(0, 0, 0), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=48, minor_segments=16, location=loc, rotation=[math.radians(a) for a in rot])
    return _fin(bpy.context.object, col)


def join(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    return bpy.context.object


def build_prop(kind):
    if kind == "block":
        return box((0.46, 0.34, 0.3), "cream", bevel=0.035)
    if kind == "ball":
        return ball(0.2, "pink")
    if kind == "gift":
        return join([box((0.4, 0.34, 0.34), "cream", bevel=0.03), box((0.06, 0.36, 0.35), "pink", bevel=0.01), box((0.41, 0.06, 0.35), "pink", bevel=0.01),
                     ball(0.06, "pink", (-0.07, 0, 0.21), (1.3, 0.8, 0.8)), ball(0.06, "pink", (0.07, 0, 0.21), (1.3, 0.8, 0.8)), ball(0.04, "pink2", (0, 0, 0.2))])
    if kind == "notebook":
        return join([box((0.27, 0.3, 0.035), "cream", (-0.135, 0, 0), (0, 0, 0), 0.01), box((0.27, 0.3, 0.035), "cream", (0.135, 0, 0), (0, 0, 0), 0.01),
                     box((0.02, 0.3, 0.04), "brown", (0, 0, 0), bevel=0.005)])
    if kind == "pencil":
        return join([cyl(0.022, 0.34, "yellow"), cyl(0.022, 0.07, "brown", (0, 0, 0.205), r2=0.003), cyl(0.024, 0.03, "pink", (0, 0, -0.18))])
    if kind == "glass":
        return join([torus(0.2, 0.026, "brown", (0, 0, 0), (90, 0, 0)), cyl(0.17, 0.008, "blue", (0, 0, 0), (90, 0, 0)), cyl(0.03, 0.3, "brown", (0, 0, -0.35), (0, 0, 0))])
    if kind == "envelope":
        return join([box((0.5, 0.035, 0.34), "cream", bevel=0.01), box((0.5, 0.036, 0.03), "cream2", (0, 0, 0.16), bevel=0.005), cyl(0.045, 0.03, "pink", (0, -0.03, 0.01), (90, 0, 0)),
                     box((0.35, 0.037, 0.035), "cream2", (-0.12, 0, 0.1), (0, 25, 0), 0.005), box((0.35, 0.037, 0.035), "cream2", (0.12, 0, 0.1), (0, -25, 0), 0.005)])
    raise ValueError(kind)


def hand_pos(role):
    name = ROLES.get(role)
    pbn = arm.pose.bones.get(name) if arm and name else None
    return arm.matrix_world @ pbn.tail if pbn else None


def place_props(f):
    made = []
    for p in f.get("props", []):
        o = build_prop(p["kind"])
        hands = [h for h in (hand_pos("armL"), hand_pos("armR")) if h is not None]
        base = sum(hands, Vector((0, 0, 0))) / len(hands) if hands else Vector((0, -0.2, CZ * 0.8))
        o.location = base + Vector(p.get("off", (0, 0, 0)))
        s = p.get("scale", 1.0)
        o.scale = (s, s, s)
        made.append(o)
    return made


sc.render.engine = "CYCLES"
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = SIZE
sc.render.resolution_percentage = 100
cy = sc.cycles
cy.samples = SAMPLES
cy.use_denoising = True
cy.denoiser = "OPENIMAGEDENOISE"
cy.max_bounces = 6
cy.glossy_bounces = 4
cy.transmission_bounces = 6
cy.sample_clamp_indirect = 10
try:
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "METAL"
    pr.get_devices()
    for d in pr.devices:
        d.use = d.type != "CPU"
    if any(d.use for d in pr.devices):
        cy.device = "GPU"
except Exception as e:
    print("GPU 없음", e)
sc.view_settings.view_transform = "Standard"
sc.render.image_settings.file_format = "OPEN_EXR"
sc.render.image_settings.color_depth = "32"
sc.render.image_settings.color_mode = "RGBA"

# 발밑 그림자 타원(hq_render 의 hqEllipse 와 같은 식)
s_ = 1 / (DIST * math.tan(math.radians(FOV) / 2))
k_ = s_ / (1 / (5.5 * math.tan(math.radians(32) / 2)))
ELLIPSE = {"cx": 0.5, "cy": 0.5 + CZ * s_ / 2, "rx": 0.42 * k_, "ry": 0.10 * k_}
TONE = {"mapping": "ACESFilmic", "exposure": 0.36}

if arm:
    for b in arm.pose.bones:
        b.rotation_mode = "QUATERNION"
CLIP = bpy.data.actions.get(spec["clip"]) if spec.get("clip") else None


def base_pose():
    if not arm:
        return
    if CLIP is not None:
        ad = arm.animation_data_create()
        for t in list(ad.nla_tracks):
            ad.nla_tracks.remove(t)
        ad.action = CLIP
        if hasattr(CLIP, "slots") and len(CLIP.slots):
            ad.action_slot = CLIP.slots[0]
        sc.frame_set(0)
        bpy.context.view_layer.update()
        ad.action = None  # 지금 자세를 굳히고 보정을 얹는다
    else:
        for b in arm.pose.bones:
            b.rotation_quaternion = (1, 0, 0, 0)
            b.location = (0, 0, 0)


def load(p):
    im = bpy.data.images.load(p)
    im.colorspace_settings.name = "Non-Color"
    w_, h_ = im.size
    px = np.empty(w_ * h_ * 4, np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(h_, w_, 4)[::-1]  # 위가 첫 줄


raw = {}  # 스티커 id -> 프레임 PNG 경로 목록
for st in spec["stickers"]:
    paths = []
    for f in st["frames"]:
        base_pose()
        for name, d in f.get("bones", {}).items():
            pbn = arm.pose.bones.get(name) if arm else None
            if pbn is None:
                print("뼈 없음", name)
                continue
            pbn.rotation_quaternion = pbn.rotation_quaternion @ Euler([math.radians(a) for a in d]).to_quaternion()
        root.location = f.get("loc", (0, 0, 0))
        root.rotation_euler = [math.radians(a) for a in f.get("rot", (0, 0, 0))]
        sx, sy, sz = f.get("scale", (1, 1, 1))
        root.scale = (K * sx, K * sy, K * sz)
        names = FACES.get(f.get("face", ""))
        if names is not None:
            for n_, o in face_objs.items():
                o.hide_render = n_ not in names
        if excl:
            ex = f.get("exclaim")
            excl.hide_render = ex is None
            if ex:
                excl.location = ex.get("loc", (0, 0, 2.0))
                excl.scale = [ex.get("scale", 1.0)] * 3
        bpy.context.view_layer.update()
        made = place_props(f)
        bpy.context.view_layer.update()
        exr = os.path.join(outdir, f["name"] + ".exr")
        png = os.path.join(outdir, f["name"] + ".png")
        sc.render.filepath = exr
        bpy.ops.render.render(write_still=True)
        hq_post.save_png(png, hq_post.finish(hq_post.load_exr(exr), TONE, None, 1.0, ELLIPSE))
        os.remove(exr)
        for o_ in made:
            bpy.data.objects.remove(o_)
        paths.append(png)
    raw[st["id"]] = paths
    print("PINCHSTAGE", st["id"], flush=True)

# ---- 자르기: 이번 묶음 모든 프레임의 알파 합집합 상자(없으면 받은 값)로 같은 정사각을 잘라, 감정끼리 캐릭터 크기를 맞춘다 ----
imgs = {sid: [load(p) for p in ps] for sid, ps in raw.items()}
H, W = next(iter(imgs.values()))[0].shape[:2]
crop = spec.get("crop")
if crop:
    side, cx, cy_ = int(crop["side"]), float(crop["cx"]), float(crop["cy"])
else:
    ys, xs = [], []
    for ims in imgs.values():
        for im in ims:
            r, c = np.where(im[..., 3] > 0.5)  # 옅은 그림자는 상자에 넣지 않는다
            if len(r):
                ys += [r.min(), r.max()]
                xs += [c.min(), c.max()]
    if not ys:
        raise SystemExit("캐릭터가 화면에 없어요")
    y0, y1, x0, x1 = min(ys), max(ys) + 1, min(xs), max(xs) + 1
    side = int(round(max(x1 - x0, y1 - y0) / FILL))
    cx, cy_ = (x0 + x1) / 2, (y0 + y1) / 2 + side * 0.02  # 발밑 그림자 여유
sx0, sy0 = int(round(cx - side / 2)), int(round(cy_ - side / 2))
for sid, ims in imgs.items():
    for p, im in zip(raw[sid], ims):
        canvas = np.zeros((side, side, 4), np.float32)
        ya, yb = max(sy0, 0), min(sy0 + side, H)
        xa, xb = max(sx0, 0), min(sx0 + side, W)
        canvas[ya - sy0:yb - sy0, xa - sx0:xb - sx0] = im[ya:yb, xa:xb]
        o = bpy.data.images.new("o", side, side, alpha=True, float_buffer=False)
        o.colorspace_settings.name = "Non-Color"
        o.pixels.foreach_set(canvas[::-1].ravel())
        o.filepath_raw = p
        o.file_format = "PNG"
        o.save()
        bpy.data.images.remove(o)
print("PINCHCROP", json.dumps({"side": side, "cx": cx, "cy": cy_}), flush=True)
print("PINCHSTICKERS", len(raw), flush=True)
