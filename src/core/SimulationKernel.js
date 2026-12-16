import * as THREE from 'three/webgpu'
import { EventBus } from './EventBus.js'
import { DEFAULT_ANCHOR, R_EARTH, createAnchorFrame } from './constants.js'

/**
 * @typedef {object} KernelContext
 * @property {import('three/webgpu').WebGPURenderer} renderer
 * @property {import('three/webgpu').Scene} scene
 * @property {import('three/webgpu').PerspectiveCamera} camera
 * @property {object} roots       Scene graph roots: { skyRoot, planetRoot, localRoot, telemetryRoot }
 * @property {object} anchorFrame Anchor geodetic frame helper
 * @property {EventBus} events
 * @property {object} worldState
 * @property {SimulationKernel} kernel
 */

/**
 * Fixed-timestep simulation kernel & subsystem orchestrator for The Matrix.
 *
 * Manages:
 *  - Deterministic fixed-timestep ticks (`FIXED_DT = 1/60`) decoupled from render FPS
 *  - Ordered subsystem registration & lifecycle (`init`, `tick`, `render`, `dispose`)
 *  - Floating-origin scene roots (`skyRoot`, `planetRoot`, `localRoot`, `telemetryRoot`)
 *  - Shared `worldState` blackboard + live HUD telemetry registry
 */
export class SimulationKernel {
  constructor({
    renderer,
    scene,
    camera,
    anchor = DEFAULT_ANCHOR,
    fixedDt = 1 / 60,
    maxSubsteps = 4,
  }) {
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
    this.fixedDt = fixedDt
    this.maxSubsteps = maxSubsteps

    this.events = new EventBus()
    this.anchorFrame = createAnchorFrame(anchor.latDeg, anchor.lonDeg)

    // Structured floating-origin scene graph roots
    this.roots = {
      skyRoot: new THREE.Group(),
      planetRoot: new THREE.Group(),
      localRoot: new THREE.Group(),
      telemetryRoot: new THREE.Group(),
    }
    this.roots.skyRoot.name = 'SkyRoot'
    this.roots.planetRoot.name = 'PlanetRoot'
    this.roots.localRoot.name = 'LocalRoot'
    this.roots.telemetryRoot.name = 'TelemetryRoot'

    this.scene.add(
      this.roots.skyRoot,
      this.roots.planetRoot,
      this.roots.localRoot,
      this.roots.telemetryRoot,
    )

    /** @type {import('./Subsystem.js').Subsystem[]} */
    this._subsystems = []
    /** @type {Map<string, import('./Subsystem.js').Subsystem>} */
    this._byId = new Map()
    /** @type {Map<string, () => Record<string, string | number>>} */
    this._telemetryProviders = new Map()

    this._running = false
    this._rafId = 0
    this._lastNow = 0
    this._accumulator = 0
    this._fpsFrames = 0
    this._fpsWindowMs = 0

    // Start at the real current UTC moment in live 1x mode so Earth's day/night terminator,
    // solar elevation, moon phase, and tides match the actual current moment on Earth.
    const initialDate = new Date()
    this._lastLiveSyncMs = initialDate.getTime()

    // Shared simulation blackboard readable/writable by all subsystems
    this.worldState = {
      elapsedSimSec: 0,
      realElapsedSec: 0,
      simDate: initialDate,
      timeScale: 1,
      timeMode: 'live', // 'live' (wall-clock UTC synced) | 'custom' (user-scrubbed or time-warped)
      paused: false,
      anchor,
      anchorFrame: this.anchorFrame,

      // Live camera state updated every frame by CameraRig
      camera: {
        latDeg: anchor.latDeg,
        lonDeg: anchor.lonDeg,
        altitude: 140,
        ecef: { x: 0, y: 0, z: 0 },
        localPos: { x: 0, y: 140, z: 0 },
        preset: 'valley',
        rideAlongId: null,
        near: 0.25,
        far: 10_000_000,
      },

      // Feature toggles controlled from HUD or scripts
      toggles: {
        water: true,
        cities: true,
        atmosphere: true,
        clouds: true,
        aurora: true,
        audio: false,
        telemetry: true,
        horizonCulling: true,
        horizonDebug: false,
        agents: true,
        inertialOrbit: true,
      },

      // Active God's-Eye optical/sensor vision lens ('daylight' | 'flir' | 'nvg' | 'radar')
      visionLens: 'daylight',

      // Water shading style ('classic' | 'sierra') + Sierra clarity (0.4..1.6) & wind waves (0..1.5)
      water: { style: 'classic', clarity: 1, waves: 1 },

      // Planet configuration shared across subsystems
      planet: {
        mode: 'real-earth', // 'real-earth' | 'procedural'
        eraMa: 0, // 0 Ma (Present) -> 540 Ma (Cambrian)
        eraDriftPlaying: false,
        eraDriftSpeedMaPerSec: 6.5,
        radius: R_EARTH,
        sampleLocalHeight: () => 0, // Populated by PlanetSystem
        sampleRealElevation: () => 0, // Populated by PlanetSystem (Terrarium DEM)
      },

      // Domain blackboards populated by their owning subsystems
      astronomy: {
        julianDate: 0,
        gmst: 0,
        sunDirECEF: { x: 1, y: 0.3, z: 0 },
        moonDirECEF: { x: -1, y: 0.1, z: 0 },
        sunElevationDeg: 35,
        sunAzimuthDeg: 180,
        moonPhase: 0.5,
        moonIllumination: 0.5,
        tideMeters: 0,
        tideRateMetersPerHr: 0,
      },
      aurora: {
        kpIndex: 0,
        stormScale: 'Quiet',
        source: 'init',
        active: false,
      },
      weather: {
        source: 'procedural',
        windSpeedMs: 6.5,
        windDirDeg: 245,
        windVector: { x: 5.9, z: 2.7 },
        pressureHpa: 1014.2,
        temperatureC: 16.4,
        cloudCover: 0.42,
        stormIndex: 0.12,
      },
      flora: {
        totalInstances: 0,
        visibleInstances: 0,
        culledPercent: 0,
        habitatZones: 0,
        horizonVersion: 0,
        horizonSectors: 180,
        horizonSteps: 48,
        isHorizonOccluded: () => false,
        culling: {
          grass: { visible: 0, total: 0, culled: 0 },
          crops: { visible: 0, total: 0, culled: 0 },
          trees: { visible: 0, total: 0, culled: 0 },
          agents: { visible: 0, total: 0, culled: 0 },
        },
      },
      telemetry: {
        entities: [],
        counts: { aircraft: 0, ship: 0, satellite: 0, ground: 0 },
        getEntityById: () => null,
      },
      agents: {
        birds: 0,
        herd: 0,
        walkers: 0,
      },

      // Performance telemetry
      perf: {
        fps: 60,
        frameMs: 16.6,
        backend: 'Initializing...',
        subsystemsCount: 0,
      },
    }
  }

