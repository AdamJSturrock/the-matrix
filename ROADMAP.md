# Roadmap — The Matrix

**North Star:** Build an open-source, WebGPU-powered living Earth-to-street simulation engine that anyone can run in 30 seconds (`npm install && npm run dev`) with zero API keys, and extend with a self-contained subsystem PR under `src/sim/<domain>/`.

Every milestone below is designed to stay **offline-first**, **floating-origin accurate** (`1.7 m` street level to `24,000 km` orbit), and **MIT-licensed**.

---

## Status Legend

- ✅ **Shipped** — Live in `main` today
- 🔜 **Next Up** — Highest priority for the next release (`v0.2`)
- 🤝 **Open for Contributors** — Clean, self-contained hook ready for a community PR
- 🔬 **Research / Later** — Longer-term architecture milestones

---

## Phase 0 — Living World Foundation (`v0.1` · ✅ Shipped)

Everything already running on `main`:

- ✅ **Floating-Origin 6,371 km Kernel** (`src/core/SimulationKernel.js`, `src/core/CameraRig.js`): Float64 ECEF coordinates pinned to GPU origin `(0, 0, 0)` with logarithmic depth buffer and continuous zoom from `1.7 m` to `24,000 km`.
- ✅ **Astronomy & Live Tides** (`src/sim/astronomy/AstronomySim.js`): True Julian Date, axial tilt, Sun/Moon ephemeris, and M2 lunar + S2 solar equilibrium ocean tides.
- ✅ **Planetary Crust & Atmosphere** (`src/sim/planet/PlanetSystem.js`): True-scale spherical Earth, unit-sphere precision Rayleigh `1.03 R` atmosphere, 0–540 Ma tectonic drift, bathymetry toggle, and 6 km local coastal valley.
- ✅ **Weather & TSL Clouds** (`src/sim/weather/WeatherSim.js`): Global wind/pressure model, Open-Meteo live fetcher with offline fallback, and TSL cloud deck.
- ✅ **Real Procedural Flora & Shared Horizon Culling** (`src/sim/flora/`):
  - Real **WeedsJS** (`v0.15.0`) instanced vineyards, sunflower/rapeseed/wheat plots, shoreline reeds, brambles, and wildflower strips (`WeedsHabitats.js`).
  - Real **ProcThreeTree** (`v2.12.1`) WebGPU forests (`English Oak`, `Scots Pine`, `Silver Birch`, `Monterey Cypress` in `ProcForest.js`).
  - Shared **`180 × 48` radial terrain horizon culler** (`HorizonGrassSystem.js`) hiding grass, crops, trees, and agents behind valley hills, plus a 3D **Horizon Debug** ridge ring.
- ✅ **Multi-Domain Telemetry & God's-Eye HUD** (`src/sim/telemetry/`, `src/ui/Hud.js`): ADS-B flights, AIS ships, Keplerian satellites, ground rovers, Ride-Along camera lock, **God's-Eye Vision Lenses** (`Daylight`, `FLIR Thermal`, `Night Vision`, `Tactical Radar`), and `window.__THE_MATRIX__` scripting API.

---

## Phase 1 — GPU Compute Scale & True Planetary Streaming (`v0.2` · 🔜 Next Up)

Focus: Push the engine from a single anchor valley to **millions of GPU-driven instances** and **land-anywhere planetary terrain**.

