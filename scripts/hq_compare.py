# 웹 PNG 와 고퀄 PNG 의 색 차이. 실행: blender -b -P scripts/hq_compare.py -- <web.png> <hq.png> [sheet.png]
# 물체 영역(웹 알파 0.98 초과)의 평균 Lab 거리(ΔE76)와 채도·명도 평균 차를 찍고, 회색·흰 바탕 비교판을 쓴다.
import json
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
args = sys.argv[sys.argv.index("--") + 1:]


def load(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def lab(rgb):
    l = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)
    m = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]])
    xyz = l @ m.T / np.array([.9505, 1, 1.089])
    f = np.where(xyz > .008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def hsv(px):
    mx, mn = px.max(1), px.min(1)
    return np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0).mean(), mx.mean()


web, hq = load(args[0]), load(args[1])
assert web.shape == hq.shape, f"크기가 달라요 {web.shape} {hq.shape}"
m = web[..., 3] > 0.98
res = {"dE": float(np.linalg.norm(lab(web[..., :3][m]).mean(0) - lab(hq[..., :3][m]).mean(0)))}
(sw, vw), (sh, vh) = hsv(web[..., :3][m]), hsv(hq[..., :3][m])
res.update(dS=float(sh - sw), dV=float(vh - vw), px=int(m.sum()))
print("HQCOMPARE " + json.dumps(res))
if len(args) > 2:
    h, w = web.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    bg = np.where(((xx // 32 + yy // 32) % 2)[..., None] == 0, 0.35, 0.2).astype(np.float32) * np.ones((h, w, 3), np.float32)

    def over(a):
        return a[..., :3] * a[..., 3:4] + bg * (1 - a[..., 3:4])

    sheet = np.concatenate([over(web), over(hq)], axis=1)
    out = np.concatenate([sheet, np.ones((h, w * 2, 1), np.float32)], axis=2)
    im = bpy.data.images.new("sheet", w * 2, h, alpha=True)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(out.ravel())
    im.filepath_raw = args[2]
    im.file_format = "PNG"
    im.save()
