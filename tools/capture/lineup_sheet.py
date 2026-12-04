"""Monster line-up sheet (#115): lays out the captures from lineup_sheet.cjs as one image.
Rows: ghoul, zombie, ghost. Columns: moon only, lantern only, greyscale (normal night light).
Run: python3 tools/capture/lineup_sheet.py <dir with the captures>   -> <dir>/lineup-sheet.png
"""
import sys
from PIL import Image, ImageDraw

d = sys.argv[1] if len(sys.argv) > 1 else '.ballast/media/t115'
ROWS = [('ghoul', 'Ghoul: hunched, long arms, 1.2 m'), ('zombie', 'Zombie: burial linen, crew height'), ('ghost', 'Ghost: accent #c4ece0, glow 0.9 vs lantern 22')]
COLS = [('moon', 'Moon only'), ('lantern', 'Lantern only'), ('grey', 'Greyscale (night light)')]
W, H, PAD, TOP, LEFT = 336, 432, 8, 44, 190
sheet = Image.new('RGB', (LEFT + len(COLS) * (W + PAD), TOP + len(ROWS) * (H + PAD)), (11, 16, 38))
dr = ImageDraw.Draw(sheet)
for c, (_, label) in enumerate(COLS):
    dr.text((LEFT + c * (W + PAD) + 8, 16), label, fill=(226, 217, 194))
for r, (name, label) in enumerate(ROWS):
    y = TOP + r * (H + PAD)
    for i, line in enumerate(label.split(': ')):
        dr.text((10, y + H // 2 - 10 + i * 16), line, fill=(242, 161, 68) if i == 0 else (159, 180, 232))
    for c, (key, _) in enumerate(COLS):
        im = Image.open(f'{d}/sheet-{name}-{key}.png').convert('RGB').resize((W, H), Image.NEAREST)
        sheet.paste(im, (LEFT + c * (W + PAD), y))
sheet.save(f'{d}/lineup-sheet.png')
print('saved', f'{d}/lineup-sheet.png')
