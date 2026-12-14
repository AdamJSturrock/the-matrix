# Architecture — The Matrix

This document explains how **The Matrix** achieves jitter-free rendering from **1.7 m street level** to **24,000 km orbital space** while keeping every simulation subsystem completely decoupled and easy to contribute to.

---

## 1. Floating-Origin 6,371 km Coordinate System

Standard 32-bit GPU floats (`float32`) have ~7 significant digits. At Earth's radius (`R_EARTH = 6,371,000 m`), 1 ULP is ~0.5 meters—which causes severe vertex jitter and camera shaking if you move a Three.js `PerspectiveCamera` directly in ECEF coordinates.

The Matrix solves this cleanly in [`src/core/constants.js`](src/core/constants.js) and [`src/core/SimulationKernel.js`](src/core/SimulationKernel.js):

1. **Authoritative positions live in JavaScript `Float64` ECEF meters** (`+X` = 0°E equator, `+Y` = North Pole, `+Z` = 90°W equator).
2. **The Three.js `camera` is always pinned to GPU origin `(0, 0, 0)`**.
3. Before every frame, `kernel.syncFloatingOrigin()` subtracts `camera.ecef` in **Float64** and transforms the delta into the Anchor Site's East-North-Up (ENU) scene basis before writing to `Float32` scene root positions:
   - `roots.planetRoot`: Earth center (`(0,0,0)` ECEF) placed at `ecefToCameraRel({0,0,0}, camECEF)` with `ecefToSceneQuat`. Holds the planetary crust, global ocean shell, cloud deck, Rayleigh atmosphere, and satellite orbital rings.
   - `roots.localRoot`: Anchor site (`anchorECEF`) placed at `ecefToCameraRel(anchorECEF, camECEF)`. Holds the 6 km local valley terrain, local tidal bay, horizon-culled grass, trees, vineyards, and wildlife/human agents—all with local coordinates within `±3,000 m` for sub-millimeter precision.
   - `roots.telemetryRoot`: Centered at `(0, 0, 0)`. `LiveTelemetrySim` computes `(entityECEF - camECEF)` in Float64 on CPU for every aircraft, ship, satellite, and rover, guaranteeing rock-solid precision even during a **Ride-Along** lock on the ISS at 420 km altitude moving at 7.66 km/s.
   - `roots.skyRoot`: Centered at `(0, 0, 0)`. Holds the celestial starfield, Sun disc, and Moon dynamically scaled inside `[camera.near, camera.far]`.
4. **Depth Buffer Precision**: `WebGPURenderer` runs with `logarithmicDepthBuffer: true` paired with altitude-adaptive `near` (`0.25 m` → `25 km`) and `far` (`8,000 km` → `400,000 km`).

---

## 2. Unit-Sphere Precision WebGPU TSL Shaders

Inside `PlanetSystem.js` and `WeatherSim.js`, planetary crust tectonics, bathymetry, clouds, and the `1.03 * R_EARTH` Rayleigh atmosphere shell all evaluate their math on **unit-normalized sphere vectors** (`pUnit = normalize(positionLocal)`):

- Camera position is normalized in `Float64` on CPU and passed as `uCamUnitAndRadius = vec4(camDirECEF, camRadius / R_EARTH)`.
- Every dot product, limb optical depth, sunset terminator band, and 3D tectonic fBM sample operates near `[−1, +1]`, completely eliminating large-coordinate precision artifacts across the entire solar-system scale range.

---

## 3. Fixed-Timestep Simulation Kernel & Blackboard

`SimulationKernel` decouples deterministic simulation physics from variable display refresh rates:

```
requestAnimationFrame(frameDt)
  ├── Fixed-Timestep Accumulator (60 Hz, clamped max 4 substeps)
  │     └── For each enabled subsystem (sorted by priority):
  │           sub.tick(FIXED_DT, worldState)
  ├── cameraRig.update(frameDt)
  ├── kernel.syncFloatingOrigin()
  ├── For each enabled subsystem:
  │     sub.render(renderer, scene, camera, worldState, frameDt)
  ├── renderer.render(scene, camera)
  └── hud.refresh()  <-- pulls live cards from every sub.getTelemetry()
```

### Shared `worldState` Blackboard

Subsystems never import each other directly. Instead, lower-priority subsystems publish read-only state to `worldState`, and higher-priority subsystems consume it:

| Priority | Subsystem | Publishes to `worldState` | Consumes from `worldState` |
|---|---|---|---|
| `10` | `AstronomySim` | `worldState.astronomy` (Sun/Moon ECEF, Julian Date, `tideMeters`) | `simDate`, `camera.(latDeg, lonDeg)` |
| `20` | `PlanetSystem` | `worldState.planet.sampleLocalHeight(x, z)` | `astronomy.sunDirECEF`, `astronomy.tideMeters`, `toggles` |
| `30` | `WeatherSim` | `worldState.weather` (`windVector`, pressure, temp, cloudCover, stormIndex) | `astronomy.sunDirECEF`, `camera.(latDeg, lonDeg)` |
| `40` | `HorizonGrassSystem` | `worldState.flora` (total/visible/culled counts, habitats) | `planet.sampleLocalHeight`, `weather.windVector`, `toggles.horizonCulling` |
| `50` | `LiveTelemetrySim` | `worldState.telemetry` (`entities`, `getEntityById`) | `planet.sampleLocalHeight`, `astronomy.tideMeters`, `toggles.telemetry` |
| `60` | `CrowdSim` | `worldState.agents` (birds, herd, walkers) | `planet.sampleLocalHeight`, `weather.windVector`, `weather.stormIndex` |

---

## 4. Grassworks-Inspired Radial Terrain Horizon Culling

In `src/sim/flora/HorizonGrassSystem.js`, when the viewer moves down to Street (`1.7 m`) or Valley (`140 m`) scale, large patches of grass sit behind rolling hills and ridges.

1. Whenever the camera moves `> 2 m` (or the `Horizon Cull` toggle flips), `HorizonGrassSystem` marches `N_HORIZON_SECTORS = 72` radial azimuthal rays across `sampleLocalHeight(x, z)` to compute the steepest intervening ridge sightline slope `(terrainHeight - camY) / dist` per 5° sector.
2. Each organic PCG-hashed grass/wildflower clump tests its top sightline against its sector's ridge slope and distance; occluded tufts are culled before GPU draw.
3. Live culled percentages stream straight into the HUD so contributors can benchmark culling savings live.

---

## 5. Plug-In Extension Points

- **Real Earth DEM / Bathymetry Tiles**: `planetSystem.registerElevationTileProvider(provider)`
- **Procedural Forests (`ProcThreeTree`)**: `horizonGrassSystem.registerTreeFactory(factoryFn)`
- **Agricultural / Biome Habitat Zones (`WeedsJS`)**: `horizonGrassSystem.registerHabitatZone(zone)`
- **Live Telemetry Feeds (OpenSky / AISStream / CelesTrak)**: `liveTelemetrySim.registerFeedAdapter(adapter)`

---

## 6. WebGPU Compute Upgrade Path

`CrowdSim` and `HorizonGrassSystem` intentionally keep instance descriptors in flat data structures so they can be migrated directly to **Three.js TSL WebGPU Compute Shaders** (`Fn(...).compute(count)` + `storage()` buffers) for:
- 100,000+ GPU-simulated wildlife boids & pedestrians with spatial hash grids
- GPU-side radial horizon heightmap mip-pyramid culling & indirect instanced draws
- GPU shallow-water hydrology & thermal erosion on tectonic continents
