class_name NightRender
## Night render pass for the look-dev plot (#86), built for the GL Compatibility renderer (the
## web build needs it), which has no SSAO, SSIL or volumetric fog. So:
##   - sky:            a sky shader: deep blue at the horizon to the night void overhead, a moon
##                     disc with a soft halo, and a sparse field of pixel stars
##   - tonemap + glow: Filmic (Godot 4.3 has no AgX) with exposure for a dark screen; glow so the
##                     lantern glass and flame bloom
##   - haze:           a warm billboard haze round the lantern, and cold height fog low on the
##                     ground for the moon's mist (instead of volumetric fog)
##   - contact shadow: soft dark strips (unshaded, alpha only) where things meet the ground, the
##                     wall base and the grave floor's edges (instead of SSAO/SSIL)
## None of it is a light: the plot's only lights stay the Moon and the LanternLight.

const SKY_TOP := Color("#0b1026")      # NightPalette.VOID
const SKY_HORIZON := Color("#2a3b80")  # deep blue behind the wall
const MIST := Color("#1a2448")         # cold ground mist (moon-tinted void)
const MOON_ELEVATION := 7.0           # degrees: where the disc sits in the sky (azimuth = the moon light's)
const CONTACT := 0.55                  # darkest contact-shadow alpha
const CONTACT_REACH := 0.35            # metres a contact shadow spreads out from an edge

const SKY_SHADER := """
shader_type sky;
uniform vec3 top_color : source_color;
uniform vec3 horizon_color : source_color;
uniform vec3 moon_color : source_color;
uniform vec3 moon_dir = vec3(0.0, 0.4, -1.0);
uniform float moon_radius = 0.045;

float hash(vec3 p) {
	p = fract(p * 0.3183099 + 0.1);
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void sky() {
	vec3 d = normalize(EYEDIR);
	float h = clamp(d.y, 0.0, 1.0);
	vec3 col = mix(horizon_color, top_color, pow(h, 0.35));
	if (d.y < 0.0) {
		col = horizon_color * 0.55;
	}
	// Sparse pixel stars, fading out toward the horizon glow.
	vec3 cell = floor(d * 380.0);
	float s = hash(cell);
	if (s > 0.9965) {
		float tw = 0.35 + 0.65 * hash(cell + 7.0);
		col += vec3(0.75, 0.82, 1.0) * tw * smoothstep(0.1, 0.35, d.y);
	}
	// The moon: a flat pale disc with a faint darker mare, and a soft halo.
	vec3 md = normalize(moon_dir);
	float c = dot(d, md);
	float disc = smoothstep(cos(moon_radius), cos(moon_radius * 0.9), c);
	float mare = smoothstep(0.6, 0.0, length(d - md - vec3(0.012, 0.008, 0.0)) / moon_radius) * 0.18;
	float halo = pow(max(c, 0.0), 900.0) * 0.5 + pow(max(c, 0.0), 60.0) * 0.12;
	col += moon_color * halo;
	col = mix(col, moon_color * (1.55 - mare), disc);
	COLOR = col;
}
"""


## Sky, tonemap, glow and mist on `e`. `moon` gives the moon's azimuth for the disc.
static func dress_environment(e: Environment, moon: DirectionalLight3D) -> void:
	var sh := Shader.new()
	sh.code = SKY_SHADER
	var sm := ShaderMaterial.new()
	sm.shader = sh
	sm.set_shader_parameter("top_color", SKY_TOP)
	sm.set_shader_parameter("horizon_color", SKY_HORIZON)
	sm.set_shader_parameter("moon_color", NightPalette.MOON)
	sm.set_shader_parameter("moon_dir", moon_sky_dir(moon))
	var sky := Sky.new()
	sky.sky_material = sm
	e.background_mode = Environment.BG_SKY
	e.sky = sky
	# (Ambient stays the flat blue-black colour from #57: the sky doesn't light the plot.)
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	e.tonemap_exposure = 1.05 # Filmic darkens a little: lift it back to about the #57 values
	e.tonemap_white = 6.0
	e.glow_enabled = true
	e.glow_intensity = 1.0
	e.glow_strength = 1.0
	e.glow_bloom = 0.0
	e.glow_hdr_threshold = 0.9 # only the emissive glass and flame are bright enough to bloom
	e.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	# Cold mist hugging the ground, thinning with height; light aerial fog above.
	e.fog_enabled = true
	e.fog_light_color = MIST
	e.fog_density = 0.02
	e.fog_height = 0.35
	e.fog_height_density = 0.25
	e.fog_sky_affect = 0.15


