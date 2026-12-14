import * as THREE from 'three/webgpu'
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalLocal,
  normalView,
  normalWorld,
  normalize,
  positionLocal,
  positionViewDirection,
  positionWorld,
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
  TAU,
  clamp as clampJS,
  fbm2D,
  pcgHash,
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
  clear: {
    label: 'Clear Skies',
    cloudCover: 0.0,
    cloudLow: 0.0,
    cloudMid: 0.0,
    cloudHigh: 0.0,
    stormIndex: 0.0,
    windSpeedMs: 3.2,
    pressureHpa: 1024,
    precipMm: 0,
    snowfallCm: 0,
    weatherCode: 0,
    weatherLabel: 'Clear Sky',
  },
  clouds: {
    label: 'Cumulus Deck',
    cloudCover: 0.62,
    cloudLow: 0.58,
    cloudMid: 0.45,
    cloudHigh: 0.32,
    stormIndex: 0.15,
    windSpeedMs: 7.4,
    pressureHpa: 1011,
    precipMm: 0,
    snowfallCm: 0,
    weatherCode: 2,
    weatherLabel: 'Partly Cloudy',
  },
  storm: {
    label: 'Thunderstorm',
    cloudCover: 0.88,
    cloudLow: 0.86,
    cloudMid: 0.9,
    cloudHigh: 0.82,
    stormIndex: 0.92,
    windSpeedMs: 18.5,
    pressureHpa: 992,
    precipMm: 14.2,
    snowfallCm: 0,
    weatherCode: 95,
    weatherLabel: 'Thunderstorm',
  },
}

const CLOUD_CLUSTER_COUNT = 140
const CLOUD_FIELD_SPAN = 24_000 // 24 km x 24 km seamlessly wrapped local cloud field
const LIVE_WEATHER_TTL_MS = 10 * 60 * 1000
const LIVE_REFRESH_DISTANCE_DEG = 0.35
const LIVE_REFRESH_DEBOUNCE_SEC = 1.2

const WMO_WEATHER_LABELS = {
  0: 'Clear Sky',
  1: 'Mainly Clear',
  2: 'Partly Cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime Fog',
  51: 'Light Drizzle',
  53: 'Drizzle',
  55: 'Dense Drizzle',
  56: 'Freezing Drizzle',
  57: 'Freezing Drizzle',
  61: 'Light Rain',
  63: 'Moderate Rain',
  65: 'Heavy Rain',
  66: 'Freezing Rain',
  67: 'Freezing Rain',
  71: 'Light Snow',
  73: 'Moderate Snow',
  75: 'Heavy Snow',
  77: 'Snow Grains',
  80: 'Light Showers',
  81: 'Rain Showers',
  82: 'Violent Showers',
  85: 'Snow Showers',
  86: 'Heavy Snow Showers',
  95: 'Thunderstorm',
  96: 'T-Storm + Hail',
  99: 'Severe T-Storm',
}

function finiteNum(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function angularDistanceDeg(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * DEG2RAD
  const dLon = (lon2 - lon1) * DEG2RAD
  const sinHalfLat = Math.sin(dLat * 0.5)
  const sinHalfLon = Math.sin(dLon * 0.5)
  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * sinHalfLon * sinHalfLon
  return 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a))) * (180 / Math.PI)
}

export function describeWmoWeatherCode(code) {
  const c = Math.round(finiteNum(code, 0))
  return WMO_WEATHER_LABELS[c] ?? 'Fair'
}

/**
 * Parse an Open-Meteo `current` weather payload without clobbering zero values (`0°C`, `0%` clouds,
 * `0°` north wind, `0 km/h` calm). Computes multi-layer cloud fractions and a physically grounded
 * `stormIndex` so dry low-pressure breezes never trigger fake thunderstorm lightning.
 */
export function parseOpenMeteoCurrent(cur) {
  const src = cur && typeof cur === 'object' ? cur : {}

  const windSpeedKmh = Math.max(0, finiteNum(src.wind_speed_10m, 12))
  const windSpeedMs = windSpeedKmh / 3.6
  const windDirDeg = ((finiteNum(src.wind_direction_10m, 240) % 360) + 360) % 360
  const pressureHpa = finiteNum(src.pressure_msl, 1013.2)
  const temperatureC = finiteNum(src.temperature_2m, 15)

  const cloudCover = clampJS(finiteNum(src.cloud_cover, 35) / 100, 0, 1)
  const cloudLow = clampJS(finiteNum(src.cloud_cover_low, cloudCover * 100) / 100, 0, 1)
  const cloudMid = clampJS(finiteNum(src.cloud_cover_mid, cloudCover * 100) / 100, 0, 1)
  const cloudHigh = clampJS(finiteNum(src.cloud_cover_high, cloudCover * 100) / 100, 0, 1)

  const rainMm = Math.max(0, finiteNum(src.rain, 0))
  const snowfallCm = Math.max(0, finiteNum(src.snowfall, 0))
  const precipMm = Math.max(0, finiteNum(src.precipitation, rainMm))

  const defaultWmo = cloudCover < 0.1 ? 0 : cloudCover < 0.35 ? 1 : cloudCover < 0.78 ? 2 : 3
  const weatherCode = Math.round(finiteNum(src.weather_code, defaultWmo))
  const weatherLabel = describeWmoWeatherCode(weatherCode)

  const isThunderstorm = weatherCode === 95 || weatherCode === 96 || weatherCode === 99
  const isHeavyRain = weatherCode === 63 || weatherCode === 65 || weatherCode === 81 || weatherCode === 82
  const isPrecipCode = weatherCode >= 51 && weatherCode <= 86

  const pressureSignal = clampJS((1015 - pressureHpa) / 36, 0, 0.35)
  const windSignal = clampJS(Math.max(0, windSpeedMs - 9) * 0.025, 0, 0.25)
  const precipSignal = clampJS(precipMm * 0.06, 0, 0.38)

  let stormIndex
  if (isThunderstorm) {
    const tBase = weatherCode === 99 ? 0.92 : weatherCode === 96 ? 0.86 : 0.8
    stormIndex = clampJS(tBase + pressureSignal * 0.2 + precipSignal * 0.2 + windSignal * 0.2, 0.78, 1.0)
  } else if (isHeavyRain || precipMm >= 2.5) {
    const rBase = weatherCode === 65 || weatherCode === 82 ? 0.48 : 0.35
    stormIndex = clampJS(
      rBase + Math.min(0.18, precipMm * 0.018) + pressureSignal * 0.22 + windSignal * 0.2,
      0.35,
      0.68,
    )
  } else if (precipMm > 0 || snowfallCm > 0 || isPrecipCode) {
    stormIndex = clampJS(0.12 + precipSignal * 0.5 + pressureSignal * 0.35 + windSignal * 0.25, 0.08, 0.38)
  } else {
    // Dry atmosphere: never escalate into storm/lightning range regardless of pressure or wind
    stormIndex = clampJS(pressureSignal * 0.5 + windSignal * 0.45, 0, 0.25)
  }

  return {
    windSpeedMs,
    windDirDeg,
    pressureHpa,
    temperatureC,
    cloudCover,
    cloudLow,
    cloudMid,
    cloudHigh,
    precipMm,
    rainMm,
    snowfallCm,
    weatherCode,
    weatherLabel,
    stormIndex,
  }
}

