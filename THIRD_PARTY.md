# Third-Party Licenses & Attribution

**The Matrix** builds on and integrates the following open-source libraries and research inspirations. All vendored source modules retain their original MIT license files inside their respective `src/vendor/` folders.

---

## Vendored Open-Source Code

### 1. WeedsJS (`v0.15.0`, MIT License)
- **Repository**: [maxliebscher/WeedsJS](https://github.com/maxliebscher/WeedsJS)
- **Copyright**: Copyright (c) 2026 maxliebscher
- **License**: MIT ([`src/vendor/weedsjs/LICENSE`](src/vendor/weedsjs/LICENSE))
- **Usage**: Pure `three`-only CPU procedural plant geometry closure (`src/vendor/weedsjs/`) powering [`src/sim/flora/WeedsHabitats.js`](src/sim/flora/WeedsHabitats.js) for instanced hillside vineyards, sunflower/rapeseed/wheat agricultural plots, tidal bay reed beds, bramble hedgerows, and poppy/cornflower/chamomile wildflower strips.

### 2. ProcThreeTree / `threejs-tree-gen` (`v2.12.1`, MIT License)
- **Repository**: [SamG-Coder/ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree)
- **Copyright**: Copyright (c) 2026 SamG-Coder and contributors
- **License**: MIT ([`src/vendor/procthreetree/LICENSE`](src/vendor/procthreetree/LICENSE))
- **Usage**: Procedural Three.js tree growth, procedural bark/foliage DataTexture maps, LOD reduction, and WebGPU TSL material/wind upgrade pipeline (`src/vendor/procthreetree/`) powering [`src/sim/flora/ProcForest.js`](src/sim/flora/ProcForest.js) for cached instanced valley forests (`English Oak`, `Scots Pine`, `Silver Birch`, `Monterey Cypress`).

---

## Adapted Open-Source Code

### Sierra Water (MIT License)
- **Source**: [Sierra Water by Rehan](https://patch.gg/rehan/sierra-water)
- **Copyright**: Copyright (c) 2026 Rehan and Sierra Water contributors
- **License**: MIT, reproduced verbatim in [`src/sim/water/SIERRA_WATER_NOTICE.md`](src/sim/water/SIERRA_WATER_NOTICE.md) and shipped with the site as [`licenses/sierra-water.txt`](public/licenses/sierra-water.txt)
- **Usage**: The selectable **Sierra** water style (`src/sim/water/`). Lake optics (RGB spectral extinction, beam/diffuse loss, refracted sun, bed return), fixed-frequency shoaling, crossing lake swell and the procedural surface atlas / flow-map advection, rewritten as Three.js TSL for the WebGPU planet tiles and street-level rivers and lakes. Only source code is adapted; no artwork, textures, models, sounds or demo environment are used. The notice lists every modification.

---

## Runtime Dependencies

### 3. Three.js (`v0.187.0`, MIT License)
- **Repository**: [mrdoob/three.js](https://github.com/mrdoob/three.js)
- **License**: MIT
- **Usage**: WebGPU renderer (`three/webgpu`), Three Shading Language (`three/tsl`), logarithmic depth buffer, instanced rendering, and core 3D math/geometry primitives.

---

## Architectural & Algorithmic Inspirations

- **[bilawalsidhu/gods-eye-view](https://github.com/bilawalsidhu/gods-eye-view)** (MIT License) — Inspiration for live multi-domain ADS-B/AIS/satellite telemetry, Ride-Along orbital tracking, and God's-Eye optical/sensor vision lenses (`FLIR Thermal`, `Night Vision`, `Tactical Radar`).
- **Grassworks Radial Terrain Horizon Culling** — Algorithmic inspiration for the shared `180 × 48` quadratic-stepped per-sector running max-slope terrain horizon table (`worldState.flora.isHorizonOccluded`) culling grass, crops, trees, and agents behind intervening valley hills.
- **[ZyFou/ProceduralPlanets](https://github.com/ZyFou/ProceduralPlanets)** — Inspiration for spherical planetary terrain and tectonic elevation synthesis.
- **[takram-design-engineering/three-geospatial](https://github.com/takram-design-engineering/three-geospatial)** — Inspiration for physically based planetary atmosphere and Earth-scale geospatial rendering.
- **[Open-Meteo](https://open-meteo.com/)** — Free, open-source weather API used for optional live wind/pressure/temperature synchronization.
