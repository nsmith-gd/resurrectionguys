extends CanvasLayer
## Net overlay (F3) and Net Test tuning panel (F4). Lives under the Net autoload, so it
## works in every scene and has the same node path on every peer (its RPCs rely on that).
##
## F3 overlay: role, lobby code, players, ping + packet loss per player, connection
## state, session uptime, corrections (visible snaps), ghost gap.
## F4 panel: simulated latency / jitter / loss sliders (active in a Net Test session)
## and a toggle for "ghost" capsules marking each crewman's latest true (host) position
## next to the smoothed one you see.
##
## Ping/loss: every peer pings the other side 4x a second over an UNRELIABLE channel (so
## loss shows). The host pings each client and shares its table with everyone.

const CrewMotor := preload("res://scripts/game/crew_motor.gd")

const PING_INTERVAL := 0.25
const PING_TIMEOUT_USEC := 1500000
const WINDOW := 80              # pings kept per peer for loss % (20 s)
const SNAP_DIST := 0.75         # a drawn capsule jumping this far in one frame = a correction
const GAP_WINDOW := 2.0         # seconds of ghost-gap history

var overlay_visible := false
var ghosts_on := false
var snaps := 0

var _layer_panel: PanelContainer
var _text: Label
var _tune: PanelContainer
var _tune_note: Label
var _sliders := {}
var _ghost_check: CheckBox

var _ping_t := 0.0
var _seq := 0
var _pending := {}              # peer -> {seq: sent_usec}
var _results := {}              # peer -> Array[bool] (answered?)
var _rtts := {}                 # peer -> Array[float] ms
var _host_table := {}           # from host: peer -> [rtt_ms, loss_pct]
var _last_drawn := {}           # player node id -> last smoothed position
var _gaps: Array = []           # [usec, gap_m] for remote crewmen
var _ghosts := {}               # player instance id -> ghost MeshInstance3D


func _ready() -> void:
	layer = 60
	process_mode = Node.PROCESS_MODE_ALWAYS
	_build_overlay()
	_build_tuning()
	Net.session_started.connect(func(_h): _reset_stats())
	Net.session_ended.connect(func(_r): _reset_stats())


func _reset_stats() -> void:
	_pending.clear()
	_results.clear()
	_rtts.clear()
	_host_table.clear()
	_last_drawn.clear()
	_gaps.clear()
	snaps = 0
	Net.corrections = 0


# --- input --------------------------------------------------------------------------

func _input(event: InputEvent) -> void:
	if not (event is InputEventKey and event.pressed and not event.echo):
		return
	if event.physical_keycode == KEY_F3:
		overlay_visible = not overlay_visible
		_layer_panel.visible = overlay_visible
		get_viewport().set_input_as_handled()
	elif event.physical_keycode == KEY_F4:
		show_tuning(not _tune.visible)
		get_viewport().set_input_as_handled()


func show_tuning(on: bool) -> void:
	_tune.visible = on
	if on:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE # free the mouse to drag sliders
		overlay_visible = true
		_layer_panel.visible = true


## Set the simulated network (Net Test). Also moves the sliders.
func set_lag(latency_ms: float, jitter_ms: float, loss_pct: float) -> void:
	_sliders.latency_ms.value = latency_ms
	_sliders.jitter_ms.value = jitter_ms
	_sliders.loss_pct.value = loss_pct


func set_ghosts(on: bool) -> void:
	_ghost_check.button_pressed = on


# --- ping / loss --------------------------------------------------------------------

func _process(delta: float) -> void:
	var online := Net.in_session and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer
	if online:
		_ping_t -= delta
		if _ping_t <= 0.0:
			_ping_t = PING_INTERVAL
			_send_pings()
	_track_players()
	if _layer_panel.visible:
		_text.text = _compose()
	if _tune.visible:
		_tune_note.text = "Simulation ON for this session." if Net.lag_peer() != null else \
			"Simulation is off: it only runs in a Net Test session\n(main menu > Net Test). Ghosts work anywhere."


func _send_pings() -> void:
	var now := Time.get_ticks_usec()
	var targets: Array = multiplayer.get_peers() if multiplayer.is_server() else [1]
	_seq += 1
	for peer in targets:
		var pend: Dictionary = _pending.get(peer, {})
		# Anything unanswered for too long counts as lost.
		for s in pend.keys():
			if now - int(pend[s]) > PING_TIMEOUT_USEC:
				pend.erase(s)
				_record(peer, false)
		pend[_seq] = now
		_pending[peer] = pend
		_ping.rpc_id(peer, _seq)
	if multiplayer.is_server() and _seq % 4 == 0:
		var table := {}
		for peer in targets:
			table[peer] = [rtt_ms(peer), loss_pct(peer)]
		_share_table.rpc(table)


@rpc("any_peer", "call_remote", "unreliable")
func _ping(seq: int) -> void:
	_pong.rpc_id(multiplayer.get_remote_sender_id(), seq)