  /**
   * Register a subsystem in one line. Subsystems are automatically sorted by priority.
   * @param {import('./Subsystem.js').Subsystem} subsystem
   */
  register(subsystem) {
    if (this._byId.has(subsystem.id)) {
      throw new Error(`Subsystem "${subsystem.id}" is already registered.`)
    }
    this._byId.set(subsystem.id, subsystem)
    this._subsystems.push(subsystem)
    this._subsystems.sort((a, b) => a.priority - b.priority)
    this._telemetryProviders.set(subsystem.id, () => subsystem.getTelemetry())
    this.worldState.perf.subsystemsCount = this._subsystems.length
    return this
  }

  getSubsystem(id) {
    return this._byId.get(id) ?? null
  }

  getSubsystems() {
    return this._subsystems
  }

  /**
   * Set simulation time speed multiplier (0 = paused, 1 = real-time, 60 = 1 min/s, 3600 = 1 hr/s).
   * Moving away from live 1x transitions `worldState.timeMode` to `'custom'`.
   */
  setTimeScale(scale) {
    const ws = this.worldState
    const numericScale = Number(scale)
    if (!Number.isFinite(numericScale)) return ws.timeScale
    if (numericScale <= 0) {
      ws.paused = true
      ws.timeMode = 'custom'
    } else {
      ws.paused = false
      ws.timeScale = numericScale
      if (numericScale !== 1) {
        ws.timeMode = 'custom'
      } else if (ws.timeMode === 'live') {
        this._lastLiveSyncMs = ws.simDate.getTime()
      }
    }
    this.events.emit('time:changed', {
      simDate: ws.simDate,
      timeScale: ws.timeScale,
      paused: ws.paused,
      timeMode: ws.timeMode,
    })
    return ws.timeScale
  }

