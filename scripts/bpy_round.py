# 에이전트가 쓴 Blender 파이썬 한 회차: 스크립트(도형 도구로 쓴 build() 또는 맨 bpy)로 모델을 만들고, 같은 조명과 카메라로 정면, 3/4, 옆을 찍고, glb 를 내보낸다.
# blender -b --python bpy_round.py -- --harness <하네스> --script <모델.py> --out <폴더> --name <접두> [--views 이름:각도,...]
# 브리지가 sandbox-exec 안에서만 부른다(작업 폴더 밖 쓰기, 네트워크 막힘). 하네스는 읽기만 하고 clay_build.py 는 exec 로 불러 쓴다.
import bpy, bmesh, json, math, os, sys
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
opt = {a[i][2:]: a[i + 1] for i in range(0, len(a), 2)}
harness, out, name = opt["harness"], opt["out"], opt["name"]
os.environ["CLAY_ROOT"] = harness
g = {"__name__": "clay_build"}
exec(compile(open(os.path.join(harness, "tools/clay/blender/clay_build.py")).read(), "clay_build.py", "exec"), g)
tokens = json.load(open(os.path.join(harness, "tools/clay/clay-tokens.json")))["presets"]["personal"]["clay"]
g["clear_scene"]()


def flat_camera(height):
    """시트와 견줄 때 쓰는 카메라: 원근 없는 정면, 눈높이에서 5도 위. 하네스 카메라(비스듬히 내려다봄)를 바꿔 놓는다"""
    cam = bpy.context.scene.camera
    for c in list(cam.constraints):
        cam.constraints.remove(c)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(g["TARGET"], height) * 1.45
    el = math.radians(5)
    cam.location = (0, -10 * math.cos(el), height / 2 + 10 * math.sin(el))
    cam.rotation_euler = (math.pi / 2 - el, 0, 0)


def srgb_lin(h):
    return g["hex_lin"](h)


def mat(name, hex, rough=0.55, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*srgb_lin(hex), 1)
    b.inputs["Roughness"].default_value = rough
    for k in ("Coat Weight", "Clearcoat"):
        if k in b.inputs:
            b.inputs[k].default_value = coat
    return m


def smooth(ob):
    if ob.type == "MESH":
        for p in ob.data.polygons:
            p.use_smooth = True
    return ob


# 도형 도구(scripts/shape_tools.py). 모양 만드는 함수만 넘긴다. 그쪽 run()·stage()(카메라, 조명, 렌더, 내보내기)는 넘기지 않는다
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shape_tools

shape_tools._S.update(preset="plain", parts=[], mats={})  # 색 이름이나 hex 를 주면 mat() 과 같은 민무늬 재질(거칠기 0.55)
TOOLS = ("ball", "sbox", "rbox", "cyl", "torus", "tube", "handle", "lathe", "slab", "puff", "ribbon_band", "box_band", "drape", "ribbon_loop", "bow", "lidded_box", "spline", "round_poly", "move", "fuse", "stick", "hit", "subsurf", "plain", "PALETTE")

src = open(opt["script"]).read()
ns = {"bpy": bpy, "bmesh": bmesh, "math": math, "Vector": Vector, "mat": mat, "smooth": smooth, "__name__": "agent_model", **{k: getattr(shape_tools, k) for k in TOOLS}}
exec(compile(src, "model.py", "exec"), ns)
if callable(ns.get("build")):
    ns["build"]()

for ob in list(bpy.data.objects):
    if ob.type in ("LIGHT", "CAMERA"):
        bpy.data.objects.remove(ob, do_unlink=True)
parts = [ob for ob in bpy.data.objects if ob.type in ("MESH", "CURVE", "SURFACE", "FONT") and ob.parent is None]
if not parts:
    print("BPYFAIL no objects")
    sys.exit(2)
for ob in parts:
    if ob.type != "MESH":
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.convert(target="MESH")
bpy.context.view_layer.update()
parts = [ob for ob in bpy.data.objects if ob.type == "MESH" and ob.parent is None]
root = bpy.data.objects.new("icon", None)
bpy.context.scene.collection.objects.link(root)
for ob in parts:
    ob.parent = root
bpy.context.view_layer.update()
pts = [ob.matrix_world @ Vector(c) for ob in parts for c in ob.bound_box]
mn = Vector([min(v[i] for v in pts) for i in range(3)])
mx = Vector([max(v[i] for v in pts) for i in range(3)])
span = max(mx.x - mn.x, mx.z - mn.z)
if span < 1e-4:
    print("BPYFAIL empty")
    sys.exit(2)
s = g["TARGET"] / span
pivot = bpy.data.objects.new("pivot", None)
bpy.context.scene.collection.objects.link(pivot)
root.parent = pivot
root.scale = (s, s, s)
root.location = (-(mn.x + mx.x) / 2 * s, -(mn.y + mx.y) / 2 * s, -mn.z * s)
bpy.context.view_layer.update()
height = (mx.z - mn.z) * s

# glb 는 조명과 카메라를 만들기 전에 내보낸다
bpy.ops.object.select_all(action="DESELECT")
for ob in [pivot, root, *parts]:
    ob.select_set(True)
glb = os.path.join(out, f"{name}.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_cameras=False, export_lights=False)
print("BPYGLB", glb, os.path.getsize(glb))

g["build_stage"](tokens, height)
flat_camera(height)
# --views front:0,three:-35,side:-90 (이름:도는 각도). 캐릭터는 다섯 방향을 넘긴다
views = [(p.split(":")[0], float(p.split(":")[1])) for p in opt.get("views", "front:0,three:-35,side:-90").split(",")]
for v, yaw in views:
    pivot.rotation_euler = (0, 0, math.radians(yaw))
    g["render_still"](os.path.join(out, f"{name}-{v}.png"), 512)
print("BPYDONE")
