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
const GHOST := Color("#c4ece0")   # accent (#115): the ghost's pale veil and cold glow only

const CUE_SIZE := 64
## Metres covered by one repeat of each cue (sets the grain size in the world).
const TILE_M := {"dirt": 0.8, "stone": 0.9, "wood": 0.6, "cloth": 0.3, "turf": 1.2}

## Texture styles (#81). "pixel": the art direction, low-poly boxes with painterly pixel-art
## textures (hand-shaded features, hue-shifted ramps, ~32 texels a metre, nearest-filtered on a
## world-aligned grid so neighbouring boxes share one pixel grid). "cues": the #56 L0 surface cues.
## set_style() swaps every cached material in place, so a scene can flip between them live.
const STYLES := ["pixel", "cues"]
const PIX_SIZE := 32
## Metres covered by one repeat of each pixel texture (32 px), so ~32 texels a metre for most.
const PIX_TILE_M := {"dirt": 2.0, "stone": 1.0, "brick": 1.6, "wood": 1.0, "cloth": 0.5, "turf": 2.0}
## Big ground textures get 64 px (same texel size, a quarter of the visible repeats).
const PIX_SIZES := {"dirt": 64, "turf": 64}

static var style := "pixel"
static var _cache := {}
static var _meta := {} # cache key -> [kind, base] for materials that carry a texture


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
## `world` = false maps the texture on the object instead (a moving body, so it doesn't swim).
static func material(key: String, kind: String, base: Color, world := true) -> StandardMaterial3D:
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS
	m.uv1_triplanar = true
	m.uv1_world_triplanar = world
	m.roughness = 1.0
	m.metallic_specular = 0.2
	_cache[key] = m
	_meta[key] = [kind, base]
	_dress(m, key, kind, base)
	return m


## Switch every textured material made so far (and every later one) to `s` ("pixel" or "cues").
static func set_style(s: String) -> void:
	if not STYLES.has(s) or s == style:
		return
	style = s
	for key in _meta:
		_dress(_cache[key], key, _meta[key][0], _meta[key][1])


static func _dress(m: StandardMaterial3D, key: String, kind: String, base: Color) -> void:
	if style == "pixel":
		var pk := pixel_kind(key, kind)
		m.albedo_texture = ImageTexture.create_from_image(pixel_image(pk, base))
		m.uv1_scale = Vector3.ONE / float(PIX_TILE_M.get(pk, 1.0))
	else:
		m.albedo_texture = ImageTexture.create_from_image(cue_image(kind, base))
		m.uv1_scale = Vector3.ONE / float(TILE_M.get(kind, 1.0))


## In the pixel style the boundary wall is laid in coursed blocks rather than headstone facets.
static func pixel_kind(key: String, kind: String) -> String:
	return "brick" if key == "wall" else kind


# --- painterly pixel art (#81) ----------------------------------------------------------

## A 5-step painterly ramp from `base`: index 0 deepest shadow .. 4 highlight. Shadows lean
## cool (toward the moon's blue), highlights lean warm (toward the lantern), like a painter's
## ramp rather than plain darker/lighter copies.
static func ramp(base: Color) -> Array[Color]:
	var out: Array[Color] = []
	var vs := [0.52, 0.74, 1.0, 1.2, 1.42]
	var shifts := [0.05, 0.025, 0.0, -0.02, -0.04] # + toward blue (0.62), - toward yellow (0.12)
	for k in 5:
		var h := base.h
		var target := 0.62 if shifts[k] > 0.0 else 0.12
		h = lerp_angle(h * TAU, target * TAU, absf(shifts[k]) * 4.0) / TAU
		h = fposmod(h, 1.0)
		var sat := clampf(base.s * (1.12 if k == 1 or k == 3 else 1.0) * (0.85 if k == 4 else 1.0), 0.0, 1.0)
		out.append(Color.from_hsv(h, sat, clampf(base.v * vs[k], 0.0, 1.0)))
	return out


