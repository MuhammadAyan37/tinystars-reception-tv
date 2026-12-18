"""Draws the knitted backdrop of the Ugly Sweater Day slide (assets/sweater-day.jpg).

The whole 1920x1080 screen is red knitting, with two Fair Isle bands, the words UGLY SWEATER DAY knitted
in and a little reindeer sweater on the right. Every square of the chart below is one stitch (12 x 10 px).

    python tools/sweater_backdrop.py            # writes assets/sweater-day.jpg

Needs Playwright with Chrome or Chromium (to turn the drawing into a picture) and Pillow.
"""
import random
CW, CH, COLS, ROWS = 12, 10, 160, 108
R, C, G, Y, S = '#B3202E', '#F4E8D2', '#2B8556', '#EDBE4F', '#7C131F'      # red, cream, green, gold, shadow red
grid = [[R] * COLS for _ in range(ROWS)]
def put(c, r, col):
    if 0 <= c < COLS and 0 <= r < ROWS: grid[r][c] = col
def stamp(rows, c0, r0, col, scale=1):
    for j, line in enumerate(rows):
        for i, ch in enumerate(line):
            if ch == '#':
                for dy in range(scale):
                    for dx in range(scale): put(c0 + i * scale + dx, r0 + j * scale + dy, col)
FONT = {
 'U': ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
 'G': ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
 'L': ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
 'Y': ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
 'S': ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
 'W': ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
 'E': ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
 'A': ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
 'T': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
 'R': ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
 'D': ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
}
FLAKE = ['...#...', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '...#...']
HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']
TREE = ['...#...', '..###..', '..###..', '.#####.', '.#####.', '#######', '#######', '...#...', '...#...']
DEER = ['#.#.#........', '.###.........', '..#..........', '.###.........', '####.........', '..##.......#.',
        '..##########.', '..##########.', '...########..', '...#.#..#.#..', '...#.#..#.#..', '...#.#..#.#..']
def hline(r, col):
    for c in range(COLS): put(c, r, col)
def zigzag(r, col, period=4):
    for c in range(COLS):
        k = c % period
        put(c, r + (0 if k in (0,) else 1 if k in (1, 3) else 2), col) if period == 4 else None
# ---- top band (rows 17-27): lines, then snowflakes and hearts ----
hline(17, C); hline(18, G)
for k, c in enumerate(range(3, COLS - 6, 11)):
    if k % 2 == 0: stamp(FLAKE, c, 19, C)
    else: stamp(HEART, c, 20, Y)
hline(26, G); hline(27, C)
# ---- the words, two stitches per square, with a darker red shadow ----
def word(text, c0, r0, col=C, scale=2):
    for pass_col, off in ((S, 1), (col, 0)):
        c = c0
        for ch in text:
            stamp(FONT[ch], c + off, r0 + off, pass_col, scale); c += 6 * scale
word('UGLY', 6, 31); word('SWEATER', 6, 48); word('DAY', 6, 65)
# ---- bottom band (rows 82-99): reindeer and trees between lines and a zigzag ----
hline(82, C); hline(83, G)
x = 4; k = 0
while x < COLS - 8:
    if k % 2 == 0: stamp(DEER, x, 85, C); put(x, 89, Y); x += 13 + 5     # a gold nose
    else: stamp(TREE, x, 87, G); put(x + 3, 86, Y); x += 7 + 5           # a gold star on top
    k += 1
hline(98, G); hline(99, C)
# ---- a little sweater knitted into the picture (56 x 52 stitches at column 100, row 29) ----
OX, OY = 100, 29
POLY = [(22, 3), (11, 6), (0, 38), (8, 42), (15, 22), (15, 51), (41, 51), (41, 22), (48, 42), (56, 38), (45, 6), (34, 3), (31, 7), (25, 7)]
def inside(px, py, poly=POLY):
    n, hit = len(poly), False
    for i in range(n):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % n]
        if (y1 > py) != (y2 > py) and px < (x2 - x1) * (py - y1) / (y2 - y1) + x1: hit = not hit
    return hit
