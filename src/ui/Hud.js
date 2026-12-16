import { CAMERA_PRESETS, REAL_EARTH_DESTINATIONS } from '../core/CameraRig.js'
import { formatAltitude, formatLatLon } from '../core/constants.js'
import { MINIMAP_SIZE_PX, Minimap, formatTraversalSpeedBadge } from './Minimap.js'
import { applyWaterSettings } from '../sim/water/waterSettings.js'

const TRAVERSAL_PILLS = [
  { id: 'free', label: 'Free', title: 'Free Earth-to-Street Camera (G to cycle)' },
  { id: 'walk', label: 'Walk', title: 'Street Explorer — WASD + Shift Sprint + Space Jump (G)' },
  { id: 'drive', label: 'Drive', title: 'Street Car — W/S Throttle + A/D Steer + Shift Boost (G)' },
  { id: 'flight', label: 'Fly', title: 'Banking Aircraft — W/S Throttle + A/D Bank + Q/E Pitch (G)' },
]

const LAYER_TOGGLES = [
  { key: 'water', label: 'Water' },
  { key: 'cities', label: '3D Cities' },
  { key: 'atmosphere', label: 'Atmosphere' },
  { key: 'clouds', label: 'Clouds' },
  { key: 'aurora', label: 'Aurora' },
  { key: 'telemetry', label: 'Telemetry' },
  { key: 'inertialOrbit', label: 'Inertial Spin' },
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

export const WATER_STYLE_OPTIONS = [
  { id: 'classic', label: 'Classic', title: 'Original ocean, river and lake shading' },
  {
    id: 'sierra',
    label: 'Sierra',
    title: 'Sierra lake and river optics: depth-dependent clarity, wind ripples, shoals, shorelines and currents',
  },
]

const TIME_SCALES = [
  { label: 'Pause', value: 0 },
  { label: '1×', value: 1 },
  { label: '60×', value: 60 },
  { label: '3600×', value: 3600 },
]

const SEASON_PRESETS = [
  { id: 'live', label: 'Live', dayOfYear: null },
  { id: 'mar-eq', label: 'Mar Eq', dayOfYear: 79 },
  { id: 'jun-sol', label: 'Jun Sol', dayOfYear: 172 },
  { id: 'sep-eq', label: 'Sep Eq', dayOfYear: 265 },
  { id: 'dec-sol', label: 'Dec Sol', dayOfYear: 355 },
]

const DEST_SHORT_LABELS = {
  'san-francisco': 'SF',
  manhattan: 'NYC',
  'swiss-alps': 'Alps',
  'grand-canyon': 'Canyon',
  tokyo: 'Tokyo',
  london: 'London',
  everest: 'Everest',
}

function getUtcDayOfYear(date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1)
  const current = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  return Math.floor((current - start) / 86_400_000) + 1
}

function formatHazardBadge(entity) {
  const raw = String(entity.category || entity.hazardType || entity.categoryId || '').toLowerCase()
  if (raw.includes('fire')) return 'FIRE'
  if (raw.includes('volcan')) return 'VOLC'
  if (raw.includes('storm') || raw.includes('cyclone')) return 'STORM'
  if (raw.includes('ice')) return 'ICE'
  if (raw.includes('flood')) return 'FLOOD'
  if (raw) return raw.slice(0, 6).toUpperCase()
  return 'HAZARD'
}

/**
 * Sleek AAA Cinematic Fullscreen HUD bound directly to `SimulationKernel` & `CameraRig`.
 * Keeps 92%+ of the viewport pure uninterrupted 3D Real Earth with collapsible drawers.
 */
export class Hud {
  constructor(rootEl, kernel, cameraRig, options = {}) {
    this.rootEl = rootEl
    this.kernel = kernel
    this.cameraRig = cameraRig
    this._getShareUrl = typeof options.getShareUrl === 'function' ? options.getShareUrl : null
    this._shareResetTimer = 0
    this._lastUpdateMs = 0
    this._entityFilter = 'all'
    this._drawers = { left: false, right: false }
    this._photoMode = false
    this._els = {}
    this._viewportEl = document.getElementById('viewport')
    this._lensOverlayEl = document.getElementById('lens-overlay')

    this._renderShell()
    this._renderLensOverlay()
    this.minimap = new Minimap(this._els.minimapCanvas, {
      sizePx: MINIMAP_SIZE_PX,
      visible: true,
    })
    this._bindInteractions()
    this.setLens(this.kernel.worldState.visionLens || 'daylight', false)
    this.refresh(true)
    this.updateMinimap(true)
  }

