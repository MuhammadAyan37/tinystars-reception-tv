"""Pajama Day backdrop, step 2 of 2 (after pajama_layers.py), in the tools folder: python3 pajama_compose.py ../assets/pajama-day.jpg

Builds the Pajama Day backdrop (pajama-day.jpg, 1920x1080) from the flat layers that pajama_layers.py renders:
brushed flannel in midnight indigo, the moon-and-star print sitting in the cloth, and the words and the big
moon in a soft raised puff print, lit from the top left, with a few gentle folds in the fabric."""
import sys, numpy as np, cv2
W, H = 1920, 1080
rng = np.random.default_rng(11)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def rgb(h):  # '#RRGGBB' -> BGR floats 0..1
    return np.array([int(h[5:7], 16), int(h[3:5], 16), int(h[1:3], 16)], np.float32) / 255


def noise(sigma, scale=1):
    n = rng.standard_normal((H // scale, W // scale)).astype(np.float32)
    if sigma: n = cv2.GaussianBlur(n, (0, 0), sigma / scale)
    if scale > 1: n = cv2.resize(n, (W, H), interpolation=cv2.INTER_CUBIC)
    return n / (n.std() + 1e-6)


def alpha(name):
    return cv2.imread(name + '.png', cv2.IMREAD_UNCHANGED)[..., 3].astype(np.float32) / 255


# ---------- the cloth ----------
base = rgb('#262B5C')
tex = 1 + 0.030 * noise(70, 4) + 0.018 * noise(7) + 0.035 * noise(0.7)
tex += 0.008 * np.sin(2 * np.pi * (xx + yy) / 3.4)          # the twill, barely there under the brushing
img = base[None, None, :] * tex[..., None]

# ---------- the print, soaked into the cloth ----------
P = cv2.imread('print.png', cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
pa = P[..., 3] * np.clip(0.86 + 0.16 * noise(0.9), 0, 1)     # the ink breaks up a little on the nap
pa = cv2.GaussianBlur(pa, (0, 0), 0.55)
ink = P[..., :3] * (0.93 + 0.07 * (tex[..., None] - 1) / 0.05)
img = img * (1 - pa[..., None]) + ink * pa[..., None]

# ---------- brushed fibres over everything printed into the cloth ----------
fib = np.zeros((H, W), np.float32)
n = 70000
xs, ys = rng.uniform(0, W, n), rng.uniform(0, H, n)
ang = rng.uniform(0, np.pi, n); ln = rng.uniform(2, 7, n); val = rng.uniform(.35, 1, n)
for x, y, a, l, v in zip(xs, ys, ang, ln, val):
    dx, dy = np.cos(a) * l / 2, np.sin(a) * l / 2
    cv2.line(fib, (int((x - dx) * 4), int((y - dy) * 4)), (int((x + dx) * 4), int((y + dy) * 4)), float(v), 1, cv2.LINE_AA, shift=2)
fib = cv2.GaussianBlur(fib, (0, 0), 0.6)
img = img + fib[..., None] * 0.055 * rgb('#C9CCE8')[None, None, :]

# ---------- gentle folds: a highlight on one side of each, a shadow on the other ----------
def fold(x0, y0, deg, w, a):
    t = np.radians(deg)
    d = ((xx - x0) * np.cos(t) + (yy - y0) * np.sin(t)) / w
    return a * 2.33 * d * np.exp(-d * d)
shade = 1 + fold(560, 980, 62, 260, .045) + fold(1180, 120, 48, 330, .035) + fold(1830, 700, 75, 220, .03)
img *= shade[..., None]


# ---------- puff print ----------
L = np.array([-0.45, -0.62, 0.64], np.float32); L /= np.linalg.norm(L)
HV = L + np.array([0, 0, 1], np.float32); HV /= np.linalg.norm(HV)


def puff(img, m, col, R=10, press=None, sx=9, sy=13, sblur=10, sk=0.5):
    """m: alpha 0..1; col: HxWx3 colour; press: alpha of lines pressed into the surface."""
    inside = (m > 0.5).astype(np.uint8)
    dist = cv2.distanceTransform(inside, cv2.DIST_L2, 5)
    h = np.clip(dist / R, 0, 1); h = 1 - (1 - h) ** 2
    h = cv2.GaussianBlur(h, (0, 0), 1.3) + 0.0045 * noise(2.2)
    if press is not None: h -= cv2.GaussianBlur(press, (0, 0), 2.0) * 0.55
    k = R * 0.85
    gx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) / 8 * k
    gy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) / 8 * k
    nz = 1 / np.sqrt(gx * gx + gy * gy + 1)
    nx, ny = -gx * nz, -gy * nz
    diff = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    spec = np.clip(nx * HV[0] + ny * HV[1] + nz * HV[2], 0, 1) ** 30
    shade = 0.9 + 0.5 * (diff - L[2])
    surf = col * shade[..., None] * (0.985 + 0.015 * noise(0.8))[..., None] + spec[..., None] * 0.07
    # its shadow on the cloth, and a darker line where it meets the cloth
    sh = np.roll(np.roll(m, sy, 0), sx, 1)
    sh = cv2.GaussianBlur(sh, (0, 0), sblur) * sk + cv2.GaussianBlur(m, (0, 0), 2.2) * 0.28
    img = img * (1 - np.clip(sh, 0, .8)[..., None] * (1 - m[..., None]))
    return img * (1 - m[..., None]) + surf * m[..., None]


head = alpha('head')
img = puff(img, head, np.broadcast_to(rgb('#F1E6CE'), (H, W, 3)), R=11)
moon = alpha('moon')
MX, MY, MR = 1540, 560, 238
in_moon = (((xx - MX) ** 2 + (yy - MY) ** 2) <= (MR + 8) ** 2)[..., None]
col = np.where(in_moon, rgb('#E7B24E'), rgb('#F1E6CE'))
ck = cv2.GaussianBlur(alpha('cheek'), (0, 0), 9)[..., None] * 0.55
col = col * (1 - ck) + rgb('#E9897F') * ck
img = puff(img, moon, col.astype(np.float32), R=13, press=alpha('face'), sx=11, sy=15, sblur=13)

# ---------- light: a little brighter where the words are, darker to the edges ----------
r = np.sqrt(((xx - W * 0.42) / (W * 0.75)) ** 2 + ((yy - H * 0.5) / (H * 0.8)) ** 2)
img *= (1.04 - 0.30 * np.clip(r, 0, 1.3) ** 2)[..., None]
out = np.clip(img * 255 + rng.uniform(-.5, .5, img.shape), 0, 255).astype(np.uint8)
dst = sys.argv[1] if len(sys.argv) > 1 else 'pajama-day.jpg'
cv2.imwrite(dst, out, [cv2.IMWRITE_JPEG_QUALITY, 86])
print('wrote', dst)
