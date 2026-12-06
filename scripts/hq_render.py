# 핀치 고퀄 렌더. 실행: blender -b -P scripts/hq_render.py -- <params.json> <scene.glb> <out.png>
# 웹이 내보낸 glb(회전·팬·색·표정·자세가 이미 반영된 모델)를 웹과 같은 카메라·조명으로 Cycles 에서 그린다.
# params.json 은 src/lib/render-config.ts 의 blenderParams 가 만든다. 이 스크립트는 계산 없이 쓴다.
import json
import math
import os
import sys
import tempfile
import time

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hq_post  # noqa: E402


def stage(name):
    print("PINCHSTAGE " + name, flush=True)


params_path, glb, out_png = sys.argv[sys.argv.index("--") + 1:][:3]
P = json.load(open(params_path))
t0 = time.time()
stage("prepare")
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=glb)

# 카메라: 웹과 같게 (0, 0, 거리) 에서 -z 를 봄. three(x,y,z) -> Blender(x,-z,y)
cam = bpy.data.cameras.new("c")
cam.sensor_fit = "VERTICAL"
cam.angle_y = math.radians(P["fov"])
cam.clip_start = 0.1
cam.clip_end = 100
co = bpy.data.objects.new("cam", cam)
sc.collection.objects.link(co)
co.location = (0, -P["distance"], 0)
co.rotation_euler = (math.radians(90), 0, 0)
sc.camera = co

# 월드: 위가 밝고 아래가 어두운 그라데이션(환경광만)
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
bg.inputs["Strength"].default_value = P["lights"]["world"]
nt.links.new(ramp.outputs[0], bg.inputs[0])
nt.links.new(bg.outputs[0], out.inputs[0])


def area(loc, size, energy, nm):
    l = bpy.data.lights.new(nm, "AREA")
    l.shape = "RECTANGLE"
    l.size, l.size_y, l.energy = size[0], size[1], energy
    o = bpy.data.objects.new(nm, l)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


# 웹 방향광 세 개(key(-3,4,5) fill(4,1.5,3) rim(2,3,-5))의 위치를 Blender 로 옮긴 면광
area((-3, -5, 4), (5, 3), P["lights"]["key"], "key")
area((4, -3, 1.5), (3, 4), P["lights"]["fill"], "fill")
area((2, 5, 3), (3, 3), P["lights"]["rim"], "rim")

# 접지 그림자: 웹 그림자 판과 같은 높이(팬을 따라 움직임)의 shadow catcher
bpy.ops.mesh.primitive_plane_add(size=8, location=(P["pan"]["x"], 0, P["floorY"] + P["pan"]["y"]))
bpy.context.object.is_shadow_catcher = True

sc.render.engine = "CYCLES"
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = P["size"]
sc.render.resolution_percentage = 100
cy = sc.cycles
cy.samples = P["samples"]
cy.use_denoising = True
cy.denoiser = "OPENIMAGEDENOISE"
cy.max_bounces = 6
cy.glossy_bounces = 4
cy.transmission_bounces = 6
cy.sample_clamp_indirect = 10
device = "CPU"
try:
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "METAL"
    pr.get_devices()
    for d in pr.devices:
        d.use = d.type != "CPU"
    if any(d.use for d in pr.devices):
        cy.device = "GPU"
        device = "GPU(Metal)"
except Exception as e:  # Metal 이 없으면 CPU 로
    print("GPU 없음", e)

# 톤은 Blender 가 아니라 후처리라서 선형으로 그린다
sc.view_settings.view_transform = "Standard"
sc.render.image_settings.file_format = "OPEN_EXR"
sc.render.image_settings.color_depth = "32"
sc.render.image_settings.color_mode = "RGBA"
exr = os.path.join(tempfile.mkdtemp(prefix="pinch-hq-"), "lin.exr")
sc.render.filepath = exr
stage("render")
t1 = time.time()
bpy.ops.render.render(write_still=True)
render_s = time.time() - t1

stage("post")
lin = hq_post.load_exr(exr)
hq_post.save_png(out_png, hq_post.finish(lin, P["tone"], P["background"], P["shadowGain"], P["ellipse"]))
os.remove(exr)
os.rmdir(os.path.dirname(exr))
print("PINCHHQ " + json.dumps({"device": device, "samples": P["samples"], "renderSec": round(render_s, 1), "totalSec": round(time.time() - t0, 1)}), flush=True)
