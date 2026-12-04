# Night plot performance (stereo sim 1832x1920 per eye, everything on)

Renderer: llvmpipe (LLVM 20.1.2, 256 bits), Linux. Median frame time over 8 frames, vsync off.

| View | Frame ms | Draw calls | Primitives | Objects | Visible lights |
|---|---:|---:|---:|---:|---:|
| wide (stereo) | 1416.33 | 548 | 168556 | 1258 | 2 |
| grave (stereo) | 1883.47 | 490 | 160996 | 1200 | 2 |
| wide (flat 1280x720) | 1278.49 | 373 | 176168 | 1121 | 2 |

| Feature | Cost, wide (ms) | Cost, grave (ms) | Share of the frame, grave |
|---|---:|---:|---:|