  /**
   * Resync simulation clock to the exact real current UTC moment at 1x live wall-clock speed.
   */
  syncToLiveNow() {
    const ws = this.worldState
    const now = new Date()
    ws.simDate = now
    ws.timeScale = 1
    ws.paused = false
    ws.timeMode = 'live'
    this._lastLiveSyncMs = now.getTime()
    this.events.emit('time:changed', {
      simDate: ws.simDate,
      timeScale: ws.timeScale,
      paused: ws.paused,
      timeMode: ws.timeMode,
    })
    return ws.simDate
  }

  /**
   * Jump simulation clock to an explicit Date or ISO-8601 UTC timestamp in custom time mode.
   */
  setSimDate(dateOrIso) {
    const ws = this.worldState
    const next = dateOrIso instanceof Date ? new Date(dateOrIso.getTime()) : new Date(dateOrIso)
    if (Number.isNaN(next.getTime())) return ws.simDate
    ws.simDate = next
    ws.timeMode = 'custom'
    this.events.emit('time:changed', {
      simDate: ws.simDate,
      timeScale: ws.timeScale,
      paused: ws.paused,
      timeMode: ws.timeMode,
    })
    return ws.simDate
  }

  /**
   * Move simulation date to a specific day of year (1..365, e.g. 80 = Mar Equinox,
   * 172 = Jun Solstice, 266 = Sep Equinox, 355 = Dec Solstice) while keeping current UTC time of day.
   */
  setDayOfYear(dayOfYear) {
    const ws = this.worldState
    const day = Math.max(1, Math.min(366, Math.round(Number(dayOfYear) || 1)))
    const cur = ws.simDate
    ws.simDate = new Date(
      Date.UTC(
        cur.getUTCFullYear(),
        0,
        day,
        cur.getUTCHours(),
        cur.getUTCMinutes(),
        cur.getUTCSeconds(),
        cur.getUTCMilliseconds(),
      ),
    )
    ws.timeMode = 'custom'
    this.events.emit('time:changed', {
      simDate: ws.simDate,
      timeScale: ws.timeScale,
      paused: ws.paused,
      timeMode: ws.timeMode,
    })
    return ws.simDate
  }

  registerTelemetryProvider(id, fn) {
    this._telemetryProviders.set(id, fn)
  }

  collectTelemetry() {
    const out = []
    for (const sub of this._subsystems) {
      const provider = this._telemetryProviders.get(sub.id)
      const data = provider ? provider() : {}
      out.push({
        id: sub.id,
        label: sub.label,
        enabled: sub.enabled,
        metrics: data,
      })
    }
    return out
  }

  /** Initialize renderer backend & every registered subsystem in priority order. */
  async init() {
    const isWebGPU = Boolean(this.renderer.backend?.isWebGPUBackend)
    this.worldState.perf.backend = isWebGPU ? 'WebGPU' : 'WebGL2 Fallback'

    const ctx = {
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      roots: this.roots,
      anchorFrame: this.anchorFrame,
      events: this.events,
      worldState: this.worldState,
      kernel: this,
    }

    for (const sub of this._subsystems) {
      await sub.init(ctx)
      sub._initialized = true
    }

    this.events.emit('kernel:ready', { worldState: this.worldState })
  }

  /**
   * Synchronize floating-origin scene roots with the current camera ECEF position.
   * Camera stays locked at (0, 0, 0) in Three.js space so GPU coordinates near the viewer
   * never suffer 32-bit float jitter from 6,371 km Earth distances.
   */
  syncFloatingOrigin() {
    const camECEF = this.worldState.camera.ecef
    const af = this.anchorFrame

    // Planet center (0,0,0 ECEF) positioned relative to camera in Float64
    af.ecefToCameraRel({ x: 0, y: 0, z: 0 }, camECEF, this.roots.planetRoot.position)
    this.roots.planetRoot.quaternion.copy(af.ecefToSceneQuat)

    // Local 6 km valley/street root anchored at anchorECEF relative to camera in Float64
    // Shown in Procedural Tectonic mode so procedural flora/trees never float over Real Earth cities!
    this.roots.localRoot.visible = this.worldState.planet.mode === 'procedural'
    af.ecefToCameraRel(af.anchorECEF, camECEF, this.roots.localRoot.position)

    // Sky & telemetry roots stay centered on camera
    this.roots.skyRoot.position.set(0, 0, 0)
    this.roots.telemetryRoot.position.set(0, 0, 0)

    this.camera.position.set(0, 0, 0)
  }