  _syncToLiveNow() {
    const ws = this.kernel.worldState
    if (typeof this.kernel.syncToLiveNow === 'function') {
      this.kernel.syncToLiveNow()
    } else {
      ws.simDate = new Date()
      ws.paused = false
      ws.timeScale = 1
      ws.timeMode = 'live'
    }
    this.refresh(true)
  }

  _setDayOfYear(dayOfYear) {
    const ws = this.kernel.worldState
    if (typeof this.kernel.setDayOfYear === 'function') {
      this.kernel.setDayOfYear(dayOfYear)
    } else {
      const prev = ws.simDate
      const d = new Date(
        Date.UTC(
          prev.getUTCFullYear(),
          0,
          dayOfYear,
          prev.getUTCHours(),
          prev.getUTCMinutes(),
          prev.getUTCSeconds(),
          prev.getUTCMilliseconds(),
        ),
      )
      ws.simDate = d
      ws.timeMode = 'manual'
    }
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

  /**
   * Apply a partial water settings patch (`{ style, clarity, waves }`) to `worldState.water`.
   * Returns a copy of the normalized settings.
   */
  setWaterSettings(patch = {}, emit = true) {
    const ws = this.kernel.worldState
    const prevStyle = ws.water?.style
    ws.water = applyWaterSettings(ws.water, patch)
    if (emit) {
      this.kernel.events.emit('water:changed', { ...ws.water, styleChanged: prevStyle !== ws.water.style })
    }
    this.refresh(true)
    return { ...ws.water }
  }

  _syncWaterControls() {
    if (!this._els.waterStyles) return
    const water = this.kernel.worldState.water || { style: 'classic', clarity: 1, waves: 1 }
    const activeWater = WATER_STYLE_OPTIONS.find((o) => o.id === water.style) ?? WATER_STYLE_OPTIONS[0]
    if (this._els.waterStyleLabel) this._els.waterStyleLabel.textContent = activeWater.label
    for (const btn of this._els.waterStyles.querySelectorAll('[data-water-style]')) {
      const on = btn.dataset.waterStyle === activeWater.id
      btn.classList.toggle('active', on)
      btn.setAttribute('aria-pressed', String(on))
    }
    if (this._els.waterTuning) this._els.waterTuning.hidden = activeWater.id !== 'sierra'
    const clarityPct = Math.round((water.clarity ?? 1) * 100)
    const wavesPct = Math.round((water.waves ?? 1) * 100)
    if (this._els.waterClarityValue) this._els.waterClarityValue.textContent = `${clarityPct}%`
    if (this._els.waterWavesValue) this._els.waterWavesValue.textContent = `${wavesPct}%`
    if (this._els.waterClaritySlider && document.activeElement !== this._els.waterClaritySlider) {
      this._els.waterClaritySlider.value = String(clarityPct)
    }
    if (this._els.waterWavesSlider && document.activeElement !== this._els.waterWavesSlider) {
      this._els.waterWavesSlider.value = String(wavesPct)
    }
  }

  setDrawer(side, open) {
    if (side !== 'left' && side !== 'right') return false
    const next = Boolean(open)

    // On narrow viewports (< 1050px), keep at most one drawer open so the 3D canvas stays wide & readable
    if (next && window.innerWidth < 1050) {
      const other = side === 'left' ? 'right' : 'left'
      if (this._drawers[other]) {
        this.setDrawer(other, false)
      }
    }

    this._drawers[side] = next
    const drawerEl = side === 'left' ? this._els.leftDrawer : this._els.rightDrawer
    const toggleBtn = this.rootEl.querySelector(`[data-drawer-toggle="${side}"]`)
    if (drawerEl) {
      drawerEl.classList.toggle('open', next)
      drawerEl.setAttribute('aria-hidden', String(!next))
    }
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', next)
      toggleBtn.setAttribute('aria-expanded', String(next))
    }
    if (side === 'left') {
      this.rootEl.classList.toggle('hud-left-open', next)
    }
    if (next) this.refresh(true)
    return next
  }

  toggleDrawer(side) {
    return this.setDrawer(side, !this._drawers[side])
  }

