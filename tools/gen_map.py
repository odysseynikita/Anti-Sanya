"""Генератор рисованной подложки карты: public/map-terrain.jpg (3200x2000).
Запуск: python3 tools/gen_map.py   (нужны numpy, opencv-python, cairocffi)
Координаты в «единицах карты» 1600x1000, как во viewBox SVG.
"""
import math, random, sys
GROUND_ONLY = "--ground" in sys.argv   # для 3D: без деревьев и камней
import numpy as np
import cv2
import cairocffi as cairo

S = 2                      # масштаб: 1 единица карты = 2 пикселя
W, H = 1600, 1000
PW, PH = W * S, H * S
rng = np.random.default_rng(9)
random.seed(9)

# ---------- геометрия (совпадает с index.html / map.js) ----------
def bez(p0, p1, p2, p3, n=200):
    t = np.linspace(0, 1, n)[:, None]
    return ((1-t)**3)*p0 + 3*((1-t)**2)*t*p1 + 3*(1-t)*t*t*p2 + t**3*p3

RIVER = np.vstack([
    bez(np.array([-40, 110]), np.array([260, 260]), np.array([520, 380]), np.array([800, 500])),
    bez(np.array([800, 500]), np.array([1080, 620]), np.array([1330, 720]), np.array([1640, 900]))[1:],
])
seg = np.hypot(*np.diff(RIVER, axis=0).T); cum = np.concatenate([[0], np.cumsum(seg)])
def river_at(f):
    L = cum[-1] * f; i = np.searchsorted(cum, L) - 1
    k = (L - cum[i]) / seg[i]; return RIVER[i] + k * (RIVER[i+1] - RIVER[i])

LANES = [
    [(150, 850), (150, 150), (1430, 130)],
    [(210, 820), (1400, 170)],
    [(210, 880), (1460, 870), (1470, 190)],
]
BASE_R, BASE_D = (120, 900), (1490, 110)

aqua = river_at(0.74)
PINS = [  # x, y, радиус «без деревьев»
    (*aqua, 80), (1150, 872, 95), (360, 630, 95), (1225, 310, 95), (600, 940, 70), (1340, 500, 75),
    (680, 190, 70), (455, 790, 70), (930, 610, 55),
    (240, 380, 85), (75, 690, 50), (800, 880, 55), (1540, 620, 48),
]
CAMPS = [(300, 470), (500, 530), (760, 760), (560, 290), (1000, 250), (1180, 480)]
SIGNS = [(250, 800), (1040, 845), (700, 150), (760, 590)]
# тропы через лес: от лагерей к линиям/реке
PATHS = [
    [(150, 520), (300, 470), (430, 430), (520, 380)],
    [(300, 470), (420, 520), (500, 530), (560, 640)],
    [(175, 855), (230, 760), (330, 690)],                 # тропа фонтан → туалет
    [(455, 790), (600, 760), (760, 760), (900, 720), (980, 640)],
    [(600, 940), (640, 880)],
    [(560, 290), (700, 330), (800, 370), (880, 440)],
    [(560, 290), (520, 160)],
    [(1000, 250), (1100, 360), (1180, 480), (1250, 560)],
    [(1180, 480), (1340, 500), (1470, 470)],
    [(930, 610), (980, 640), (1050, 600)],
]

def poly_mask(lines, thick):
    m = np.zeros((PH, PW), np.uint8)
    for ln in lines:
        pts = (np.array(ln, float) * S).astype(np.int32)
        cv2.polylines(m, [pts], False, 255, int(thick * S), cv2.LINE_AA)
    return m

def dist_from(mask):
    return cv2.distanceTransform(255 - (mask > 127).astype(np.uint8) * 255, cv2.DIST_L2, 5) / S

def noise(scale, octaves=4, seed=0):
    r = np.random.default_rng(seed); out = np.zeros((PH, PW), np.float32); amp = 1; tot = 0
    for o in range(octaves):
        n = max(2, int(W / scale * 2**o))
        small = r.random((max(2, int(n * H / W)), n)).astype(np.float32)
        out += amp * cv2.resize(small, (PW, PH), interpolation=cv2.INTER_CUBIC); tot += amp; amp *= 0.5
    return np.clip(out / tot, 0, 1)

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