| Track | Status | Difficulty | Target Module / Hook | What to Build |
|---|---|---|---|---|
| **WebGPU Compute Horizon & Indirect Foliage** | 🔜 Next Up | Hard / GPU | `src/sim/flora/HorizonGrassSystem.js` | Move the `180×48` horizon sweep and grass/crop frustum+horizon culling into Three.js TSL compute shaders with `IndirectStorageBufferAttribute` (zero per-frame CPU matrix loops; scale to 500k–2M blades at 60 FPS). |
| **CDLOD Quadtree Planet + Land-Anywhere Zoom** | 🔜 Next Up | Hard / GPU | `src/sim/planet/PlanetSystem.js` | Replace the single fixed local valley with a spherical CDLOD quadtree so zooming into *any* latitude/longitude dynamically refines terrain down to sub-meter detail. |
| **Real Earth DEM Tile Provider** | 🤝 Open | Medium | `src/sim/planet/dem/` | Stream AWS Terrarium / GEBCO / SRTM elevation tiles via a pluggable provider (with deterministic procedural fallback when offline). |
| **Hydrology & Tidal Rivers** | 🤝 Open | Medium | `src/sim/hydrology/HydrologySim.js` | Carve highland-to-bay river channels with flowing TSL water shaders that dynamically meet `worldState.astronomy.tideMeters` at the estuary. |
| **Far-Distance Tree & Crowd Impostors** | 🤝 Open | Hard / GPU | `src/sim/flora/impostors/` | Prebake compact relightable normal+albedo KTX2 impostor atlases for `ProcForest` and distant agents so forests render cleanly out to 20+ km in 1 draw call per species. |
| **Vite Bundle Splitting & Performance HUD** | 🤝 Open | Good First Issue | `vite.config.js`, `src/ui/Hud.js` | Split vendored `ProcThreeTree` / `WeedsJS` / `Three.js` chunks via `manualChunks`, add GPU frame-time + draw-call / triangle readouts to the HUD. |

---

## Phase 2 — Real-World Live Feeds & Dynamic Climate (`v0.3` · 🤝 Open)

Focus: Connect the living simulation to real-time public Earth data streams (always opt-in, zero required keys, graceful offline fallback).

| Track | Status | Difficulty | Target Module / Hook | What to Build |
|---|---|---|---|---|
| **Live ADS-B Flight Adapter (OpenSky)** | 🤝 Open | Good First Issue | `src/sim/telemetry/adapters/OpenSkyAdapter.js` | Poll OpenSky Network around the camera bounding box with `AbortController` timeout and feed real aircraft callsigns, altitude, heading, and velocity into `LiveTelemetrySim`. |
| **Real Satellite Orbits (CelesTrak TLE + SGP4)** | 🤝 Open | Good First Issue | `src/sim/telemetry/adapters/CelesTrakAdapter.js` | Fetch ISS, Starlink, NOAA, and GPS TLE sets and propagate real ECEF positions via SGP4. |
| **Live Maritime Vessels (AIS)** | 🤝 Open | Medium | `src/sim/telemetry/adapters/AisAdapter.js` | Optional WebSocket/REST AIS vessel adapter showing real ships, wakes, and shipping lanes. |
| **Earthquakes & Wildfires (USGS + NASA FIRMS)** | 🤝 Open | Good First Issue | `src/sim/telemetry/adapters/HazardAdapter.js` | Plot live seismic rings (USGS GeoJSON) and thermal wildfire hotspots visible in both Daylight and FLIR lenses. |
| **Volumetric TSL Clouds & Precipitation** | 🤝 Open | Hard / GPU | `src/sim/weather/WeatherSim.js` | Upgrade the cloud shell with volumetric raymarched cumulus layers, rain/snow particle sheets, and live wetness/drought stress uniforms driving `WeedsHabitats` & `ProcForest`. |
| **Seasonal Phenology & Snowline** | 🤝 Open | Medium | `src/sim/flora/` | Drive leaf colour, crop maturity/growth stages, and altitude/latitude snow caps from `worldState.astronomy.simDate` + `worldState.weather`. |
| **Eclipses, Planets & Aurora** | 🤝 Open | Medium | `src/sim/astronomy/AstronomySim.js` | Project real solar eclipse umbra/penumbra shadows onto Earth, add bright planets + Milky Way skybox, and render polar aurora curtains driven by solar Kp index. |

---

## Phase 3 — Cities, Infrastructure, Ecology & Audio (`v0.4` · 🤝 Open)

Focus: Bring human civilization and rich ecosystems down to street level.

| Track | Status | Difficulty | Target Module / Hook | What to Build |
|---|---|---|---|---|
| **OSM Buildings & Night City Lights** | 🤝 Open | Medium | `src/sim/cities/CitiesSim.js` | Fetch Overpass/PMTiles building footprints, extrude procedural facades with height/roof variation, and render orbital night-side city glow on `planetRoot`. |
| **Roads, Rail & Traffic** | 🤝 Open | Medium | `src/sim/traffic/TrafficSim.js` | Stream OSM road/rail splines, place bridges across waterways, and run instanced lane-following traffic with headlights at night. |
| **WebGPU Compute Boids & Ecology (100k+)** | 🤝 Open | Hard / GPU | `src/sim/agents/CrowdSim.js` | Port Reynolds bird flocks, ocean fish schools, and grazing herds to WebGPU compute buffers with predator/prey rules and weather-reactive sheltering. |
| **Procedural Spatial Audio** | 🤝 Open | Good First Issue | `src/sim/audio/AudioSim.js` | WebAudio procedural wind (tied to `worldState.weather.windVector`), coastal surf (tied to tide & altitude), forest birdsong, and Doppler aircraft flybys. |

