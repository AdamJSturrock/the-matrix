import * as THREE from 'three/webgpu'
import { SimulationKernel } from './core/SimulationKernel.js'
import { CameraRig } from './core/CameraRig.js'
import { Hud } from './ui/Hud.js'

// Core Living-World Subsystems (drop in a new folder under src/sim/<name>/ and register in one line!)
import { AstronomySim } from './sim/astronomy/AstronomySim.js'
import { createSkyEnvironmentIBL } from './sim/astronomy/SkyEnvironmentIBL.js'
import { AuroraSim } from './sim/astronomy/AuroraSim.js'
import { PlanetSystem } from './sim/planet/PlanetSystem.js'
import { WeatherSim } from './sim/weather/WeatherSim.js'
import { RealCitySystem } from './sim/city/RealCitySystem.js'
import { RealForestSystem } from './sim/vegetation/RealForestSystem.js'
import { HorizonGrassSystem } from './sim/flora/HorizonGrassSystem.js'
import { WeedsHabitats } from './sim/flora/WeedsHabitats.js'
import { ProcForest } from './sim/flora/ProcForest.js'
import { LiveTelemetrySim } from './sim/telemetry/LiveTelemetrySim.js'
import { CrowdSim } from './sim/agents/CrowdSim.js'
import { AudioSim } from './sim/audio/AudioSim.js'
import { applyWaterSettings, parseWaterUrlParams, writeWaterUrlParams } from './sim/water/waterSettings.js'

const VALID_PRESETS = new Set(['street', 'valley', 'sky', 'leo', 'orbit'])
const VALID_LENSES = new Set(['daylight', 'flir', 'nvg', 'radar'])
const VALID_WEATHER = new Set(['live', 'clear', 'clouds', 'storm'])
const VALID_TRAVERSAL_MODES = new Set(['free', 'walk', 'drive', 'flight', 'fly'])
const URL_TOGGLE_DEFAULTS = {
  water: true,
  cities: true,
  atmosphere: true,
  clouds: true,
  aurora: true,
  telemetry: true,
  horizonCulling: true,
  horizonDebug: false,
  agents: true,
  inertialOrbit: true,
}

function parseFiniteParam(params, key) {
  const raw = params.get(key)
  if (raw === null || raw.trim() === '') return null
  const num = Number(raw)
  return Number.isFinite(num) ? num : null
}

function parseBoolParam(params, key) {
  const raw = params.get(key)
  if (raw === null) return null
  const norm = raw.trim().toLowerCase()
  if (norm === '1' || norm === 'true') return true
  if (norm === '0' || norm === 'false') return false
  return null
}

function applyUrlState(kernel, cameraRig, search = window.location.search) {
  if (!search) return false
  const params = new URLSearchParams(search)
  const ws = kernel.worldState

  const dateParam = params.get('date')
  if (dateParam) {
    const parsed = new Date(dateParam)
    if (!Number.isNaN(parsed.getTime())) {
      kernel.setSimDate(parsed)
    }
  }

  const lat = parseFiniteParam(params, 'lat')
  const lon = parseFiniteParam(params, 'lon')
  const alt = parseFiniteParam(params, 'alt')
  const yaw = parseFiniteParam(params, 'yaw')
  const pitch = parseFiniteParam(params, 'pitch')
  const preset = params.get('preset')?.trim().toLowerCase()

  if (lat !== null || lon !== null || alt !== null) {
    ws.planet.mode = 'real-earth'
    const target = { immediate: true }
    if (lat !== null) target.latDeg = lat
    if (lon !== null) target.lonDeg = lon
    if (alt !== null) target.altitude = alt
    if (yaw !== null) target.yaw = yaw
    if (pitch !== null) {
      target.pitch = pitch
    } else if (alt !== null && alt > 120_000) {
      const spaceT = Math.max(0, Math.min(1, Math.log10(alt / 120_000) / 2.1))
      target.pitch = -0.55 + (-1.5 - -0.55) * spaceT
    }
    cameraRig.flyTo(target)
  } else if (preset && VALID_PRESETS.has(preset)) {
    cameraRig.applyPreset(preset, true)
  }

  const lens = params.get('lens')?.trim().toLowerCase()
  if (lens && VALID_LENSES.has(lens)) {
    ws.visionLens = lens
  }

  const mode = params.get('mode')?.trim().toLowerCase()
  if (mode && VALID_TRAVERSAL_MODES.has(mode)) {
    cameraRig.setTraversalMode(mode, false)
  }

  const weather = params.get('weather')?.trim().toLowerCase()
  if (weather && VALID_WEATHER.has(weather)) {
    kernel.getSubsystem('weather')?.setWeatherPreset?.(weather)
  }

  for (const key of Object.keys(URL_TOGGLE_DEFAULTS)) {
    const val = parseBoolParam(params, key)
    if (val !== null) {
      ws.toggles[key] = val
    }
  }

  const waterPatch = parseWaterUrlParams(params)
  if (waterPatch) {
    applyWaterSettings(ws.water, waterPatch)
  }

  return true
}