print("distance fields…")
d_river = dist_from(poly_mask([RIVER.tolist()], 2))
d_lane = dist_from(poly_mask(LANES, 2))
d_path = dist_from(poly_mask(PATHS, 2))
yy, xx = np.mgrid[0:PH, 0:PW].astype(np.float32) / S

# сторона реки: <0 — сверху (вражеская), >0 — снизу (наша)
ry = np.interp(xx[0], RIVER[:, 0], RIVER[:, 1])[None, :]
side = yy - ry
dire = 1 - smooth(-90, 90, side)

n1, n2, n3 = noise(260, 5, 1), noise(90, 4, 2), noise(30, 3, 3)

# ---------- земля ----------
print("ground…")
grassA = np.array([40, 74, 30], np.float32); grassB = np.array([86, 116, 48], np.float32)
dirt = np.array([112, 92, 60], np.float32)
ashA = np.array([70, 52, 42], np.float32); ashB = np.array([104, 78, 54], np.float32)
g = n1[..., None]
rad = grassA * (1 - g) + grassB * g
rad = rad * (1 - 0.5 * smooth(.62, .8, n2)[..., None]) + dirt * 0.5 * smooth(.62, .8, n2)[..., None]
dr = ashA * (1 - g) + ashB * g
dr = dr * (1 - 0.35 * smooth(.6, .75, n2)[..., None]) + np.array([60, 58, 56], np.float32) * 0.35 * smooth(.6, .75, n2)[..., None]
img = rad * (1 - dire[..., None]) + dr * dire[..., None]
img *= (0.88 + 0.24 * n3)[..., None]

# ---------- возвышенности (базы + обрывы в лесу) ----------
print("high ground…")
hg = np.zeros((PH, PW), np.float32)
for (bx, by) in (BASE_R, BASE_D):
    hg = np.maximum(hg, 1 - smooth(230, 260, np.hypot(xx - bx, yy - by) + 30 * (n2 - .5)))
cliffs = smooth(.70, .72, noise(170, 3, 7)) * smooth(60, 90, d_lane) * smooth(80, 110, d_river) * smooth(20, 30, d_path)
hg = np.maximum(hg, cliffs)
hg = cv2.GaussianBlur(hg, (0, 0), 1.5)
img *= (1 + 0.10 * hg)[..., None]
sh = hg - np.roll(np.roll(hg, 8, 0), 8, 1)
img += (np.clip(-sh, 0, 1) * -70)[..., None]
img += (np.clip(sh, 0, 1) * 45)[..., None]

# ---------- лесные тропы ----------
pw = 6 + 3 * (n3 - .5)
pm = 1 - smooth(pw - 1.5, pw + 1.5, d_path)
pathc = np.array([128, 106, 70], np.float32) * (0.85 + 0.3 * n3)[..., None]
img = img * (1 - pm[..., None]) + pathc * pm[..., None]

# ---------- линии ----------
lw = 17 + 4 * (n2 - .5)
lm = 1 - smooth(lw - 2, lw + 2, d_lane)
lanec = (np.array([118, 94, 60], np.float32) * (1 - dire[..., None]) + np.array([96, 70, 52], np.float32) * dire[..., None])
lanec = lanec * (0.8 + 0.35 * n3)[..., None]
lanec *= (1 - 0.25 * smooth(lw - 6, lw, d_lane))[..., None]              # тёмные края
ruts = 1 - smooth(0.6, 1.6, np.abs(d_lane - 6.5))
lanec *= (1 - 0.18 * ruts)[..., None]
img = img * (1 - lm[..., None]) + lanec * lm[..., None]
img *= (1 - 0.25 * (smooth(lw, lw + 4, d_lane) * (1 - smooth(lw + 4, lw + 10, d_lane))))[..., None]

