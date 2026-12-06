# Blender 헤드리스: 열린 .blend 를 .glb 로 내보낸다(애니메이션, 꼭짓점 색, 재질 유지).
# blender -b <파일.blend> --python blend_to_glb.py -- <나갈.glb>
import bpy, sys, os

out = sys.argv[sys.argv.index("--") + 1]
os.makedirs(os.path.dirname(out), exist_ok=True)
tmp = os.path.join(os.path.dirname(out), "." + os.path.basename(out) + ".tmp")  # 점으로 시작하면 목록에서 빠진다
bpy.ops.export_scene.gltf(
    filepath=tmp + ".glb",
    export_format="GLB",
    export_animations=True,
    export_materials="EXPORT",
    export_vertex_color="ACTIVE",
    export_active_vertex_color_when_no_material=True,
    export_apply=True,
    use_visible=True,
)
os.replace(tmp + ".glb", out)  # 다 쓴 뒤에 이름을 바꿔 화면이 반쯤 쓴 파일을 읽지 않게 한다
print("PINCHEXPORT", out)
