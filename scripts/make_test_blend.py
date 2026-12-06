# Blender 헤드리스: 변환 확인용 작은 .blend(색 있는 상자 + 움직임 + 꼭짓점 색)를 만든다.
# blender -b --python make_test_blend.py -- <나갈.blend>
import bpy, sys

out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.8, location=(0, 0, 0.8))
ob = bpy.context.object
ob.name = "Ball"
mat = bpy.data.materials.new("Orange")
mat.use_nodes = True
mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (1.0, 0.4, 0.1, 1.0)
ob.data.materials.append(mat)
ob.data.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
ob.location.z = 0.8
ob.keyframe_insert("location", frame=1)
ob.location.z = 1.6
ob.keyframe_insert("location", frame=24)
bpy.ops.wm.save_as_mainfile(filepath=out)
print("TESTBLEND", out)