# ---------- река ----------
print("river…")
rw = 43 + 5 * (n2 - .5)
sand = (1 - smooth(rw + 6, rw + 14, d_river)) * smooth(rw - 2, rw + 2, d_river)
img = img * (1 - sand[..., None]) + (np.array([166, 146, 100], np.float32) * (0.85 + .3 * n3)[..., None]) * sand[..., None]
wet = (1 - smooth(rw + 1, rw + 6, d_river)) * smooth(rw - 1, rw + 1, d_river)
img *= (1 - 0.35 * wet)[..., None]
wm = 1 - smooth(rw - 1.5, rw + 1.5, d_river)
depth = np.clip(1 - d_river / rw, 0, 1)
shallow = np.array([78, 150, 158], np.float32); deep = np.array([22, 64, 98], np.float32)
water = shallow * (1 - depth[..., None]) + deep * depth[..., None]
caust = noise(22, 2, 11)
ripple = 1 - smooth(0, .08, np.abs(np.sin(caust * 38)))
water += (ripple * 30 * (0.3 + depth))[..., None]
water = water * (1 - dire[..., None] * .15) + np.array([40, 30, 60], np.float32) * dire[..., None] * .15
foam = (1 - smooth(rw - 7, rw - 1, d_river)) * smooth(rw - 10, rw - 6, d_river) * smooth(.45, .6, n3)
water = water * (1 - foam[..., None] * .5) + 220 * foam[..., None] * .5
img = img * (1 - wm[..., None]) + water * wm[..., None]

# ---------- площади баз (брусчатка) ----------
print("bases…")
for (bx, by), col in ((BASE_R, (150, 160, 140)), (BASE_D, (120, 80, 70))):
    d = np.hypot(xx - bx, yy - by)
    pm2 = 1 - smooth(128, 134, d)
    stones = (np.abs(np.sin(xx * .5)) > .12) & (np.abs(np.sin((yy + 3 * np.floor(xx / 6.3 % 2)) * .5)) > .12)
    sc = np.array(col, np.float32) * (0.75 + .35 * n3)[..., None] * (0.7 + 0.3 * stones[..., None])
    img = img * (1 - pm2[..., None]) + sc * pm2[..., None]
    ring = (1 - smooth(131, 135, d)) * smooth(126, 130, d)
    img *= (1 - .5 * ring)[..., None]
# лава у вражеской базы
lava = smooth(.78, .8, noise(40, 3, 21)) * (1 - smooth(200, 320, np.hypot(xx - BASE_D[0], yy - BASE_D[1]))) * smooth(134, 140, np.hypot(xx - BASE_D[0], yy - BASE_D[1]))
img = img * (1 - lava[..., None]) + np.array([255, 110, 30], np.float32) * lava[..., None]

img = np.clip(img, 0, 255).astype(np.uint8)

# ---------- векторные детали (cairo) ----------
print("cairo details…")
bgra = np.dstack([img[..., 2], img[..., 1], img[..., 0], np.full((PH, PW), 255, np.uint8)]).copy()
surf = cairo.ImageSurface.create_for_data(bytearray(bgra.tobytes()), cairo.FORMAT_ARGB32, PW, PH, PW * 4)
cx = cairo.Context(surf); cx.scale(S, S)

def sample(a, x, y):
    xi, yi = int(np.clip(x * S, 0, PW - 1)), int(np.clip(y * S, 0, PH - 1)); return a[yi, xi]

def free(x, y, tree=True):
    if sample(d_lane, x, y) < 28 or sample(d_river, x, y) < (58 if tree else 48) or sample(d_path, x, y) < 12:
        return False
    for bx, by in (BASE_R, BASE_D):
        if math.hypot(x - bx, y - by) < 150: return False
    for px, py, r in PINS:
        if math.hypot(x - px, y - py) < r: return False
    for px, py in CAMPS:
        if math.hypot(x - px, y - py) < 42: return False
    for px, py in SIGNS:
        if math.hypot(x - px, y - py) < 25: return False
    return True

