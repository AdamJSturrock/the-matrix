# THE MATRIX

**An open-source, WebGPU-powered living Earth-to-street simulation engine in your browser.**

Zoom smoothly across **7 orders of magnitude**—from standing at **1.7 m** eye level in a windswept coastal meadow with horizon-culled grass and flocks of birds, up through valley clouds and cruising aircraft, past the **420 km** International Space Station in Low Earth Orbit, all the way out to **12,500 km** orbital space above a true **6,371 km** spherical Earth with unit-sphere precision Rayleigh scattering, live lunar+solar gravitational ocean tides, continental tectonic drift, and real-time multi-domain telemetry.

Built on **Vite + Three.js r187 WebGPU + TSL (Three Shading Language)** with a clean plugin-first `SimulationKernel` so anyone can drop in a new simulation subsystem under `src/sim/<name>/` and register it in **one line**.

---

## Quick Start

```bash
git clone https://github.com/your-org/the-matrix.git
cd the-matrix
npm install
npm run dev
```

Open the local Vite URL in any WebGPU-capable browser (Chrome, Edge, Safari, Firefox Nightly). Three.js r187 automatically falls back to WebGL2 on older browsers.

### Controls

| Input | Action |
|---|---|
| **Left Drag** | Look around (surface) / Orbit globe (space) |
| **Right Drag** or **Shift + Drag** | Pan laterally across terrain |
| **Mouse Wheel** | Logarithmic continuous zoom (`1.7 m` ↔ `24,000 km`) |
| **W A S D / Q E** | Free-fly (hold **Shift** for 3.5× boost) |
| **1 – 5** | Camera presets: `Street (1.7m)`, `Valley (140m)`, `Sky (3.8km)`, `LEO (420km)`, `Orbit (12.5Mm)` |
| **Esc** | Release active Ride-Along camera lock |

---

## Core Architecture & Built-In Subsystems

Every simulation domain lives in its own folder under `src/sim/<name>/`, extends `Subsystem`, writes shared state to `worldState`, and automatically publishes live telemetry cards to the tactical HUD:

```js
kernel
  .register(new AstronomySim())       // Sun-Earth-Moon ephemeris + live gravitational ocean tides
  .register(new PlanetSystem())       // True 6,371 km Earth, tectonic drift, Rayleigh 1.03R atmo, local valley
  .register(new WeatherSim())         // Global wind/pressure fronts + Open-Meteo live fetcher + TSL clouds
  .register(new HorizonGrassSystem()) // Grassworks radial horizon culling + PCG grass + ProcThreeTree/WeedsJS hooks
  .register(new LiveTelemetrySim())   // ADS-B flights, AIS ships, Keplerian satellites, ground rovers + Ride-Along
  .register(new CrowdSim())           // Instanced 3D bird boids, wildlife herds & weather-reactive human agents
```

---

## Subsystem Roadmap

| Domain | Status | Folder / Module | Vision & Next Milestones |
|---|---|---|---|
| **Astronomy** | ✅ Core Live | `src/sim/astronomy/` | True Julian Date, 23.439° axial tilt, Sun/Moon ephemeris → *Next: eclipses, planetary ephemeris, Milky Way skybox* |
| **Tides** | ✅ Core Live | `src/sim/astronomy/` | Equilibrium M2 lunar + S2 solar tidal potential driving live ocean & bay height → *Next: FES2014 harmonic constituents & tidal currents* |
| **Tectonics & Planet** | ✅ Core Live | `src/sim/planet/` | True 6,371 km floating-origin sphere, 0–540 Ma tectonic drift, dry-crust bathymetry toggle, Real Earth scaffold → *Next: CDLOD quadtree + GEBCO/SRTM DEM tile streaming* |
| **Weather & Clouds** | ✅ Core Live | `src/sim/weather/` | Global trade winds/westerlies, Open-Meteo live API + offline fallback, TSL clouds → *Next: volumetric raymarched cumulus & live precipitation shaders* |
| **Hydrology** | 🚧 Planned | `src/sim/hydrology/` | Watershed river networks, alpine snowmelt, coastal wave refraction, and shallow-water GPU flow |
| **Flora & Biomes** | ✅ Core Live | `src/sim/flora/` | Grassworks-inspired radial terrain horizon culling, PCG wildflower/grass scatter, vineyard habitat hook → *Next: full `ProcThreeTree` forest instancing & biome biomes* |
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

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the floating-origin coordinate system and [`CONTRIBUTING.md`](CONTRIBUTING.md) for PR guidelines and good first issues.

---

## Credits & Inspirations

The Matrix stands on the shoulders of extraordinary open-source graphics, geospatial, and simulation projects:

- **[Three.js WebGPU & TSL](https://threejs.org/)** — Next-generation WebGPU renderer and node-based Three Shading Language.
- **[ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree)** — Procedural Three.js trees, relightable depth impostors, and WebGPU forest pipelines.
- **[ZyFou/ProceduralPlanets](https://github.com/ZyFou/ProceduralPlanets)** — Spherical procedural planetary terrain & tectonic elevation inspiration.
- **[WeedsJS](https://github.com/nicklockwood)** / procedural habitat scatter patterns — Organic agricultural rows, vineyard, and micro-flora habitat modeling.
- **[Grassworks](https://github.com/nicklockwood)** / WebGPU Radial Terrain Horizon Culling techniques — Occlusion culling dense foliage behind intervening terrain ridges.
- **[bilawalsidhu/gods-eye-view](https://github.com/bilawalsidhu/gods-eye-view)** (MIT) — Live multi-domain ADS-B aircraft, AIS ships, satellite orbits, and tactical globe telemetry inspiration.
- **[three-geospatial](https://github.com/takram-design-engineering/three-geospatial)** — Physically based planetary atmosphere & geospatial 3D tile architecture.
- **[Open-Meteo](https://open-meteo.com/)** — Free, open-source real-world weather API requiring zero API keys.

---

## License

MIT © 2026 The Matrix Contributors. See [`LICENSE`](LICENSE).
