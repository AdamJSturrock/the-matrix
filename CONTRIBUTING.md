# Contributing to The Matrix

Welcome! **The Matrix** is built from day one so individual contributors can own an entire slice of a living planet—from rivers and coral reefs to rail networks, live ADS-B adapters, or WebGPU compute flocks—without wrestling with monolithic engine spaghetti.

---

## Development Setup

```bash
npm install
npm run dev       # Start local Vite dev server (HMR enabled)
npm run build     # Verify production ESNext WebGPU bundle compiles cleanly
npm run preview   # Preview production build locally
```

### Browser Debug Handle

In dev mode, the live engine is exposed on `window.__THE_MATRIX__`:

```js
const { kernel, cameraRig, hud, THREE } = window.__THE_MATRIX__
console.log(kernel.worldState)
cameraRig.applyPreset('leo')
```

---

## Step-by-Step: Add a New Subsystem in 15 Minutes

1. **Create your folder**: `src/sim/<domain>/<Domain>Sim.js`
   (e.g. `src/sim/hydrology/HydrologySim.js` or `src/sim/traffic/TrafficSim.js`).
2. **Extend `Subsystem`**:
   - Choose a unique `id`, readable `label`, and `priority` (see priority table in [`ARCHITECTURE.md`](ARCHITECTURE.md)).
   - Attach global/orbital geometry to `ctx.roots.planetRoot` (in ECEF meters).
   - Attach local street/valley geometry to `ctx.roots.localRoot` (in local meters around `(0, 0, 0)` using `worldState.planet.sampleLocalHeight(x, z)`).
   - Attach camera-relative tracked beacons/vehicles to `ctx.roots.telemetryRoot` using `worldState.anchorFrame.ecefToCameraRel(ecef, worldState.camera.ecef)`.
3. **Publish state & telemetry**:
   - Store domain outputs on `worldState.<id>` inside `tick(dt, worldState)`.
   - Return 2–5 crisp key/value metrics from `getTelemetry()`—the HUD automatically renders a live telemetry card for your subsystem with zero UI edits!
4. **Register in one line** inside `src/main.js`:
   ```js
   kernel.register(new MyDomainSim())
   ```
5. **Respect toggles & offline-first resilience**:
   - Any external network fetch (OpenSky, AIS, OSM, weather, DEM tiles) **must** include an `AbortController` timeout and gracefully fall back to a deterministic procedural simulation so `npm run dev` always works offline with zero API keys.
6. **Clean up GPU memory**:
   - Dispose all geometries, materials, and textures in `dispose()`.

---

## Good First Issues & Ideas

See [`ROADMAP.md`](ROADMAP.md) for the full phased roadmap! Top self-contained tracks ready for PRs:

- **URL State Permalinks (`src/main.js`, `src/core/CameraRig.js`)**: Sync camera lat/lon/altitude, vision lens, and active toggles to URL query params for one-click shareable views.
- **Live Feed Adapters (`src/sim/telemetry/adapters/`)**: Plug in optional live OpenSky Network ADS-B, CelesTrak SGP4 TLEs, USGS Earthquakes, or AISStream vessels via `liveTelemetrySim.registerFeedAdapter()`.
- **Hydrology Subsystem (`src/sim/hydrology/`)**: Carve valley streams draining from highland ridges into the tidal bay, dynamically meeting `worldState.astronomy.tideMeters`.
- **WebGPU Compute Horizon & Foliage (`src/sim/flora/`)**: Port `HorizonGrassSystem`'s `180×48` horizon sweep and grass scatter to pure TSL compute shaders with indirect draws.
- **WebGPU Compute Boids (`src/sim/agents/`)**: Port `CrowdSim`'s Reynolds bird boids to a Three.js TSL compute shader supporting 50,000+ birds at 60 FPS.
- **Real Earth DEM Tile Provider (`src/sim/planet/`)**: Stream AWS Terrarium or GEBCO elevation tiles via `planetSystem.registerElevationTileProvider()`.

---

## Pull Request Checklist

- [ ] Subsystem is self-contained inside `src/sim/<name>/` and extends `Subsystem`
- [ ] Works offline with zero required API keys
- [ ] Respects floating-origin roots (`planetRoot`, `localRoot`, `telemetryRoot`, `skyRoot`)
- [ ] `npm run build` completes with zero errors or warnings
- [ ] Includes concise JSDoc comments and updates the Roadmap table in `README.md` if adding a new domain