# трава и цветы
for _ in range(14000):
    x, y = random.uniform(0, W), random.uniform(0, H)
    if sample(d_river, x, y) < 52 or sample(d_lane, x, y) < 19: continue
    dv = sample(dire, x, y)
    if dv > .5:
        cx.set_source_rgba(.45, .36, .22, .55)
    else:
        cx.set_source_rgba(.35 + random.random() * .15, .55 + random.random() * .15, .2, .6)
    cx.set_line_width(.6)
    for a in (-.5, 0, .5):
        cx.move_to(x, y); cx.line_to(x + math.sin(a) * 4, y - math.cos(a) * 4 - 1)
    cx.stroke()
for _ in range(1600):
    x, y = random.uniform(0, W), random.uniform(0, H)
    if sample(dire, x, y) > .4 or not free(x, y, False): continue
    cx.set_source_rgba(*random.choice([(1, .95, .5), (1, .6, .8), (.8, .8, 1), (1, 1, 1)]), .85)
    cx.arc(x, y, 1.2, 0, 7); cx.fill()
# трещины и кости на вражеской стороне
for _ in range(500):
    x, y = random.uniform(0, W), random.uniform(0, H)
    if sample(dire, x, y) < .6 or not free(x, y, False): continue
    cx.set_source_rgba(.15, .08, .05, .5); cx.set_line_width(.7); cx.move_to(x, y)
    for _ in range(4):
        x += random.uniform(-6, 6); y += random.uniform(-6, 6); cx.line_to(x, y)
    cx.stroke()
for _ in range(70):
    x, y = random.uniform(0, W), random.uniform(0, H)
    if sample(dire, x, y) < .6 or not free(x, y, False): continue
    cx.set_source_rgba(.88, .85, .75, .8); cx.set_line_width(1.6)
    a = random.uniform(0, 3.14); cx.move_to(x - 4 * math.cos(a), y - 4 * math.sin(a)); cx.line_to(x + 4 * math.cos(a), y + 4 * math.sin(a)); cx.stroke()

# камни (у реки и на обрывах)
def rock(x, y, r):
    pts = [(x + math.cos(a) * r * random.uniform(.7, 1.1), y + math.sin(a) * r * random.uniform(.6, .9)) for a in np.linspace(0, 6.28, 7)[:-1]]
    cx.set_source_rgba(0, 0, 0, .35); cx.move_to(pts[0][0] + 2, pts[0][1] + 3)
    for p in pts[1:]: cx.line_to(p[0] + 2, p[1] + 3)
    cx.close_path(); cx.fill()
    v = random.uniform(.38, .55); cx.set_source_rgb(v, v * .97, v * .92); cx.move_to(*pts[0])
    for p in pts[1:]: cx.line_to(*p)
    cx.close_path(); cx.fill_preserve(); cx.set_source_rgba(0, 0, 0, .4); cx.set_line_width(.6); cx.stroke()
    cx.set_source_rgba(1, 1, 1, .25); cx.arc(x - r * .3, y - r * .25, r * .3, 0, 7); cx.fill()
for _ in range(0 if GROUND_ONLY else 2500):
    x, y = random.uniform(0, W), random.uniform(0, H)
    dr_ = sample(d_river, x, y)
    near_shore = 44 < dr_ < 56
    if (near_shore and random.random() < .5) or (sample(hg, x, y) > .3 and sample(hg, x, y) < .7 and random.random() < .08):
        if sample(d_lane, x, y) > 20 and free(x, y, False) or near_shore and sample(d_lane, x, y) > 20:
            rock(x, y, random.uniform(2.5, 6))
# кувшинки
for _ in range(120):
    f = random.random(); px, py = river_at(f); a = random.uniform(0, 6.28); off = random.uniform(15, 36)
    x, y = px + math.cos(a) * off, py + math.sin(a) * off
    if sample(d_river, x, y) > 40: continue
    cx.set_source_rgba(.25, .5, .25, .9); cx.move_to(x, y); cx.arc(x, y, 3.2, .4, 6); cx.close_path(); cx.fill()
    if random.random() < .3: cx.set_source_rgb(1, .75, .85); cx.arc(x, y, 1.1, 0, 7); cx.fill()