  /** Start the fixed-timestep + requestAnimationFrame simulation loop. */
  start(onBeforeRender = null, onAfterRender = null) {
    if (this._running) return
    this._running = true
    this._lastNow = performance.now()

    const loop = (now) => {
      if (!this._running) return
      this._rafId = requestAnimationFrame(loop)

      const rawDtMs = now - this._lastNow
      this._lastNow = now
      const frameDt = Math.min(Math.max(rawDtMs / 1000, 0.0001), 0.1)

      // Smooth FPS profiler
      this._fpsFrames++
      this._fpsWindowMs += rawDtMs
      if (this._fpsWindowMs >= 400) {
        this.worldState.perf.fps = Math.round((this._fpsFrames * 1000) / this._fpsWindowMs)
        this.worldState.perf.frameMs = Number((this._fpsWindowMs / this._fpsFrames).toFixed(1))
        this._fpsFrames = 0
        this._fpsWindowMs = 0
      }

      this.worldState.realElapsedSec += frameDt

      // Fixed-timestep simulation ticks
      this._accumulator += frameDt
      let steps = 0
      while (this._accumulator >= this.fixedDt && steps < this.maxSubsteps) {
        this._stepSimulation(this.fixedDt)
        this._accumulator -= this.fixedDt
        steps++
      }

      if (onBeforeRender) onBeforeRender(frameDt, this.worldState)

      // Keep camera at GPU origin (0,0,0) and shift scene roots in Float64
      this.syncFloatingOrigin()

      // Per-frame subsystem render sync
      for (const sub of this._subsystems) {
        if (sub.enabled && sub._initialized) {
          sub.render(this.renderer, this.scene, this.camera, this.worldState, frameDt)
        }
      }

      this.renderer.render(this.scene, this.camera)

      if (onAfterRender) onAfterRender(frameDt, this.worldState)
    }

    this._rafId = requestAnimationFrame(loop)
  }

  _stepSimulation(dt) {
    const ws = this.worldState
    if (!ws.paused) {
      if (ws.timeMode === 'live' && ws.timeScale === 1) {
        // Detect if a legacy caller externally mutated worldState.simDate (e.g. HUD time slider)
        if (Math.abs(ws.simDate.getTime() - this._lastLiveSyncMs) > 1000) {
          ws.timeMode = 'custom'
          const scaledDt = dt * ws.timeScale
          ws.elapsedSimSec += scaledDt
          ws.simDate = new Date(ws.simDate.getTime() + scaledDt * 1000)
        } else {
          const nowMs = Date.now()
          const deltaSec = Math.max(0, (nowMs - this._lastLiveSyncMs) / 1000)
          ws.elapsedSimSec += deltaSec > 5 ? dt : deltaSec
          ws.simDate = new Date(nowMs)
          this._lastLiveSyncMs = nowMs
        }
      } else {
        if (ws.timeMode === 'live' && ws.timeScale !== 1) {
          ws.timeMode = 'custom'
        }
        const scaledDt = dt * ws.timeScale
        ws.elapsedSimSec += scaledDt
        ws.simDate = new Date(ws.simDate.getTime() + scaledDt * 1000)
      }
    }

    for (const sub of this._subsystems) {
      if (sub.enabled && sub._initialized) {
        sub.tick(dt, ws)
      }
    }
  }

  stop() {
    this._running = false
    if (this._rafId) cancelAnimationFrame(this._rafId)
    this._rafId = 0
  }

  dispose() {
    this.stop()
    for (const sub of this._subsystems) {
      sub.dispose()
    }
    this._subsystems.length = 0
    this._byId.clear()
    this._telemetryProviders.clear()
    this.events.clear()
  }
}
