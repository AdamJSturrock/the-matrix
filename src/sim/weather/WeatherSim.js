import * as THREE from 'three/webgpu'
import {
  Fn,
  clamp,
  cos,
  dot,
  float,
  floor,
  fract,
  mix,
  normalize,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import {
  CLOUD_RADIUS_RATIO,
  DEG2RAD,
  R_EARTH,
  clamp as clampJS,
  fbm2D,
} from '../../core/constants.js'

const hash31 = Fn(([p]) => {
  const p3 = fract(p.mul(0.1031))
  const p3d = p3.add(dot(p3, p3.yzx.add(33.33)))
  return fract(p3d.x.add(p3d.y).mul(p3d.z))
})

const noise3D = Fn(([p]) => {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)))
  const n000 = hash31(i.add(vec3(0, 0, 0)))
  const n100 = hash31(i.add(vec3(1, 0, 0)))
  const n010 = hash31(i.add(vec3(0, 1, 0)))
  const n110 = hash31(i.add(vec3(1, 1, 0)))
  const n001 = hash31(i.add(vec3(0, 0, 1)))
  const n101 = hash31(i.add(vec3(1, 0, 1)))
  const n011 = hash31(i.add(vec3(0, 1, 1)))
  const n111 = hash31(i.add(vec3(1, 1, 1)))
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z,
  )
})

const cloudFbm = Fn(([p]) => {
  const v0 = noise3D(p).mul(0.54)
  const v1 = noise3D(p.mul(2.15).add(vec3(7.2, 3.1, 11.4))).mul(0.28)
  const v2 = noise3D(p.mul(4.35).add(vec3(19.6, 8.8, 4.2))).mul(0.18)
  return v0.add(v1).add(v2)
})

/**
 * WeatherSim:
 *  - Global atmospheric wind field (trade winds, westerlies, baroclinic pressure fronts)
 *  - Live Open-Meteo real-world weather fetcher (zero API key!) with deterministic offline fallback
 *  - WebGPU TSL animated global cloud deck (`CLOUD_RADIUS_RATIO * R_EARTH`)
 */
export class WeatherSim extends Subsystem {
  constructor() {
    super({ id: 'weather', label: 'Atmosphere & Weather', priority: 30 })
    this._cloudMesh = null
    this._uTime = uniform(0)
    this._uCloudCover = uniform(0.45)
    this._uStormIndex = uniform(0.15)
    this._uSunDirECEF = uniform(new THREE.Vector3(1, 0.2, 0))
    this._uOpacity = uniform(0.85)
    this._liveOverride = null
    this._fetching = false
  }

  async init(ctx) {
    this.ctx = ctx
    this._buildCloudDeck(ctx.roots.planetRoot)
    // Run an initial procedural weather tick immediately, then opportunistically try Open-Meteo
    this.tick(0, ctx.worldState)
    this.fetchLiveWeather(ctx.worldState.camera.latDeg, ctx.worldState.camera.lonDeg).catch(() => {})
  }

  _buildCloudDeck(parent) {
    const geo = new THREE.SphereGeometry(R_EARTH * CLOUD_RADIUS_RATIO, 96, 64)
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    const evalCloudAlpha = Fn(([pUnit]) => {
      // Trade-wind zonal drift + Coriolis cyclone swirl
      const drift = this._uTime.mul(0.012)
      const swirlAngle = pUnit.y.mul(2.6).add(drift)
      const c = cos(swirlAngle)
      const s = sin(swirlAngle)
      const warped = vec3(
        pUnit.x.mul(c).sub(pUnit.z.mul(s)),
        pUnit.y.mul(1.35),
        pUnit.x.mul(s).add(pUnit.z.mul(c)),
      )
      const raw = cloudFbm(warped.mul(3.4))
      const threshold = float(0.68).sub(this._uCloudCover.mul(0.36))
      return smoothstep(threshold, threshold.add(0.24), raw)
    })

    mat.colorNode = Fn(() => {
      const pUnit = normalize(positionLocal)
      const sunDot = dot(pUnit, normalize(this._uSunDirECEF))
      const dayLit = smoothstep(-0.18, 0.28, sunDot)
      const sunset = clamp(float(1.0).sub(dot(pUnit, normalize(this._uSunDirECEF)).abs().mul(4.5)), 0.0, 1.0)
      const stormDark = float(1.0).sub(this._uStormIndex.mul(0.32))
      const baseDay = vec3(0.95, 0.97, 1.0).mul(stormDark)
      const nightTint = vec3(0.04, 0.06, 0.11)
      const lit = mix(nightTint, baseDay, dayLit)
      return mix(lit, vec3(0.98, 0.54, 0.32), sunset.mul(0.45))
    })()

    mat.opacityNode = Fn(() => {
      const pUnit = normalize(positionLocal)
      return evalCloudAlpha(pUnit).mul(this._uOpacity)
    })()

    this._cloudMesh = new THREE.Mesh(geo, mat)
    this._cloudMesh.name = 'GlobalCloudDeck'
    this._cloudMesh.frustumCulled = false
    parent.add(this._cloudMesh)
  }

