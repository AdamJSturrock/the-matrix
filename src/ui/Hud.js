import { CAMERA_PRESETS, REAL_EARTH_DESTINATIONS } from '../core/CameraRig.js'
import { formatAltitude, formatLatLon } from '../core/constants.js'

const LAYER_TOGGLES = [
  { key: 'water', label: 'Water' },
  { key: 'cities', label: '3D Cities' },
  { key: 'atmosphere', label: 'Atmosphere' },
  { key: 'clouds', label: 'Clouds' },
  { key: 'telemetry', label: 'Telemetry' },
  { key: 'horizonCulling', label: 'Horizon Cull' },
  { key: 'horizonDebug', label: 'Horizon Debug' },
  { key: 'agents', label: 'Agents' },
]

export const VISION_LENSES = [
  { id: 'daylight', label: 'Daylight', banner: '' },
  { id: 'flir', label: 'FLIR Thermal', banner: 'FLIR // LWIR 8–14μm WHITE-HOT' },
  { id: 'nvg', label: 'Night Vision', banner: 'NVG // GEN-III GREEN PHOSPHOR' },
  { id: 'radar', label: 'Tactical Radar', banner: 'SAR // X-BAND TACTICAL RADAR' },
]

const TIME_SCALES = [
  { label: 'Pause', value: 0 },
  { label: '1×', value: 1 },
  { label: '60×', value: 60 },
  { label: '3600×', value: 3600 },
]

/**
 * Tactical Matrix-meets-NASA HUD bound directly to `SimulationKernel` & `CameraRig`.
 * Automatically renders live telemetry cards for every registered subsystem.
 */
export class Hud {
  constructor(rootEl, kernel, cameraRig) {
    this.rootEl = rootEl
    this.kernel = kernel
    this.cameraRig = cameraRig
    this._lastUpdateMs = 0
    this._entityFilter = 'all'
    this._els = {}
    this._viewportEl = document.getElementById('viewport')
    this._lensOverlayEl = document.getElementById('lens-overlay')

    this._renderShell()
    this._renderLensOverlay()
    this._bindInteractions()
    this.setLens(this.kernel.worldState.visionLens || 'daylight', false)
    this.refresh(true)
  }

  _renderLensOverlay() {
    if (!this._lensOverlayEl) return
    this._lensOverlayEl.innerHTML = `
      <div class="lens-scanlines"></div>
      <div class="lens-vignette"></div>
      <div class="lens-radar-rings"></div>
      <div class="lens-radar-sweep"></div>
      <div class="lens-reticle"><div class="lens-reticle-ring"></div></div>
      <div class="lens-tag" data-lens-tag></div>
    `
    this._lensTagEl = this._lensOverlayEl.querySelector('[data-lens-tag]')
  }

  setLens(lensId, emit = true) {
    const def = VISION_LENSES.find((l) => l.id === lensId) ?? VISION_LENSES[0]
    this.kernel.worldState.visionLens = def.id
    if (this._viewportEl) this._viewportEl.dataset.lens = def.id
    if (this._lensOverlayEl) this._lensOverlayEl.dataset.lens = def.id
    if (this._lensTagEl) this._lensTagEl.textContent = def.banner
    if (emit) {
      this.kernel.events.emit('vision:lensChanged', { lens: def.id })
    }
    this.refresh(true)
    return def.id
  }

