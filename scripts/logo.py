"""Writes brand/logo.svg and brand/icon.svg: python3 scripts/logo.py. Needs fonttools.
The lettering is Caprasimo as outlines, with a jigsaw piece for the dot of the i. The icon is that piece."""
from pathlib import Path
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
CREAM, HONEY, HONEY_SIDE, SIDE, FELT = '#fff1dc', '#ffbd4a', '#b8661f', '#d08a6e', '#5b3a52'
font = TTFont(ROOT / 'node_modules/@fontsource/caprasimo/files/caprasimo-latin-400-normal.woff')
glyphs, cmap, em = font.getGlyphSet(), font.getBestCmap(), 1000 / font['head'].unitsPerEm


def piece(size, tabs):
    """A jigsaw piece centred on 0, 0. tabs: top, right, bottom, left; 1 is out and -1 is in."""
    t, half, d = 0.105, size / 2, []
    # Along the edge from 0 to 1, and out from it: the same curve as src/sim/Cut.ts.
    curve = [(0.2, 0), (0.5, -t), (0.5 - t, t), (0.5 - 2 * t, 3 * t), (0.5 + 2 * t, 3 * t), (0.5 + t, t), (0.5, -t), (0.8, 0), (1, 0)]
    for k, tab in enumerate(tabs):
        for i, (u, v) in enumerate(curve):
            x, y = u * size - half, -half - v * size * tab
            for _ in range(k):
                x, y = -y, x
            d.append(f'{"C" if i % 3 == 0 else ""}{x:.1f} {y:.1f}')
    return f'M{-half:.1f} {-half:.1f}' + ' '.join(d) + 'Z'


def line(text, x, y, tracking):
    """Outlines for a line of text, and where each letter is."""
    paths, boxes = [], {}
    for c in text:
        name = cmap[ord(c)]
        pen, bounds = SVGPathPen(glyphs, ntos=lambda v: f'{v:.0f}'), BoundsPen(glyphs)
        glyphs[name].draw(TransformPen(pen, (em, 0, 0, -em, x, y)))
        glyphs[name].draw(TransformPen(bounds, (em, 0, 0, -em, x, y)))
        paths.append(pen.getCommands())
        boxes[c] = bounds.bounds
        x += glyphs[name].width * em + tracking
    return ''.join(paths), boxes, x


top, boxes, end = line('P\u0131ece', 0, 0, -6)
dot = boxes['\u0131']
cx, cy = (dot[0] + dot[2]) / 2 + 14, dot[1] - 205
bottom, _, end2 = line('of Me', 0, 0, -6)
bottom, low, _ = line('of Me', (end - end2) / 2 + 20, 830, -6)
xs = [b for box in [*boxes.values(), *low.values()] if box for b in (box[0], box[2])]
left, right, head, foot = min(xs) - 30, max(xs) + 60, cy - 250, 830 + 90
letters = top + bottom
dotted = piece(262, (1, 1, -1, -1))
out = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{left:.0f} {head:.0f} {right - left:.0f} {foot - head:.0f}">
<g stroke-linejoin="round"><path d="{letters}" transform="translate(16 26)" fill="{SIDE}" stroke="{SIDE}" stroke-width="10"/><path d="{letters}" transform="translate(8 13)" fill="{SIDE}" stroke="{SIDE}" stroke-width="10"/><path d="{letters}" fill="{CREAM}"/></g>
<g transform="translate({cx:.0f} {cy:.0f})"><path d="{dotted}" transform="translate(14 24) rotate(-14)" fill="{HONEY_SIDE}"/><path d="{dotted}" transform="translate(7 12) rotate(-14)" fill="{HONEY_SIDE}"/><path d="{dotted}" transform="rotate(-14)" fill="{HONEY}"/></g>
</svg>
'''
(ROOT / 'brand/logo.svg').write_text(out)
big = piece(262, (1, 1, -1, -1))
(ROOT / 'brand/icon.svg').write_text(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs><radialGradient id="felt" cx="0.4" cy="0.32" r="0.85"><stop offset="0" stop-color="#7a4f6e"/><stop offset="1" stop-color="#4a2d43"/></radialGradient><filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="16"/></filter></defs>
<rect width="512" height="512" fill="url(#felt)"/>
<g transform="translate(236 280)"><path d="{big}" transform="translate(26 40) rotate(-14)" fill="#1c0d18" opacity="0.55" filter="url(#blur)"/><path d="{big}" transform="translate(12 21) rotate(-14)" fill="{HONEY_SIDE}"/><path d="{big}" transform="translate(6 11) rotate(-14)" fill="{HONEY_SIDE}"/><path d="{big}" transform="rotate(-14)" fill="{HONEY}"/></g>
</svg>
''')
print(f'logo {right - left:.0f} x {foot - head:.0f}')