  /**
   * Fetch live real-world meteorology from Open-Meteo (free, no API key required).
   * Falls back cleanly to the deterministic procedural atmosphere if offline or timed out.
   */
  async fetchLiveWeather(latDeg, lonDeg) {
    if (this._fetching || typeof fetch !== 'function') return false
    this._fetching = true
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4500)

    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${latDeg.toFixed(3)}&longitude=${lonDeg.toFixed(3)}` +
        `&current=temperature_2m,pressure_msl,cloud_cover,wind_speed_10m,wind_direction_10m,precipitation`
      const res = await fetch(url, { signal: controller.signal })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      const cur = json?.current
      if (!cur) throw new Error('Missing current weather payload')

      const windSpeedMs = (Number(cur.wind_speed_10m) || 12) / 3.6
      const windDirDeg = Number(cur.wind_direction_10m) || 240
      const pressureHpa = Number(cur.pressure_msl) || 1013.2
      const temperatureC = Number(cur.temperature_2m) || 15
      const cloudCover = clampJS((Number(cur.cloud_cover) || 35) / 100, 0, 1)
      const precipMm = Number(cur.precipitation) || 0
      const stormIndex = clampJS(
        (1015 - pressureHpa) / 32 + precipMm * 0.15 + Math.max(0, windSpeedMs - 10) * 0.04,
        0,
        1,
      )

      this._liveOverride = {
        fetchedAt: Date.now(),
        latDeg,
        lonDeg,
        windSpeedMs,
        windDirDeg,
        pressureHpa,
        temperatureC,
        cloudCover,
        stormIndex,
      }
      this.ctx?.events.emit('weather:updated', { source: 'open-meteo', data: this._liveOverride })
      return true
    } catch {
      this._liveOverride = null
      return false
    } finally {
      clearTimeout(timer)
      this._fetching = false
    }
  }

  tick(dt, worldState) {
    void dt
    const w = worldState.weather
    const lat = worldState.camera.latDeg
    const lon = worldState.camera.lonDeg
    const tHours = worldState.elapsedSimSec / 3600

    if (this._liveOverride) {
      const lo = this._liveOverride
      // Gentle living gusts layered atop live Open-Meteo baseline
      const gust = Math.sin(worldState.realElapsedSec * 0.65) * 0.9
      w.source = 'Open-Meteo Live'
      w.windSpeedMs = Math.max(0.5, lo.windSpeedMs + gust)
      w.windDirDeg = (lo.windDirDeg + Math.sin(worldState.realElapsedSec * 0.15) * 6 + 360) % 360
      w.pressureHpa = lo.pressureHpa
      w.temperatureC = lo.temperatureC
      w.cloudCover = lo.cloudCover
      w.stormIndex = lo.stormIndex
    } else {
      // Deterministic procedural planetary wind & baroclinic front model
      const absLat = Math.abs(lat)
      const frontNoise = fbm2D(lon * 0.04 + tHours * 0.08, lat * 0.04 - tHours * 0.03, 3, 707)
      const pressureHpa = 994 + frontNoise * 38
      // Trade winds near equator (easterlies), mid-latitude westerlies (30°-60°)
      const baseWindDir = absLat < 28 ? 75 : absLat < 62 ? 250 : 105
      const windDirDeg = (baseWindDir + (frontNoise - 0.5) * 85 + 360) % 360
      const windSpeedMs = clampJS(3.2 + (1016 - pressureHpa) * 0.35 + frontNoise * 6.5, 1.4, 26)
      const cloudCover = clampJS(0.18 + (1022 - pressureHpa) / 36, 0.08, 0.95)
      const stormIndex = clampJS((1008 - pressureHpa) / 20, 0, 1)
      const diurnal = Math.sin(((worldState.astronomy.sunElevationDeg ?? 20) * DEG2RAD)) * 5.5
      const temperatureC = 28 - absLat * 0.52 + diurnal - cloudCover * 2.5

      w.source = 'Procedural Fronts'
      w.windSpeedMs = windSpeedMs
      w.windDirDeg = windDirDeg
      w.pressureHpa = pressureHpa
      w.temperatureC = temperatureC
      w.cloudCover = cloudCover
      w.stormIndex = stormIndex
    }

    const rad = w.windDirDeg * DEG2RAD
    w.windVector = {
      x: Math.sin(rad) * w.windSpeedMs,
      z: -Math.cos(rad) * w.windSpeedMs,
    }
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const ws = worldState
    const w = ws.weather
    this._cloudMesh.visible = ws.toggles.clouds

    this._uTime.value = ws.realElapsedSec + ws.elapsedSimSec * 0.002
    this._uCloudCover.value = w.cloudCover
    this._uStormIndex.value = w.stormIndex

    const s = ws.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()

    // Smoothly dissolve global cloud shell as camera descends close to cloud deck (~14 km)
    const alt = ws.camera.altitude
    const deckAlt = R_EARTH * (CLOUD_RADIUS_RATIO - 1) // ~14 km
    const distToDeck = Math.abs(alt - deckAlt)
    const fadeNearDeck = clampJS(distToDeck / 6500, 0.12, 1.0)
    const lowAltOpacity = alt < deckAlt ? 0.38 : 0.86
    this._uOpacity.value = lowAltOpacity * fadeNearDeck
  }

  getTelemetry() {
    const w = this.ctx?.worldState.weather
    if (!w) return {}
    return {
      Source: w.source,
      Wind: `${w.windSpeedMs.toFixed(1)} m/s @ ${Math.round(w.windDirDeg)}°`,
      Pressure: `${w.pressureHpa.toFixed(1)} hPa`,
      Temp: `${w.temperatureC.toFixed(1)} °C`,
      'Cloud / Storm': `${Math.round(w.cloudCover * 100)}% / ${Math.round(w.stormIndex * 100)}%`,
    }
  }

  dispose() {
    this._cloudMesh?.geometry.dispose()
    this._cloudMesh?.material.dispose()
  }
}