/**
 * Convert meteorological wind direction (degrees clockwise from North that wind blows FROM)
 * and speed (m/s) into local tangent-plane advection velocity (`+x` = East, `+z` = South).
 */
export function windFromDegToAdvection(windDirDeg, windSpeedMs) {
  const dir = finiteNum(windDirDeg, 0)
  const speed = finiteNum(windSpeedMs, 0)
  const rad = dir * DEG2RAD
  const x = -Math.sin(rad) * speed
  const z = Math.cos(rad) * speed
  return {
    x: x === 0 ? 0 : x,
    z: z === 0 ? 0 : z,
  }
}

/**
 * Compute active 3D low/mid cumulus cluster count from layered cloud fractions.
 * Returns `0` for truly clear low/mid skies (`effectiveLowMid < 0.03` and `stormIndex < 0.1`).
 */
export function computeActiveClusterCount(
  cloudLow,
  cloudMid,
  cloudCover,
  stormIndex,
  maxClusters = CLOUD_CLUSTER_COUNT,
) {
  const fallback = clampJS(finiteNum(cloudCover, 0), 0, 1)
  const low = clampJS(finiteNum(cloudLow, fallback), 0, 1)
  const mid = clampJS(finiteNum(cloudMid, fallback), 0, 1)
  const storm = clampJS(finiteNum(stormIndex, 0), 0, 1)
  const maxC = Math.max(0, Math.floor(finiteNum(maxClusters, CLOUD_CLUSTER_COUNT)))

  const effectiveLowMid = clampJS(low * 0.65 + mid * 0.35, 0, 1)
  if (effectiveLowMid < 0.03 && storm < 0.1) return 0

  const targetFrac = clampJS(effectiveLowMid * 0.96 + storm * 0.14, 0, 1)
  return Math.min(maxC, Math.round(targetFrac * maxC))
}

function wrapSigned(v, span) {
  return ((((v + span * 0.5) % span) + span) % span) - span * 0.5
}

/**
 * Build a merged 6-lobe puffy 3D cumulus cloud cluster (~216 tris, 1 draw call for all 140 clouds).
 * Blends per-lobe puff normals with an outward cluster normal so overlapping spheres read as
 * one soft, billowy volumetric cloud silhouette with a flatter condensation-level base.
 */