---

## Phase 4 — AI Director, MCP Bridge & Multiplayer (`v0.5+` · 🔬 Research)

Focus: Turn the living world into a shared, scriptable platform for exploration, storytelling, and AI agents.

- 🔬 **MCP World Director Bridge (`tools/mcp-bridge/`)**: Expose `window.__THE_MATRIX__` (`flyTo`, `rideAlong`, `setLens`, `getTelemetrySnapshot`, time/weather controls) over a local WebSocket + MCP server so AI assistants can fly the camera, answer geospatial questions, and direct live cinematic tours.
- 🔬 **URL-Shareable World Bookmarks & Scenarios**: Encode `(lat, lon, altitude, simDate, lens, toggles)` in query params so any view or weather event can be shared with one link.
- 🔬 **Spatial Sharded Multiplayer (`src/sim/multiplayer/`)**: Lightweight WebRTC/WebSocket avatars, shared Ride-Along tours, and collaborative geospatial annotations.
- 🔬 **Alternate Worlds & Mod Packs**: Pluggable planet presets (Mars, Titan, Exoplanets, Historical Earth epochs, Fantasy Biomes) built on the same `SimulationKernel`.

---

## Pick a First Contribution

Want to ship a PR today? These are the cleanest, self-contained starting points:

1. **URL State Permalinks** *(Good First Issue)* — Sync camera lat/lon/altitude, vision lens, and active toggles to URL query parameters in `src/main.js` and `src/core/CameraRig.js`.
2. **USGS Live Earthquake Overlay** *(Good First Issue)* — New `src/sim/telemetry/adapters/UsgsQuakeAdapter.js` pulling public USGS GeoJSON (no API key) with animated surface rings + offline fallback.
3. **CelesTrak Real ISS / Satellite TLEs** *(Good First Issue)* — Plug real orbital elements into `LiveTelemetrySim` so Ride-Along tracks the actual live ISS position.
4. **Hydrology Starter (`src/sim/hydrology/HydrologySim.js`)** *(Medium)* — Carve one valley stream descending from the highland ridge to the SW tidal bay, meeting `worldState.astronomy.tideMeters`.
5. **Procedural WebAudio Ambience (`src/sim/audio/AudioSim.js`)** *(Good First Issue)* — Mute-by-default sound toggle in HUD with altitude-attenuated wind, ocean surf, and birdsong.
6. **GPU Compute Horizon Culling** *(Hard / GPU)* — Move `HorizonGrassSystem`'s `180×48` horizon sweep into a TSL compute shader writing a shared GPU horizon buffer.

---

## Design Guardrails for All PRs

1. **One Subsystem, One Folder:** New features belong in `src/sim/<domain>/` extending `Subsystem` and communicating strictly through `worldState` + `EventBus` (never cross-importing sibling subsystems).
2. **Offline-First Always:** External feeds must use `AbortController` timeouts and fall back cleanly to procedural data so `npm run dev` works on an airplane with zero API keys.
3. **Floating-Origin Discipline:** Global geometry attaches to `planetRoot`, local street/valley geometry to `localRoot`, camera-relative moving beacons to `telemetryRoot`, and celestial visuals to `skyRoot`.
4. **MIT-Compatible Only:** Any vendored or imported code/data must be MIT, Apache-2.0, BSD, or CC0/CC-BY (documented in [`THIRD_PARTY.md`](THIRD_PARTY.md)).
5. **Keep It Fast:** Verify `npm run build` succeeds with zero errors and keep street-level frame times smooth on integrated WebGPU laptops.

Have an idea not on this list? Open a [Subsystem Proposal](.github/ISSUE_TEMPLATE/subsystem-proposal.md) or jump straight into [`CONTRIBUTING.md`](CONTRIBUTING.md)!
