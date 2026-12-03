class_name BuildInfo
extends RefCounted
## Version string shown in the main menu corner.
## Packaged builds carry res://build_info.json, written by build.ps1 / build.sh
## ({"version": "0.1.0", "sha": "abc1234", "config": "Shipping"}).
## Shown as "v<version> (<sha>)". Running from the editor or a plain checkout shows "v<VERSION> (dev)".

static func data() -> Dictionary:
	if FileAccess.file_exists("res://build_info.json"):
		var parsed = JSON.parse_string(FileAccess.get_file_as_string("res://build_info.json").trim_prefix("\uFEFF"))
		if parsed is Dictionary:
			return parsed
	var ver := "0.0.0"
	if FileAccess.file_exists("res://VERSION"):
		ver = FileAccess.get_file_as_string("res://VERSION").strip_edges()
	return {"version": ver, "sha": "dev", "config": "Editor"}


static func text() -> String:
	var d := data()
	var s := "v%s (%s)" % [d.get("version", "?"), d.get("sha", "dev")]
	if d.get("config", "") == "Development":
		s += " debug"
	return s
