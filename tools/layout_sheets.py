#!/usr/bin/env python3
"""Churchyard layout sheets (#116), from tools/layout_captures.cjs output:
  python3 tools/layout_sheets.py <captures_dir> <out_dir>
One sheet per layout (top-down plan with the measured walks, a wide still, a ground-level still) and a comparison sheet."""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageEnhance

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
info = json.load(open(os.path.join(SRC, 'layouts.json')))
BG, INK, DIM, GOLD, MOON = (11, 16, 38), (226, 217, 194), (154, 147, 127), (242, 161, 68), (159, 180, 232)
F = lambda s, b=False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if b else ''), s)
plen = lambda pts: sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))

def plan(L, size):
    im = Image.open(os.path.join(SRC, f"{L['id']}-top.png")).convert('RGB')
    im = ImageEnhance.Brightness(im).enhance(1.6)
    W = im.width; d = ImageDraw.Draw(im)
    t = L['top']; s = W / t['span']
    P = lambda x, z: ((x - t['cx']) * s + W / 2, (z - t['cz']) * s + W / 2)
    for key, col in (('gateToGrave', GOLD), ('graveToWagon', MOON)):
        pts = [P(*p) for p in L['routes'][key]]
        d.line(pts, fill=col, width=6, joint='curve')
        for q in pts[:1] + pts[-1:]: d.ellipse([q[0] - 9, q[1] - 9, q[0] + 9, q[1] + 9], fill=col)
    def tag(x, z, text, dx=14, dy=-14):
        px, py = P(x, z); f = F(24, True); bb = d.textbbox((px + dx, py + dy), text, font=f)
        d.rectangle([bb[0] - 5, bb[1] - 3, bb[2] + 5, bb[3] + 3], fill=BG); d.text((px + dx, py + dy), text, fill=INK, font=f)
    tag(*L['gate'], 'GATE'); tag(L['grave']['cx'], L['grave']['cz'], 'OPEN GRAVE', 20, -48)
    tag(L['wagon']['cx'], L['wagon']['cz'], 'WAGON', 30, -10); tag(L['church']['x'], L['church']['z'], 'CHURCH', -50, -12)
    x0, y0 = 30, W - 40; d.rectangle([x0 - 10, y0 - 40, x0 + 5 * s + 20, y0 + 14], fill=BG)
    d.line([x0, y0, x0 + 5 * s, y0], fill=INK, width=5); d.text((x0, y0 - 36), '5 m', fill=INK, font=F(22, True))
    d.text((W - 60, 20), 'N ↑', fill=INK, font=F(26, True), anchor='ra')
    return im.resize((size, size), Image.LANCZOS)

def fit(path, w, h):
    im = Image.open(path).convert('RGB'); r = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2; return im.crop((x, y, x + w, y + h))

for k, L in info.items():
    g2g, g2w = plen(L['routes']['gateToGrave']), plen(L['routes']['graveToWagon'])
    S = 900; WW, WH = 1100, 619
    sheet = Image.new('RGB', (40 + S + 30 + WW + 40, 150 + S + 60), BG); d = ImageDraw.Draw(sheet)
    d.text((40, 28), f"Churchyard layout {L['name']}", fill=GOLD, font=F(38, True))
    d.text((40, 84), f"20 graves (one open) · gate → open grave {g2g:.1f} m  ·  open grave → wagon {g2w:.1f} m  ·  index.html?night&layout={k}", fill=INK, font=F(24))
    sheet.paste(plan(L, S), (40, 150))
    d.text((40, 150 + S + 14), 'Top-down plan (brightened). Gold: gate to the open grave. Blue: grave to the wagon. Walking lines round the stones.', fill=DIM, font=F(20))
    x = 40 + S + 30
    sheet.paste(fit(os.path.join(SRC, f'{k}-wide.png'), WW, WH), (x, 150)); d.text((x, 150 + WH + 6), 'Wide', fill=MOON, font=F(22, True))
    gy = 150 + WH + 40; gh = S - WH - 40
    sheet.paste(fit(os.path.join(SRC, f'{k}-ground.png'), WW, gh), (x, gy)); d.text((x, 150 + S + 14), 'Ground level, inside the gate (still 1)', fill=MOON, font=F(22, True))
    sheet.save(os.path.join(OUT, f'layout-{k}-sheet.png'))

# Comparison: the three side by side, plan / wide / ground, with the walks.
C = 760; cmp = Image.new('RGB', (40 + 3 * (C + 24), 140 + C + 30 + 428 * 2 + 120), BG); d = ImageDraw.Draw(cmp)
d.text((40, 28), 'Churchyard layouts A / B / C, side by side', fill=GOLD, font=F(38, True))
for i, (k, L) in enumerate(info.items()):
    x = 40 + i * (C + 24); g2g, g2w = plen(L['routes']['gateToGrave']), plen(L['routes']['graveToWagon'])
    d.text((x, 90), L['name'], fill=INK, font=F(24, True))
    cmp.paste(plan(L, C), (x, 140))
    cmp.paste(fit(os.path.join(SRC, f'{k}-wide.png'), C, 428), (x, 140 + C + 20))
    cmp.paste(fit(os.path.join(SRC, f'{k}-ground.png'), C, 428), (x, 140 + C + 20 + 438))
    d.text((x, 140 + C + 20 + 438 * 2 + 10), f'gate → grave {g2g:.1f} m   grave → wagon {g2w:.1f} m', fill=GOLD, font=F(26, True))
cmp.save(os.path.join(OUT, 'layouts-comparison.png'))
print('sheets saved to', OUT)