# деревья
print("trees…")
pts = []
grid = {}
def near(x, y, r):
    gx, gy = int(x // 16), int(y // 16)
    for i in range(gx - 1, gx + 2):
        for j in range(gy - 1, gy + 2):
            for (a, b) in grid.get((i, j), ()):
                if (a - x) ** 2 + (b - y) ** 2 < r * r: return True
    return False
for _ in range(0 if GROUND_ONLY else 60000):
    x, y = random.uniform(-10, W + 10), random.uniform(-10, H + 10)
    if not free(x, y): continue
    if sample(n2, x, y) < .33:  # поляны
        continue
    r = random.uniform(7, 12)
    if near(x, y, r * 1.15): continue
    pts.append((x, y, r)); grid.setdefault((int(x // 16), int(y // 16)), []).append((x, y))
pts.sort(key=lambda p: p[1])
for x, y, r in pts:  # тени
    cx.set_source_rgba(0, 0, 0, .32); cx.save(); cx.translate(x + r * .5, y + r * .6); cx.scale(1.1, .75); cx.arc(0, 0, r, 0, 7); cx.restore(); cx.fill()
for x, y, r in pts:
    dv = sample(dire, x, y)
    if dv > .5:
        pal = random.choices([[(.2, .21, .09), (.29, .29, .12), (.38, .37, .16)],
                              [(.3, .14, .07), (.4, .21, .09), (.5, .3, .12)],
                              [(.17, .17, .1), (.24, .23, .14), (.32, .3, .18)],
                              [(.24, .1, .1), (.33, .15, .13), (.42, .22, .16)]], [5, 2, 3, 1])[0]
        if random.random() < .12:   # сухое дерево
            cx.set_source_rgb(.22, .15, .1); cx.set_line_width(1.6)
            for a in (-1.2, -.6, 0, .7, 1.3):
                cx.move_to(x, y); cx.line_to(x + math.sin(a) * r, y - math.cos(a) * r)
            cx.stroke(); continue
    else:
        pal = random.choice([[(.08, .2, .07), (.12, .3, .1), (.2, .42, .15)],
                             [(.06, .17, .08), (.1, .26, .12), (.16, .36, .16)],
                             [(.1, .22, .05), (.17, .33, .08), (.28, .46, .12)]])
    for k, (c, rr, ox, oy) in enumerate([(pal[0], 1, 0, 0), (pal[1], .78, -.12, -.15), (pal[2], .45, -.3, -.35)]):
        cx.set_source_rgb(*c)
        for j in range(3):
            a = j * 2.1 + x
            cx.arc(x + r * ox + math.cos(a) * r * .22, y + r * oy + math.sin(a) * r * .22, r * rr * .8, 0, 7); cx.fill()
print("trees:", len(pts))

# грибы и пни
for _ in range(0 if GROUND_ONLY else 400):
    x, y = random.uniform(0, W), random.uniform(0, H)
    if not free(x, y, False) or near(x, y, 9): continue
    if random.random() < .5:
        cx.set_source_rgb(.85, .82, .72); cx.rectangle(x - .6, y - 2, 1.2, 3); cx.fill()
        cx.set_source_rgb(.8, .1, .1); cx.arc(x, y - 2, 2.2, 3.14, 0); cx.fill()
    else:
        cx.set_source_rgb(.35, .24, .14); cx.arc(x, y, 3, 0, 7); cx.fill()
        cx.set_source_rgb(.6, .48, .3); cx.arc(x, y, 2, 0, 7); cx.fill()

surf.flush()
out = np.frombuffer(surf.get_data(), np.uint8).reshape(PH, PW, 4)[..., :3].copy()

# виньетка и зерно
vg = 1 - 0.35 * smooth(.55, 1.05, np.hypot((xx - W / 2) / (W / 2), (yy - H / 2) / (H / 2)))
grain = (rng.random((PH, PW)) * 14 - 7).astype(np.float32)
out = np.clip(out.astype(np.float32) * vg[..., None] + grain[..., None], 0, 255).astype(np.uint8)
cv2.imwrite("public/map-ground.jpg" if GROUND_ONLY else "public/map-terrain.jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 82, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
print("done")
