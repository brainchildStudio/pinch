# Blender 헤드리스: 하네스 클레이 빌더(clay_build.py)를 불러 아이콘 정의 하나를 결별 .glb 로 내보낸다.
# blender -b --python blender_export.py -- --harness <하네스 루트> --icon <정의.json> --out <폴더> --name <파일 접두> [--finishes clay gloss glass] [--thumb <png>] [--maxkb 600]
# 에이전트 전용 그림만: --views front three side --viewpx 512 [--sheet <png>] [--glb <glb>] [--flat 1]
#   --flat 이면 원근 없는 정면 카메라로 찍는다(시트 먼저 흐름에서 기준 시트와 견줄 때).
#   <out>/<name>-<view>.png 를 찍고, --sheet 면 한 줄(왼쪽부터 views 순서)로 이어 붙인 시트 한 장도 만든다.
#   --glb 면 정면 그대로의 클레이 glb 도 내보낸다(후보 화면 확인용). 에디터 카메라와는 상관없는 별도 카메라다.
# 하네스 레포는 읽기만 한다. clay_build.py 는 exec 로 불러 쓴다.
import bpy, json, math, os, sys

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


def with_sheet_colors(tokens):
    """시트에서 뽑은 색(정의의 sheetColors)을 역할 sheet1, sheet2 ... 로 팔레트에 더한다. 역할색만 쓰는 정의는 그대로.
    base 는 렌더 보정을 거꾸로 건 시트 색(렌더하면 시트 색에 가깝게 나옴), soft 는 base 에서 흰색 쪽으로 절반, deep 은 0.78 배"""
    cols = icon.get("sheetColors") or []
    if not cols:
        return tokens
    # 보정: 하네스 조명에서 재질 값 x(0~255) 가 렌더에서 42.38 + 0.5262 x + 0.000925 x^2 로 나온다(12-11 구 열 개, 최대 오차 5). 시트 색이 나오는 x 를 구한다
    def pre(v):
        y = max(42.4, min(236.7, v))
        return (-0.5262 + math.sqrt(0.5262 ** 2 + 4 * 0.000925 * (y - 42.38))) / (2 * 0.000925)
    pal = dict(tokens["palette"])
    for i, h in enumerate(cols):
        rgb = [int(h[1 + 2 * k:3 + 2 * k], 16) for k in range(3)]
        base = [min(255, round(pre(v))) for v in rgb]
        hx = lambda c: "#" + "".join(f"{int(v):02x}" for v in c)
        pal[f"sheet{i + 1}"] = {"soft": hx([v + (255 - v) * 0.5 for v in base]), "base": hx(base), "deep": hx([v * 0.78 for v in base])}
    return {**tokens, "palette": pal}
out = opt["out"][0]
name = opt["name"][0]
os.makedirs(out, exist_ok=True)

# 보는 방향: pivot(바닥 접점)을 z 로 돌린다. 정면 0도, 3/4 은 오른쪽으로 35도
VIEW_YAW = {"front": 0, "three": -35, "side": -90}


def descendants(pivot):
    stack, out = [pivot], []
    while stack:
        ob = stack.pop()
        out.append(ob)
        stack.extend(ob.children)
    return out


def shrink_puffy(pivot, ratio):
    """풍선 결 면 수를 줄인다(꼭짓점 색은 따라감). 파일 크기를 맞추는 데 쓴다"""
    for ob in descendants(pivot):
        if ob.type == "MESH":
            # 풍선 몸통은 많이, 구·캡슐 같은 작은 부품은 형태가 무너지지 않을 만큼만 줄인다
            floor = 0.02 if ob.name.startswith("puffy") else 0.3
            ob.data = ob.data.copy()
            bpy.ops.object.select_all(action="DESELECT")
            bpy.context.view_layer.objects.active = ob
            md = ob.modifiers.new("shrink", "DECIMATE")
            md.ratio = max(floor, min(1.0, ratio))
            bpy.ops.object.modifier_apply(modifier=md.name)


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


def export_glb(pivot, path):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in descendants(pivot):
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                              export_cameras=False, export_lights=False)


if "views" in opt:
    tokens = with_sheet_colors(all_tokens["clay"])
    pivot, height = g["build_icon"](icon, tokens)
    g["build_stage"](tokens, height)
    if "flat" in opt:
        flat_camera(height)
    px = int(opt.get("viewpx", ["512"])[0])
    if "glb" in opt:
        export_glb(pivot, opt["glb"][0])
        print("CLAYGLB", opt["glb"][0])
    for v in opt["views"]:
        pivot.rotation_euler = (0, 0, math.radians(VIEW_YAW[v]))
        g["render_still"](os.path.join(out, f"{name}-{v}.png"), px)
        print("CLAYVIEW", v)
    if "sheet" in opt:
        import numpy as np
        shots = [bpy.data.images.load(os.path.join(out, f"{name}-{v}.png")) for v in opt["views"]]
        w, h = shots[0].size
        rows = []
        for im in shots:
            buf = np.empty(w * h * 4, dtype=np.float32)
            im.pixels.foreach_get(buf)
            rows.append(buf.reshape(h, w, 4))
        sheet = bpy.data.images.new("sheet", w * len(shots), h, alpha=True)
        sheet.pixels.foreach_set(np.concatenate(rows, axis=1).ravel())
        sheet.filepath_raw = opt["sheet"][0]
        sheet.file_format = "PNG"
        sheet.save()
        print("CLAYSHEET", opt["sheet"][0])
    sys.exit(0)

maxkb = int(opt.get("maxkb", ["600"])[0])
for finish in opt.get("finishes", ["clay"]):
    tokens = with_sheet_colors(all_tokens[finish])
    pivot, height = g["build_icon"](icon, tokens)
    suffix = "" if finish == "clay" else "-" + finish
    path = os.path.join(out, f"{name}{suffix}.glb")
    export_glb(pivot, path)
    # 풍선 결은 면이 많아 크다. 한도를 넘으면 면을 줄여 다시 내보낸다(최대 5번)
    for _ in range(5):
        kb = os.path.getsize(path) / 1024
        if kb <= maxkb or not any(o.name.startswith("puffy") for o in descendants(pivot)):
            break
        shrink_puffy(pivot, maxkb * 0.85 / kb)
        export_glb(pivot, path)
    print("CLAYEXPORT", json.dumps({"finish": finish, "path": path}))
    if finish == "clay" and "thumb" in opt:
        g["build_stage"](tokens, height)
        g["render_still"](opt["thumb"][0], 256)
        print("CLAYTHUMB", opt["thumb"][0])
