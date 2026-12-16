# THE MATRIX

**An open-source, WebGPU-powered living Earth-to-street simulation engine in your browser.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0ea5e9?style=for-the-badge)](https://adamjsturrock.github.io/the-matrix/)
[![CI](https://github.com/AdamJSturrock/the-matrix/actions/workflows/ci.yml/badge.svg)](https://github.com/AdamJSturrock/the-matrix/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e.svg)](LICENSE)

> **Try it live:** https://adamjsturrock.github.io/the-matrix/ · **Want to build a subsystem?** Start with [`ROADMAP.md`](ROADMAP.md) or grab a [`good first issue`](https://github.com/AdamJSturrock/the-matrix/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).

Zoom smoothly across **7 orders of magnitude**—from standing at **1.7 m** eye level in a windswept coastal meadow with horizon-culled grass and flocks of birds, up through valley clouds and cruising aircraft, past the **420 km** International Space Station in Low Earth Orbit, all the way out to **12,500 km** orbital space above a true **6,371 km** spherical Earth with unit-sphere precision Rayleigh scattering, live lunar+solar gravitational ocean tides, continental tectonic drift, and real-time multi-domain telemetry.

Built on **Vite + Three.js r187 WebGPU + TSL (Three Shading Language)** with a clean plugin-first `SimulationKernel` so anyone can drop in a new simulation subsystem under `src/sim/<name>/` and register it in **one line**.

---

## Quick Start

```bash
git clone https://github.com/AdamJSturrock/the-matrix.git
cd the-matrix
npm install
npm run dev
```

Open the local Vite URL in any WebGPU-capable browser (Chrome, Edge, Safari, Firefox Nightly). Three.js r187 automatically falls back to WebGL2 on older browsers.

### Night streetlights

Fly toward a city on the night side of Real Earth with cities enabled. Below 3 km, district glows fade in over the satellite night layer and resolve into blocks, individual bulbs and finally the street-level lamps. The city telemetry shows the number of individual, block and district glows. Counts overlap during transitions.

The renderer groups the lamp sites on loaded road tiles into fixed 96 m blocks and 288 m districts. Each glow represents the combined light of its members. This affects visible halos only. The road material still shades its own pools of light.

### Controls

| Input | Action |
|---|---|
| **Left Drag** | Look around (surface) / Orbit globe (space) |
| **Right Drag** or **Shift + Drag** | Pan laterally across terrain |
| **Mouse Wheel** | Logarithmic continuous zoom (`1.7 m` ↔ `24,000 km`) |
| **W A S D / Q E** | Free-fly (hold **Shift** for 3.5× boost) |
| **1 – 5** | Camera presets: `Street (1.7m)`, `Valley (140m)`, `Sky (3.8km)`, `LEO (420km)`, `Orbit (12.5Mm)` |
| **V** | Cycle God's-Eye Vision Lenses (`Daylight` → `FLIR Thermal` → `Night Vision` → `Tactical Radar`) |
| **Esc** | Release active Ride-Along camera lock |

---

## Core Architecture & Built-In Subsystems

Every simulation domain lives in its own folder under `src/sim/<name>/`, extends `Subsystem`, writes shared state to `worldState`, and automatically publishes live telemetry cards to the tactical HUD:

```js
kernel
  .register(new AstronomySim())       // Sun-Earth-Moon ephemeris + live gravitational ocean tides
  .register(new PlanetSystem())       // True 6,371 km Earth, tectonic drift, Rayleigh 1.03R atmo, local valley
  .register(new WeatherSim())         // Global wind/pressure fronts + Open-Meteo live fetcher + TSL clouds
  .register(new HorizonGrassSystem()) // 180×48 radial terrain horizon culler + debug ridge visualizer + PCG grass
  .register(new WeedsHabitats())      // Vendored WeedsJS vineyards, sunflower/rapeseed/wheat plots, reeds & wildflowers
  .register(new ProcForest())         // Vendored ProcThreeTree WebGPU forests (Oak, Pine, Birch, Monterey Cypress)
  .register(new LiveTelemetrySim())   // ADS-B flights, AIS ships, Keplerian satellites, ground rovers + Ride-Along
  .register(new CrowdSim())           // Horizon-culled 3D bird boids, wildlife herds & weather-reactive human agents
```

### Integrated Highlights
- **WeedsJS Habitats (`src/sim/flora/WeedsHabitats.js`)**: Pure CPU procedural geometry from WeedsJS (`v0.15.0`, MIT) instanced with WebGPU TSL wind sway across hillside vineyards, sunflower/rapeseed/wheat plots, SW tidal bay reed beds, bramble hedgerows, and wildflower strips (`poppy`, `cornflower`, `chamomile`).
- **ProcThreeTree Forests (`src/sim/flora/ProcForest.js`)**: Real procedural WebGPU TSL forests (`v2.12.1`, MIT) generating cached `English Oak`, `Scots Pine`, `Silver Birch`, and `Monterey Cypress` wood+foliage meshes with live `WeatherSim` wind sway and canopy-top horizon culling.
- **Shared Radial Terrain Horizon Culling + Debug Visualizer**: A `180` azimuth × `48` quadratic-stepped running max-slope horizon table (`worldState.flora.isHorizonOccluded(x, z, topY)`) shared across grass, crops, trees, and agents—with live per-category culling counters in the HUD and a 3D **Horizon Debug** ridge ring toggle.
- **God's-Eye Vision Lenses & Scripting API**: Switch live between `Daylight`, `FLIR Thermal`, `Night Vision`, and `Tactical Radar` (zero impact on WebGPU `logarithmicDepthBuffer`), or drive the engine programmatically via `window.__THE_MATRIX__` (`setLens`, `flyTo`, `rideAlong`, `getTelemetrySnapshot`).
- **Sierra Water (`src/sim/water/`)**: Choose **Controls → Water → Sierra** for lake and river optics adapted from [Sierra Water by Rehan](https://patch.gg/rehan/sierra-water) (MIT). It covers spectral RGB extinction, depth-dependent clarity, crossing wind waves with shoaling, swash lines at the shore, bank-parallel river currents and tide-aware estuaries, on real-Earth seas and street-level rivers and lakes. **Clarity** and **Wind Waves** tune it. **Classic** restores the original water. Share links keep the choice (`waterStyle=sierra&clarity=120&waves=80`), and scripts can call `__THE_MATRIX__.setWaterStyle('sierra', { clarity: 1.2 })`.

---

## Subsystem Roadmap

See [`ROADMAP.md`](ROADMAP.md) for the full phased milestone plan (Phase 0 through Phase 4), difficulty tags, and self-contained contributor tracks!

| Domain | Status | Folder / Module | Vision & Next Milestones |
|---|---|---|---|
| **Astronomy** | ✅ Core Live | `src/sim/astronomy/` | True Julian Date, 23.439° axial tilt, Sun/Moon ephemeris → *Next: eclipses, planetary ephemeris, Milky Way skybox* |
| **Tides** | ✅ Core Live | `src/sim/astronomy/` | Equilibrium M2 lunar + S2 solar tidal potential driving live ocean & bay height → *Next: FES2014 harmonic constituents & tidal currents* |
| **Tectonics & Planet** | ✅ Core Live | `src/sim/planet/` | True 6,371 km floating-origin sphere, 0–540 Ma tectonic drift, dry-crust bathymetry toggle, Real Earth scaffold → *Next: CDLOD quadtree + GEBCO/SRTM DEM tile streaming* |
| **Weather & Clouds** | ✅ Core Live | `src/sim/weather/` | Global trade winds/westerlies, Open-Meteo live API + offline fallback, TSL clouds → *Next: volumetric raymarched cumulus & live precipitation shaders* |
| **Hydrology** | 🚧 Planned | `src/sim/hydrology/` | Watershed river networks, alpine snowmelt, coastal wave refraction, and shallow-water GPU flow |
| **Flora & Biomes** | ✅ Core Live | `src/sim/flora/` | Shared `180×48` radial terrain horizon culler + debug visualizer, real **WeedsJS** vineyards/crops/reeds/wildflowers, real **ProcThreeTree** WebGPU forests → *Next: GPU compute culling & seasonal phenology* |
| **Traffic & Roads** | 🚧 Planned | `src/sim/traffic/` | OSM road splines, lane-following traffic simulation, bridges, and intersections |
| **Flights / Ships / Satellites** | ✅ Core Live | `src/sim/telemetry/` | Multi-domain ADS-B, AIS, Keplerian TLE orbits, ground rovers + Ride-Along camera lock → *Next: live OpenSky, AISStream & CelesTrak WebSocket adapters* |
| **Humans & Cities** | 🌱 Foundation | `src/sim/agents/` | Terrain-hugging weather-reactive walkers → *Next: OSM building footprints, procedural streetscapes & daily schedules* |
| **Wildlife** | ✅ Core Live | `src/sim/agents/` | 3D Reynolds bird flocks + grazing valley herds → *Next: WebGPU compute shader boids (100k+ agents) & predator/prey ecology* |
| **Multiplayer** | 🚧 Planned | `src/sim/multiplayer/` | Spatial sharded WebRTC/WebSocket avatars, shared Ride-Along tours & collaborative world editing |

---

## Write & PR a New Subsystem in 15 Minutes

1. Create a folder `src/sim/<your-domain>/<YourDomain>Sim.js` and extend `Subsystem`:

```js
import { Subsystem } from '../../core/Subsystem.js'

export class HydrologySim extends Subsystem {
  constructor() {
    super({ id: 'hydrology', label: 'Hydrology & Rivers', priority: 35 })
  }

  async init(ctx) {
    this.ctx = ctx
    // Access ctx.roots.localRoot, ctx.roots.planetRoot, ctx.worldState, ctx.events
  }

  tick(dt, worldState) {
    // Runs at fixed 60 Hz; read worldState.weather / worldState.astronomy
    worldState.hydrology = { dischargeM3s: 42.5 }
  }

  render(renderer, scene, camera, worldState, frameDt) {
    // Update GPU uniforms or meshes each animation frame
  }

  getTelemetry() {
    // Automatically appears as a live card in the tactical HUD!
    return { 'River Flow': '42.5 m³/s' }
  }

  dispose() {
    // Clean up geometries, materials, and listeners
  }
}
```

2. Register it in **one line** in [`src/main.js`](src/main.js):

```js
import { HydrologySim } from './sim/hydrology/HydrologySim.js'
kernel.register(new HydrologySim())
```

See [`ROADMAP.md`](ROADMAP.md) for prioritized open tracks, [`ARCHITECTURE.md`](ARCHITECTURE.md) for the floating-origin coordinate system, and [`CONTRIBUTING.md`](CONTRIBUTING.md) for PR guidelines.

---

## Credits & Inspirations

The Matrix stands on the shoulders of extraordinary open-source graphics, geospatial, and simulation projects:

- **[Three.js WebGPU & TSL](https://threejs.org/)** (MIT) — Next-generation WebGPU renderer and node-based Three Shading Language.
- **[WeedsJS](https://github.com/maxliebscher/WeedsJS)** (`v0.15.0`, MIT) — Vendored procedural CPU geometry for vineyards, agricultural row crops, shoreline reeds, brambles, and wildflower habitats.
- **[ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree)** (`v2.12.1`, MIT) — Vendored procedural Three.js trees, procedural bark/foliage maps, and WebGPU TSL wind/forest pipelines.
- **[Sierra Water by Rehan](https://patch.gg/rehan/sierra-water)** (MIT) — Lake optics, shoaling, crossing lake swell and surface atlas code adapted for the selectable Sierra water style.
- **[bilawalsidhu/gods-eye-view](https://github.com/bilawalsidhu/gods-eye-view)** (MIT) — Live multi-domain ADS-B aircraft, AIS ships, satellite orbits, tactical globe telemetry, and God's-Eye vision lens inspiration.
- **Grassworks Radial Terrain Horizon Culling** — Algorithmic inspiration for occluding dense foliage, crops, trees, and agents behind intervening terrain ridges.
- **[ZyFou/ProceduralPlanets](https://github.com/ZyFou/ProceduralPlanets)** — Spherical procedural planetary terrain & tectonic elevation inspiration.
- **[three-geospatial](https://github.com/takram-design-engineering/three-geospatial)** — Physically based planetary atmosphere & geospatial 3D tile architecture.
- **[Open-Meteo](https://open-meteo.com/)** — Free, open-source real-world weather API requiring zero API keys.

See [`THIRD_PARTY.md`](THIRD_PARTY.md) for complete third-party license details.

---

## License

MIT © 2026 The Matrix Contributors. See [`LICENSE`](LICENSE).
