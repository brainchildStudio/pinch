# 고퀄 렌더 후처리. 선형 EXR -> 웹과 같은 톤매핑 -> sRGB -> 접지 그림자 정리 -> (단색 배경이면 합성) -> PNG.
# hq_render.py 가 불러 쓴다. numpy 는 Blender 에 들어 있다.
import bpy
import numpy as np

# three.js ACESFilmicToneMapping 과 같은 식(행렬 두 개와 유리 함수). 웹 톤이 바뀌면 render-config.ts 의 TONE 과 같이 바꾼다
_IN = np.array([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]])
_OUT = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]])


def load_exr(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)  # 첫 줄이 아래쪽


def save_png(path, a):
    h, w = a.shape[:2]
    im = bpy.data.images.new("hq_out", w, h, alpha=True, float_buffer=False)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.clip(a, 0, 1).astype(np.float32).ravel())
    im.filepath_raw = path
    im.file_format = "PNG"
    im.save()
    bpy.data.images.remove(im)


def oetf(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def tone_map(c, mapping, exposure):
    if mapping == "ACESFilmic":
        v = (c * exposure / 0.6) @ _IN.T
        v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081)
        return np.clip(v @ _OUT.T, 0, 1)
    if mapping == "None":
        return c * exposure
    raise ValueError("모르는 톤매핑: " + str(mapping))


def hex_rgb(h):
    # #rrggbb(sRGB) -> 0..1 sRGB
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def finish(lin, tone, background, shadow_gain, ellipse):
    a = lin[..., 3]
    c = lin[..., :3] / np.maximum(a, 1e-6)[..., None] * (a > 1e-6)[..., None]  # 곱해진 알파 풀기
    rgb = oetf(tone_map(c, tone["mapping"], tone["exposure"]))
    h, w = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    u = (xx + 0.5) / w
    v = 1 - (yy + 0.5) / h  # 위쪽이 0 (배열은 아래쪽이 첫 줄)
    r = np.sqrt(((u - ellipse["cx"]) / ellipse["rx"]) ** 2 + ((v - ellipse["cy"]) / ellipse["ry"]) ** 2)
    m = np.clip(1 - r, 0, 1)
    m = m * m * (3 - 2 * m)
    # 접지판 가장자리 띠가 비치지 않게, 거의 검정인 반투명 픽셀(그림자)만 발밑 타원 안에서 남기고 세기를 곱한다
    shadow = (rgb.max(axis=2) < 0.03) & (a < 0.99)
    alpha = np.where(shadow, np.clip(a * m * shadow_gain, 0, 1), a)
    if background:
        bg = hex_rgb(background)
        rgb = rgb * alpha[..., None] + bg * (1 - alpha[..., None])  # 웹 캔버스처럼 sRGB 값 위에서 합성
        alpha = np.ones_like(alpha)
    return np.concatenate([rgb, alpha[..., None]], axis=2)
