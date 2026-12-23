"""Pajama Day backdrop, step 1 of 2 (then pajama_compose.py). Run in the tools folder: python3 pajama_layers.py && python3 pajama_compose.py ../assets/pajama-day.jpg
Needs Playwright with Chrome, numpy, OpenCV, and the Fraunces variable font (set FRAUNCES=/path/to/Fraunces.ttf).

Renders the flat layers of the Pajama Day backdrop with Chrome (antialiased shapes and real type):
   print.png  the moon-and-star pajama print (colour + alpha), tossed across the whole 1920x1080 screen
   head.png   the words "Pajama Day" (alpha only), for the puff print
   moon.png   the big crescent moon, two stars and "z z z" (alpha only), for the puff print
   face.png   the sleepy face pressed into the moon (alpha only)
"""
import math, random, os
from playwright.sync_api import sync_playwright

W, H = 1920, 1080
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.environ.get('FRAUNCES', 'Fraunces.ttf')   # the Fraunces variable font (Google Fonts, OFL)
GOLD, CREAM, BERRY = '#E6B24C', '#EFE3CB', '#D8678F'


def star_path(cx, cy, r, rot=0, inner=0.47):
    pts = []
    for k in range(10):
        a = math.radians(rot - 90 + k * 36)
        rr = r if k % 2 == 0 else r * inner
        pts.append(f'{cx + rr * math.cos(a):.2f},{cy + rr * math.sin(a):.2f}')
    return 'M' + ' L'.join(pts) + 'Z'


def moon_path(cx, cy, r, rot=0, cut=0.62, off=0.42):
    """a crescent: circle r, minus a circle of r*cut shifted by r*off (as an even-odd path, clipped)."""
    return (cx, cy, r, rot, cut, off)


def moon_svg(cx, cy, r, rot, fill, cut=0.78, off=0.42, idx=[0]):
    idx[0] += 1
    i = idx[0]
    return (f'<mask id="m{i}"><circle cx="{cx}" cy="{cy}" r="{r}" fill="#fff"/>'
            f'<circle cx="{cx + r * off * math.cos(math.radians(rot)):.2f}" cy="{cy + r * off * math.sin(math.radians(rot)):.2f}" r="{r * cut:.2f}" fill="#000"/></mask>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" mask="url(#m{i})"/>')


# ---------- the print: one 330 x 330 tile, repeated in a half-drop like a real fabric repeat ----------
random.seed(23)
TILE = 330
motifs = []   # (kind, x, y, size, rot)
cells = [(x, y) for y in range(0, TILE, 110) for x in range(0, TILE, 110)]
kinds = ['moon', 'star', 'dot3', 'star', 'moon', 'small', 'star', 'dot3', 'small']
random.shuffle(kinds)
for (x, y), k in zip(cells, kinds):
    jx, jy = random.uniform(14, 96), random.uniform(14, 96)
    motifs.append((k, x + jx, y + jy, random.uniform(-28, 28)))
# a few tiny dots in the gaps
for _ in range(7):
    motifs.append(('dot', random.uniform(0, TILE), random.uniform(0, TILE), 0))


def motif_svg(k, x, y, rot):
    if k == 'moon':
        return moon_svg(x, y, 19, -35 + rot, GOLD)
    if k == 'star':
        return f'<path d="{star_path(x, y, 12.5, rot)}" fill="{CREAM}" stroke="{CREAM}" stroke-width="3.2" stroke-linejoin="round"/>'
    if k == 'small':
        return f'<path d="{star_path(x, y, 7, rot)}" fill="{GOLD}" stroke="{GOLD}" stroke-width="2" stroke-linejoin="round"/>'
    if k == 'dot3':   # a little four-point twinkle
        return f'<path d="{star_path(x, y, 8.5, rot, inner=0.26).replace("L", "L")}" fill="{CREAM}"/>' if False else (
            f'<path d="M{x} {y - 9} Q{x + 1.6} {y - 1.6} {x + 9} {y} Q{x + 1.6} {y + 1.6} {x} {y + 9} Q{x - 1.6} {y + 1.6} {x - 9} {y} Q{x - 1.6} {y - 1.6} {x} {y - 9}Z" fill="{CREAM}" transform="rotate({rot} {x} {y})"/>')
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.6" fill="{BERRY if random.random() < .45 else CREAM}"/>'


