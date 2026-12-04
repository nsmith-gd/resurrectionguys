# Art direction: low-poly with painterly pixel-art textures (#81)

The director's preferred look: simple low-poly shapes, dressed in crisp, hand-painted-looking
pixel-art textures, lit by real 3D light. References: the `lowpol-pix` targets (pix3 is closest
for a night churchyard: coursed stone, warm candle pools, chunky texels).

## Rules
- **Shapes stay low-poly.** Boxes, bevels and a few cylinders; silhouette comes from the shapes,
  detail comes from the textures.
- **About 32 texels per metre**, the same everywhere, so pixels read as one size on every surface.
  Ground textures are 64 px over 2 m (same density, fewer visible repeats); props 32 px over 1 m.
- **Nearest filtering on a world-aligned grid** (world triplanar), so neighbouring boxes share one
  pixel grid and nothing blurs up close.
- **Painterly ramps, not gradients.** Each material has a 5-step ramp built from its palette colour.
  Shadows lean cool (toward the moon's blue) and highlights lean warm (toward the lantern), and
  features are flat tone clusters, never smooth shading.
- **Light from the top left.** Blocks, clods and pebbles get a lit top-left pixel row and a
  shadowed bottom-right one, so they read as relief even under flat light.
- **The 8-colour night palette still rules.** Every ramp starts from one of the eight colours. The
  only cross-over is a few moss and lichen pixels (turf colour) on stone.

## Materials
| Material | Pattern |
|---|---|
| Turf | Two-tone painted patches, grass tufts (dark root, mid blade, a few lit tips) |
| Grave dirt | Painted clumps, clods lit on top, light pebbles with a shadow pixel |
| Headstone | Flat faceted stone, faint cracks, pits and glints, a little lichen |
| Boundary wall | Coursed blocks, dark mortar, lit top edges, chips and moss |
| Wood | 8 px planks with a dark seam and lit edge, wandering grain lines, nail heads |
| Linen | Flat fold bands in three tones, sparse thread pixels |

## Where to see it
Main menu → **Look-dev: night plot**. **F5** switches between the painterly pixel-art set (the
default) and the plain L0 surface cues from #56, so the two can be compared in the same light.
F2 still shows the greyscale value check.

Not applied yet to the churchyard game itself (its graves, walls and church are still flat colours).
