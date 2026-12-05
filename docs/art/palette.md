# Night palette (L0 look dev)

The eight colours of a churchyard night, approved in #35 and used by every material in the
look-dev night plot (main menu → **Look-dev: night plot**). Nothing in the plot uses a colour
outside this list; surface cues only use lighter and darker shades of a material's own colour.

Lightness is CIE L\* on a 0 (black) to 100 (white) scale: **flat** is the colour itself,
**moon** and **lantern** are how it reads as a surface lit only by that light's tint.

| Colour | Hex | Use | Flat | Moon | Lantern |
|---|---|---|---|---|---|
| Night void | `#0b1026` | Sky, fog, deepest shadow; bare iron (shovel blade, wheel rims) | 5 | 3 | 2 |
| Moonlight | `#9fb4e8` | Tint of the moonlight (the key light) | 73 | 54 | 50 |
| Lantern | `#f2a144` | Tint of the lantern light; the lantern glass | 73 | 50 | 58 |
| Churchyard turf | `#34452f` | Grass between graves | 27 | 17 | 16 |
| Grave dirt | `#4b3324` | Dug earth, pit walls, spoil heap, grave mounds, the swatch plinth | 24 | 14 | 16 |
| Coffin wood | `#83502c` | Coffins, wagon, lantern post, shovel shaft | 39 | 25 | 30 |
| Headstone | `#a3a8b0` | Headstones; the boundary wall at a darker shade (×0.72) | 69 | 50 | 48 |
| Shroud linen | `#e2d9c2` | Shrouds, sacks, crew shirts | 87 | 63 | 64 |
| Ghost glow (accent, #115) | `#c4ece0` | The ghost only: its pale semi-transparent veil and faint cold glow | 90 | 66 | 63 |

The monster line-up (#115, `index.html?night&lineup`) adds one accent and nothing else: the ghoul
is turf lifted ×1.75 with grave-dirt rags, the zombie is grey skin (headstone ×0.62) in aged shroud
linen (×0.72, windings ×0.5), and the ghost is the accent, half transparent, with a glow far weaker
than the lantern.

## Materials: one flat colour plus a surface cue

| Material | Colour | Surface cue (drawn in shades of its own colour) | Grain size |
|---|---|---|---|
| Grave dirt | `#4b3324` | Coarse noise: small clods a little lighter and darker, a few dark pebbles | 0.8 m repeat |
| Headstone | `#a3a8b0` | Flat chips: irregular one-tone facets with a darker rim | 0.9 m repeat |
| Coffin wood | `#83502c` | Grain stripes along the plank, dark seams, one knot | 0.6 m repeat |
| Shroud linen | `#e2d9c2` | Plain weave: over/under threads | 0.3 m repeat |
| Churchyard turf | `#34452f` | Faint tufts: short blades a touch lighter and darker | 1.2 m repeat |

The four materials that must read apart in value run dark to light: dirt 14/16, wood 25/30,
stone 50/48, cloth 63/64 (moon/lantern). The grave floor is dirt at ×0.6 so the pit reads darker
than its walls.

The swatch board at the plot's west edge, along the wall, shows the four material cubes twice: one
set out in the moonlight, one set in the lantern's pool. Sheet image:
`.ballast/media/t56/palette-sheet.png`. The palette lives in code as `NightPalette`
(`scripts/art/night_palette.gd`) and for the web scenes in `web/palette.js`.
