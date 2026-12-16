# Sierra Water — adapted source notice

The **Sierra** water style in The Matrix adapts code from **Sierra Water by Rehan**:

- Block: https://patch.gg/rehan/sierra-water
- Author: [Rehan](https://patch.gg/@rehan)
- Licence of the original code: MIT (full text below, reproduced verbatim)

Only Rehan's MIT-licensed source code was adapted. No artwork, textures, foliage atlases, boat
models, sounds, captures, terrain or demo environment from the original block are used or shipped.
The surface atlas is generated at runtime by adapted code; Poly Haven textures and the Patch
messaging helper used by the original demo are not included.

## What was adapted

| Original file | Adapted into | What it provides |
| --- | --- | --- |
| `src/lake-optics.js` | `sierraOptics.js`, `sierraWaterTSL.js` | RGB spectral absorption (0.298, 0.058, 0.044 /m), beam loss 0.22, diffuse loss 0.03, optical-depth formula, refracted sun, multiple-reflection bed-return fit |
| `src/shoal.js` | `sierraOptics.js`, `sierraWaterTSL.js` | Fixed-frequency finite-depth dispersion, shoaling gain, 1.48× steepening cap and waterline damping |
| `src/lake-swell.js` | `sierraOptics.js`, `sierraWaterTSL.js` | Four incommensurate crossing gravity modes, CPU-bounded GPU phases, energy-normalized two-direction blend |
| `src/water.js` | `sierraSurfaceAtlas.js`, `sierraWaterTSL.js` | Procedural periodic surface atlas, scrolled ripple octaves and slope weights, flow-map advection with variance-preserving blend, swash line and contact tint |

## Modifications made for The Matrix

- Rewrote the GLSL `ShaderMaterial` code as Three.js TSL node graphs for the native WebGPU
  renderer, as drop-in water evaluators for the existing spherical, floating-origin planet tiles
  and street-level OpenFreeMap water meshes. No new renderer, passes or dependencies.
- Replaced the screen-space refraction depth with The Matrix data: Terrarium bathymetry (+ live
  tide) for seas and coasts, and a lazily rasterized per-tile shore distance/current field for
  rivers, canals, lakes and ponds (original to The Matrix, `sierraShoreField.js`).
- Replaced the precomputed eikonal shoaling chart with a per-pixel closed-form (Fenton–McKee)
  wavenumber plus the original exact group-velocity gain; amplitude/slope only, no phase bending.
- Rotated the lake modes to follow the live weather wind, snapped every wave vector and atlas
  scale to a 256 m lattice (seamless camera-offset wrap), and replaced the reversal blend with a
  4-second energy-preserving crossfade whenever the wind turns by more than 12°.
- Used deep-water gravity–capillary dispersion in place of the original `spectrum.js`, and the
  lake modes plus scaled atlas octaves in place of the FFT wind spectrum.
- Scaled every optical path by turbidity = 1 / clarity × (1 + 1.2 × storm index), and added a
  Gordon-style deep-water reflectance (diffuse loss as backscatter) for the optically deep veil.
- Replaced the textured gravel bed with a procedural sand/gravel/silt bed and caustics derived
  from the same atlas; kept The Matrix sky, sun glitter, VIIRS night-light reflections,
  streetlight shimmer, storm dimming and tide behaviour.
- Split the atlas generator into a pure data builder and a shared lazily created GPU texture,
  and added Node unit tests.

## Original licence (verbatim)

```
MIT License

Copyright (c) 2026 Rehan and Sierra Water contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