## Where the moon disc sits: the moon light's azimuth (so shadows agree), lowered to
## MOON_ELEVATION: a low moon, so it shows over the wall in the stills.
static func moon_sky_dir(moon: DirectionalLight3D) -> Vector3:
	var to_moon := moon.global_transform.basis.z if moon.is_inside_tree() else Basis.from_euler(moon.rotation).z
	var flat := Vector2(to_moon.x, to_moon.z).normalized()
	var el := deg_to_rad(MOON_ELEVATION)
	return Vector3(flat.x * cos(el), sin(el), flat.y * cos(el))


## Soft moon shadows: blurred PCF, bias tuned so box faces have no acne.
static func soften_moon(moon: DirectionalLight3D) -> void:
	moon.shadow_bias = 0.04
	moon.shadow_normal_bias = 1.4
	moon.shadow_blur = 1.6
	moon.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	moon.directional_shadow_max_distance = 45.0


## Quality presets (#104). "high" is the look-dev pass above. "vr" keeps the look (the 8-colour
## palette and pixel textures, cold moon against the warm lantern pool, every material) and only
## drops or swaps what costs most when the plot is drawn twice, once per eye:
##   glow            off: a full-screen blur chain per eye. The lantern's haze billboard is a
##                   little stronger instead, so the glass still reads as glowing.
##   lantern shadow  off: an omni light's shadow is six extra depth renders per frame (per eye
##                   pass on the Compatibility renderer). The pool keeps its shape from the
##                   light's own range and falloff; the contact strips stay baked in.
##   moon shadow     one 2048 map over 30 m instead of two 4096 splits over 45 m, cheapest
##                   soft filter, no blur.
##   fog             plain depth fog: no height-fog term, a touch denser to keep the mist.
## Nothing here adds or removes a light: the plot's lights stay the Moon and the LanternLight.
const PRESETS := ["high", "vr"]
const PRESET_NAMES := {"high": "High", "vr": "VR"}
const HAZE_ALPHA := {"high": 0.3, "vr": 0.42}
static var preset := "high"
const VR_BRIGHTNESS := 1.03
const VR_CONTRAST := 1.04
const VR_SATURATION := 1.05


## The preset after `p` (wraps): what Q cycles to.
static func next_preset(p: String) -> String:
	return PRESETS[(PRESETS.find(p) + 1) % PRESETS.size()]


## Applies preset `p` to the plot's render pass. `viewports` are those that draw the plot (the
## root window, and the stereo-sim eyes), whose positional shadow atlas follows the lantern.
static func apply_preset(p: String, e: Environment, moon: DirectionalLight3D, lantern: OmniLight3D, viewports: Array = []) -> void:
	if not PRESETS.has(p):
		push_warning("[NightRender] unknown preset '%s', using high" % p)
		p = "high"
	preset = p
	var vr := p == "vr"
	if e:
		e.glow_enabled = not vr
		e.fog_density = 0.026 if vr else 0.02
		e.fog_height_density = 0.0 if vr else 0.25
		# Soft-light glow also deepens the darks and lifts the lights a little; without it the
		# frame goes flat. A colour adjustment (folded into the tonemap pass) puts that back.
		e.adjustment_enabled = vr
		e.adjustment_brightness = VR_BRIGHTNESS
		e.adjustment_contrast = VR_CONTRAST
		e.adjustment_saturation = VR_SATURATION
	if moon:
		soften_moon(moon)
		if vr:
			moon.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
			moon.directional_shadow_max_distance = 30.0
			moon.shadow_blur = 1.0
	RenderingServer.directional_shadow_atlas_set_size(2048 if vr else 4096, true)
	RenderingServer.directional_soft_shadow_filter_set_quality(
		RenderingServer.SHADOW_QUALITY_SOFT_VERY_LOW if vr else RenderingServer.SHADOW_QUALITY_SOFT_LOW)
	RenderingServer.positional_soft_shadow_filter_set_quality(
		RenderingServer.SHADOW_QUALITY_SOFT_VERY_LOW if vr else RenderingServer.SHADOW_QUALITY_SOFT_LOW)
	if lantern:
		lantern.shadow_enabled = not vr
	for v in viewports:
		if v is Viewport:
			(v as Viewport).positional_shadow_atlas_size = 1024 if vr else 4096


## A warm haze billboard round the lantern glass (child of `at`).
static func lantern_haze(at: Node3D, radius: float) -> MeshInstance3D:
	var g := Gradient.new()
	g.set_color(0, Color(1, 1, 1, 1))
	g.set_color(1, Color(1, 1, 1, 0))
	g.add_point(0.35, Color(1, 1, 1, 0.45))
	var tex := GradientTexture2D.new()
	tex.gradient = g
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(0.5, 0.0)
	tex.width = 128
	tex.height = 128
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.albedo_texture = tex
	m.albedo_color = Color(NightPalette.LANTERN, 0.3)
	m.disable_receive_shadows = true
	var q := QuadMesh.new()
	q.size = Vector2(radius * 2.0, radius * 2.0)
	q.material = m
	var mi := MeshInstance3D.new()
	mi.name = "LanternHaze"
	mi.mesh = q
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	at.add_child(mi)
	return mi


