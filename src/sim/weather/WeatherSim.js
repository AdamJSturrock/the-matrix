import * as THREE from 'three/webgpu'
import {
  Fn,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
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

const WEATHER_PRESETS = {
  clear: { label: 'Clear Skies', cloudCover: 0.14, stormIndex: 0.0, windSpeedMs: 3.2, pressureHpa: 1024 },
  clouds: { label: 'Cumulus Deck', cloudCover: 0.62, stormIndex: 0.15, windSpeedMs: 7.4, pressureHpa: 1011 },
  storm: { label: 'Thunderstorm', cloudCover: 0.88, stormIndex: 0.92, windSpeedMs: 18.5, pressureHpa: 992 },
}

/**
 * WeatherSim:
 *  - Global atmospheric wind field (trade winds, westerlies, baroclinic pressure fronts)
 *  - Live Open-Meteo real-world weather fetcher (zero API key!) + 1-click Clear / Clouds / Storm presets
 *  - Dual-regime WebGPU TSL Clouds:
 *      1. Local 3D Volumetric Raymarched Cumulus & Storm Anvil Dome (< 38 km) with Henyey-Greenstein
 *         solar silver-lining scattering, Beer-Lambert depth shading & live GPU lightning sheet flashes!
 *      2. Global Planetary Cloud Shell (`CLOUD_RADIUS_RATIO * R_EARTH`) for LEO & Orbit!
 */
export class WeatherSim extends Subsystem {
  constructor() {
    super({ id: 'weather', label: 'Atmosphere & Weather', priority: 30 })
    this._cloudMesh = null
    this._volCloudDome = null
    this._uTime = uniform(0)
    this._uCloudCover = uniform(0.45)
    this._uStormIndex = uniform(0.15)
    this._uSunDirECEF = uniform(new THREE.Vector3(1, 0.2, 0))
    this._uSunDirScene = uniform(new THREE.Vector3(0.5, 0.6, 0.5))
    this._uCamUpScene = uniform(new THREE.Vector3(0, 1, 0))
    this._uCamEastScene = uniform(new THREE.Vector3(1, 0, 0))
    this._uCamNorthScene = uniform(new THREE.Vector3(0, 0, -1))
    this._uCamAlt = uniform(1200)
    this._uOpacity = uniform(0.85)
    this._uVolOpacity = uniform(0.85)
    this._uLightningFlash = uniform(0)
    this._uLightningDir = uniform(new THREE.Vector2(0.3, -0.4))

    this._liveOverride = null
    this._manualPreset = null // null ('live') | 'clear' | 'clouds' | 'storm'
    this._fetching = false
    this._lightningCooldown = 1.6
    this._lightningFlash = 0
  }

  async init(ctx) {
    this.ctx = ctx
    this._buildCloudDeck(ctx.roots.planetRoot)
    this._buildVolumetricSkyClouds(ctx.roots.skyRoot)
    this.tick(0, ctx.worldState)
    this.fetchLiveWeather(ctx.worldState.camera.latDeg, ctx.worldState.camera.lonDeg).catch(() => {})
  }

  setWeatherPreset(presetId) {
    if (!presetId || presetId === 'live') {
      this._manualPreset = null
      const cam = this.ctx?.worldState.camera
      if (cam) this.fetchLiveWeather(cam.latDeg, cam.lonDeg).catch(() => {})
    } else if (WEATHER_PRESETS[presetId]) {
      this._manualPreset = presetId
      if (presetId === 'storm') {
        // Trigger an immediate dramatic sheet flash when entering Storm mode!
        this._lightningFlash = 1.0
        this._lightningCooldown = 1.8
      }
    }
    this.ctx?.events.emit('weather:presetChanged', { preset: this._manualPreset || 'live' })
  }

  getWeatherPreset() {
    return this._manualPreset || 'live'
  }

  _buildVolumetricSkyClouds(parent) {
    // 3D Volumetric Multi-Layer Raymarched Cumulus & Lightning Storm Dome (centered on camera skyRoot!)
    const geo = new THREE.SphereGeometry(1, 56, 36)
    const mat = new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    })

    const evalLayerDensity = Fn(([uvPos, cover, storm]) => {
      const drift = vec2(this._uTime.mul(0.018), this._uTime.mul(0.009))
      const p3 = vec3(uvPos.x.add(drift.x), uvPos.y.add(drift.y), this._uTime.mul(0.008))
      const base = cloudFbm(p3.mul(1.0))
      const detail = cloudFbm(p3.mul(2.45).add(vec3(11.3, -6.1, 4.7)))
      const shape = base.mul(0.72).add(detail.mul(0.28))
      const thresh = float(0.62).sub(cover.mul(0.42)).sub(storm.mul(0.08))
      return smoothstep(thresh, thresh.add(0.2), shape)
    })

    mat.colorNode = Fn(() => {
      const rayDir = normalize(positionLocal)
      // Project ray into local planetary tangent basis (Up, East, North) so clouds sit horizontally anywhere on Earth!
      const up = normalize(this._uCamUpScene)
      const east = normalize(this._uCamEastScene)
      const north = normalize(this._uCamNorthScene)
      const rayUp = dot(rayDir, up)
      const rayE = dot(rayDir, east)
      const rayN = dot(rayDir, north)

      const aboveHor = smoothstep(0.02, 0.16, rayUp)
      const safeUp = max(rayUp, float(0.06))
      const sunDir = normalize(this._uSunDirScene)
      const sunUp = dot(sunDir, up)
      const dayLit = smoothstep(-0.14, 0.22, sunUp)
      const sunset = pow(clamp(float(1.0).sub(sunUp.sub(0.06).abs().div(0.24)), 0.0, 1.0), 2.0)

      // Henyey-Greenstein forward scattering silver-lining around sun
      const cosTheta = max(float(0.0), dot(rayDir, sunDir))
      const hgSilver = pow(cosTheta, 9.0).mul(0.68).add(pow(cosTheta, 36.0).mul(0.85))

      // 6-step volumetric optical march through cloud deck (2,600 m -> 5,200 m altitude!)
      const hBase = max(float(400.0), float(2800.0).sub(this._uCamAlt.mul(0.25)))
      const d0 = evalLayerDensity(vec2(rayE, rayN).mul(hBase.div(safeUp).mul(0.00018)), this._uCloudCover, this._uStormIndex)
      const d1 = evalLayerDensity(vec2(rayE, rayN).mul(hBase.mul(1.22).div(safeUp).mul(0.00018)).add(vec2(0.12, 0.06)), this._uCloudCover, this._uStormIndex)
      const d2 = evalLayerDensity(vec2(rayE, rayN).mul(hBase.mul(1.48).div(safeUp).mul(0.00018)).add(vec2(0.25, -0.09)), this._uCloudCover, this._uStormIndex)
      const d3 = evalLayerDensity(vec2(rayE, rayN).mul(hBase.mul(1.78).div(safeUp).mul(0.00018)).add(vec2(-0.18, 0.19)), this._uCloudCover, this._uStormIndex)

      const accumDens = d0.mul(0.38).add(d1.mul(0.32)).add(d2.mul(0.2)).add(d3.mul(0.1))
      // Beer-Lambert optical self-shadowing (thick storm bases turn moody slate-blue!)
      const opticalDepth = accumDens.mul(float(1.8).add(this._uStormIndex.mul(2.4)))
      const transmit = exp(opticalDepth.negate())

      const litTop = mix(vec3(0.06, 0.08, 0.14), vec3(0.98, 0.99, 1.0), dayLit)
      const stormShadow = mix(vec3(0.46, 0.54, 0.66), vec3(0.12, 0.15, 0.22), this._uStormIndex)
      const shadowCol = mix(vec3(0.025, 0.035, 0.065), stormShadow, dayLit)

      const baseCloud = mix(shadowCol, litTop, clamp(transmit.mul(0.75).add(0.25), 0.0, 1.0))
      const sunsetTint = vec3(1.0, 0.46, 0.22).mul(sunset).mul(0.58)
      const silverRim = vec3(1.0, 0.96, 0.88).mul(hgSilver).mul(transmit).mul(dayLit).mul(0.72)

      // Live GPU Storm Lightning Sheet Flash illuminating thunderheads from within!
      const horizDir = normalize(vec2(rayE, rayN).add(vec2(0.0001, 0.0001)))
      const boltAlign = pow(max(float(0.0), dot(horizDir, normalize(this._uLightningDir))), 6.0)
      const boltGlow = vec3(0.78, 0.88, 1.0)
        .mul(this._uLightningFlash)
        .mul(boltAlign.mul(1.9).add(0.25))
        .mul(smoothstep(0.15, 0.7, accumDens))

      const finalCol = baseCloud.add(sunsetTint).add(silverRim).add(boltGlow)
      // Fade cleanly near horizon to blend smoothly into Rayleigh sky (zero hard cut line!)
      const horizonFade = smoothstep(0.015, 0.11, rayUp)
      const alpha = clamp(accumDens.mul(1.55), 0.0, 0.96).mul(aboveHor).mul(horizonFade).mul(this._uVolOpacity)
      return vec4(finalCol, alpha)
    })()

    this._volCloudDome = new THREE.Mesh(geo, mat)
    this._volCloudDome.name = 'VolumetricSkyCloudDome'
    this._volCloudDome.frustumCulled = false
    this._volCloudDome.renderOrder = -35
    parent.add(this._volCloudDome)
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
    const w = worldState.weather
    const lat = worldState.camera.latDeg
    const lon = worldState.camera.lonDeg
    const tHours = worldState.elapsedSimSec / 3600

    if (this._manualPreset && WEATHER_PRESETS[this._manualPreset]) {
      const p = WEATHER_PRESETS[this._manualPreset]
      const gust = Math.sin(worldState.realElapsedSec * 1.1) * (p.stormIndex * 2.5 + 0.6)
      w.source = `Preset: ${p.label}`
      w.windSpeedMs = Math.max(0.5, p.windSpeedMs + gust)
      w.windDirDeg = (240 + Math.sin(worldState.realElapsedSec * 0.18) * 14 + 360) % 360
      w.pressureHpa = p.pressureHpa
      w.cloudCover = p.cloudCover
      w.stormIndex = p.stormIndex
    } else if (this._liveOverride) {
      const lo = this._liveOverride
      const gust = Math.sin(worldState.realElapsedSec * 0.65) * 0.9
      w.source = 'Open-Meteo Live'
      w.windSpeedMs = Math.max(0.5, lo.windSpeedMs + gust)
      w.windDirDeg = (lo.windDirDeg + Math.sin(worldState.realElapsedSec * 0.15) * 6 + 360) % 360
      w.pressureHpa = lo.pressureHpa
      w.temperatureC = lo.temperatureC
      w.cloudCover = lo.cloudCover
      w.stormIndex = lo.stormIndex
    } else {
      const absLat = Math.abs(lat)
      const frontNoise = fbm2D(lon * 0.04 + tHours * 0.08, lat * 0.04 - tHours * 0.03, 3, 707)
      const pressureHpa = 994 + frontNoise * 38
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

    // Stochastic thunderstorm sheet lightning pulses
    this._lightningFlash = Math.max(0, this._lightningFlash - dt * 4.5)
    if (w.stormIndex > 0.45 && worldState.toggles.clouds) {
      this._lightningCooldown -= dt
      if (this._lightningCooldown <= 0) {
        this._lightningFlash = 0.75 + Math.random() * 0.55
        const ang = Math.random() * Math.PI * 2
        this._uLightningDir.value.set(Math.cos(ang), Math.sin(ang))
        this._lightningCooldown = 1.2 + Math.random() * (3.6 - w.stormIndex * 2.1)
      }
    }
    w.lightningFlash = this._lightningFlash

    const rad = w.windDirDeg * DEG2RAD
    w.windVector = {
      x: Math.sin(rad) * w.windSpeedMs,
      z: -Math.cos(rad) * w.windSpeedMs,
    }
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene

    const ws = worldState
    const w = ws.weather
    const alt = ws.camera.altitude
    const cloudsOn = ws.toggles.clouds

    this._uTime.value = ws.realElapsedSec + ws.elapsedSimSec * 0.002
    this._uCloudCover.value = w.cloudCover
    this._uStormIndex.value = w.stormIndex
    this._uCamAlt.value = alt
    this._uLightningFlash.value = this._lightningFlash

    const s = ws.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()
    this.ctx.anchorFrame.ecefDirToScene(s, this._uSunDirScene.value).normalize()

    // Local planetary tangent frame at camera coordinates for volumetric sky clouds anywhere on Earth
    const latR = ws.camera.latDeg * DEG2RAD
    const lonR = ws.camera.lonDeg * DEG2RAD
    const cosLat = Math.cos(latR)
    const sinLat = Math.sin(latR)
    const cosLon = Math.cos(lonR)
    const sinLon = Math.sin(lonR)
    const upE = { x: cosLat * cosLon, y: sinLat, z: -cosLat * sinLon }
    const eastE = { x: -sinLon, y: 0, z: -cosLon }
    const northE = { x: -sinLat * cosLon, y: cosLat, z: sinLat * sinLon }
    this.ctx.anchorFrame.ecefDirToScene(upE, this._uCamUpScene.value).normalize()
    this.ctx.anchorFrame.ecefDirToScene(eastE, this._uCamEastScene.value).normalize()
    this.ctx.anchorFrame.ecefDirToScene(northE, this._uCamNorthScene.value).normalize()

    // Smoothly cross-fade Local 3D Volumetric Cumulus Dome (< 35 km) <-> Global Orbital Cloud Shell (> 18 km)!
    const volFade = 1.0 - THREE.MathUtils.smoothstep(alt, 14_000, 38_000)
    const orbFade = THREE.MathUtils.smoothstep(alt, 16_000, 48_000)

    this._volCloudDome.visible = cloudsOn && volFade > 0.01
    this._uVolOpacity.value = volFade * 0.92
    this._volCloudDome.scale.setScalar(Math.max(1000, camera.far * 0.72))

    this._cloudMesh.visible = cloudsOn && orbFade > 0.01
    this._uOpacity.value = orbFade * 0.86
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
    this._volCloudDome?.geometry.dispose()
    this._volCloudDome?.material.dispose()
  }
}
