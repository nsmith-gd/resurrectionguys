class_name PlayerInput
extends RefCounted
## Registers the player input actions at runtime so they don't depend on
## project.godot edits (keeps merges simple). Call ensure_actions() once.

const KEYS := {
	"move_forward": [KEY_W, KEY_UP],
	"move_back": [KEY_S, KEY_DOWN],
	"move_left": [KEY_A, KEY_LEFT],
	"move_right": [KEY_D, KEY_RIGHT],
	"sprint": [KEY_SHIFT],
	"jump": [KEY_SPACE],
	"grab": [KEY_E],  # also left mouse when empty-handed
	"drop": [KEY_Q],  # also E / right mouse while holding
}
const MOUSE := {
	"primary": MOUSE_BUTTON_LEFT,  # grab when empty-handed, throw when holding
	"secondary": MOUSE_BUTTON_RIGHT,  # drop
}


static func ensure_actions() -> void:
	for action in KEYS:
		if InputMap.has_action(action):
			continue
		InputMap.add_action(action)
		for k in KEYS[action]:
			var ev := InputEventKey.new()
			ev.physical_keycode = k
			InputMap.action_add_event(action, ev)
	for action in MOUSE:
		if InputMap.has_action(action):
			continue
		InputMap.add_action(action)
		var mb := InputEventMouseButton.new()
		mb.button_index = MOUSE[action]
		InputMap.action_add_event(action, mb)
