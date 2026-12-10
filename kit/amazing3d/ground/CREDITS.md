# Amazing3D ground surfaces and the code the landscapes forked

The six ground surfaces here are from Poly Haven, CC0 (public domain, https://polyhaven.com/license), downloaded at
1K on 2026-11-14 and saved as WebP (the colour at 1024 px, its OpenGL normal map at 512 px). `studio/land-core.js` tiles
each at the size it was photographed at.

| File | Poly Haven surface | Authors | Real size |
| --- | --- | --- | --- |
| grass.webp, grass-normal.webp | Leafy Grass (leafy_grass) | Charlotte Baglioni | 2 m |
| dirt.webp, dirt-normal.webp | Forest Ground 04 (forest_ground_04) | Rob Tuytel, Rico Cilliers | 3.15 m |
| rock.webp, rock-normal.webp | Mossy Rock (mossy_rock) | Rob Tuytel | 3 m |
| sand.webp, sand-normal.webp | Coast Sand 01 (coast_sand_01) | Rob Tuytel | 15 m |
| mud.webp, mud-normal.webp | Brown Mud 03 (brown_mud_03) | Rob Tuytel | 1.3 m |
| snow.webp, snow-normal.webp | Snow 01 (snow_01) | Rob Tuytel | 2 m |

## Forked code (MIT)

`studio/land-core.js` forks, rewritten for our land in metres with a seeded random:

- THREE.Terrain 3.1.1, https://github.com/IceCreamYou/THREE.Terrain: the Diamond-Square, Fault and Hill generators,
  the feature shapes and the 3 by 3 smooth.
  Copyright (C) 2010-2014 Isaac Sukin. MIT License.
- three.js r186, examples/jsm/objects/Water.js: the mirror water. Copyright 2010-2025 three.js authors. MIT License.
- Simplex noise by Stefan Gustavson (public domain), as carried by THREE.Terrain's noise.js and simplex-noise 4.0.3
  (MIT, Jonas Wagner).

The MIT License: Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction, including without
limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software,
and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