## Tileable value noise in 0..1 on a `cells` x `cells` lattice over an n x n image.
static func _noise(n: int, cells: int, rng: RandomNumberGenerator) -> PackedFloat32Array:
	var g := PackedFloat32Array()
	for i in cells * cells:
		g.append(rng.randf())
	var out := PackedFloat32Array()
	out.resize(n * n)
	var step := float(n) / cells
	for y in n:
		for x in n:
			var fx := x / step
			var fy := y / step
			var x0 := int(fx) % cells
			var y0 := int(fy) % cells
			var x1 := (x0 + 1) % cells
			var y1 := (y0 + 1) % cells
			var tx := smoothstep(0.0, 1.0, fx - floorf(fx))
			var ty := smoothstep(0.0, 1.0, fy - floorf(fy))
			var a := lerpf(g[y0 * cells + x0], g[y0 * cells + x1], tx)
			var b := lerpf(g[y1 * cells + x0], g[y1 * cells + x1], tx)
			out[y * n + x] = lerpf(a, b, ty)
	return out


static func _put(img: Image, x: int, y: int, c: Color) -> void:
	var n := img.get_width()
	img.set_pixel(posmod(x, n), posmod(y, n), c)


## The pixel-art texture for a kind ("dirt", "stone", "brick", "wood", "cloth", "turf").
## Every one tiles; features are drawn as a pixel artist would: flat tone clusters, a lit
## top-left edge and a shadowed bottom-right edge, no smooth gradients.
static func pixel_image(kind: String, base: Color, seed := 81) -> Image:
	var n: int = PIX_SIZES.get(kind, PIX_SIZE)
	var area := (n * n) / (PIX_SIZE * PIX_SIZE) # feature counts scale with the texture's area
	var r := ramp(base)
	var img := Image.create(n, n, false, Image.FORMAT_RGB8)
	var rng := RandomNumberGenerator.new()
	rng.seed = seed + kind.hash() % 1000
	match kind:
		"turf":
			# Two-tone painterly patches, then grass tufts: dark root, mid blade, lit tip.
			var nz := _noise(n, 4 * n / PIX_SIZE + 1, rng)
			for y in n:
				for x in n:
					var v := nz[y * n + x] + rng.randf_range(-0.12, 0.12)
					img.set_pixel(x, y, r[1] if v < 0.4 else r[2])
			for i in 40 * area:
				var x := rng.randi() % n
				var y := rng.randi() % n
				var hgt := 2 + rng.randi() % 3
				var lean := rng.randi_range(-1, 1)
				_put(img, x, y, r[0])
				for k in range(1, hgt):
					_put(img, x + (lean if k == hgt - 1 else 0), y - k, r[2] if k < hgt - 1 else (r[4] if i % 5 == 0 else r[3]))
		"dirt":
			var nz := _noise(n, 4 * n / PIX_SIZE + 1, rng)
			for y in n:
				for x in n:
					var v := nz[y * n + x] + rng.randf_range(-0.1, 0.1)
					img.set_pixel(x, y, r[1] if v < 0.42 else r[2])
			# Clods: 2-3 px lumps, lit on top-left, shadow under.
			for i in 22 * area:
				var x := rng.randi() % n
				var y := rng.randi() % n
				var w := 2 + rng.randi() % 2
				for dx in w:
					_put(img, x + dx, y, r[2])
					_put(img, x + dx, y + 1, r[2])
					_put(img, x + dx, y + 2, r[0])
				_put(img, x, y, r[3])
				_put(img, x + 1, y, r[3])
			# Pebbles: single light pixels with a dark shadow pixel below-right.
			for i in 10 * area:
				var x := rng.randi() % n
				var y := rng.randi() % n
				_put(img, x, y, r[4])
				_put(img, x + 1, y + 1, r[0])
		"stone":
			# Flat facets (Voronoi cells), each one ramp tone; cracks between; speckle.
			var pts: Array[Vector2] = []
			for i in 9:
				pts.append(Vector2(rng.randf() * n, rng.randf() * n))
			var tone := []
			for i in pts.size():
				tone.append([2, 2, 3, 1][rng.randi() % 4])
			for y in n:
				for x in n:
					var best := 1e9
					var second := 1e9
					var bi := 0
					for i in pts.size():
						for oy in [-n, 0, n]:
							for ox in [-n, 0, n]:
								var d := Vector2(x, y).distance_to(pts[i] + Vector2(ox, oy))
								if d < best:
									second = best
									best = d
									bi = i
								elif d < second:
									second = d
					var c: Color = r[tone[bi]]
					if second - best < 0.9:
						c = r[1]
					img.set_pixel(x, y, c)
			for i in 24: # pits and glints
				var x := rng.randi() % n
				var y := rng.randi() % n
				_put(img, x, y, r[1])
				_put(img, x - 1, y - 1, r[4] if i % 3 == 0 else r[3])
			for i in 3: # lichen
				var x := rng.randi() % n
				var y := rng.randi() % n
				var moss := ramp(TURF)
				_put(img, x, y, moss[3])
				_put(img, x + 1, y, moss[2])
				_put(img, x, y + 1, moss[2])
		"brick":
			# Coursed blocks: 8 px courses, blocks 10-16 px, staggered; dark mortar; each block lit
			# along its top, shadowed along its bottom, with chips and a few moss pixels.
			var moss := ramp(TURF)
			img.fill(r[0])
			var y0 := 0
			var row := 0
			while y0 < n:
				var x0 := (row % 2) * 6
				var widths := []
				var total := 0
				while total < n:
					var w := 10 + rng.randi() % 7
					if total + w > n - 6:
						w = n - total
					widths.append(w)
					total += w
				var xs := x0
				for w in widths:
					var t := r[1] if rng.randf() < 0.35 else r[2]
					for yy in range(1, 8):
						for xx in range(1, w):
							var c := t
							if yy == 1:
								c = r[3]
							elif yy == 7:
								c = r[1] if t == r[2] else r[0]
							elif xx == 1:
								c = r[3] if t == r[2] else r[2]
							_put(img, xs + xx, y0 + yy, c)
					for k in 2:
						_put(img, xs + 2 + rng.randi() % maxi(1, w - 3), y0 + 2 + rng.randi() % 4, r[1])
					if rng.randf() < 0.4:
						var mx := xs + 1 + rng.randi() % maxi(1, w - 2)
						_put(img, mx, y0 + 6, moss[2])
						_put(img, mx + 1, y0 + 6, moss[3])
						_put(img, mx, y0 + 5, moss[2])
					xs += w
				y0 += 8
				row += 1
		"wood":
			# Planks 8 px wide running along the grain, a dark seam between, grain streaks,
			# a knot and nail heads.
			for x in n:
				var plank := x / 8
				var px := x % 8
				for y in n:
					var c := r[2]
					if px == 0:
						c = r[0]
					elif px == 1:
						c = r[3]
					else:
						# Grain: broken dark lines running along the plank, wandering a pixel.
						var gx := 4 + int(round(sin(y * 0.2 + plank * 1.7)))
						var gx2 := 6 + int(round(sin(y * 0.15 + plank * 2.9 + 1.0)))
						var on := sin(y * 0.37 + plank * 2.3) > -0.4
						if (px == gx and on) or (px == gx2 and not on and y % 3 != 0):
							c = r[1]
					img.set_pixel(x, y, c)
			for i in 2:
				var kx := 3 + 8 * (rng.randi() % 4)
				var ky := rng.randi() % n
				_put(img, kx, ky, r[0])
				_put(img, kx + 1, ky, r[0])
				_put(img, kx, ky + 1, r[1])
				_put(img, kx + 1, ky - 1, r[1])
			var iron := ramp(STONE)
			for plank in 4:
				for ny in [4, 20]:
					_put(img, plank * 8 + 4, ny, iron[0])
					_put(img, plank * 8 + 3, ny - 1, iron[2])
		"cloth":
			# Coarse linen: flat fold bands in three tones, sparse thread pixels, no checker.
			var nz := _noise(n, 4, rng)
			for y in n:
				for x in n:
					var fold := nz[y * n + x] + rng.randf_range(-0.05, 0.05)
					var lvl := 1 if fold < 0.3 else (2 if fold < 0.72 else 3)
					var c := r[lvl]
					if (x + y * 3) % 7 == 0:
						c = r[lvl - 1]
					img.set_pixel(x, y, c)
		_:
			img.fill(base)
	return img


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
