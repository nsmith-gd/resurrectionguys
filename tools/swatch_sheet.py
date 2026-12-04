#!/usr/bin/env python3
"""Swatch sheet v2 (#90): the 8-colour night palette, then each plot material's painterly pixel
texture beside its cube under moonlight and under the lantern, as rendered in the look-dev plot.
  python3 tools/swatch_sheet.py <swatches_dir from --lookdev --swatches> <out.png> [web_dir]
With web_dir, also writes downscaled copies there for swatches.html.
"""
import os, sys
from PIL import Image, ImageDraw, ImageFont

PALETTE = [("Night void", "#0b1026"), ("Moonlight", "#9fb4e8"), ("Lantern", "#f2a144"),
           ("Turf", "#34452f"), ("Grave dirt", "#4b3324"), ("Coffin wood", "#83502c"),
           ("Headstone", "#a3a8b0"), ("Shroud linen", "#e2d9c2")]
MATS = [("dirt", "Grave dirt", "#4b3324"), ("turf", "Turf", "#34452f"), ("wall", "Boundary wall", "#a3a8b0 x0.72"),
        ("stone", "Headstone", "#a3a8b0"), ("wood", "Coffin wood", "#83502c"), ("cloth", "Shroud linen", "#e2d9c2")]


def font(size, bold=False):
    try:
        return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/" + ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"), size)
    except OSError:
        return ImageFont.load_default()


def main():
    src, out = sys.argv[1], sys.argv[2]
    web = sys.argv[3] if len(sys.argv) > 3 else None
    C, T = 300, 300
    W = 40 + 260 + 3 * (C + 20) + 20
    H = 200 + len(MATS) * (C + 24) + 70
    sheet = Image.new("RGB", (W, H), (11, 16, 38))
    d = ImageDraw.Draw(sheet)
    linen, moon, lantern = (226, 217, 194), (159, 180, 232), (242, 161, 68)
    d.text((40, 20), "Resurrection Guys: night palette, swatch sheet v2", font=font(30, True), fill=linen)
    d.text((40, 60), "8 colours. Painterly pixel-art textures (#81), rendered in the look-dev plot's own light.", font=font(17), fill=linen)
    sw = (W - 80) // 8
    for i, (name, hx) in enumerate(PALETTE):
        x = 40 + i * sw
        d.rectangle([x, 95, x + sw - 8, 140], fill=hx, outline=(60, 66, 90))
        d.text((x, 146), name, font=font(14, True), fill=linen)
        d.text((x, 164), hx, font=font(13), fill=moon)
    y0 = 200
    for j, head in enumerate(["Texture (32 px a metre)", "Under moonlight", "Under the lantern"]):
        d.text((300 + j * (C + 20), y0 - 22), head, font=font(15, True), fill=[linen, moon, lantern][j])
    for i, (k, name, hx) in enumerate(MATS):
        y = y0 + i * (C + 24)
        d.text((40, y + 10), name, font=font(20, True), fill=linen)
        d.text((40, y + 40), "base " + hx, font=font(14), fill=moon)
        tex = Image.open(os.path.join(src, f"tex-{k}.png")).convert("RGB")
        tex = tex.resize((T, T), Image.NEAREST)
        sheet.paste(tex, (300, y))
        for j, l in enumerate(["moon", "lantern"]):
            cube = Image.open(os.path.join(src, f"cube-{k}-{l}.png")).convert("RGB").resize((C, C), Image.LANCZOS)
            sheet.paste(cube, (300 + (j + 1) * (C + 20), y))
            if web:
                cube.save(os.path.join(web, f"cube-{k}-{l}.png"))
        if web:
            Image.open(os.path.join(src, f"tex-{k}.png")).convert("RGB").save(os.path.join(web, f"tex-{k}.png"))
    d.text((40, H - 50), "Palette values this cycle: no changes (old = new for all 8). The lighting pass (#86) has not landed yet.", font=font(15), fill=linen)
    sheet.save(out)


if __name__ == "__main__":
    main()