function createCumulusClusterGeometry() {
  const lobes = [
    { x: 0.0, y: 0.28, z: 0.0, rx: 1.02, ry: 0.78, rz: 0.94 }, // Central billowing crown
    { x: -0.78, y: 0.10, z: 0.16, rx: 0.82, ry: 0.60, rz: 0.76 }, // Left upper turret
    { x: 0.80, y: 0.08, z: -0.14, rx: 0.84, ry: 0.58, rz: 0.78 }, // Right upper turret
    { x: -0.36, y: -0.06, z: 0.60, rx: 0.72, ry: 0.44, rz: 0.66 }, // Front-left flank
    { x: 0.42, y: -0.05, z: -0.56, rx: 0.74, ry: 0.46, rz: 0.68 }, // Rear-right flank
    { x: -1.14, y: -0.14, z: -0.24, rx: 0.64, ry: 0.38, rz: 0.58 }, // Broad condensation wing
  ]

  const baseSphere = new THREE.SphereGeometry(1, 6, 4)
  const basePos = baseSphere.attributes.position
  const baseNorm = baseSphere.attributes.normal
  const baseIdx = baseSphere.index
  const vPerLobe = basePos.count
  const iPerLobe = baseIdx.count

  const positions = new Float32Array(vPerLobe * lobes.length * 3)
  const normals = new Float32Array(vPerLobe * lobes.length * 3)
  const indices = new Uint16Array(iPerLobe * lobes.length)

  const vTmp = new THREE.Vector3()
  const nLobe = new THREE.Vector3()
  const nCluster = new THREE.Vector3()

  for (let l = 0; l < lobes.length; l++) {
    const lobe = lobes[l]
    const vOff = l * vPerLobe
    const iOff = l * iPerLobe

    for (let v = 0; v < vPerLobe; v++) {
      const bx = basePos.getX(v)
      const by = basePos.getY(v)
      const bz = basePos.getZ(v)

      // Deterministic seamless puff organic jitter
      const jitter = 1.0 + 0.065 * Math.sin(bx * 4.3 + l * 1.7) * Math.cos(bz * 3.9 - l * 2.1)
      const px = lobe.x + bx * lobe.rx * jitter
      let py = lobe.y + by * lobe.ry * jitter
      const pz = lobe.z + bz * lobe.rz * jitter

      // Softly flatten underside to form authentic flat cumulus cloud bases
      if (py < -0.22) {
        py = -0.22 + (py + 0.22) * 0.42
      }

      const outV = (vOff + v) * 3
      positions[outV + 0] = px
      positions[outV + 1] = py
      positions[outV + 2] = pz

      nLobe.set(
        baseNorm.getX(v) / lobe.rx,
        baseNorm.getY(v) / lobe.ry,
        baseNorm.getZ(v) / lobe.rz,
      ).normalize()
      nCluster.set(px * 0.65, py * 1.25 + 0.14, pz * 0.65)
      if (nCluster.lengthSq() > 1e-6) {
        nCluster.normalize()
      } else {
        nCluster.copy(nLobe)
      }
      vTmp.copy(nLobe).lerp(nCluster, 0.46).normalize()

      normals[outV + 0] = vTmp.x
      normals[outV + 1] = vTmp.y
      normals[outV + 2] = vTmp.z
    }

    for (let k = 0; k < iPerLobe; k++) {
      indices[iOff + k] = baseIdx.getX(k) + vOff
    }
  }

  baseSphere.dispose()

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geo.setIndex(new THREE.BufferAttribute(indices, 1))
  geo.computeBoundingSphere()
  return geo
}

/**
 * WeatherSim:
 *  - Global atmospheric wind field (trade winds, westerlies, baroclinic pressure fronts)
 *  - Live Open-Meteo real-world weather fetcher (zero API key!) + 1-click Clear / Clouds / Storm presets
 *  - Triple-regime WebGPU TSL Clouds:
 *      1. True 3D World-Space Sculpted Cumulus Cloud Field (140 instanced multi-lobe 3D clusters at 1.6-3.6 km,
 *         drifting with real wind, Henyey-Greenstein silver-lining, Fresnel feathering & internal storm lightning!)
 *      2. Distant Volumetric Raymarched Cumulus & Storm Anvil Sky Dome (< 38 km)
 *      3. Global Planetary Cloud Shell (`CLOUD_RADIUS_RATIO * R_EARTH`) for LEO & Orbit!
 */
export class WeatherSim extends Subsystem {
  constructor() {
    super({ id: 'weather', label: 'Atmosphere & Weather', priority: 30 })
    this._cloudMesh = null
    this._volCloudDome = null
    this._cloudFieldGroup = null
    this._cloudFieldMesh = null
    this._cloudClusters = []

    this._uTime = uniform(0)
    this._uCloudCover = uniform(0.45)
    this._uCloudMid = uniform(0.45)
    this._uCloudHigh = uniform(0.45)
    this._uStormIndex = uniform(0.15)
    this._uSunDirECEF = uniform(new THREE.Vector3(1, 0.2, 0))
    this._uSunDirScene = uniform(new THREE.Vector3(0.5, 0.6, 0.5))
    this._uCamUpScene = uniform(new THREE.Vector3(0, 1, 0))
    this._uCamEastScene = uniform(new THREE.Vector3(1, 0, 0))
    this._uCamNorthScene = uniform(new THREE.Vector3(0, 0, -1))
    this._uCamAlt = uniform(1200)
    this._uOpacity = uniform(0.85)
    this._uVolOpacity = uniform(0.85)
    this._uClusterOpacity = uniform(1.0)
    this._uLightningFlash = uniform(0)
    this._uLightningDir = uniform(new THREE.Vector2(0.3, -0.4))

    this._liveOverride = null
    this._manualPreset = null // null ('live') | 'clear' | 'clouds' | 'storm'
    this._fetching = false
    this._lastFetchAttemptAt = 0
    this._lastFetchTarget = null
    this._pendingRefreshTarget = null
    this._refreshDebounceSec = 0
    this._lightningCooldown = 1.6
    this._lightningFlash = 0

    // Continuous local tangent-plane scroll & wind drift accumulators (Float64)
    this._prevCamECEF = null
    this._camScrollE = 0
    this._camScrollS = 0
    this._windDriftE = 0
    this._windDriftS = 0

    // Reusable scratch math objects for zero per-frame GC allocations
    this._basisMat = new THREE.Matrix4()
    this._tmpSouth = new THREE.Vector3()
    this._tmpObjPos = new THREE.Vector3()
    this._tmpObjScale = new THREE.Vector3()
    this._tmpObjQuat = new THREE.Quaternion()
    this._tmpObjMat = new THREE.Matrix4()
    this._yAxis = new THREE.Vector3(0, 1, 0)
  }

  async init(ctx) {
    this.ctx = ctx
    this._buildCloudDeck(ctx.roots.planetRoot)
    this._buildVolumetricSkyClouds(ctx.roots.skyRoot)
    this._build3DCumulusField(ctx.roots.skyRoot)
    this.tick(0, ctx.worldState)
    this.fetchLiveWeather(ctx.worldState.camera.latDeg, ctx.worldState.camera.lonDeg).catch(() => {})
  }

