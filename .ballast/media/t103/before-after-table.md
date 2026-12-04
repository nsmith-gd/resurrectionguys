# Night plot, stereo sim (2 x 1832x1920), every feature on: before (#102) vs after (#103)

Measured with the gym's report mode (`--gym-perf --perf-report=DIR --perf-quick`), median of 8 frames,
on the cloud's software renderer (llvmpipe, no graphics card). Its milliseconds are about 100x a real
PC's and are limited by pixel fill, not by draw calls, so treat the frame-ms column as "unchanged";
draw calls, objects and primitives are exact and carry over to any machine.

| View | Frame ms before | after | Draw calls before | after | Objects before | after | Primitives before | after |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Wide still (stereo) | 1249 | 1416 | 1,852 | **548** (-70%) | 2,453 | **1,258** (-49%) | 129,180 | 168,556 |
| Over the shoulder at the grave (stereo) | 1728 | 1883 | 1,652 | **490** (-70%) | 2,253 | **1,200** (-47%) | 127,654 | 160,996 |
| Wide still (flat 1280x720) | 1192 | 1279 | 1,122 | **373** (-67%) | 1,816 | **1,121** (-38%) | 146,253 | 176,168 |

Primitives rise by ~30k: the contact shadows are now soft geometry (11k triangles, one draw) instead of 29
textured quads, and merged batches can't be culled piece by piece. On a graphics card that is far cheaper
than the ~1,150 draw calls it saves per stereo frame.
