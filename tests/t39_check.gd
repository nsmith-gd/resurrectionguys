extends Node
## #39 check: the main menu's corner label shows "v<version> (<sha>)" from build_info.json,
## and falls back to "v<VERSION> (dev)" without it.

const INFO := "res://build_info.json"


func _ready() -> void:
	var ok := true
	var had_info := FileAccess.file_exists(INFO)
	var saved := FileAccess.get_file_as_string(INFO) if had_info else ""
	var ver := FileAccess.get_file_as_string("res://VERSION").strip_edges()

	if had_info:
		DirAccess.remove_absolute(ProjectSettings.globalize_path(INFO))
	ok = await _expect("v%s (dev)" % ver, "no build_info") and ok

	var f := FileAccess.open(INFO, FileAccess.WRITE)
	f.store_string('{"version":"9.8.7","sha":"abc1234","config":"Shipping"}')
	f.close()
	ok = await _expect("v9.8.7 (abc1234)", "with build_info") and ok

	DirAccess.remove_absolute(ProjectSettings.globalize_path(INFO))
	if had_info:
		var r := FileAccess.open(INFO, FileAccess.WRITE)
		r.store_string(saved)
		r.close()
	print("T39 PASS" if ok else "T39 FAIL")
	get_tree().quit(0 if ok else 1)


func _expect(want: String, case_name: String) -> bool:
	var main: Node = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	add_child(main)
	await get_tree().process_frame
	var label := main.find_child("VersionLabel", true, false) as Label
	var got := label.text if label else "<no VersionLabel>"
	main.queue_free()
	await get_tree().process_frame
	print("T39 %s: label=\"%s\" want=\"%s\"" % [case_name, got, want])
	return got == want
