# Night plot performance (stereo sim 1832x1920 per eye, everything on)

Renderer: llvmpipe (LLVM 20.1.2, 256 bits), Linux. Median frame time over 6 frames, vsync off.

| View | Frame ms | Draw calls | Primitives | Objects | Visible lights |
|---|---:|---:|---:|---:|---:|
| wide (stereo) | 1344.49 | 1852 | 129304 | 2515 | 2 |
| grave (stereo) | 1814.77 | 1652 | 127772 | 2312 | 2 |
| wide (flat 1280x720) | 1234.64 | 1122 | 146371 | 1875 | 2 |

| Feature | Cost, wide (ms) | Cost, grave (ms) | Share of the frame, grave |
|---|---:|---:|---:|
| Moon shadows | +492.21 | +661.53 | 36% |
| Glow (lantern bloom) | +188.20 | +0.81 | 0% |
| Height fog | +114.52 | +4.89 | 0% |
| Lantern haze billboard | +149.50 | +74.95 | 4% |
| Contact-shadow quads | +70.42 | +64.82 | 4% |
| Painterly textures | +61.49 | -123.08 | -7% |
| MSAA 4x | +691.13 | +1026.66 | 57% |
| Lantern shadow (omni) | +286.79 | +189.97 | 10% |