  setMinimapVisible(visible) {
    const next = this.minimap ? this.minimap.setVisible(visible) : Boolean(visible)
    if (this._els.minimapCard) {
      this._els.minimapCard.classList.toggle('minimap-hidden', !next)
      this._els.minimapCard.setAttribute('aria-hidden', String(!next))
    }
    if (this._els.minimapToggleBtn) {
      this._els.minimapToggleBtn.classList.toggle('active', next)
      this._els.minimapToggleBtn.setAttribute('aria-pressed', String(next))
    }
    if (next) this.updateMinimap(true)
    return next
  }

  toggleMinimap() {
    const cur = this.minimap ? this.minimap.isVisible() : true
    return this.setMinimapVisible(!cur)
  }

  updateMinimap(force = false) {
    if (!this.minimap || this._photoMode) return false
    return this.minimap.render(this.kernel.worldState, performance.now(), force)
  }

  setPhotoMode(enabled) {
    this._photoMode = Boolean(enabled)
    this.rootEl.classList.toggle('hud-photo-mode', this._photoMode)
    if (this._photoMode && this._els.searchResults) {
      this._els.searchResults.innerHTML = ''
    }
    return this._photoMode
  }

  togglePhotoMode() {
    return this.setPhotoMode(!this._photoMode)
  }