  _renderShell() {
    this.rootEl.innerHTML = `
      <header class="hud-panel hud-topbar">
        <div class="brand-group">
          <span class="brand-dot"></span>
          <span class="brand-title">THE MATRIX</span>
          <span class="brand-badge" data-el="backend">WebGPU</span>
        </div>
        <div class="topbar-metrics">
          <div class="metric-chip">
            <span class="metric-label">Altitude</span>
            <span class="metric-value accent" data-el="altitude">140.0 m</span>
          </div>
          <div class="metric-chip">
            <span class="metric-label">Coordinates</span>
            <span class="metric-value" data-el="coords">--</span>
          </div>
          <div class="metric-chip">
            <span class="metric-label">Ocean Tide</span>
            <span class="metric-value cyan" data-el="tide">+0.00 m</span>
          </div>
          <div class="metric-chip">
            <span class="metric-label">Solar Elev</span>
            <span class="metric-value amber" data-el="sun">--</span>
          </div>
          <div class="metric-chip">
            <span class="metric-label">UTC Clock</span>
            <span class="metric-value" data-el="utc">--:--:--</span>
          </div>
          <div class="metric-chip">
            <span class="metric-label">Perf</span>
            <span class="metric-value accent" data-el="perf">60 FPS</span>
          </div>
        </div>
      </header>

      <div class="hud-middle">
        <aside class="hud-panel hud-sidebar">
          <div class="control-block">
            <div class="section-title">
              <span>World &amp; Time</span>
              <span data-el="simScaleLabel">60×</span>
            </div>
            <div class="control-row">
              <span>Time of Day (UTC)</span>
              <strong data-el="todValue">12:00</strong>
            </div>
            <input type="range" min="0" max="1439" step="1" value="720" data-el="todSlider" />
            <div class="btn-group" data-el="timeScales">
              ${TIME_SCALES.map((s) => `<button class="btn" data-scale="${s.value}">${s.label}</button>`).join('')}
            </div>
          </div>

          <div class="control-block">
            <div class="section-title">
              <span>Planet &amp; Destinations</span>
            </div>
            <div class="btn-group" style="margin-bottom:8px;">
              <button class="btn active" data-planet-mode="real-earth">Real Earth</button>
              <button class="btn" data-planet-mode="procedural">Procedural Tectonic</button>
            </div>
            <div class="search-box">
              <input
                type="text"
                class="search-input"
                placeholder="Fly anywhere on Earth (Paris, Dubai, Fuji…)"
                data-el="placeSearch"
                autocomplete="off"
              />
              <button class="btn" data-el="placeSearchBtn">Go</button>
            </div>
            <div class="search-results" data-el="searchResults"></div>
            <div class="btn-group" style="margin-bottom:8px;" data-el="destList">
              ${REAL_EARTH_DESTINATIONS.map(
                (d) => `<button class="btn" data-dest="${d.id}">${d.label}</button>`,
              ).join('')}
            </div>
            <div class="control-row">
              <span>Geological Era</span>
              <strong data-el="eraValue">0 Ma (Present)</strong>
            </div>
            <input type="range" min="0" max="540" step="1" value="0" data-el="eraSlider" />
            <div class="btn-group">
              <button class="btn" data-el="eraDriftBtn">▶ Play Continental Drift</button>
            </div>
          </div>

          <div class="control-block">
            <div class="section-title">
              <span>Weather &amp; Storms</span>
            </div>
            <div class="btn-group" data-el="weatherPresets">
              <button class="btn active" data-weather-preset="live">Live</button>
              <button class="btn" data-weather-preset="clear">Clear</button>
              <button class="btn" data-weather-preset="clouds">Clouds</button>
              <button class="btn" data-weather-preset="storm">⚡ Storm</button>
            </div>
          </div>

          <div class="control-block">
            <div class="section-title">
              <span>Vision Lens</span>
              <span data-el="lensLabel">Daylight</span>
            </div>
            <div class="lens-grid" data-el="lensSelector">
              ${VISION_LENSES.map(
                (l) => `<button class="btn ${l.id === 'daylight' ? 'active' : ''}" data-lens-btn="${l.id}">${l.label}</button>`,
              ).join('')}
            </div>
          </div>

          <div class="control-block">
            <div class="section-title"><span>Simulation Layers</span></div>
            <div class="toggle-grid" data-el="toggles">
              ${LAYER_TOGGLES.map(
                (t) => `
                <button class="toggle-btn on" data-toggle="${t.key}">
                  <span>${t.label}</span>
                  <span class="toggle-pill"></span>
                </button>`,
              ).join('')}
            </div>
          </div>

          <div class="control-block">
            <div class="section-title">
              <span>Live Telemetry</span>
              <button class="btn" data-el="weatherBtn" title="Fetch live Open-Meteo weather for current coordinates">↻ Live Weather</button>
            </div>
            <div class="btn-group" style="margin-bottom:6px;" data-el="entityFilters">
              <button class="btn active" data-filter="all">All</button>
              <button class="btn" data-filter="aircraft">Air</button>
              <button class="btn" data-filter="ship">Sea</button>
              <button class="btn" data-filter="satellite">Space</button>
              <button class="btn" data-filter="ground">Ground</button>
            </div>
            <div class="entity-list" data-el="entityList"></div>
          </div>
        </aside>

        <aside class="hud-panel hud-sidebar" data-el="subsystemStack"></aside>
      </div>

      <footer class="hud-bottom">
        <div class="hud-panel preset-dock" data-el="presetDock">
          ${Object.values(CAMERA_PRESETS)
            .map(
              (p) => `
            <button class="preset-btn" data-preset="${p.id}">
              <span class="p-name">${p.label}</span>
              <span class="p-sub">${p.sublabel}</span>
            </button>`,
            )
            .join('')}
          <button class="preset-btn" data-preset="ride-along" data-el="rideAlongPreset">
            <span class="p-name">Ride-Along</span>
            <span class="p-sub">ISS / Flight</span>
          </button>
        </div>

        <div class="hud-panel controls-hint">
          Drag: Look/Orbit · Wheel: Log Zoom (1.7m↔24Mm) · WASD/QE: Fly · 1–5: Presets · V: Vision Lens · Esc: Release
        </div>
      </footer>
    `

    for (const node of this.rootEl.querySelectorAll('[data-el]')) {
      this._els[node.dataset.el] = node
    }
  }