@rpc("any_peer", "call_remote", "unreliable")
func _pong(seq: int) -> void:
	var peer := multiplayer.get_remote_sender_id()
	var pend: Dictionary = _pending.get(peer, {})
	if not pend.has(seq):
		return
	var ms := (Time.get_ticks_usec() - int(pend[seq])) / 1000.0
	pend.erase(seq)
	var r: Array = _rtts.get(peer, [])
	r.append(ms)
	if r.size() > 8:
		r.pop_front()
	_rtts[peer] = r
	_record(peer, true)


@rpc("authority", "call_remote", "reliable")
func _share_table(table: Dictionary) -> void:
	_host_table = table


func _record(peer: int, ok: bool) -> void:
	var a: Array = _results.get(peer, [])
	a.append(ok)
	if a.size() > WINDOW:
		a.pop_front()
	_results[peer] = a


## Average round trip to `peer` (ms), or -1 if unknown.
func rtt_ms(peer: int) -> float:
	var r: Array = _rtts.get(peer, [])
	if r.is_empty():
		return -1.0
	var s := 0.0
	for x in r:
		s += x
	return s / r.size()


## One-way packet loss estimate (%) from lost round-trip pings.
func loss_pct(peer: int) -> float:
	var a: Array = _results.get(peer, [])
	if a.size() < 4:
		return 0.0
	var lost := 0
	for ok in a:
		if not ok:
			lost += 1
	var rt := float(lost) / a.size()
	return (1.0 - sqrt(1.0 - rt)) * 100.0


# --- crewmen: snaps, ghost gap, ghosts ---------------------------------------------------

func _players() -> Array:
	var scene := get_tree().current_scene
	if scene == null:
		return []
	var holder := scene.get_node_or_null("Players")
	return holder.get_children() if holder else []


func _track_players() -> void:
	var now := Time.get_ticks_usec()
	var seen := {}
	for p in _players():
		if not (p is Node3D and p.has_method("smoothed_position")):
			continue
		var key: int = p.get_instance_id()
		seen[key] = true
		var drawn: Vector3 = p.smoothed_position()
		if _last_drawn.has(key) and drawn.distance_to(_last_drawn[key]) > SNAP_DIST:
			snaps += 1
		_last_drawn[key] = drawn
		var local: bool = p.has_method("is_local") and p.is_local()
		if not local and Net.in_session:
			_gaps.append([now, drawn.distance_to(p.global_position)])
		_update_ghost(p, key)
	while not _gaps.is_empty() and now - int(_gaps[0][0]) > GAP_WINDOW * 1e6:
		_gaps.pop_front()
	for key in _ghosts.keys():
		if not seen.has(key):
			if is_instance_valid(_ghosts[key]):
				_ghosts[key].queue_free()
			_ghosts.erase(key)
	for key in _last_drawn.keys():
		if not seen.has(key):
			_last_drawn.erase(key)


## The ghost is a child of the crewman's body, whose position is the latest state
## from the host; the coloured capsule you normally see is the smoothed drawing.
func _update_ghost(p: Node3D, key: int) -> void:
	var g: MeshInstance3D = _ghosts.get(key)
	if (g == null or not is_instance_valid(g)) and not ghosts_on:
		return
	if g == null or not is_instance_valid(g):
		g = MeshInstance3D.new()
		g.name = "NetGhost"
		var cm := CapsuleMesh.new()
		cm.radius = CrewMotor.RADIUS * 1.05
		cm.height = CrewMotor.HEIGHT * 1.02
		var m := StandardMaterial3D.new()
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.albedo_color = Color(0.55, 0.95, 1.0, 0.35)
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
		cm.material = m
		g.mesh = cm
		g.position.y = CrewMotor.HEIGHT * 0.5
		g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		p.add_child(g)
		_ghosts[key] = g
	g.visible = ghosts_on


func ghost_gap() -> Vector2:
	## (average, max) metres between a remote crewman's drawn capsule and its true position.
	if _gaps.is_empty():
		return Vector2.ZERO
	var s := 0.0
	var mx := 0.0
	for e in _gaps:
		s += e[1]
		mx = maxf(mx, e[1])
	return Vector2(s / _gaps.size(), mx)


# --- text ---------------------------------------------------------------------------

func stats() -> Dictionary:
	var role := "Offline"
	if Net.in_session:
		role = "Host" if multiplayer.is_server() else "Client"
	var peer := multiplayer.multiplayer_peer
	var state := "Disconnected"
	if peer and not peer is OfflineMultiplayerPeer:
		state = ["Disconnected", "Connecting", "Connected"][peer.get_connection_status()]
	return {
		"role": role,
		"state": state,
		"players": (multiplayer.get_peers().size() + 1) if Net.in_session else 0,
		"rtt_host": rtt_ms(1),
		"loss_host": loss_pct(1),
		"uptime": (Time.get_ticks_usec() - Net.session_started_usec) / 1e6 if Net.in_session else 0.0,
		"corrections": snaps + Net.corrections,
		"gap": ghost_gap(),
	}