  setWeatherPreset(presetId) {
    this._pendingRefreshTarget = null
    this._refreshDebounceSec = 0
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

      // 4-step volumetric optical march through upper/mid cloud deck driven by high cirrus & mid-layer cover
      const effectiveUpperCover = clamp(
        this._uCloudHigh.mul(0.55).add(this._uCloudMid.mul(0.35)).add(this._uCloudCover.mul(0.1)),
        0.0,
        1.0,
      )
      const hBase = max(float(400.0), float(2800.0).sub(this._uCamAlt.mul(0.25)))
      const d0 = evalLayerDensity(vec2(rayE, rayN).mul(hBase.div(safeUp).mul(0.00018)), effectiveUpperCover, this._uStormIndex)
      const d1 = evalLayerDensity(vec2(rayE, rayN).mul(hBase.mul(1.22).div(safeUp).mul(0.00018)).add(vec2(0.12, 0.06)), effectiveUpperCover, this._uStormIndex)
      const d2 = evalLayerDensity(vec2(rayE, rayN).mul(hBase.mul(1.48).div(safeUp).mul(0.00018)).add(vec2(0.25, -0.09)), max(effectiveUpperCover, this._uCloudHigh), this._uStormIndex)
      const d3 = evalLayerDensity(vec2(rayE, rayN).mul(hBase.mul(1.78).div(safeUp).mul(0.00018)).add(vec2(-0.18, 0.19)), max(effectiveUpperCover, this._uCloudHigh), this._uStormIndex)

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
      // Fade cleanly near horizon & vanish completely on 0% clear skies (zero residual haze)
      const horizonFade = smoothstep(0.015, 0.11, rayUp)
      const coverGate = smoothstep(0.02, 0.12, effectiveUpperCover)
      const alpha = clamp(accumDens.mul(1.55), 0.0, 0.96)
        .mul(aboveHor)
        .mul(horizonFade)
        .mul(coverGate)
        .mul(this._uVolOpacity)
      return vec4(finalCol, alpha)
    })()

    this._volCloudDome = new THREE.Mesh(geo, mat)
    this._volCloudDome.name = 'VolumetricSkyCloudDome'
    this._volCloudDome.frustumCulled = false
    this._volCloudDome.renderOrder = -35
    parent.add(this._volCloudDome)
  }

  _build3DCumulusField(parent) {
    const geo = createCumulusClusterGeometry()
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    })

    mat.colorNode = Fn(() => {
      const sunDir = normalize(this._uSunDirScene)
      const upDir = normalize(this._uCamUpScene)
      const eastDir = normalize(this._uCamEastScene)
      const northDir = normalize(this._uCamNorthScene)
      const nWorld = normalize(normalWorld)
      const nLocal = normalize(normalLocal)
      const nView = normalize(normalView)
      const viewDir = normalize(positionViewDirection)

      // Camera-to-cloud ray & distance (camera sits at origin in floating-origin space)
      const toCloud = positionWorld.sub(cameraPosition)
      const camDist = length(toCloud)
      const rayDir = toCloud.div(max(camDist, float(1.0)))

      const sunUp = dot(sunDir, upDir)
      const dayLit = smoothstep(-0.14, 0.22, sunUp)
      const sunset = pow(clamp(float(1.0).sub(abs(sunUp.sub(0.05)).div(0.24)), 0.0, 1.0), 1.8)

      // Soft 3D normal-based top-to-bottom + directional solar wrap illumination
      const sunWrap = dot(nWorld, sunDir).mul(0.5).add(0.5)
      const localTop = smoothstep(-0.42, 0.9, positionLocal.y)
      const normalTop = nLocal.y.mul(0.5).add(0.5)
      const topGrad = localTop.mul(0.62).add(normalTop.mul(0.38))
      const illum = clamp(sunWrap.mul(0.58).add(topGrad.mul(0.54)), 0.0, 1.0)

      // Bright sunlit cream/white tops vs moody blue-grey / dark storm anvil undersides
      const clearTop = vec3(1.0, 0.985, 0.95)
      const stormTop = vec3(0.68, 0.73, 0.82)
      const nightTop = vec3(0.07, 0.095, 0.16)
      const litTop = mix(nightTop, mix(clearTop, stormTop, this._uStormIndex.mul(0.68)), dayLit)

      const clearShadow = vec3(0.46, 0.54, 0.67)
      const stormShadow = vec3(0.11, 0.14, 0.21)
      const nightShadow = vec3(0.024, 0.034, 0.06)
      const shadowBase = mix(nightShadow, mix(clearShadow, stormShadow, this._uStormIndex), dayLit)

      const baseCol = mix(shadowBase, litTop, smoothstep(0.08, 0.92, illum))

      // Warm orange-pink sunset underside glow
      const undersideMask = float(1.0).sub(topGrad).mul(0.65).add(0.35)
      const sunsetTint = mix(vec3(1.0, 0.42, 0.22), vec3(1.0, 0.62, 0.54), topGrad)
        .mul(sunset)
        .mul(undersideMask)
        .mul(0.68)

      // Soft edge-fresnel feathering so multi-lobe puffs look billowy & volumetric (zero hard polygons!)
      const ndotv = clamp(abs(dot(nView, viewDir)), 0.0, 1.0)
      const edgeFeather = pow(ndotv, 1.35)
      const rimMask = float(1.0).sub(ndotv)

      // Henyey-Greenstein forward-scattering silver-lining rim glow around the sun
      const cosTheta = max(float(0.0), dot(rayDir, sunDir))
      const hgSilver = pow(cosTheta, 6.0).mul(0.52).add(pow(cosTheta, 26.0).mul(0.92))
      const silverRim = vec3(1.0, 0.96, 0.88)
        .mul(hgSilver)
        .mul(rimMask.mul(0.75).add(0.25))
        .mul(dayLit)
        .mul(float(1.0).sub(this._uStormIndex.mul(0.52)))

      // Electric blue-white internal thunderstorm lightning flash pulses
      const horizDir = normalize(vec2(dot(rayDir, eastDir), dot(rayDir, northDir)).add(vec2(0.0001, 0.0001)))
      const boltAlign = pow(max(float(0.0), dot(horizDir, normalize(this._uLightningDir))), 4.0)
      const coreGlowMask = float(1.0).sub(topGrad.mul(0.45)).mul(edgeFeather.mul(0.6).add(0.4))
      const lightningPulse = vec3(0.74, 0.88, 1.0)
        .mul(this._uLightningFlash)
        .mul(boltAlign.mul(2.4).add(0.34))
        .mul(coreGlowMask)

      // Subtle 3D volumetric wisp modulation + smooth near/far distance fades
      const wispNoise = cloudFbm(positionLocal.mul(2.1).add(vec3(this._uTime.mul(0.035), 0.0, this._uTime.mul(0.018))))
      const wispMod = wispNoise.mul(0.32).add(0.82)
      const nearFade = smoothstep(85.0, 420.0, camDist)
      const farFade = float(1.0).sub(smoothstep(9200.0, 12600.0, camDist))
      const densityScale = float(0.72).add(this._uCloudCover.mul(0.22)).add(this._uStormIndex.mul(0.14))

      const finalCol = baseCol.add(sunsetTint).add(silverRim).add(lightningPulse)
      const alpha = clamp(edgeFeather.mul(wispMod).mul(densityScale), 0.0, 0.94)
        .mul(nearFade)
        .mul(farFade)
        .mul(this._uClusterOpacity)

      return vec4(finalCol, alpha)
    })()

    // Deterministic stratified + shuffled 12x12 layout so sparse Clear clouds & dense Storm decks
    // both distribute evenly across the entire sky over any city on Earth
    const gridN = 12
    const cellSize = CLOUD_FIELD_SPAN / gridN
    const cells = []
    for (let gx = 0; gx < gridN; gx++) {
      for (let gz = 0; gz < gridN; gz++) {
        cells.push({
          gx,
          gz,
          order: pcgHash(gx * 31 + gz, 9, 419),
        })
      }
    }
    cells.sort((a, b) => a.order - b.order)

    this._cloudClusters = []
    for (let i = 0; i < CLOUD_CLUSTER_COUNT; i++) {
      const cell = cells[i]
      const jx = (pcgHash(i, 1, 419) - 0.5) * cellSize * 0.82
      const jz = (pcgHash(i, 2, 419) - 0.5) * cellSize * 0.82
      this._cloudClusters.push({
        baseX: (cell.gx + 0.5) * cellSize - CLOUD_FIELD_SPAN * 0.5 + jx,
        baseZ: (cell.gz + 0.5) * cellSize - CLOUD_FIELD_SPAN * 0.5 + jz,
        altitude: 1600 + pcgHash(i, 3, 419) * 2000, // 1,600 m - 3,600 m floating cumulus layer
        scaleX: 250 + pcgHash(i, 4, 419) * 390,
        scaleY: 115 + pcgHash(i, 5, 419) * 185,
        scaleZ: 220 + pcgHash(i, 6, 419) * 360,
        rotY: pcgHash(i, 7, 419) * TAU,
        speedMul: 0.84 + pcgHash(i, 8, 419) * 0.36,
        threshold: i / CLOUD_CLUSTER_COUNT,
      })
    }

    this._cloudFieldGroup = new THREE.Group()
    this._cloudFieldGroup.name = 'CumulusCloudFieldGroup'
    this._cloudFieldMesh = new THREE.InstancedMesh(geo, mat, CLOUD_CLUSTER_COUNT)
    this._cloudFieldMesh.name = 'CumulusCloudField'
    this._cloudFieldMesh.frustumCulled = false
    this._cloudFieldMesh.renderOrder = 2
    this._cloudFieldGroup.add(this._cloudFieldMesh)
    parent.add(this._cloudFieldGroup)
  }

  _buildCloudDeck(parent) {
    const geo = new THREE.SphereGeometry(R_EARTH * CLOUD_RADIUS_RATIO, 96, 64)
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    const evalCloudAlpha = Fn(([pUnit]) => {
      // Physical latitudinal climate bands (sin(lat) = abs(pUnit.y)):
      //   - Equatorial ITCZ (absLat < 0.16): rich convective cloud belt
      //   - Subtropical dry belts (absLat ~0.32-0.52): clear Hadley subsidence zones
      //   - Mid-latitude storm tracks (absLat ~0.65-0.85): swirling baroclinic cyclone bands
      const absLat = abs(pUnit.y)
      const itczBand = float(1.0).sub(smoothstep(0.06, 0.22, absLat))
      const subtropDry = smoothstep(0.2, 0.34, absLat).mul(float(1.0).sub(smoothstep(0.48, 0.62, absLat)))
      const midLatStorm = smoothstep(0.56, 0.68, absLat).mul(float(1.0).sub(smoothstep(0.82, 0.94, absLat)))

      // Trade-wind zonal drift + Coriolis cyclone swirl (stronger in mid-latitude storm tracks)
      const drift = this._uTime.mul(0.012)
      const swirlAngle = pUnit.y.mul(float(2.4).add(midLatStorm.mul(2.2))).add(drift)
      const c = cos(swirlAngle)
      const s = sin(swirlAngle)
      const warped = vec3(
        pUnit.x.mul(c).sub(pUnit.z.mul(s)),
        pUnit.y.mul(1.35),
        pUnit.x.mul(s).add(pUnit.z.mul(c)),
      )
      const baseNoise = cloudFbm(warped.mul(3.4))
      const detailNoise = cloudFbm(warped.mul(6.2).add(vec3(3.7, -2.1, 8.4)))
      const raw = baseNoise.mul(0.76).add(detailNoise.mul(0.24))

      // Gently blend local uCloudCover (~0.25 weight) into realistic planetary climate bands
      const localOffset = this._uCloudCover.sub(0.5).mul(0.25)
      const threshold = clamp(
        float(0.56)
          .sub(itczBand.mul(0.14))
          .add(subtropDry.mul(0.18))
          .sub(midLatStorm.mul(0.13))
          .sub(localOffset),
        0.24,
        0.82,
      )
      return smoothstep(threshold, threshold.add(0.22), raw)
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
    this._lastFetchAttemptAt = Date.now()
    this._lastFetchTarget = { latDeg, lonDeg }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4500)

    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${latDeg.toFixed(3)}&longitude=${lonDeg.toFixed(3)}` +
        `&current=temperature_2m,pressure_msl,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,precipitation,rain,snowfall,weather_code`
      const res = await fetch(url, { signal: controller.signal })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      const cur = json?.current
      if (!cur) throw new Error('Missing current weather payload')

      const parsed = parseOpenMeteoCurrent(cur)
      this._liveOverride = {
        fetchedAt: Date.now(),
        latDeg,
        lonDeg,
        ...parsed,
      }
      this.ctx?.events.emit('weather:updated', { source: 'open-meteo', data: this._liveOverride })
      return true
    } catch {
      if (
        this._liveOverride &&
        angularDistanceDeg(latDeg, lonDeg, this._liveOverride.latDeg, this._liveOverride.lonDeg) >
          LIVE_REFRESH_DISTANCE_DEG
      ) {
        this._liveOverride = null
      }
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

    // Auto-refresh live Open-Meteo weather when flying/teleporting > ~0.35° or after 10 minutes
    if (this._manualPreset === null && dt > 0 && !this._fetching && Number.isFinite(lat) && Number.isFinite(lon)) {
      const now = Date.now()
      let needsRefresh = false
      if (this._liveOverride) {
        const moved =
          angularDistanceDeg(lat, lon, this._liveOverride.latDeg, this._liveOverride.lonDeg) >
          LIVE_REFRESH_DISTANCE_DEG
        const stale = now - this._liveOverride.fetchedAt > LIVE_WEATHER_TTL_MS
        needsRefresh = moved || stale
      } else {
        const sinceAttempt = now - this._lastFetchAttemptAt
        const movedFromAttempt = this._lastFetchTarget
          ? angularDistanceDeg(lat, lon, this._lastFetchTarget.latDeg, this._lastFetchTarget.lonDeg) >
            LIVE_REFRESH_DISTANCE_DEG
          : true
        needsRefresh = (movedFromAttempt && sinceAttempt > 5_000) || sinceAttempt > 60_000
      }

      if (needsRefresh) {
        if (
          !this._pendingRefreshTarget ||
          angularDistanceDeg(lat, lon, this._pendingRefreshTarget.latDeg, this._pendingRefreshTarget.lonDeg) > 0.08
        ) {
          this._pendingRefreshTarget = { latDeg: lat, lonDeg: lon }
          this._refreshDebounceSec = LIVE_REFRESH_DEBOUNCE_SEC
        } else {
          this._refreshDebounceSec -= dt
          if (this._refreshDebounceSec <= 0) {
            this._pendingRefreshTarget = null
            this._refreshDebounceSec = 0
            this.fetchLiveWeather(lat, lon).catch(() => {})
          }
        }
      } else {
        this._pendingRefreshTarget = null
        this._refreshDebounceSec = 0
      }
    }

    if (this._manualPreset && WEATHER_PRESETS[this._manualPreset]) {
      const p = WEATHER_PRESETS[this._manualPreset]
      const gust = Math.sin(worldState.realElapsedSec * 1.1) * (p.stormIndex * 2.5 + 0.6)
      w.source = `Preset: ${p.label}`
      w.windSpeedMs = Math.max(0.5, p.windSpeedMs + gust)
      w.windDirDeg = (240 + Math.sin(worldState.realElapsedSec * 0.18) * 14 + 360) % 360
      w.pressureHpa = p.pressureHpa
      w.cloudCover = p.cloudCover
      w.cloudLow = p.cloudLow
      w.cloudMid = p.cloudMid
      w.cloudHigh = p.cloudHigh
      w.precipMm = p.precipMm
      w.snowfallCm = p.snowfallCm
      w.weatherCode = p.weatherCode
      w.weatherLabel = p.weatherLabel
      w.stormIndex = p.stormIndex
    } else if (this._liveOverride) {
      const lo = this._liveOverride
      const gustAmp = Math.min(0.9, lo.windSpeedMs * 0.14)
      const gust = Math.sin(worldState.realElapsedSec * 0.65) * gustAmp
      const dirSway = lo.windSpeedMs > 0.1 ? Math.sin(worldState.realElapsedSec * 0.15) * 6 : 0
      w.source = 'Open-Meteo Live'
      w.windSpeedMs = Math.max(0, lo.windSpeedMs + gust)
      w.windDirDeg = (lo.windDirDeg + dirSway + 360) % 360
      w.pressureHpa = lo.pressureHpa
      w.temperatureC = lo.temperatureC
      w.cloudCover = lo.cloudCover
      w.cloudLow = lo.cloudLow
      w.cloudMid = lo.cloudMid
      w.cloudHigh = lo.cloudHigh
      w.precipMm = lo.precipMm
      w.snowfallCm = lo.snowfallCm
      w.weatherCode = lo.weatherCode
      w.weatherLabel = lo.weatherLabel
      w.stormIndex = lo.stormIndex
    } else {
      const absLat = Math.abs(lat)
      const frontNoise = fbm2D(lon * 0.04 + tHours * 0.08, lat * 0.04 - tHours * 0.03, 3, 707)
      const pressureHpa = 994 + frontNoise * 38
      const baseWindDir = absLat < 28 ? 75 : absLat < 62 ? 250 : 105
      const windDirDeg = (baseWindDir + (frontNoise - 0.5) * 85 + 360) % 360
      const windSpeedMs = clampJS(3.2 + (1016 - pressureHpa) * 0.35 + frontNoise * 6.5, 1.4, 26)
      const cloudCover = clampJS(0.18 + (1022 - pressureHpa) / 36, 0.0, 0.95)
      const stormIndex = clampJS((1004 - pressureHpa) / 14, 0, 0.85)
      const cloudLow = clampJS(cloudCover * (0.75 + stormIndex * 0.35), 0, 1)
      const cloudMid = clampJS(cloudCover * (0.85 + stormIndex * 0.2), 0, 1)
      const cloudHigh = clampJS(cloudCover * 0.9 + stormIndex * 0.05, 0, 1)
      const precipMm = stormIndex > 0.35 ? Number(((stormIndex - 0.35) * 14).toFixed(1)) : 0
      const weatherCode =
        stormIndex > 0.65 ? 95 : stormIndex > 0.4 ? 63 : cloudCover > 0.78 ? 3 : cloudCover > 0.35 ? 2 : cloudCover > 0.1 ? 1 : 0
      const diurnal = Math.sin(((worldState.astronomy.sunElevationDeg ?? 20) * DEG2RAD)) * 5.5
      const temperatureC = 28 - absLat * 0.52 + diurnal - cloudCover * 2.5

      w.source = 'Procedural Fronts'
      w.windSpeedMs = windSpeedMs
      w.windDirDeg = windDirDeg
      w.pressureHpa = pressureHpa
      w.temperatureC = temperatureC
      w.cloudCover = cloudCover
      w.cloudLow = cloudLow
      w.cloudMid = cloudMid
      w.cloudHigh = cloudHigh
      w.precipMm = precipMm
      w.snowfallCm = 0
      w.weatherCode = weatherCode
      w.weatherLabel = describeWmoWeatherCode(weatherCode)
      w.stormIndex = stormIndex
    }

    // Stochastic thunderstorm sheet lightning pulses (only for true thunderstorms / storm preset)
    this._lightningFlash = Math.max(0, this._lightningFlash - dt * 4.2)
    if (w.stormIndex > 0.55 && worldState.toggles.clouds) {
      this._lightningCooldown -= dt
      if (this._lightningCooldown <= 0) {
        this._lightningFlash = 0.95 + Math.random() * 0.55
        const ang = Math.random() * Math.PI * 2
        this._uLightningDir.value.set(Math.cos(ang), Math.sin(ang))
        this._lightningCooldown = 0.9 + Math.random() * (3.2 - w.stormIndex * 2.1)
      }
    }
    w.lightningFlash = this._lightningFlash

    // Meteorological wind direction (FROM) -> local tangent-plane advection (+x = East, +z = South)
    w.windVector = windFromDegToAdvection(w.windDirDeg, w.windSpeedMs)

    // Drift 3D cloud clusters smoothly with live wind vector (+x = East, +z = South)
    this._windDriftE += w.windVector.x * dt * 2.4
    this._windDriftS += w.windVector.z * dt * 2.4
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene

    const ws = worldState
    const w = ws.weather
    const alt = ws.camera.altitude
    const cloudsOn = ws.toggles.clouds

    const cloudLow = clampJS(finiteNum(w.cloudLow, w.cloudCover), 0, 1)
    const cloudMid = clampJS(finiteNum(w.cloudMid, w.cloudCover), 0, 1)
    const cloudHigh = clampJS(finiteNum(w.cloudHigh, w.cloudCover), 0, 1)
    const effectiveUpperCover = clampJS(cloudHigh * 0.55 + cloudMid * 0.35 + w.cloudCover * 0.1, 0, 1)

    this._uTime.value = ws.realElapsedSec + ws.elapsedSimSec * 0.002
    this._uCloudCover.value = w.cloudCover
    this._uCloudMid.value = cloudMid
    this._uCloudHigh.value = cloudHigh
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

    // Smoothly cross-fade 3D Sculpted Cumulus Field (< 18 km) + Distant Volumetric Dome (< 38 km) <-> Global Orbital Shell (> 18 km)!
    const clusterFade = 1.0 - THREE.MathUtils.smoothstep(alt, 11_000, 18_500)
    const volFade = 1.0 - THREE.MathUtils.smoothstep(alt, 14_000, 38_000)
    const orbFade = THREE.MathUtils.smoothstep(alt, 16_000, 48_000)

    this._volCloudDome.visible = cloudsOn && volFade > 0.01 && effectiveUpperCover > 0.02
    this._uVolOpacity.value = volFade * 0.74
    this._volCloudDome.scale.setScalar(Math.max(1000, camera.far * 0.72))

    this._cloudMesh.visible = cloudsOn && orbFade > 0.01
    this._uOpacity.value = orbFade * 0.86

    // Track continuous horizontal camera flight in local planetary tangent plane (East, South)
    const camECEF = ws.camera.ecef
    if (this._prevCamECEF) {
      const dx = camECEF.x - this._prevCamECEF.x
      const dy = camECEF.y - this._prevCamECEF.y
      const dz = camECEF.z - this._prevCamECEF.z
      const stepDistSq = dx * dx + dy * dy + dz * dz
      if (stepDistSq < 250_000 * 250_000) {
        this._camScrollE += dx * eastE.x + dy * eastE.y + dz * eastE.z
        this._camScrollS += -(dx * northE.x + dy * northE.y + dz * northE.z)
      } else {
        // Large teleport across Earth: seed distinct regional cloud layout cleanly
        this._camScrollE = ws.camera.lonDeg * 111_000
        this._camScrollS = -ws.camera.latDeg * 111_000
      }
      this._prevCamECEF.x = camECEF.x
      this._prevCamECEF.y = camECEF.y
      this._prevCamECEF.z = camECEF.z
    } else {
      this._prevCamECEF = { x: camECEF.x, y: camECEF.y, z: camECEF.z }
    }

    const activeCount = computeActiveClusterCount(cloudLow, cloudMid, w.cloudCover, w.stormIndex, CLOUD_CLUSTER_COUNT)
    const clustersVisible = cloudsOn && clusterFade > 0.01 && activeCount > 0
    this._cloudFieldGroup.visible = clustersVisible
    this._cloudFieldMesh.count = activeCount
    this._uClusterOpacity.value = clusterFade

    if (clustersVisible) {
      // Orient cloud field group to local planetary tangent frame (+X East, +Y Up, +Z South)
      this._tmpSouth.copy(this._uCamNorthScene.value).negate()
      this._basisMat.makeBasis(this._uCamEastScene.value, this._uCamUpScene.value, this._tmpSouth)
      this._cloudFieldGroup.quaternion.setFromRotationMatrix(this._basisMat)

      // Scale active cloud cluster puff dimensions dynamically with low/mid cloud cover & stormIndex
      const effectiveLowMid = clampJS(cloudLow * 0.65 + cloudMid * 0.35, 0, 1)
      const targetFrac = clampJS(effectiveLowMid * 0.96 + w.stormIndex * 0.14, 0, 1)
      const sizeXZMul = 0.58 + effectiveLowMid * 0.56 + w.stormIndex * 0.28
      const sizeYMul = 0.48 + effectiveLowMid * 0.6 + w.stormIndex * 0.55

      const halfSpan = CLOUD_FIELD_SPAN * 0.5

      for (let i = 0; i < activeCount; i++) {
        const c = this._cloudClusters[i]
        const relX = wrapSigned(c.baseX + this._windDriftE * c.speedMul - this._camScrollE, CLOUD_FIELD_SPAN)
        const relZ = wrapSigned(c.baseZ + this._windDriftS * c.speedMul - this._camScrollS, CLOUD_FIELD_SPAN)
        const distSq = relX * relX + relZ * relZ
        // Subtle Earth curvature drop so distant clouds hug the curved horizon accurately
        const curvDrop = distSq / (2 * R_EARTH)
        const relY = c.altitude - alt - curvDrop

        const edgeT = clampJS((halfSpan - Math.max(Math.abs(relX), Math.abs(relZ))) / 1800, 0, 1)
        const appearT = clampJS((targetFrac - c.threshold) / 0.12, 0.15, 1.0)
        const sMul = edgeT * appearT

        this._tmpObjPos.set(relX, relY, relZ)
        this._tmpObjQuat.setFromAxisAngle(this._yAxis, c.rotY)
        this._tmpObjScale.set(c.scaleX * sizeXZMul * sMul, c.scaleY * sizeYMul * sMul, c.scaleZ * sizeXZMul * sMul)
        this._tmpObjMat.compose(this._tmpObjPos, this._tmpObjQuat, this._tmpObjScale)
        this._cloudFieldMesh.setMatrixAt(i, this._tmpObjMat)
      }
      this._cloudFieldMesh.instanceMatrix.needsUpdate = true
    }
  }

  getTelemetry() {
    const w = this.ctx?.worldState.weather
    if (!w) return {}
    const lowPct = Math.round(clampJS(finiteNum(w.cloudLow, w.cloudCover), 0, 1) * 100)
    const midPct = Math.round(clampJS(finiteNum(w.cloudMid, w.cloudCover), 0, 1) * 100)
    const highPct = Math.round(clampJS(finiteNum(w.cloudHigh, w.cloudCover), 0, 1) * 100)
    const precipStr = Number.isFinite(w.precipMm) && w.precipMm > 0 ? ` (${w.precipMm.toFixed(1)} mm)` : ''
    return {
      Source: w.source,
      Condition: `${w.weatherLabel || 'Fair'}${precipStr}`,
      Wind: `${w.windSpeedMs.toFixed(1)} m/s @ ${Math.round(w.windDirDeg)}°`,
      Pressure: `${w.pressureHpa.toFixed(1)} hPa`,
      Temp: `${w.temperatureC.toFixed(1)} °C`,
      'Cloud / Storm': `${Math.round(w.cloudCover * 100)}% / ${Math.round(w.stormIndex * 100)}%`,
      'Layers L/M/H': `${lowPct}% / ${midPct}% / ${highPct}%`,
    }
  }

  dispose() {
    this._cloudMesh?.geometry.dispose()
    this._cloudMesh?.material.dispose()
    this._volCloudDome?.geometry.dispose()
    this._volCloudDome?.material.dispose()
    this._cloudFieldMesh?.geometry.dispose()
    this._cloudFieldMesh?.material.dispose()
  }
}