tile = ''.join(motif_svg(*m) for m in motifs)
uses = []
for ty in range(-2, H // TILE + 2):
    for tx in range(-1, W // TILE + 2):
        ox, oy = tx * TILE - 40, ty * TILE + (TILE // 2 if tx % 2 else 0) - 60
        uses.append(f'<use href="#tile" x="{ox}" y="{oy}"/>')
PRINT = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}"><defs><g id="tile">{tile}</g></defs>'
         + ''.join(uses) + '</svg>')

# ---------- the words ----------
FF = f'@font-face{{font-family:F;src:url(file://{FONT});font-weight:100 900}}'
HEAD = f'''<html><head><style>{FF}
html,body{{margin:0;background:transparent}}
.t{{position:absolute;left:96px;font-family:F;color:#fff;font-weight:760;letter-spacing:-.01em;line-height:1;
   font-variation-settings:"SOFT" 100,"WONK" 1,"opsz" 144}}
</style></head><body>
<div class="t" style="top:262px;font-size:262px">Pajama</div>
<div class="t" style="top:520px;font-size:262px;left:100px">Day</div>
</body></html>'''

# ---------- the big moon on the right, with two stars and z z z ----------
MX, MY, MR = 1540, 560, 238
MOON = f'''<html><head><style>{FF}html,body{{margin:0;background:transparent}}
.z{{position:absolute;font-family:F;color:#fff;font-weight:700;font-style:italic;font-variation-settings:"SOFT" 100,"opsz" 144;line-height:1}}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" style="position:absolute;left:0;top:0">
{moon_svg(MX, MY, MR, -32, '#fff', cut=0.80, off=0.44)}
<path d="{star_path(1290, 330, 44, 8)}" fill="#fff" stroke="#fff" stroke-width="14" stroke-linejoin="round"/>
<path d="{star_path(1800, 850, 30, -12)}" fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>
<path d="{star_path(1166, 892, 20, 20)}" fill="#fff" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>
</svg>
<div class="z" style="left:1648px;top:298px;font-size:64px">z</div>
<div class="z" style="left:1702px;top:236px;font-size:84px">z</div>
<div class="z" style="left:1772px;top:156px;font-size:108px">z</div>
</body></html>'''

# the sleepy face: a closed eye and a small smile, pressed into the moon (lines on the lit side of the crescent)
FACE = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}">
<g fill="none" stroke="#fff" stroke-linecap="round">
<path d="M1366 486 Q1394 512 1424 488" stroke-width="10"/>
<path d="M1372 499 L1364 510 M1386 507 L1381 519 M1402 508 L1402 520 M1417 501 L1424 511" stroke-width="5"/>
<path d="M1402 584 Q1418 598 1436 586" stroke-width="8"/>
</g></svg>'''
# a rosy cheek, printed on the moon (colour only)
CHEEK = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}"><circle cx="1370" cy="548" r="20" fill="#fff"/></svg>'''


def render():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = b.new_page(viewport={'width': W, 'height': H})
        for name, doc, kind in (('print', PRINT, 'svg'), ('head', HEAD, 'html'), ('moon', MOON, 'html'), ('face', FACE, 'svg'), ('cheek', CHEEK, 'svg')):
            path = os.path.join(HERE, f'_{name}.{kind}')
            open(path, 'w').write(doc)
            pg.goto('file://' + path); pg.wait_for_timeout(700)
            pg.screenshot(path=os.path.join(HERE, f'{name}.png'), omit_background=True)
        b.close()


if __name__ == '__main__':
    render(); print('layers done')
