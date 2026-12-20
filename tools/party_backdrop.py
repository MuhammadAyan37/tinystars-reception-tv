#!/usr/bin/env python3
"""The ambient party look for the TV, drawn with numpy/OpenCV (no photo, nothing copied).

  party-bg-pine.jpg, party-bg-wine.jpg   1920x1080: a dark room lit by warm lamps out of frame, with soft bokeh
  party-lights.png                       1920x300, see-through: the string of fairy lights
  party-twinkle-1/2/3.png                960x150, see-through: the halo of every third bulb (the page fades them in turn)
  party-glow.png                         256x256, see-through: one soft warm light (the page drifts a few of these)

Run from the repository folder: python3 tools/party_backdrop.py
"""
import os, sys, numpy as np, cv2
OUT = sys.argv[1] if len(sys.argv) > 1 else 'assets'
os.makedirs(OUT, exist_ok=True)
W, H = 1920, 1080
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def blobs(pts, sigma, scale=4):
    """pts: (x, y, radius, weight) -> a blurred mask, drawn at 1/scale size."""
    m = np.zeros((H // scale, W // scale), np.float32)
    for x, y, rad, wgt in pts:
        cv2.circle(m, (int(x / scale), int(y / scale)), max(1, int(rad / scale)), float(wgt), -1, cv2.LINE_AA)
    if sigma: m = cv2.GaussianBlur(m, (0, 0), sigma / scale)
    return cv2.resize(m, (W, H), interpolation=cv2.INTER_CUBIC)


def room(name, deep, mid, lamp, lamp2, seed, k=1.0):
    rng = np.random.default_rng(seed)
    # the wall: darkest at the edges, a little lift behind where the content sits
    r = np.sqrt(((xx - W * 0.5) / (W * 0.66)) ** 2 + ((yy - H * 0.52) / (H * 0.78)) ** 2)
    t = np.clip(r, 0, 1)[..., None] ** 1.35
    img = np.array(mid, np.float32) * (1 - t) + np.array(deep, np.float32) * t
    # lamps out of frame: warm light falling in from the top left and the bottom right, a cooler one top right
    def lamp_at(cx, cy, rx, ry, col, k):
        nonlocal img
        d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
        img += (np.exp(-(d ** 2) * 1.6)[..., None] * np.array(col, np.float32) * k)
    lamp_at(-120, -60, 980, 760, lamp, 0.34 * k)
    lamp_at(W + 160, H + 80, 1050, 720, lamp, 0.26 * k)
    lamp_at(W * 0.78, -160, 760, 520, lamp2, 0.16)
    lamp_at(W * 0.16, H + 140, 700, 460, lamp2, 0.12)
    # bokeh: out-of-focus lights, bigger and fainter far away, mostly towards the edges
    far, near = [], []
    for _ in range(70):
        x, y = rng.uniform(-60, W + 60), rng.uniform(-40, H + 40)
        edge = max(abs(x - W / 2) / (W / 2), abs(y - H / 2) / (H / 2))
        if edge < 0.55 and rng.uniform() < 0.85: continue                    # keep the middle calm for the content
        far.append((x, y, rng.uniform(34, 78), rng.uniform(0.10, 0.34)))
    for _ in range(46):
        x, y = rng.uniform(-30, W + 30), rng.uniform(-20, H + 20)
        edge = max(abs(x - W / 2) / (W / 2), abs(y - H / 2) / (H / 2))
        if edge < 0.62 and rng.uniform() < 0.9: continue
        near.append((x, y, rng.uniform(12, 26), rng.uniform(0.16, 0.5)))
    img += blobs(far, 26)[..., None] * np.array(lamp, np.float32) * 0.42 * k
    img += blobs(near, 7, 2)[..., None] * np.array((255, 214, 150), np.float32) * 0.36
    # a soft vignette and fine grain (so the dark gradient doesn't band on the TV)
    v = np.clip(np.sqrt(((xx - W / 2) / (W * 0.74)) ** 2 + ((yy - H / 2) / (H * 0.86)) ** 2) - 0.62, 0, 1)[..., None]
    img *= (1 - 0.55 * v)
    img += rng.normal(0, 1.5, (H, W, 1)).astype(np.float32)
    out = np.clip(img, 0, 255).astype(np.uint8)
    cv2.imwrite(f'{OUT}/{name}', cv2.cvtColor(out, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])


room('party-bg-pine.jpg', deep=(3, 10, 8), mid=(13, 52, 40), lamp=(255, 184, 104), lamp2=(96, 190, 160), seed=11, k=0.72)
room('party-bg-wine.jpg', deep=(12, 4, 7), mid=(58, 14, 26), lamp=(255, 170, 96), lamp2=(214, 120, 120), seed=23)

# ---- the string of lights: three swags of wire with a bulb every ~46 px ----
LH = 300
anchors = [(-60, -34), (610, 18), (1310, 18), (1980, -34)]
sags = [112, 96, 112]
bulbs, wire = [], []
for (x0, y0), (x1, y1), sag in zip(anchors, anchors[1:], sags):
    n = int((x1 - x0) / 46)
    for i in range(n + 1):
        u = i / n
        x = x0 + (x1 - x0) * u; y = y0 + (y1 - y0) * u + sag * 4 * u * (1 - u)
        wire.append((x, y))
        if 0 < i < n: bulbs.append((x, y + 9))

S = 2                                                                         # drawn at twice the size, then halved
rgba = np.zeros((LH * S, W * S, 4), np.uint8)
cv2.polylines(rgba, [(np.array(wire) * S).astype(np.int32).reshape(-1, 1, 2)], False, (10, 14, 12, 235), 3 * S, cv2.LINE_AA)
halo = np.zeros((LH, W), np.float32)
for x, y in bulbs: cv2.circle(halo, (int(x), int(y)), 9, 1.0, -1, cv2.LINE_AA)
halo = cv2.GaussianBlur(halo, (0, 0), 7)
halo = np.clip(halo / halo.max(), 0, 1)
for x, y in bulbs:
    cv2.rectangle(rgba, (int((x - 3) * S), int((y - 12) * S)), (int((x + 3) * S), int((y - 6) * S)), (24, 30, 26, 255), -1, cv2.LINE_AA)
    cv2.ellipse(rgba, (int(x * S), int(y * S)), (int(4.6 * S), int(6.6 * S)), 0, 0, 360, (255, 240, 205, 255), -1, cv2.LINE_AA)
    cv2.ellipse(rgba, (int((x - 1) * S), int((y - 1.5) * S)), (int(2 * S), int(3.2 * S)), 0, 0, 360, (255, 252, 240, 255), -1, cv2.LINE_AA)
rgba = cv2.resize(rgba, (W, LH), interpolation=cv2.INTER_AREA).astype(np.float32)
# the tight halo sits under the wire and the bulbs
a_top = rgba[..., 3:4] / 255.0
a_halo = (halo * 0.62)[..., None]
col_halo = np.array((255, 204, 128), np.float32)
a_out = a_top + a_halo * (1 - a_top)
rgb_out = (rgba[..., :3] * a_top + col_halo * a_halo * (1 - a_top)) / np.maximum(a_out, 1e-4)
lights = np.dstack([rgb_out, a_out * 255]).clip(0, 255).astype(np.uint8)
cv2.imwrite(f'{OUT}/party-lights.png', cv2.cvtColor(lights, cv2.COLOR_RGBA2BGRA), [cv2.IMWRITE_PNG_COMPRESSION, 9])

for k in range(3):                                                            # the wide halos, every third bulb
    m = np.zeros((LH // 2, W // 2), np.float32)
    for i, (x, y) in enumerate(bulbs):
        if i % 3 == k: cv2.circle(m, (int(x / 2), int(y / 2)), 13, 1.0, -1, cv2.LINE_AA)
    m = cv2.GaussianBlur(m, (0, 0), 13)
    m = np.clip(m / m.max(), 0, 1) * 0.62
    tw = np.dstack([np.full_like(m, 255), np.full_like(m, 190), np.full_like(m, 100), m * 255]).astype(np.uint8)
    cv2.imwrite(f'{OUT}/party-twinkle-{k + 1}.png', cv2.cvtColor(tw, cv2.COLOR_RGBA2BGRA), [cv2.IMWRITE_PNG_COMPRESSION, 9])

g = np.mgrid[0:256, 0:256].astype(np.float32)
d = np.sqrt((g[0] - 127.5) ** 2 + (g[1] - 127.5) ** 2) / 127.5
a = np.clip(np.exp(-(d ** 2) * 3.4) - np.exp(-3.4), 0, 1) / (1 - np.exp(-3.4))
glow = np.dstack([np.full_like(a, 255), np.full_like(a, 198), np.full_like(a, 124), a * 255]).astype(np.uint8)
cv2.imwrite(f'{OUT}/party-glow.png', cv2.cvtColor(glow, cv2.COLOR_RGBA2BGRA), [cv2.IMWRITE_PNG_COMPRESSION, 9])
print({f: os.path.getsize(f'{OUT}/{f}') for f in sorted(os.listdir(OUT)) if f.startswith('party-')})
