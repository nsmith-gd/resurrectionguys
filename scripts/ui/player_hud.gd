class_name PlayerHud
extends CanvasLayer
## Minimal greybox HUD: crosshair, grab/carry prompt, stamina bar, controls help.

var player: FirstPersonPlayer

var _cross: ColorRect
var _prompt: Label
var _stamina_bg: ColorRect
var _stamina_fill: ColorRect
var _help: Label
var _click: Label

const BAR_W := 240.0


func _ready() -> void:
	_help = Label.new()
	_help.text = "WASD move · Shift sprint · Space jump\nE / Left click grab · Left click throw · E / Right click drop · Esc free mouse"
	_help.position = Vector2(16, 12)
	_help.modulate = Color(1, 1, 1, 0.7)
	add_child(_help)

	_cross = ColorRect.new()
	_cross.size = Vector2(6, 6)
	_cross.set_anchors_preset(Control.PRESET_CENTER)
	add_child(_cross)

	_prompt = Label.new()
	_prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_prompt.set_anchors_preset(Control.PRESET_CENTER)
	_prompt.size = Vector2(600, 30)
	add_child(_prompt)

	_stamina_bg = ColorRect.new()
	_stamina_bg.color = Color(0, 0, 0, 0.5)
	_stamina_bg.size = Vector2(BAR_W, 8)
	add_child(_stamina_bg)
	_stamina_fill = ColorRect.new()
	_stamina_fill.size = Vector2(BAR_W, 8)
	_stamina_bg.add_child(_stamina_fill)

	_click = Label.new()
	_click.text = "Click to play"
	_click.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_click.size = Vector2(400, 30)
	add_child(_click)


func _process(_delta: float) -> void:
	var vp := get_viewport().get_visible_rect().size
	var c := vp * 0.5
	if player == null or not is_instance_valid(player):
		return
	var carry := player.carry
	var hot := carry.looking_at != null and carry.held == null
	_cross.size = Vector2(12, 12) if hot else Vector2(6, 6)
	_cross.position = c - _cross.size * 0.5
	_cross.color = Color(0.95, 0.77, 0.42) if hot else Color(0.91, 0.89, 0.82, 0.8)

	if player.is_ragdolled:
		_prompt.text = "Flat on your back..."
	elif carry.held:
		_prompt.text = "Carrying %s · Left click throw · E drop" % carry.held.label
	elif carry.looking_at:
		_prompt.text = "E grab %s" % carry.looking_at.label
	else:
		_prompt.text = ""
	_prompt.position = Vector2(c.x - _prompt.size.x * 0.5, c.y + 24)

	var frac := player.stamina / player.stamina_max
	_stamina_bg.position = Vector2(c.x - BAR_W * 0.5, vp.y - 40)
	_stamina_fill.size.x = BAR_W * frac
	_stamina_fill.color = Color(0.64, 0.23, 0.16) if player.exhausted else Color(0.79, 0.7, 0.48)
	_stamina_bg.modulate.a = 0.35 if frac >= 0.999 else 1.0

	_click.visible = Input.mouse_mode != Input.MOUSE_MODE_CAPTURED and not DisplayServer.get_name() == "headless"
	_click.position = Vector2(c.x - 200, c.y - 60)
