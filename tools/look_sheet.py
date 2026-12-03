#!/usr/bin/env python3
"""One-page look sheet for the look-dev night plot: the four camera stills (colour, with a small
greyscale inset), the 8-colour palette strip and the material swatch board.
  python3 tools/look_sheet.py <stills_dir> <material_board.png> <out.png> [caption]
"""
import sys
from PIL import Image, ImageDraw, ImageFont

PALETTE = [("Night void", "#0b1026"), ("Moonlight", "#9fb4e8"), ("Lantern", "#f2a144"),
           ("Turf", "#34452f"), ("Grave dirt", "#4b3324"), ("Coffin wood", "#83502c"),
           ("Headstone", "#a3a8b0"), ("Shroud linen", "#e2d9c2")]
STILLS = [("1", "wide", "Wide over the plot"), ("2", "grave-over-the-shoulder", "Over the shoulder, in the grave"),
          ("3", "lantern", "Lantern pool into moonlight"), ("4", "wagon", "The wagon, body beside it")]


def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    try:
        return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/" + name, size)
    except OSError:
        return ImageFont.load_default()


def fit(im, w, h):
    """Centre-crop `im` to w:h, then scale to w x h (no stretching)."""
    r = w / h
    if im.width / im.height > r:
        cw = int(im.height * r); im = im.crop(((im.width - cw) // 2, 0, (im.width + cw) // 2, im.height))
    else:
        ch = int(im.width / r); im = im.crop((0, (im.height - ch) // 2, im.width, (im.height + ch) // 2))
    return im.resize((w, h), Image.LANCZOS)


def main():
    stills, board_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
    caption = sys.argv[4] if len(sys.argv) > 4 else ""
    W, SW, SH = 1920, 940, 529
    sheet = Image.new("RGB", (W, 1780), (14, 16, 26))
    d = ImageDraw.Draw(sheet)
    d.text((20, 16), "Resurrection Guys: look-dev night plot (L0 look sheet)", font=font(30, True), fill=(232, 226, 210))
    if caption:
        d.text((20, 56), caption, font=font(17), fill=(160, 166, 184))
    y0 = 92
    for i, (n, key, label) in enumerate(STILLS):
        x, y = 20 + (i % 2) * (SW + 20), y0 + (i // 2) * (SH + 48)
        col = fit(Image.open(f"{stills}/still-{n}-{key}-colour.png").convert("RGB"), SW, SH)
        grey = fit(Image.open(f"{stills}/still-{n}-{key}-greyscale.png").convert("RGB"), SW // 4, SH // 4)
        sheet.paste(col, (x, y))
        sheet.paste(grey, (x + SW - SW // 4 - 8, y + 8))
        d.rectangle([x + SW - SW // 4 - 9, y + 7, x + SW - 8, y + 8 + SH // 4], outline=(200, 200, 200))
        d.text((x, y + SH + 8), f"{n}  {label}", font=font(20, True), fill=(232, 226, 210))
        d.text((x + SW - 210, y + SH + 10), "inset: greyscale (F2)", font=font(15), fill=(150, 156, 172))
    y = y0 + 2 * (SH + 48) + 6
    d.text((20, y), "Palette (8 colours)", font=font(20, True), fill=(232, 226, 210))
    cw = (W - 40) // len(PALETTE)
    for i, (name, hx) in enumerate(PALETTE):
        x = 20 + i * cw
        d.rectangle([x, y + 34, x + cw - 8, y + 104], fill=hx)
        d.text((x, y + 110), name, font=font(16, True), fill=(220, 215, 200))
        d.text((x, y + 132), hx, font=font(15), fill=(160, 166, 184))
    y += 170
    d.text((20, y), "Material board: dirt, stone, wood, cloth (left: moonlight, right: lantern)", font=font(20, True), fill=(232, 226, 210))
    board = Image.open(board_path).convert("RGB")
    bh = sheet.height - (y + 34) - 20
    bw = int(board.width * bh / board.height)
    sheet.paste(board.resize((bw, bh), Image.LANCZOS), (20, y + 34))
    notes = ["Lighting: one cool moon, blue-black sky and fill,", "one warm lantern pool (about 4.8 m across).",
             "", "Values (0-100, dark screen):", "grave opening 5-8, moonlit turf 13-15,", "lantern-pool turf 32-37, headstones 57+.",
             "", "In game: main menu > Look-dev: night plot.", "Keys 1-4 snap to these stills, F2 greyscale,", "V over the shoulder, F12 screenshot."]
    for k, line in enumerate(notes):
        d.text((40 + bw, y + 40 + k * 26), line, font=font(18), fill=(200, 200, 212))
    sheet.save(out)


if __name__ == "__main__":
    main()