function buildShareUrl(kernel, cameraRig) {
  const ws = kernel.worldState
  const lat = Number.isFinite(cameraRig.latDeg) ? cameraRig.latDeg : ws.camera.latDeg
  const lon = Number.isFinite(cameraRig.lonDeg) ? cameraRig.lonDeg : ws.camera.lonDeg
  const alt = Number.isFinite(cameraRig.altitude) ? cameraRig.altitude : ws.camera.altitude
  const lens = VALID_LENSES.has(ws.visionLens) ? ws.visionLens : 'daylight'
  const rawWeather = kernel.getSubsystem('weather')?.getWeatherPreset?.() || 'live'
  const weather = VALID_WEATHER.has(rawWeather) ? rawWeather : 'live'

  const params = new URLSearchParams()
  params.set('lat', lat.toFixed(4))
  params.set('lon', lon.toFixed(4))
  params.set('alt', String(Math.max(1, Math.round(alt))))
  params.set('lens', lens)
  params.set('weather', weather)
  if (cameraRig.traversalMode && cameraRig.traversalMode !== 'free') {
    params.set('mode', cameraRig.traversalMode)
  }

  if (ws.timeMode !== 'live' && ws.simDate instanceof Date && !Number.isNaN(ws.simDate.getTime())) {
    params.set('date', ws.simDate.toISOString().replace(/\.\d{3}Z$/, 'Z'))
  }

  for (const [key, defaultVal] of Object.entries(URL_TOGGLE_DEFAULTS)) {
    if (key in ws.toggles && Boolean(ws.toggles[key]) !== defaultVal) {
      params.set(key, ws.toggles[key] ? '1' : '0')
    }
  }

  writeWaterUrlParams(params, ws.water)

  const url = new URL(window.location.href)
  url.search = params.toString()
  url.hash = ''
  return url.toString()
}