static func _shadow_mat(img: Image) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = Color(0, 0, 0, 1)
	m.albedo_texture = ImageTexture.create_from_image(img)
	m.disable_receive_shadows = true
	m.render_priority = -1
	return m


static func _quad(parent: Node3D, n: String, size: Vector2, xf: Transform3D, img: Image) -> MeshInstance3D:
	var q := QuadMesh.new()
	q.size = size
	q.material = _shadow_mat(img)
	var mi := MeshInstance3D.new()
	mi.name = n
	mi.mesh = q
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.transform = xf
	parent.add_child(mi)
	return mi


## Ground contact shadow round a footprint of w x d metres: darkest at the footprint's edge,
## gone CONTACT_REACH out. Flat on the ground at `centre` (y = ground), turned by `yaw`.
## `hole` (world x/z) is left clear, e.g. an open grave the strip would otherwise hang over.
static func ground_contact(parent: Node3D, centre: Vector3, w: float, d: float, yaw := 0.0, strength := CONTACT, hole := Rect2()) -> MeshInstance3D:
	var m := CONTACT_REACH
	var sw := w + 2.0 * m
	var sd := d + 2.0 * m
	var res := 64
	var img := Image.create(res, res, false, Image.FORMAT_RGBA8)
	for y in res:
		for x in res:
			var px := ((x + 0.5) / res - 0.5) * sw
			var pz := ((y + 0.5) / res - 0.5) * sd
			var dx := maxf(absf(px) - w * 0.5, 0.0)
			var dz := maxf(absf(pz) - d * 0.5, 0.0)
			var t := clampf(1.0 - Vector2(dx, dz).length() / m, 0.0, 1.0)
			if hole.has_area():
				var wp := Vector2(centre.x, centre.z) + Vector2(px, pz).rotated(-yaw)
				if hole.has_point(wp):
					t = 0.0
			img.set_pixel(x, y, Color(1, 1, 1, strength * t * t))
	var xf := Transform3D(Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, -PI * 0.5), centre + Vector3(0, 0.004, 0))
	return _quad(parent, "Contact", Vector2(sw, sd), xf, img)


## Darkening along the inside edges of a pit floor (w x d at `centre`) and up the base of its
## four walls: the grave's floor reads darker at the edges.
static func pit_contact(parent: Node3D, centre: Vector3, w: float, d: float, strength := CONTACT) -> void:
	var m := CONTACT_REACH * 1.3
	var res := 64
	var img := Image.create(res, res, false, Image.FORMAT_RGBA8)
	for y in res:
		for x in res:
			var px := ((x + 0.5) / res) * w
			var pz := ((y + 0.5) / res) * d
			var edge := minf(minf(px, w - px), minf(pz, d - pz))
			var t := clampf(1.0 - edge / m, 0.0, 1.0)
			img.set_pixel(x, y, Color(1, 1, 1, strength * t * t))
	var xf := Transform3D(Basis(Vector3.RIGHT, -PI * 0.5), centre + Vector3(0, 0.004, 0))
	_quad(parent, "PitFloorContact", Vector2(w, d), xf, img)
	# Up each wall from the floor.
	var strip := _fade_up(strength * 0.8)
	var h := CONTACT_REACH * 1.6
	for side in [-1.0, 1.0]:
		# long walls (faces at x = ±w/2, facing inward)
		var bx := Basis(Vector3.UP, -side * PI * 0.5)
		_quad(parent, "PitWallContact", Vector2(d, h), Transform3D(bx, centre + Vector3(side * (w * 0.5 - 0.004), h * 0.5, 0)), strip)
		var bz := Basis(Vector3.UP, 0.0 if side < 0 else PI)
		_quad(parent, "PitWallContact", Vector2(w, h), Transform3D(bz, centre + Vector3(0, h * 0.5, side * (d * 0.5 - 0.004))), strip)


## Vertical darkening up the bottom of a wall face: a strip `length` long, centred at `base`
## (on the ground, against the face), facing `normal`.
static func wall_foot(parent: Node3D, base: Vector3, length: float, normal: Vector3, strength := CONTACT * 0.8) -> void:
	var h := CONTACT_REACH * 1.4
	var b := Basis.looking_at(-normal, Vector3.UP) # quad faces +Z: turn it to face `normal`
	_quad(parent, "WallFoot", Vector2(length, h), Transform3D(b, base + Vector3(0, h * 0.5, 0) + normal * 0.004), _fade_up(strength))


static func _fade_up(strength: float) -> Image:
	var img := Image.create(4, 32, false, Image.FORMAT_RGBA8)
	for y in 32:
		var t := float(y) / 31.0 # 0 at the top row, 1 at the bottom
		for x in 4:
			img.set_pixel(x, y, Color(1, 1, 1, strength * t * t))
	return img