  _renderShell() {
    this.rootEl.innerHTML = `
      <header class="hud-panel hud-topbar">
        <div class="brand-group">
          <span class="brand-dot"></span>
          <span class="brand-title">THE MATRIX</span>
          <span class="brand-badge" data-el="backend">WebGPU</span>
        </div>

        <div class="topbar-search" data-el="topbarSearch">
          <div class="search-box">
            <input
              type="text"
              class="search-input"
              placeholder="Fly anywhere (Paris, Dubai, Tokyo…)"
              data-el="placeSearch"
              autocomplete="off"
              spellcheck="false"
            />
            <button class="btn search-go-btn" data-el="placeSearchBtn">Go</button>
          </div>
          <div class="search-results" data-el="searchResults"></div>
        </div>

        <div class="topbar-metrics">
          <div class="metric-chip">
            <span class="metric-label">ALT</span>
            <span class="metric-value accent" data-el="altitude">140.0 m</span>
          </div>
          <span class="metric-sep metric-pos-sep"></span>
          <div class="metric-chip metric-pos">
            <span class="metric-label">POS</span>
            <span class="metric-value" data-el="coords">--</span>
          </div>
          <span class="metric-sep"></span>
          <div class="metric-chip metric-utc" data-el="topbarUtcChip" title="Simulation Time (UTC)">
            <span class="metric-value cyan" data-el="topbarUtc">--:--Z</span>
          </div>
          <span class="metric-sep metric-perf-sep"></span>
          <div class="metric-chip metric-perf">
            <span class="metric-value accent" data-el="perf">60 FPS · 16ms</span>
          </div>
        </div>

        <div class="topbar-actions">
          <button
            class="drawer-toggle-btn topbar-audio-btn"
            data-el="audioBtn"
            aria-pressed="false"
            title="Enable Ambient Procedural Audio"
          >
            <span class="btn-icon" data-el="audioIcon">🔇</span>
          </button>
          <button
            class="drawer-toggle-btn topbar-share-btn"
            data-el="shareBtn"
            title="Copy shareable bookmark URL"
          >
            <span class="btn-icon" data-el="shareIcon">🔗</span>
            <span data-el="shareLabel">Share</span>
          </button>
          <button
            class="drawer-toggle-btn"
            data-drawer-toggle="left"
            aria-expanded="false"
            title="Toggle World & Simulation Controls"
          >
            <span class="btn-icon">⚙</span>
            <span>Controls</span>
          </button>
          <button
            class="drawer-toggle-btn"
            data-drawer-toggle="right"
            aria-expanded="false"
            title="Toggle Subsystem Telemetry"
          >
            <span class="btn-icon">📊</span>
            <span>Telemetry</span>
          </button>
        </div>
      </header>

      <div class="hud-middle">
        <div class="hud-panel dock-group traversal-dock" data-el="traversalDock">
          <div class="traversal-pills" data-el="traversalPills">
            ${TRAVERSAL_PILLS.map(
              (m) =>
                `<button class="dock-pill traversal-pill ${m.id === 'free' ? 'active' : ''}" data-traversal-mode="${m.id}" title="${m.title}">${m.label}</button>`,
            ).join('')}
          </div>
          <span class="traversal-speed-badge" data-el="traversalSpeed"></span>
          <button
            class="dock-pill minimap-toggle-btn active"
            data-el="minimapToggleBtn"
            data-minimap-toggle
            aria-pressed="true"
            title="Toggle Tactical Minimap (M)"
          >M</button>
        </div>

        <div class="hud-panel minimap-card" data-el="minimapCard" aria-hidden="false">
          <canvas
            class="minimap-canvas"
            width="${MINIMAP_SIZE_PX}"
            height="${MINIMAP_SIZE_PX}"
            data-el="minimapCanvas"
            title="Tactical Minimap — Click or press M to toggle"
          ></canvas>
        </div>

        <aside class="hud-panel hud-sidebar hud-drawer-left" data-el="leftDrawer" aria-hidden="true">
          <div class="drawer-header">
            <span class="drawer-title">Mission Controls</span>
            <button class="drawer-close-btn" data-drawer-close="left" title="Close Controls">×</button>
          </div>

          <div class="control-block">
            <div class="section-title">
              <span>World &amp; Time</span>
              <span data-el="simScaleLabel">60×</span>
            </div>
            <div class="env-strip">
              <div class="env-pill"><span>UTC</span><strong data-el="utc">--:--:--</strong></div>
              <div class="env-pill"><span>Sun</span><strong class="amber" data-el="sun">--</strong></div>
              <div class="env-pill"><span>Tide</span><strong class="cyan" data-el="tide">+0.00 m</strong></div>
            </div>
            <div class="control-row">
              <span>Time of Day (UTC)</span>
              <strong data-el="todValue">12:00</strong>
            </div>
            <input type="range" min="0" max="1439" step="1" value="720" data-el="todSlider" />
            <div class="btn-group time-scale-group" data-el="timeScales">
              <button class="btn btn-live" data-live-now title="Sync to Live Real-Time UTC (1×)">● Live Now</button>
              ${TIME_SCALES.map((s) => `<button class="btn" data-scale="${s.value}">${s.label}</button>`).join('')}
            </div>
            <div class="season-block">
              <div class="control-row">
                <span>Season / Date</span>
                <strong data-el="utcDate">----</strong>
              </div>
              <div class="btn-group season-presets" data-el="seasonPresets">
                ${SEASON_PRESETS.map(
                  (p) =>
                    `<button class="btn btn-compact" data-season="${p.id}"${p.dayOfYear !== null ? ` data-doy="${p.dayOfYear}"` : ''}>${p.label}</button>`,
                ).join('')}
              </div>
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
              <span>Water</span>
              <span data-el="waterStyleLabel">Classic</span>
            </div>
            <div class="btn-group" data-el="waterStyles">
              ${WATER_STYLE_OPTIONS.map(
                (o) =>
                  `<button class="btn ${o.id === 'classic' ? 'active' : ''}" data-water-style="${o.id}" title="${o.title}" aria-pressed="${o.id === 'classic'}">${o.label}</button>`,
              ).join('')}
            </div>
            <div class="water-tuning" data-el="waterTuning" hidden>
              <div class="control-row">
                <span>Clarity</span>
                <strong data-el="waterClarityValue">100%</strong>
              </div>
              <input type="range" min="40" max="160" step="5" value="100" data-el="waterClaritySlider" aria-label="Water clarity" />
              <div class="control-row">
                <span>Wind Waves</span>
                <strong data-el="waterWavesValue">100%</strong>
              </div>
              <input type="range" min="0" max="150" step="5" value="100" data-el="waterWavesSlider" aria-label="Wind waves" />
              <a class="water-credit" href="licenses/sierra-water.txt" target="_blank" rel="noopener noreferrer">Sierra Water by Rehan · MIT</a>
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
            <div class="feed-status-bar" data-el="feedStatus">Offline Sim</div>
            <div class="btn-group entity-filter-group" data-el="entityFilters">
              <button class="btn btn-compact active" data-filter="all">All</button>
              <button class="btn btn-compact" data-filter="aircraft">Air</button>
              <button class="btn btn-compact" data-filter="ship">Sea</button>
              <button class="btn btn-compact" data-filter="satellite">Space</button>
              <button class="btn btn-compact" data-filter="quake">Quake</button>
              <button class="btn btn-compact" data-filter="hazard">Hazard</button>
              <button class="btn btn-compact" data-filter="ground">Ground</button>
            </div>
            <div class="entity-list" data-el="entityList"></div>
          </div>
        </aside>

        <aside class="hud-panel hud-sidebar hud-drawer-right" data-el="rightDrawer" aria-hidden="true">
          <div class="drawer-header">
            <span class="drawer-title">Subsystem Telemetry</span>
            <button class="drawer-close-btn" data-drawer-close="right" title="Close Telemetry">×</button>
          </div>
          <div class="subsystem-stack" data-el="subsystemStack"></div>
        </aside>
      </div>

      <footer class="hud-bottom">
        <div class="hud-panel dock-group preset-dock" data-el="presetDock">
          ${Object.values(CAMERA_PRESETS)
            .map(
              (p) => `
            <button class="preset-btn" data-preset="${p.id}" title="${p.label} (${p.sublabel})">
              <span class="p-name">${p.label}</span>
              <span class="p-sub">${p.sublabel}</span>
            </button>`,
            )
            .join('')}
          <button class="preset-btn" data-preset="ride-along" data-el="rideAlongPreset" title="Ride-Along ISS / Live Flight">
            <span class="p-name">Ride-Along</span>
            <span class="p-sub">ISS</span>
          </button>
        </div>

        <div class="hud-panel dock-group dest-dock" data-el="destDock">
          ${REAL_EARTH_DESTINATIONS.map(
            (d) =>
              `<button class="dock-pill" data-dest="${d.id}" title="Fly to ${d.label}">${DEST_SHORT_LABELS[d.id] || d.label}</button>`,
          ).join('')}
        </div>

        <div class="hud-panel dock-group weather-dock" data-el="weatherDock">
          <button class="dock-pill weather-pill" data-weather-preset="clear" title="Clear Skies">☀ Clear</button>
          <button class="dock-pill weather-pill" data-weather-preset="clouds" title="Cloud Cover">☁ Clouds</button>
          <button class="dock-pill weather-pill weather-storm" data-weather-preset="storm" title="Active Storm &amp; Lightning">⚡ Storm</button>
        </div>
      </footer>

      <button class="photo-mode-pill" data-el="photoModePill" title="Restore HUD (H)">
        HUD · H
      </button>
    `

    for (const node of this.rootEl.querySelectorAll('[data-el]')) {
      this._els[node.dataset.el] = node
    }
  }