SW = {(c, r): G for r in range(54) for c in range(57) if inside(c + .5, r + .5)}
RIB = '#E2D2B4'
def body(c): return 15 <= c <= 40
for (c, r) in list(SW):
    col = G
    if r in (9, 16): col = C                                              # yoke: a red band between cream lines
    if 10 <= r <= 15:
        col = R
        z = c % 6                                                         # a cream zigzag across it
        if (r == 14 and z == 0) or (r == 13 and z in (1, 5)) or (r == 12 and z in (2, 4)) or (r == 11 and z == 3): col = C
    if 19 <= r <= 31 and not body(c) and r % 4 == 1 and c % 3 == 1: col = Y   # gold dots down the sleeves
    if 33 <= r <= 37:                                                     # a row of cream diamonds
        z = c % 6
        if (r == 35 and z in (2, 3, 4)) or (r in (34, 36) and z == 3) or (r in (33, 37) and z == 0): col = C
    if body(c):
        if r in (39, 43): col = C
        if r in (40, 41, 42): col = R if not (r == 41 and c % 4 == 1) else Y     # a red stripe with gold dots
        if r >= 47: col = C if c % 2 == 0 else RIB                           # ribbed hem
    elif r >= 37: col = C if (c + r) % 2 == 0 else RIB                       # ribbed cuffs
    if r <= 5 and 21 <= c <= 34: col = C if c % 2 == 0 else RIB              # ribbed collar
    if 6 <= r <= 8 and 23 <= c <= 32: col = C if c % 2 == 0 else RIB
    SW[(c, r)] = col
for j, line in enumerate(DEER):                                            # a reindeer on the chest, with a red nose
    for i, ch in enumerate(line):
        if ch == '#' and (22 + i, 19 + j) in SW: SW[(22 + i, 19 + j)] = C
SW[(22, 23)] = '#D8323F'
for (c, r), col in SW.items():                                             # a darker shadow one stitch down and right
    for d in ((1, 1), (2, 2)):
        if (c + d[0], r + d[1]) not in SW: put(OX + c + d[0], OY + r + d[1], S)
for (c, r), col in SW.items(): put(OX + c, OY + r, col)

# ---- every stitch is a little V of yarn ----
random.seed(4)
def shade(hexcol, k):
    v = [int(hexcol[i:i + 2], 16) for i in (1, 3, 5)]
    return '#%02X%02X%02X' % tuple(max(0, min(255, round(x * k))) for x in v)
out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{COLS * CW}" height="{ROWS * CH}" viewBox="0 0 {COLS * CW} {ROWS * CH}">',
       '<defs><symbol id="s" overflow="visible"><g fill="none" stroke-linecap="round">'
       '<path d="M2.3 -2.8L5.1 6.8M9.7 -2.8L6.9 6.8" stroke="currentColor" stroke-width="4.3"/>'
       '<path d="M1.5 -2.9L4.1 6.2M10.5 -2.9L7.9 6.2" stroke="#fff" stroke-opacity=".17" stroke-width="1.3"/>'
       '<path d="M3.5 -1.6L5.9 6.9M8.5 -1.6L6.1 6.9" stroke="#000" stroke-opacity=".2" stroke-width="1.1"/>'
       '</g></symbol>'
       '<radialGradient id="lt" cx="50%" cy="46%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".07"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".36"/></radialGradient></defs>',
       f'<rect width="100%" height="100%" fill="#4A0A12"/>']
for r in range(-1, ROWS + 1):
    row = grid[max(0, min(ROWS - 1, r))]
    for c in range(COLS):
        col = shade(row[c], 1 + random.uniform(-.045, .045))
        out.append(f'<use href="#s" x="{c * CW}" y="{r * CH}" color="{col}"/>')
out.append('<rect width="100%" height="100%" fill="url(#lt)"/></svg>')

if __name__ == '__main__':
    import io, os, tempfile
    from PIL import Image
    from playwright.sync_api import sync_playwright
    here = os.path.dirname(os.path.abspath(__file__))
    with tempfile.TemporaryDirectory() as tmp:
        svg = os.path.join(tmp, 'knit.svg')
        with open(svg, 'w') as f: f.write('\n'.join(out))
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={'width': COLS * CW, 'height': ROWS * CH})
            page.goto('file://' + svg); page.wait_for_timeout(500)
            png = page.screenshot(clip={'x': 0, 'y': 0, 'width': COLS * CW, 'height': ROWS * CH})
            browser.close()
    dst = os.path.join(here, '..', 'assets', 'sweater-day.jpg')
    Image.open(io.BytesIO(png)).convert('RGB').save(dst, quality=84)
    print('wrote', os.path.normpath(dst), '-', COLS * ROWS, 'stitches')
