# Blender 헤드리스: 하네스 클레이 빌더(clay_build.py)를 불러 아이콘 정의 하나를 결별 .glb 로 내보낸다.
# blender -b --python blender_export.py -- --harness <하네스 루트> --icon <정의.json> --out <폴더> --name <파일 접두> [--finishes clay gloss glass] [--thumb <png>]
# 하네스 레포는 읽기만 한다. clay_build.py 는 exec 로 불러 쓴다.
import bpy, json, os, sys

a = sys.argv[sys.argv.index("--") + 1:]
opt, key = {}, None
for x in a:
    if x.startswith("--"):
        key = x[2:]
        opt[key] = []
    elif key:
        opt[key].append(x)

harness = opt["harness"][0]
os.environ["CLAY_ROOT"] = harness
g = {"__name__": "clay_build"}
exec(compile(open(os.path.join(harness, "tools/clay/blender/clay_build.py")).read(), "clay_build.py", "exec"), g)

all_tokens = json.load(open(os.path.join(harness, "tools/clay/clay-tokens.json")))["presets"]["personal"]
icon = json.load(open(opt["icon"][0]))
out = opt["out"][0]
name = opt["name"][0]
os.makedirs(out, exist_ok=True)

for finish in opt.get("finishes", ["clay"]):
    tokens = all_tokens[finish]
    pivot, height = g["build_icon"](icon, tokens)
    # 모델만 고른다(조명, 카메라, 바닥은 build_stage 가 나중에 만든다)
    bpy.ops.object.select_all(action="DESELECT")
    stack = [pivot]
    while stack:
        ob = stack.pop()
        ob.select_set(True)
        stack.extend(ob.children)
    suffix = "" if finish == "clay" else "-" + finish
    path = os.path.join(out, f"{name}{suffix}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                              export_cameras=False, export_lights=False)
    print("CLAYEXPORT", json.dumps({"finish": finish, "path": path}))
    if finish == "clay" and "thumb" in opt:
        g["build_stage"](tokens, height)
        g["render_still"](opt["thumb"][0], 256)
        print("CLAYTHUMB", opt["thumb"][0])