  _bindInteractions() {
    const ws = this.kernel.worldState

    // Auto-collapse second drawer if viewport shrinks below 1050px
    window.addEventListener('resize', () => {
      if (window.innerWidth < 1050 && this._drawers.left && this._drawers.right) {
        this.setDrawer('right', false)
      }
    })

    // Drawer toggles & close buttons
    this.rootEl.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-drawer-toggle]')
      if (toggleBtn) {
        this.toggleDrawer(toggleBtn.dataset.drawerToggle)
        return
      }
      const closeBtn = e.target.closest('[data-drawer-close]')
      if (closeBtn) {
        this.setDrawer(closeBtn.dataset.drawerClose, false)
        return
      }
    })

    // Restore HUD pill when in cinematic photo mode
    this._els.photoModePill?.addEventListener('click', () => {
      this.setPhotoMode(false)
    })

    // Ambient Audio mute-by-default toggle (unlocks WebAudio inside user gesture)
    this._els.audioBtn?.addEventListener('click', () => {
      const next = !ws.toggles.audio
      ws.toggles.audio = next
      const audioSim = this.kernel.getSubsystem('audio')
      audioSim?.setEnabled?.(next)
      this.kernel.events.emit('audio:toggled', { enabled: next })
      this.refresh(true)
    })

    // Shareable URL permalink copy button (with history.replaceState fallback)
    this._els.shareBtn?.addEventListener('click', async () => {
      const shareUrl = this._getShareUrl
        ? this._getShareUrl()
        : window.__THE_MATRIX__?.getShareUrl?.() || window.location.href

      let copied = false
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareUrl)
          copied = true
        }
      } catch {
        copied = false
      }
      if (!copied) {
        try {
          const tmp = document.createElement('textarea')
          tmp.value = shareUrl
          tmp.setAttribute('readonly', '')
          tmp.style.position = 'fixed'
          tmp.style.opacity = '0'
          document.body.appendChild(tmp)
          tmp.select()
          copied = document.execCommand('copy')
          tmp.remove()
        } catch {
          copied = false
        }
      }
      try {
        window.history.replaceState(null, '', shareUrl)
      } catch {
        // Ignore history restrictions in sandboxed iframes
      }

      if (this._els.shareLabel) {
        this._els.shareLabel.textContent = '✓ Copied'
      }
      this._els.shareBtn.classList.add('copied')
      clearTimeout(this._shareResetTimer)
      this._shareResetTimer = setTimeout(() => {
        if (this._els.shareLabel) this._els.shareLabel.textContent = 'Share'
        this._els.shareBtn?.classList.remove('copied')
      }, 1800)
    })

    // Time of Day slider
    this._els.todSlider.addEventListener('input', (e) => {
      const mins = Number(e.target.value)
      const d = new Date(ws.simDate.getTime())
      d.setUTCHours(Math.floor(mins / 60), mins % 60, 0, 0)
      ws.simDate = d
      ws.timeMode = 'manual'
    })

    // Time scale & Live Now buttons
    this._els.timeScales.addEventListener('click', (e) => {
      const liveBtn = e.target.closest('[data-live-now]')
      if (liveBtn) {
        this._syncToLiveNow()
        return
      }
      const btn = e.target.closest('[data-scale]')
      if (!btn) return
      const scale = Number(btn.dataset.scale)
      if (scale === 0) {
        ws.paused = true
        ws.timeMode = 'manual'
      } else {
        ws.paused = false
        ws.timeScale = scale
        ws.timeMode = 'manual'
      }
      this.refresh(true)
    })

    // Season / Date presets
    this._els.seasonPresets?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-season]')
      if (!btn) return
      const seasonId = btn.dataset.season
      if (seasonId === 'live') {
        this._syncToLiveNow()
      } else {
        const doy = Number(btn.dataset.doy)
        if (Number.isFinite(doy)) {
          this._setDayOfYear(doy)
        }
      }
    })

    // Fly Anywhere on Earth geocoding search (top bar inline + floating dropdown)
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
          this._els.placeSearch.blur()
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
      } else if (e.key === 'Escape') {
        this._els.searchResults.innerHTML = ''
        this._els.placeSearch.blur()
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
        this._els.placeSearch.blur()
        this.refresh(true)
      }
    })

    // Close floating search dropdown when clicking outside
    document.addEventListener('pointerdown', (e) => {
      if (this._els.topbarSearch && !this._els.topbarSearch.contains(e.target)) {
        if (this._els.searchResults.innerHTML !== '') {
          this._els.searchResults.innerHTML = ''
        }
      }
    })

    // Delegated handlers across HUD (planet mode, destinations, weather presets in drawer & bottom dock)
    this.rootEl.addEventListener('click', (e) => {
      const weatherBtn = e.target.closest('[data-weather-preset]')
      if (weatherBtn) {
        const weatherSim = this.kernel.getSubsystem('weather')
        weatherSim?.setWeatherPreset?.(weatherBtn.dataset.weatherPreset)
        this.refresh(true)
        return
      }
      const modeBtn = e.target.closest('[data-planet-mode]')
      if (modeBtn) {
        ws.planet.mode = modeBtn.dataset.planetMode
        this.kernel.events.emit('planet:modeChanged', { mode: ws.planet.mode })
        this.refresh(true)
        return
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

    // Water style (Classic | Sierra) + Sierra clarity & wind wave tuning
    this._els.waterStyles?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-water-style]')
      if (!btn) return
      this.setWaterSettings({ style: btn.dataset.waterStyle })
    })
    // Sliders only touch the blackboard & their labels (no full HUD refresh per drag event)
    this._els.waterClaritySlider?.addEventListener('input', (e) => {
      applyWaterSettings(ws.water, { clarity: Number(e.target.value) / 100 })
      this._syncWaterControls()
    })
    this._els.waterWavesSlider?.addEventListener('input', (e) => {
      applyWaterSettings(ws.water, { waves: Number(e.target.value) / 100 })
      this._syncWaterControls()
    })

    // Vision Lens selector + 'V' / 'H' / 'M' hotkeys
    this._els.lensSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lens-btn]')
      if (!btn) return
      this.setLens(btn.dataset.lensBtn)
    })

    // Playable Traversal Mode pills (Free | Walk | Drive | Fly)
    this._els.traversalPills?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-traversal-mode]')
      if (!btn) return
      this.cameraRig.setTraversalMode(btn.dataset.traversalMode)
      this.refresh(true)
      this.updateMinimap(true)
    })

    // Tactical Minimap toggle button & card click
    this._els.minimapToggleBtn?.addEventListener('click', () => {
      this.toggleMinimap()
    })
    this._els.minimapCanvas?.addEventListener('click', () => {
      this.toggleMinimap()
    })

    this.kernel.events.on('camera:traversalModeChanged', () => {
      this.refresh(true)
      this.updateMinimap(true)
    })

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'KeyV') {
        const idx = VISION_LENSES.findIndex((l) => l.id === ws.visionLens)
        const next = VISION_LENSES[(idx + 1) % VISION_LENSES.length]
        this.setLens(next.id)
      } else if (e.code === 'KeyH') {
        this.togglePhotoMode()
      } else if (e.code === 'KeyM' && !e.repeat) {
        this.toggleMinimap()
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

    // Entity Ride-Along / Earthquake Epicentre & EONET Hazard Fly-To selection
    this._els.entityList.addEventListener('click', (e) => {
      const item = e.target.closest('[data-entity-id]')
      if (!item) return
      const id = item.dataset.entityId
      const entity = ws.telemetry.getEntityById?.(id)

      if (entity && entity.kind === 'quake') {
        ws.planet.mode = 'real-earth'
        const mag = entity.mag ?? 4.0
        const alt = Math.max(55_000, Math.min(340_000, mag * 38_000))
        this.cameraRig.flyTo({
          latDeg: entity.latDeg,
          lonDeg: entity.lonDeg,
          altitude: alt,
          pitch: -1.1,
        })
      } else if (entity && entity.kind === 'hazard') {
        ws.planet.mode = 'real-earth'
        const cat = String(entity.category || entity.hazardType || entity.categoryId || '').toLowerCase()
        const alt = cat.includes('storm')
          ? 420_000
          : cat.includes('volcan')
            ? 45_000
            : 85_000
        this.cameraRig.flyTo({
          latDeg: entity.latDeg,
          lonDeg: entity.lonDeg,
          altitude: alt,
          pitch: -0.95,
        })
      } else if (this.cameraRig.rideAlongId === id) {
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

    if (this._els.feedStatus) {
      const status = ws.telemetry.feedStatus || 'Offline Sim'
      this._els.feedStatus.textContent = status
      this._els.feedStatus.classList.toggle('is-live', status.startsWith('Live:'))
    }

    this._els.entityList.innerHTML = filtered
      .map((e) => {
        const locked = ws.camera.rideAlongId === e.id
        const badgeText = locked
          ? 'LOCKED'
          : e.kind === 'quake'
            ? `M${(e.mag ?? 3).toFixed(1)}`
            : e.kind === 'hazard'
              ? formatHazardBadge(e)
              : e.isLive
                ? `LIVE`
                : e.kind.slice(0, 3)
        return `
          <button class="entity-item ${locked ? 'locked' : ''}" data-entity-id="${e.id}" title="${e.place || e.category || e.name}">
            <span class="entity-name">${e.name}</span>
            <span class="entity-kind kind-${e.kind}">${badgeText}</span>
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

    // Slim top bar telemetry
    if (this._els.backend) this._els.backend.textContent = ws.perf.backend
    if (this._els.altitude) this._els.altitude.textContent = formatAltitude(cam.altitude)
    if (this._els.coords) this._els.coords.textContent = formatLatLon(cam.latDeg, cam.lonDeg)
    if (this._els.topbarUtc) {
      const iso = ws.simDate.toISOString()
      this._els.topbarUtc.textContent = iso.slice(11, 16) + 'Z'
      if (this._els.topbarUtcChip) {
        this._els.topbarUtcChip.title = `Simulation Time: ${iso.slice(0, 19).replace('T', ' ')} UTC`
      }
    }
    if (this._els.perf) this._els.perf.textContent = `${ws.perf.fps} FPS · ${ws.perf.frameMs}ms`
    if (this._els.audioBtn) {
      const audioOn = Boolean(ws.toggles.audio)
      this._els.audioBtn.classList.toggle('active', audioOn)
      this._els.audioBtn.setAttribute('aria-pressed', String(audioOn))
      this._els.audioBtn.title = audioOn
        ? 'Mute Ambient Procedural Audio'
        : 'Enable Ambient Procedural Audio'
      if (this._els.audioIcon) {
        this._els.audioIcon.textContent = audioOn ? '🔊' : '🔇'
      }
    }

    // Drawer environment readouts
    if (this._els.tide) {
      const tideArrow = (ast.tideRateMetersPerHr ?? 0) >= 0 ? '↑' : '↓'
      const tideSign = (ast.tideMeters ?? 0) >= 0 ? '+' : ''
      this._els.tide.textContent = `${tideSign}${(ast.tideMeters ?? 0).toFixed(2)} m ${tideArrow}`
    }
    if (this._els.sun) this._els.sun.textContent = `${(ast.sunElevationDeg ?? 0).toFixed(1)}°`
    if (this._els.utc) this._els.utc.textContent = ws.simDate.toISOString().slice(11, 19) + 'Z'

    // Time & Season controls sync
    const isLiveMode = ws.timeMode === 'live' && !ws.paused
    const utcMins = ws.simDate.getUTCHours() * 60 + ws.simDate.getUTCMinutes()
    if (document.activeElement !== this._els.todSlider) {
      this._els.todSlider.value = String(utcMins)
    }
    this._els.todValue.textContent = ws.simDate.toISOString().slice(11, 16)
    this._els.simScaleLabel.textContent = ws.paused ? 'PAUSED' : isLiveMode ? 'LIVE 1×' : `${ws.timeScale}×`

    const liveBtn = this._els.timeScales.querySelector('[data-live-now]')
    if (liveBtn) liveBtn.classList.toggle('active', isLiveMode)

    for (const btn of this._els.timeScales.querySelectorAll('[data-scale]')) {
      const val = Number(btn.dataset.scale)
      const active = !isLiveMode && ((val === 0 && ws.paused) || (!ws.paused && ws.timeScale === val))
      btn.classList.toggle('active', active)
    }

    if (this._els.utcDate) {
      this._els.utcDate.textContent = ws.simDate.toISOString().slice(0, 10)
    }
    if (this._els.seasonPresets) {
      const currentDoy = getUtcDayOfYear(ws.simDate)
      for (const btn of this._els.seasonPresets.querySelectorAll('[data-season]')) {
        const sId = btn.dataset.season
        if (sId === 'live') {
          btn.classList.toggle('active', isLiveMode)
        } else {
          const targetDoy = Number(btn.dataset.doy)
          const diff = Math.abs(currentDoy - targetDoy)
          const wrappedDiff = Math.min(diff, 365 - diff)
          btn.classList.toggle('active', !isLiveMode && wrappedDiff <= 3)
        }
      }
    }

    // Planet, destinations (both drawer & bottom dock), & geological era sync
    for (const btn of this.rootEl.querySelectorAll('[data-planet-mode]')) {
      btn.classList.toggle('active', btn.dataset.planetMode === ws.planet.mode)
    }
    for (const btn of this.rootEl.querySelectorAll('[data-dest]')) {
      btn.classList.toggle(
        'active',
        ws.planet.mode === 'real-earth' && btn.dataset.dest === this.cameraRig.activeDestination,
      )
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

    // Weather presets sync (both drawer & bottom-right mini-pill)
    const activeWeatherPreset = this.kernel.getSubsystem('weather')?.getWeatherPreset?.() || 'live'
    for (const btn of this.rootEl.querySelectorAll('[data-weather-preset]')) {
      btn.classList.toggle('active', btn.dataset.weatherPreset === activeWeatherPreset)
    }

    // Water style & Sierra tuning sync
    this._syncWaterControls()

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

    // Playable Traversal Mode pills & live speed badge sync
    const activeTraversal = cam.traversalMode || this.cameraRig.traversalMode || 'free'
    if (this._els.traversalPills) {
      for (const btn of this._els.traversalPills.querySelectorAll('[data-traversal-mode]')) {
        btn.classList.toggle('active', btn.dataset.traversalMode === activeTraversal)
      }
    }
    if (this._els.traversalSpeed) {
      const showSpeed = activeTraversal !== 'free'
      this._els.traversalSpeed.classList.toggle('visible', showSpeed)
      if (showSpeed) {
        this._els.traversalSpeed.textContent = formatTraversalSpeedBadge(
          activeTraversal,
          cam.speedMs ?? this.cameraRig.speedMs ?? 0,
          cam.altitude ?? 0,
        )
      }
    }

    if (force) {
      this.minimap?.render(ws, now, true)
    }

    // Live telemetry entity list (update when left drawer open or forced)
    if (force || this._drawers.left) {
      this._renderEntityList()
    }

    // Right drawer: auto-generated Subsystem Telemetry Registry cards (update when open or forced)
    if (force || this._drawers.right) {
      const cards = this.kernel.collectTelemetry()
      this._els.subsystemStack.innerHTML =
        `<div class="section-title"><span>Subsystems (${cards.length})</span></div>` +
        cards
          .map((c) => {
            const rows = Object.entries(c.metrics)
              .map(([k, v]) => `<div class="sub-kv kv-row"><span>${k}</span><span>${v}</span></div>`)
              .join('')
            return `<div class="sub-card"><div class="sub-card-title">${c.label}</div>${rows}</div>`
          })
          .join('')
    }
  }
}
