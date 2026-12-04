STATUS: DONE
The night plot and its Enter VR are now in the browser game you play, in the same build as Play. Play's start screen has a "Look-dev: night plot (with Enter VR)" button, and the night plot's start screen has one back to Play.
In the night plot, the Enter VR button at the bottom puts you in a headset where the crew body stands, at its eye height. Left stick walks wherever you look, right stick snap-turns 30°, and a small fps / frame-ms readout sits over your left wrist (it turns orange when a frame is slower than 72 fps).
See it: Play → "Look-dev: night plot (with Enter VR)" → put on the headset and press Enter VR. On a Quest, open the Play page in its browser; on a PC, use Chrome or Edge with the headset's runtime (Meta Link or SteamVR) running.
No headset: the button reads "VR: no headset", a message says so, and the flat night plot works as usual (night-plot-no-headset-message.png).
No headset was available here, so the captures are the stereo mirror view without a headset: one view per eye side by side, wrist readout raised. Its ms are a software renderer's, not a headset's. A new automated check confirms the links, the no-headset message, the stick walk and the 30° snap turn.
In VR the plot keeps the flat view's colours but not its chunky pixel/dither filter, which only works on a flat screen. Assumption: the browser night plot is the one that was already in Play (cycle 2's layout and lighting); the newer Godot look-dev dressing hasn't been brought across yet (see Questions).
PR: https://github.com/nsmith-gd/resurrectionguys/pull/PRNUM

## Questions
### Should the browser night plot be brought up to the newer look-dev scene?
Context: the night plot you now reach from Play is the browser's own version: open grave, mound, lantern pool, wagon, moon and stars, in the chunky pixel style. The newer look-dev work (moon over the wall, pixel-art textures on every material, the church and yews, the lantern's glow and haze, the swatch board) was built in the Godot version, so it isn't in the browser plot yet.
Options: - Port the newer look-dev scene into the browser night plot, so Play and VR show the reference scene you approved
- Keep the browser night plot as it is and only use it to test VR
Going with: keeping it as it is for this change, because porting the scene is a bigger art task that deserves its own ticket.
Capture: vrsim-stereo-mirror-still-1.png