async function bootstrap() {
  const viewportEl = document.getElementById('viewport')
  const hudEl = document.getElementById('hud-root')

  // WebGPU Renderer (Three.js r187 automatically falls back to WebGL2 if WebGPU is unavailable)
  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    logarithmicDepthBuffer: true,
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  viewportEl.appendChild(renderer.domElement)

  await renderer.init()

  const scene = new THREE.Scene()
  let skyIBL = null
  try {
    skyIBL = createSkyEnvironmentIBL(renderer)
    if (skyIBL?.envMap) {
      scene.environment = skyIBL.envMap
      scene.environmentIntensity = 0.85
    }
  } catch (err) {
    console.warn('[The Matrix] SkyEnvironmentIBL init fallback (continuing without PMREM IBL):', err)
  }
  window.addEventListener('beforeunload', () => {
    skyIBL?.dispose?.()
  })
  const camera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.25,
    12_000_000,
  )

  // Assemble the modular SimulationKernel and register all subsystems in one line each
  const kernel = new SimulationKernel({ renderer, scene, camera })
  const realCity = new RealCitySystem()
  const realForest = new RealForestSystem()
  realCity.setForestSystem(realForest)

  kernel
    .register(new AstronomySim())
    .register(new AuroraSim())
    .register(new PlanetSystem())
    .register(new WeatherSim())
    .register(realCity)
    .register(realForest)
    .register(new HorizonGrassSystem())
    .register(new WeedsHabitats())
    .register(new ProcForest())
    .register(new LiveTelemetrySim())
    .register(new CrowdSim())
    .register(new AudioSim())

  await kernel.init()

  // Floating-origin Earth-to-Street camera rig, URL permalink restore & tactical HUD
  const cameraRig = new CameraRig(camera, renderer.domElement, kernel)
  applyUrlState(kernel, cameraRig)
  const getShareUrl = () => buildShareUrl(kernel, cameraRig)
  const hud = new Hud(hudEl, kernel, cameraRig, { getShareUrl })

  // Expose clean scripting / MCP-ready telemetry & camera control API
  window.__THE_MATRIX__ = {
    kernel,
    cameraRig,
    hud,
    THREE,
    getShareUrl,
    setLens(lensId) {
      return hud.setLens(lensId)
    },
    setTraversalMode(mode) {
      const next = cameraRig.setTraversalMode(mode)
      hud.refresh(true)
      hud.updateMinimap(true)
      return next
    },
    toggleMinimap(visible) {
      return visible === undefined ? hud.toggleMinimap() : hud.setMinimapVisible(visible)
    },
    async searchAndFly(query, immediate = true) {
      const results = await cameraRig.searchPlaces(query)
      if (!results.length) return null
      cameraRig.flyToPlace(results[0], immediate)
      hud.refresh(true)
      return results[0]
    },
    setWeatherPreset(presetId) {
      kernel.getSubsystem('weather')?.setWeatherPreset?.(presetId)
      hud.refresh(true)
      return presetId
    },
    setWaterStyle(style, tuning = {}) {
      return hud.setWaterSettings({ ...tuning, style })
    },
    flyToDestination(destId, immediate = false) {
      kernel.worldState.planet.mode = 'real-earth'
      cameraRig.flyToDestination(destId, immediate)
      hud.refresh(true)
      return {
        destination: cameraRig.activeDestination,
        latDeg: cameraRig.targetLatDeg,
        lonDeg: cameraRig.targetLonDeg,
        altitude: cameraRig.targetAltitude,
      }
    },
    flyTo(target) {
      cameraRig.flyTo(target)
      hud.refresh(true)
      return {
        preset: cameraRig.activePreset,
        latDeg: cameraRig.targetLatDeg,
        lonDeg: cameraRig.targetLonDeg,
        altitude: cameraRig.targetAltitude,
      }
    },
    rideAlong(entityId) {
      cameraRig.setRideAlong(entityId ?? null)
      hud.refresh(true)
      return cameraRig.rideAlongId
    },
    syncToLiveNow() {
      if (typeof kernel.syncToLiveNow === 'function') {
        kernel.syncToLiveNow()
      } else {
        kernel.worldState.simDate = new Date()
        kernel.worldState.paused = false
        kernel.worldState.timeScale = 1
        kernel.worldState.timeMode = 'live'
      }
      hud.refresh(true)
      return kernel.worldState.simDate.toISOString()
    },
    setDayOfYear(dayOfYear) {
      if (typeof kernel.setDayOfYear === 'function') {
        kernel.setDayOfYear(dayOfYear)
      } else {
        const prev = kernel.worldState.simDate
        kernel.worldState.simDate = new Date(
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
        kernel.worldState.timeMode = 'manual'
      }
      hud.refresh(true)
      return kernel.worldState.simDate.toISOString()
    },
    getTelemetrySnapshot() {
      const ws = kernel.worldState
      return {
        simDate: ws.simDate.toISOString(),
        timeMode: ws.timeMode ?? 'manual',
        paused: ws.paused,
        timeScale: ws.timeScale,
        visionLens: ws.visionLens,
        liveFeedStatus: ws.telemetry.feedStatus ?? kernel.getSubsystem('telemetry')?.getLiveFeedStatus?.() ?? 'Offline Sim',
        perf: { ...ws.perf },
        camera: {
          preset: ws.camera.preset,
          rideAlongId: ws.camera.rideAlongId,
          traversalMode: ws.camera.traversalMode ?? cameraRig.traversalMode,
          speedMs: ws.camera.speedMs ?? cameraRig.speedMs,
          headingDeg: ws.camera.headingDeg ?? cameraRig.headingDeg,
          latDeg: ws.camera.latDeg,
          lonDeg: ws.camera.lonDeg,
          altitude: ws.camera.altitude,
          localPos: { ...ws.camera.localPos },
        },
        toggles: { ...ws.toggles },
        water: { ...ws.water },
        astronomy: {
          sunElevationDeg: ws.astronomy.sunElevationDeg,
          sunAzimuthDeg: ws.astronomy.sunAzimuthDeg,
          moonPhase: ws.astronomy.moonPhase,
          tideMeters: ws.astronomy.tideMeters,
        },
        aurora: { ...ws.aurora },
        weather: {
          source: ws.weather.source,
          windSpeedMs: ws.weather.windSpeedMs,
          windDirDeg: ws.weather.windDirDeg,
          pressureHpa: ws.weather.pressureHpa,
          temperatureC: ws.weather.temperatureC,
          cloudCover: ws.weather.cloudCover,
          stormIndex: ws.weather.stormIndex,
        },
        flora: {
          totalInstances: ws.flora.totalInstances,
          visibleInstances: ws.flora.visibleInstances,
          culledPercent: ws.flora.culledPercent,
          habitatZones: ws.flora.habitatZones,
          horizonSectors: ws.flora.horizonSectors,
          horizonSteps: ws.flora.horizonSteps,
          culling: {
            grass: { ...ws.flora.culling.grass },
            crops: { ...ws.flora.culling.crops },
            trees: { ...ws.flora.culling.trees },
            agents: { ...ws.flora.culling.agents },
          },
        },
        telemetryCounts: { ...ws.telemetry.counts },
        agents: { ...ws.agents },
        subsystems: kernel.collectTelemetry(),
      }
    },
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  // Start the fixed-timestep simulation + WebGPU render loop
  kernel.start(
    (frameDt) => {
      cameraRig.update(frameDt)
    },
    () => {
      hud.refresh(false)
      hud.updateMinimap(false)
    },
  )
}

bootstrap().catch((err) => {
  console.error('[The Matrix] Bootstrap failed:', err)
  const hudEl = document.getElementById('hud-root')
  if (hudEl) {
    hudEl.innerHTML = `<div class="hud-panel" style="padding:16px;margin:auto;max-width:480px;font-family:monospace;color:#fca5a5;">
      <strong>THE MATRIX — Initialization Error</strong><br/><br/>${String(err?.message ?? err)}
    </div>`
  }
})
