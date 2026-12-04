# Night plot performance (stereo sim 1832x1920 per eye, everything on)

Renderer: llvmpipe (LLVM 20.1.2, 256 bits), Linux. Median frame time over 8 frames, vsync off.

| View | Frame ms | Draw calls | Primitives | Objects | Visible lights |
|---|---:|---:|---:|---:|---:|
| wide (stereo) | 1248.59 | 1852 | 129180 | 2453 | 2 |
| grave (stereo) | 1728.23 | 1652 | 127654 | 2253 | 2 |
| wide (flat 1280x720) | 1191.65 | 1122 | 146253 | 1816 | 2 |

| Feature | Cost, wide (ms) | Cost, grave (ms) | Share of the frame, grave |
|---|---:|---:|---:|