  _bindInteractions() {
    const ws = this.kernel.worldState

    // Time of Day slider
    this._els.todSlider.addEventListener('input', (e) => {
      const mins = Number(e.target.value)
      const d = new Date(ws.simDate.getTime())
      d.setUTCHours(Math.floor(mins / 60), mins % 60, 0, 0)
      ws.simDate = d
    })

    // Time scale buttons
    this._els.timeScales.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-scale]')
      if (!btn) return
      const scale = Number(btn.dataset.scale)
      if (scale === 0) {
        ws.paused = true
      } else {
        ws.paused = false
        ws.timeScale = scale
      }
      this.refresh(true)
    })

    // Fly Anywhere on Earth geocoding search
    const runSearch = async (autoFlyFirst = false) => {
      const q = this._els.placeSearch.value.trim()
      if (q.length < 2) {
        this._els.searchResults.innerHTML = ''
        return
      }
      this._els.searchResults.innerHTML = '<div class="search-empty">Searching Earth…</div>'
      try {
        const results = await this.cameraRig.searchPlaces(q)
        this._lastSearchResults = results
        if (!results.length) {
          this._els.searchResults.innerHTML = '<div class="search-empty">No matching location</div>'
          return
        }
        if (autoFlyFirst) {
          this.cameraRig.flyToPlace(results[0])
          this._els.searchResults.innerHTML = ''
          this._els.placeSearch.value = `${results[0].name}, ${results[0].country}`
          this.refresh(true)
          return
        }
        this._els.searchResults.innerHTML = results
          .map(
            (r, idx) => `
            <button class="search-item" data-search-idx="${idx}">
              <span>${r.name}${r.admin1 ? ', ' + r.admin1 : ''}</span>
              <span class="search-meta">${r.country}</span>
            </button>`,
          )
          .join('')
      } catch {
        this._els.searchResults.innerHTML = '<div class="search-empty">Search unavailable offline</div>'
      }
    }

    let searchTimer = 0
    this._els.placeSearch.addEventListener('input', () => {
      clearTimeout(searchTimer)
      searchTimer = setTimeout(() => runSearch(false), 320)
    })
    this._els.placeSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        clearTimeout(searchTimer)
        runSearch(true)
      }
    })
    this._els.placeSearchBtn.addEventListener('click', () => {
      clearTimeout(searchTimer)
      runSearch(true)
    })
    this._els.searchResults.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-search-idx]')
      if (!btn) return
      const place = this._lastSearchResults?.[Number(btn.dataset.searchIdx)]
      if (place) {
        this.cameraRig.flyToPlace(place)
        this._els.searchResults.innerHTML = ''
        this._els.placeSearch.value = `${place.name}, ${place.country}`
        this.refresh(true)
      }
    })

    // Weather presets (Live / Clear / Clouds / Storm & Lightning)
    this._els.weatherPresets.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-weather-preset]')
      if (!btn) return
      const weatherSim = this.kernel.getSubsystem('weather')
      weatherSim?.setWeatherPreset?.(btn.dataset.weatherPreset)
      this.refresh(true)
    })

    // Planet mode buttons
    this.rootEl.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-planet-mode]')
      if (modeBtn) {
        ws.planet.mode = modeBtn.dataset.planetMode
        this.kernel.events.emit('planet:modeChanged', { mode: ws.planet.mode })
        this.refresh(true)
      }
      const destBtn = e.target.closest('[data-dest]')
      if (destBtn) {
        ws.planet.mode = 'real-earth'
        this.cameraRig.flyToDestination(destBtn.dataset.dest)
        this.refresh(true)
      }
    })

    // Geological Era slider + drift play/pause
    this._els.eraSlider.addEventListener('input', (e) => {
      ws.planet.mode = 'procedural'
      ws.planet.eraMa = Number(e.target.value)
      this.refresh(true)
    })

    this._els.eraDriftBtn.addEventListener('click', () => {
      ws.planet.mode = 'procedural'
      ws.planet.eraDriftPlaying = !ws.planet.eraDriftPlaying
      this.refresh(true)
    })

    // Vision Lens selector + 'V' hotkey
    this._els.lensSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lens-btn]')
      if (!btn) return
      this.setLens(btn.dataset.lensBtn)
    })

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      if (e.code === 'KeyV') {
        const idx = VISION_LENSES.findIndex((l) => l.id === ws.visionLens)
        const next = VISION_LENSES[(idx + 1) % VISION_LENSES.length]
        this.setLens(next.id)
      }
    })

    // Layer toggles
    this._els.toggles.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-toggle]')
      if (!btn) return
      const key = btn.dataset.toggle
      ws.toggles[key] = !ws.toggles[key]
      this.refresh(true)
    })

    // Live Open-Meteo Weather fetch button
    this._els.weatherBtn.addEventListener('click', async () => {
      const weatherSim = this.kernel.getSubsystem('weather')
      if (!weatherSim) return
      this._els.weatherBtn.textContent = '… Fetching'
      const ok = await weatherSim.fetchLiveWeather(ws.camera.latDeg, ws.camera.lonDeg)
      this._els.weatherBtn.textContent = ok ? '✓ Live Weather' : '↻ Procedural'
      setTimeout(() => {
        this._els.weatherBtn.textContent = '↻ Live Weather'
      }, 2200)
    })

    // Entity filter buttons
    this._els.entityFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]')
      if (!btn) return
      this._entityFilter = btn.dataset.filter
      for (const b of this._els.entityFilters.querySelectorAll('[data-filter]')) {
        b.classList.toggle('active', b.dataset.filter === this._entityFilter)
      }
      this._renderEntityList()
    })

    // Entity Ride-Along selection
    this._els.entityList.addEventListener('click', (e) => {
      const item = e.target.closest('[data-entity-id]')
      if (!item) return
      const id = item.dataset.entityId
      if (this.cameraRig.rideAlongId === id) {
        this.cameraRig.setRideAlong(null)
      } else {
        this.cameraRig.setRideAlong(id)
      }
      this.refresh(true)
    })

    // Camera Presets dock
    this._els.presetDock.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset]')
      if (!btn) return
      const preset = btn.dataset.preset
      if (preset === 'ride-along') {
        if (this.cameraRig.rideAlongId) {
          this.cameraRig.setRideAlong(null)
        } else {
          // Default Ride-Along locks onto the ISS or first available live entity
          const entities = ws.telemetry.entities
          const target = entities.find((x) => x.id === 'sat-iss') ?? entities[0]
          if (target) this.cameraRig.setRideAlong(target.id)
        }
      } else {
        this.cameraRig.applyPreset(preset)
      }
      this.refresh(true)
    })
  }

  _renderEntityList() {
    const ws = this.kernel.worldState
    const entities = ws.telemetry.entities || []
    const filtered =
      this._entityFilter === 'all'
        ? entities
        : entities.filter((e) => e.kind === this._entityFilter)

    this._els.entityList.innerHTML = filtered
      .map((e) => {
        const locked = ws.camera.rideAlongId === e.id
        return `
          <button class="entity-item ${locked ? 'locked' : ''}" data-entity-id="${e.id}">
            <span>${e.name}</span>
            <span class="entity-kind kind-${e.kind}">${locked ? 'LOCKED' : e.kind.slice(0, 3)}</span>
          </button>`
      })
      .join('')
  }

  refresh(force = false) {
    const now = performance.now()
    if (!force && now - this._lastUpdateMs < 180) return
    this._lastUpdateMs = now

    const ws = this.kernel.worldState
    const cam = ws.camera
    const ast = ws.astronomy

    // Top bar telemetry
    this._els.backend.textContent = ws.perf.backend
    this._els.altitude.textContent = formatAltitude(cam.altitude)
    this._els.coords.textContent = formatLatLon(cam.latDeg, cam.lonDeg)

    const tideArrow = (ast.tideRateMetersPerHr ?? 0) >= 0 ? '↑' : '↓'
    const tideSign = (ast.tideMeters ?? 0) >= 0 ? '+' : ''
    this._els.tide.textContent = `${tideSign}${(ast.tideMeters ?? 0).toFixed(2)} m ${tideArrow}`
    this._els.sun.textContent = `${(ast.sunElevationDeg ?? 0).toFixed(1)}°`
    this._els.utc.textContent = ws.simDate.toISOString().slice(11, 19) + 'Z'
    this._els.perf.textContent = `${ws.perf.fps} FPS · ${ws.perf.frameMs}ms`

    // Time controls sync
    const utcMins = ws.simDate.getUTCHours() * 60 + ws.simDate.getUTCMinutes()
    if (document.activeElement !== this._els.todSlider) {
      this._els.todSlider.value = String(utcMins)
    }
    this._els.todValue.textContent = ws.simDate.toISOString().slice(11, 16)
    this._els.simScaleLabel.textContent = ws.paused ? 'PAUSED' : `${ws.timeScale}×`

    for (const btn of this._els.timeScales.querySelectorAll('[data-scale]')) {
      const val = Number(btn.dataset.scale)
      const active = (val === 0 && ws.paused) || (!ws.paused && ws.timeScale === val)
      btn.classList.toggle('active', active)
    }

    // Planet & geological era sync
    for (const btn of this.rootEl.querySelectorAll('[data-planet-mode]')) {
      btn.classList.toggle('active', btn.dataset.planetMode === ws.planet.mode)
    }
    if (this._els.destList) {
      for (const btn of this._els.destList.querySelectorAll('[data-dest]')) {
        btn.classList.toggle(
          'active',
          ws.planet.mode === 'real-earth' && btn.dataset.dest === this.cameraRig.activeDestination,
        )
      }
    }
    if (document.activeElement !== this._els.eraSlider) {
      this._els.eraSlider.value = String(Math.round(ws.planet.eraMa))
    }
    const eraMa = Math.round(ws.planet.eraMa)
    const eraTag = eraMa < 10 ? 'Present' : eraMa < 210 ? 'Mesozoic' : eraMa < 310 ? 'Pangea' : 'Paleozoic'
    this._els.eraValue.textContent = `${eraMa} Ma (${eraTag})`
    this._els.eraDriftBtn.textContent = ws.planet.eraDriftPlaying
      ? '⏸ Pause Continental Drift'
      : '▶ Play Continental Drift'
    this._els.eraDriftBtn.classList.toggle('active', ws.planet.eraDriftPlaying)

    // Weather presets sync
    if (this._els.weatherPresets) {
      const activePreset = this.kernel.getSubsystem('weather')?.getWeatherPreset?.() || 'live'
      for (const btn of this._els.weatherPresets.querySelectorAll('[data-weather-preset]')) {
        btn.classList.toggle('active', btn.dataset.weatherPreset === activePreset)
      }
    }

    // Vision Lens buttons sync
    if (this._els.lensSelector) {
      const activeLens = VISION_LENSES.find((l) => l.id === ws.visionLens) ?? VISION_LENSES[0]
      if (this._els.lensLabel) this._els.lensLabel.textContent = activeLens.label
      for (const btn of this._els.lensSelector.querySelectorAll('[data-lens-btn]')) {
        btn.classList.toggle('active', btn.dataset.lensBtn === activeLens.id)
      }
    }

    // Layer toggles sync
    for (const btn of this._els.toggles.querySelectorAll('[data-toggle]')) {
      btn.classList.toggle('on', Boolean(ws.toggles[btn.dataset.toggle]))
    }

    // Camera presets dock sync
    for (const btn of this._els.presetDock.querySelectorAll('[data-preset]')) {
      btn.classList.toggle('active', btn.dataset.preset === cam.preset)
    }

    // Live telemetry entity list
    this._renderEntityList()

    // Right sidebar: auto-generated Subsystem Telemetry Registry cards
    const cards = this.kernel.collectTelemetry()
    this._els.subsystemStack.innerHTML =
      `<div class="section-title"><span>Subsystems (${cards.length})</span></div>` +
      cards
        .map((c) => {
          const rows = Object.entries(c.metrics)
            .map(([k, v]) => `<div class="sub-kv"><span>${k}</span><span>${v}</span></div>`)
            .join('')
          return `<div class="sub-card"><div class="sub-card-title">${c.label}</div>${rows}</div>`
        })
        .join('')
  }
}
