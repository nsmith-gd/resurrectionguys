class_name NightPalette
## The 8-colour night palette (approved in #35, see docs/art/palette.md) as Godot materials.
## Each surface material is one flat palette colour plus a cheap surface cue drawn only in
## lighter/darker shades of that same colour: dirt coarse noise, stone flat chips, wood grain
## stripes, cloth weave (turf gets faint tufts). Cues are small (64 px) generated textures,
## nearest-filtered and mapped in world space, so every box reads at the same scale.

const VOID := Color("#0b1026")    # sky, fog, deepest shadow; also bare iron
const MOON := Color("#9fb4e8")    # moonlight tint
const LANTERN := Color("#f2a144") # lantern light tint and flame
const TURF := Color("#34452f")    # grass between graves
const DIRT := Color("#4b3324")    # dug earth, pit walls, spoil heaps
const WOOD := Color("#83502c")    # coffins, lantern post, cart, wagon, shovel shaft
const STONE := Color("#a3a8b0")   # headstones, boundary wall
const CLOTH := Color("#e2d9c2")   # shrouds, sacks, crew shirts

const CUE_SIZE := 64
## Metres covered by one repeat of each cue (sets the grain size in the world).
const TILE_M := {"dirt": 0.8, "stone": 0.9, "wood": 0.6, "cloth": 0.3, "turf": 1.2}

static var _cache := {}


## A shade of `c`: its HSV value scaled by `f` (hue and saturation kept).
static func shade(c: Color, f: float) -> Color:
	return Color.from_hsv(c.h, c.s, clampf(c.v * f, 0.0, 1.0))


## The cue texture for a material kind ("dirt", "stone", "wood", "cloth", "turf"), drawn from `base`.
static func cue_image(kind: String, base: Color, seed := 11) -> Image:
	var s := CUE_SIZE
	var img := Image.create(s, s, false, Image.FORMAT_RGB8)
	img.fill(base)
	var rng := RandomNumberGenerator.new()
	rng.seed = seed
	match kind:
		"dirt": # coarse noise: 2 px clods a little lighter/darker, a few dark pebbles
			for y in range(0, s, 2):
				for x in range(0, s, 2):
					var w: int = 4 if rng.randf() < 0.3 else 2
					img.fill_rect(Rect2i(x, y, w, 2), shade(base, rng.randf_range(0.78, 1.22)))
			for i in 16:
				img.fill_rect(Rect2i(rng.randi() % s, rng.randi() % s, 3, 2), shade(base, 0.55))
		"stone": # flat chips: irregular flat facets, each one tone, with a darker rim
			for i in 22:
				var c := Vector2(rng.randf() * s, rng.randf() * s)
				var r := rng.randf_range(5.0, 12.0)
				var tone := shade(base, rng.randf_range(0.88, 1.08))
				var rim := shade(base, 0.76)
				var k := rng.randf_range(0.6, 1.0) # squash, so chips aren't round
				var ang := rng.randf() * TAU
				for y in range(int(c.y - r) - 1, int(c.y + r) + 2):
					for x in range(int(c.x - r) - 1, int(c.x + r) + 2):
						var d := (Vector2(x, y) - c).rotated(ang)
						d.y /= k
						var m := absf(d.x) + absf(d.y) * 0.8 # faceted (diamond-ish) chip
						if m <= r:
							img.set_pixel(posmod(x, s), posmod(y, s), rim if m > r - 1.2 else tone)
		"wood": # grain stripes along the plank, a few dark seams and a knot
			for y in s:
				var f := 0.9 + 0.11 * sin(y * 0.55 + sin(y * 0.13) * 2.0) + rng.randf_range(-0.03, 0.03)
				img.fill_rect(Rect2i(0, y, s, 1), shade(base, f))
			for i in 3:
				img.fill_rect(Rect2i(0, rng.randi() % s, s, 1), shade(base, 0.7))
			img.fill_rect(Rect2i(40, 20, 4, 3), shade(base, 0.66))
		"cloth": # plain weave: over/under threads, 2 px squares
			for y in s:
				for x in s:
					var over := ((x >> 1) + (y >> 1)) % 2 == 0
					var edge: int = (x % 2) if over else (y % 2)
					var f: float = (0.95 if edge == 1 else 1.03) if over else (0.88 if edge == 1 else 0.95)
					img.set_pixel(x, y, shade(base, f))
		"turf": # faint tufts: short vertical blades a touch lighter/darker
			for i in 140:
				var x := rng.randi() % s
				var y := rng.randi() % s
				img.fill_rect(Rect2i(x, y, 1, 2 + rng.randi() % 3), shade(base, rng.randf_range(0.8, 1.2)))
	return img


## A lit, matte material: flat `base` colour with the `kind` surface cue, world-mapped.
## `key` caches it (several bases can share a kind, e.g. headstone vs. darker wall stone).
static func material(key: String, kind: String, base: Color) -> StandardMaterial3D:
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(cue_image(kind, base))
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	var t: float = TILE_M.get(kind, 1.0)
	m.uv1_scale = Vector3.ONE / t
	m.roughness = 1.0
	m.metallic_specular = 0.2
	_cache[key] = m
	return m


## Flat, unlit-by-texture material in one palette colour (iron, lantern glass).
static func flat(key: String, base: Color, emissive := 0.0) -> StandardMaterial3D:
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = base
	m.roughness = 1.0
	if emissive > 0.0:
		m.emission_enabled = true
		m.emission = base
		m.emission_energy_multiplier = emissive
	_cache[key] = m
	return m