func _compose() -> String:
	var s := stats()
	var lines := PackedStringArray()
	var code: Variant = Net.get("lobby_code")
	lines.append("NET  %s   %s" % [s.role, s.state])
	lines.append("lobby code   %s" % (code if code is String and code != "" else "none (direct connect)"))
	lines.append("players      %d" % s.players)
	var t := int(s.uptime)
	lines.append("uptime       %02d:%02d:%02d" % [t / 3600, (t / 60) % 60, t % 60])
	if Net.in_session:
		lines.append("ping / loss")
		if multiplayer.is_server():
			lines.append("  you (host)       -")
			for peer in multiplayer.get_peers():
				lines.append("  peer %-10d %s" % [peer, _fmt(rtt_ms(peer), loss_pct(peer))])
		else:
			lines.append("  host             %s" % _fmt(rtt_ms(1), loss_pct(1)))
			lines.append("  you (%d)" % multiplayer.get_unique_id())
			for peer in _host_table:
				if peer != multiplayer.get_unique_id():
					var v: Array = _host_table[peer]
					lines.append("  peer %-10d %s (to host)" % [peer, _fmt(v[0], v[1])])
	lines.append("corrections  %d   (visible snaps %d, reported %d)" % [s.corrections, snaps, Net.corrections])
	var gap: Vector2 = s.gap
	lines.append("ghost gap    avg %.2f m  max %.2f m" % [gap.x, gap.y])
	var lp := Net.lag_peer()
	if lp:
		lines.append("SIMULATING   +%d ms  ±%d ms jitter  %.1f%% loss  (dropped in %d / out %d)" % [
			Net.lag_settings.latency_ms, Net.lag_settings.jitter_ms, Net.lag_settings.loss_pct,
			lp.dropped_in, lp.dropped_out])
	lines.append("F3 hide  ·  F4 net test panel")
	return "\n".join(lines)


func _fmt(rtt: float, loss: float) -> String:
	return ("%4d ms" % int(rtt) if rtt >= 0.0 else "   - ms") + "  %4.1f%% loss" % loss


# --- UI -----------------------------------------------------------------------------

func _panel_style() -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.02, 0.03, 0.06, 0.82)
	sb.border_color = Color(0.55, 0.95, 1.0, 0.5)
	sb.set_border_width_all(1)
	sb.set_content_margin_all(10)
	return sb


func _build_overlay() -> void:
	_layer_panel = PanelContainer.new()
	_layer_panel.position = Vector2(12, 48)
	_layer_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer_panel.add_theme_stylebox_override("panel", _panel_style())
	_layer_panel.visible = false
	add_child(_layer_panel)
	_text = Label.new()
	var font := SystemFont.new()
	font.font_names = PackedStringArray(["monospace", "Consolas", "DejaVu Sans Mono"])
	_text.add_theme_font_override("font", font)
	_text.add_theme_font_size_override("font_size", 13)
	_text.add_theme_color_override("font_color", Color(0.85, 0.97, 1.0))
	_layer_panel.add_child(_text)


func _build_tuning() -> void:
	_tune = PanelContainer.new()
	_tune.add_theme_stylebox_override("panel", _panel_style())
	_tune.set_anchors_and_offsets_preset(Control.PRESET_CENTER_RIGHT, Control.PRESET_MODE_MINSIZE, 12)
	_tune.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	_tune.custom_minimum_size = Vector2(330, 0)
	_tune.visible = false
	add_child(_tune)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	_tune.add_child(box)
	var title := Label.new()
	title.text = "NET TEST  (F4 to close)"
	box.add_child(title)
	_add_slider(box, "latency_ms", "Latency (added round trip)", 0, 400, 10, " ms")
	_add_slider(box, "jitter_ms", "Jitter", 0, 100, 5, " ms")
	_add_slider(box, "loss_pct", "Packet loss", 0, 20, 0.5, " %")
	var presets := HBoxContainer.new()
	box.add_child(presets)
	for pr in [["Clean", 0, 0, 0], ["Director check", 200, 20, 5], ["Awful", 400, 80, 15]]:
		var b := Button.new()
		b.text = pr[0]
		b.pressed.connect(set_lag.bind(pr[1], pr[2], pr[3]))
		presets.add_child(b)
	_ghost_check = CheckBox.new()
	_ghost_check.text = "Show ghosts (true host position)"
	_ghost_check.toggled.connect(func(on: bool): ghosts_on = on)
	box.add_child(_ghost_check)
	_tune_note = Label.new()
	_tune_note.modulate = Color(1, 1, 1, 0.65)
	box.add_child(_tune_note)


func _add_slider(box: VBoxContainer, key: String, label: String, lo: float, hi: float, step: float, unit: String) -> void:
	var l := Label.new()
	box.add_child(l)
	var s := HSlider.new()
	s.min_value = lo
	s.max_value = hi
	s.step = step
	s.custom_minimum_size = Vector2(300, 18)
	s.value_changed.connect(func(v: float):
		Net.lag_settings[key] = v
		l.text = "%s: %s%s" % [label, str(v) if step < 1.0 else str(int(v)), unit])
	box.add_child(s)
	_sliders[key] = s
	s.value = float(Net.lag_settings.get(key, 0.0))
	l.text = "%s: %s%s" % [label, str(s.value) if step < 1.0 else str(int(s.value)), unit]
