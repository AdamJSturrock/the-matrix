import * as THREE from 'three/webgpu'
import {
  Fn,
  clamp,
  dot,
  exp,
  float,
  mix,
  normalize,
  positionLocal,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import {
  DEG2RAD,
  R_EARTH,
  TAU,
  clamp as clampJS,
  computeENUBasis,
} from '../../core/constants.js'

const NOAA_KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'
const FETCH_TIMEOUT_MS = 5_000
const NOAA_POLL_INTERVAL_MS = 900_000 // 15 minutes
const DEFAULT_FALLBACK_KP = 3.2

// IGRF Earth Geomagnetic Dipole Poles
const NORTH_GEOMAG_POLE = { latDeg: 80.7, lonDeg: -72.7 }
const SOUTH_GEOMAG_POLE = { latDeg: -80.7, lonDeg: 107.3 }

// Auroral curtain altitude bounds in dimensionless Earth-radius units (~115 km -> ~331 km)
const AURORA_R_BOTTOM = 1.018
const AURORA_R_TOP = 1.052

// Auroral oval colatitude law: 18° + kp * 1.6°
const BASE_COLAT_DEG = 18.0
const KP_COLAT_STEP_DEG = 1.6

const AZIMUTH_SEGMENTS = 192
const HEIGHT_SEGMENTS = 12

// Two nested undulating drapery arcs per hemisphere for rich volumetric curtain depth
const CURTAIN_LAYERS = [
  { colatOffsetDeg: 0.0, heightScale: 1.0, phase: 0.0, foldAmp: 1.0 },
  { colatOffsetDeg: -2.2, heightScale: 0.86, phase: 2.15, foldAmp: 0.82 },
]

/**
 * Map planetary Kp index (0..9) to official NOAA Geomagnetic Storm Scale.
 */
export function kpToStormScale(kp) {
  const k = clampJS(Number(kp) || 0, 0, 9)
  if (k >= 8.67) return 'G5 Extreme'
  if (k >= 7.67) return 'G4 Severe'
  if (k >= 6.67) return 'G3 Strong'
  if (k >= 5.67) return 'G2 Moderate'
  if (k >= 4.67) return 'G1 Minor'
  if (k >= 3.67) return 'Active'
  return 'Quiet'
}

/**
 * Parse the latest valid planetary Kp entry from NOAA SWPC JSON.
 * Format: row 0 is header ["time_tag","Kp","a_running","station_count"], subsequent rows are observations.
 */
export function parseNoaaKpPayload(payload) {
  if (!Array.isArray(payload) || payload.length < 2) return null

  for (let i = payload.length - 1; i >= 1; i--) {
    const row = payload[i]
    if (Array.isArray(row) && row.length >= 2) {
      const kp = Number(row[1])
      if (Number.isFinite(kp)) {
        return {
          kpIndex: clampJS(kp, 0, 9),
          timeTag: typeof row[0] === 'string' ? row[0] : null,
        }
      }
    } else if (row && typeof row === 'object' && row.Kp !== undefined) {
      const kp = Number(row.Kp)
      if (Number.isFinite(kp)) {
        return {
          kpIndex: clampJS(kp, 0, 9),
          timeTag: typeof row.time_tag === 'string' ? row.time_tag : null,
        }
      }
    }
  }
  return null
}

/**
 * Allocate an indexed dual-ribbon auroral curtain BufferGeometry (positions updated dynamically with Kp).
 */
function allocateAuroraCurtainGeometry() {
  const cols = AZIMUTH_SEGMENTS + 1
  const rows = HEIGHT_SEGMENTS + 1
  const vertsPerLayer = cols * rows
  const totalVerts = vertsPerLayer * CURTAIN_LAYERS.length

  const positions = new Float32Array(totalVerts * 3)
  const uvs = new Float32Array(totalVerts * 2)
  const indices = []

  for (let l = 0; l < CURTAIN_LAYERS.length; l++) {
    const vBase = l * vertsPerLayer
    for (let j = 0; j < rows; j++) {
      const v = j / HEIGHT_SEGMENTS
      for (let i = 0; i < cols; i++) {
        const u = i / AZIMUTH_SEGMENTS
        const idx = vBase + j * cols + i
        uvs[idx * 2] = u
        uvs[idx * 2 + 1] = v
      }
    }

    for (let j = 0; j < HEIGHT_SEGMENTS; j++) {
      for (let i = 0; i < AZIMUTH_SEGMENTS; i++) {
        const a = vBase + j * cols + i
        const b = a + 1
        const c = a + cols
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

/**
 * Write dimensionless ECEF vertices for a geomagnetic auroral oval curtain into `geo` in-place.
 * Because coordinates stay in unit Earth-radius space (~1.018..1.052) and the parent mesh scales by R_EARTH,
 * `normalize(positionLocal)` in TSL equals the exact ECEF unit surface normal with full Float32 precision.
 */
function updateAuroraCurtainGeometry(geo, poleBasis, baseColatDeg, polePhaseOffset = 0) {
  const posAttr = geo.attributes.position
  const arr = posAttr.array
  const cols = AZIMUTH_SEGMENTS + 1
  const rows = HEIGHT_SEGMENTS + 1
  const vertsPerLayer = cols * rows
  const { east, north, up } = poleBasis
  const rSpan = AURORA_R_TOP - AURORA_R_BOTTOM

  for (let l = 0; l < CURTAIN_LAYERS.length; l++) {
    const layer = CURTAIN_LAYERS[l]
    const vBase = l * vertsPerLayer
    const phase = layer.phase + polePhaseOffset
    const layerColatDeg = Math.max(8.0, baseColatDeg + layer.colatOffsetDeg)

    for (let i = 0; i < cols; i++) {
      const phi = (i / AZIMUTH_SEGMENTS) * TAU
      const cosP = Math.cos(phi)
      const sinP = Math.sin(phi)

      // Smooth periodic multi-harmonic curtain undulation around the oval (seamless across phi = 0 / 2pi)
      const foldDeg =
        layer.foldAmp *
        (1.35 * Math.sin(2 * phi + phase) +
          0.78 * Math.sin(3 * phi - phase * 1.25 + 0.65) +
          0.44 * Math.sin(5 * phi + phase * 0.8 + 1.8) +
          0.22 * Math.sin(8 * phi - phase * 1.6 + 0.35))

      const theta = (layerColatDeg + foldDeg) * DEG2RAD
      const sinT = Math.sin(theta)
      const cosT = Math.cos(theta)

      // Unit direction on Earth's sphere in ECEF
      const ux = up.x * cosT + sinT * (east.x * cosP + north.x * sinP)
      const uy = up.y * cosT + sinT * (east.y * cosP + north.y * sinP)
      const uz = up.z * cosT + sinT * (east.z * cosP + north.z * sinP)

      for (let j = 0; j < rows; j++) {
        const v = j / HEIGHT_SEGMENTS
        const r = AURORA_R_BOTTOM + v * rSpan * layer.heightScale
        const idx3 = (vBase + j * cols + i) * 3
        arr[idx3] = ux * r
        arr[idx3 + 1] = uy * r
        arr[idx3 + 2] = uz * r
      }
    }
  }

  posAttr.needsUpdate = true
  geo.computeBoundingSphere()
}

/**
 * AuroraSim:
 *  - Live NOAA SWPC Space Weather planetary Kp index monitor (zero API key, graceful offline fallback Kp = 3.2)
 *  - Twin WebGPU TSL Aurora Borealis & Australis volumetric ribbon curtains centered on Earth's geomagnetic poles
 *  - Dynamic oval colatitude expansion (18° + Kp * 1.6°), physical 557.7 nm emerald-to-630.0 nm violet/crimson
 *    emission gradient, shimmering vertical rays, and smooth night-side terminator masking.
 */
export class AuroraSim extends Subsystem {
  constructor() {
    super({ id: 'aurora', label: 'Space Weather & Aurora', priority: 25 })

    this._kpIndex = DEFAULT_FALLBACK_KP
    this._builtKp = -1
    this._stormScale = kpToStormScale(DEFAULT_FALLBACK_KP)
    this._source = 'fallback'
    this._lastTimeTag = null

    this._northBasis = computeENUBasis(NORTH_GEOMAG_POLE.latDeg, NORTH_GEOMAG_POLE.lonDeg)
    this._southBasis = computeENUBasis(SOUTH_GEOMAG_POLE.latDeg, SOUTH_GEOMAG_POLE.lonDeg)

    this._auroraGroup = null
    this._northMesh = null
    this._southMesh = null

    this._disposed = false
    this._controllers = new Set()
    this._inFlight = false
    this._lastPollMs = -Infinity

    // Shared TSL GPU uniforms
    this._uTime = uniform(0)
    this._uSunDirECEF = uniform(new THREE.Vector3(1, 0.2, 0))
    this._uKpIntensity = uniform(0.85)
  }

  async init(ctx) {
    this.ctx = ctx

    this._buildAuroraCurtains(ctx.roots.planetRoot)
    this._syncCurtainOvalGeometry(this._kpIndex)
    this._publishWorldState(ctx.worldState)

    // Kick off non-blocking live NOAA SWPC planetary Kp fetch
    this._lastPollMs = performance.now()
    this._fetchNoaaKp()
  }

  _createAuroraMaterial(hemispherePhase) {
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    const phaseOffset = float(hemispherePhase)

    mat.colorNode = Fn(() => {
      const coords = uv()
      const phi = coords.x.mul(float(TAU))
      const v = coords.y
      const t = this._uTime

      // Multi-frequency shimmering vertical field-aligned curtain rays (periodic in 2pi, zero seam)
      const drift1 = sin(phi.mul(5.0).add(t.mul(0.32)).add(phaseOffset)).mul(2.1)
      const drift2 = sin(phi.mul(9.0).sub(t.mul(0.41)).add(phaseOffset.mul(1.7))).mul(1.65)

      const ray1 = pow(
        sin(phi.mul(26.0).add(drift1).sub(t.mul(1.05)).add(phaseOffset)).mul(0.5).add(0.5),
        2.1,
      )
      const ray2 = pow(
        sin(phi.mul(47.0).sub(drift2).add(t.mul(1.55)).add(phaseOffset.mul(2.3))).mul(0.5).add(0.5),
        2.6,
      )
      const ray3 = pow(
        sin(phi.mul(83.0).add(t.mul(2.2)).add(v.mul(1.6))).mul(0.5).add(0.5),
        3.0,
      )
      const curtainRays = ray1.mul(0.52).add(ray2.mul(0.33)).add(ray3.mul(0.15))

      // Macro substorm arc pockets brightening and fading around the oval
      const macroWave = sin(phi.mul(3.0).add(t.mul(0.17)).add(phaseOffset))
        .mul(0.45)
        .add(sin(phi.mul(7.0).sub(t.mul(0.26)).add(phaseOffset.mul(1.4))).mul(0.35))
        .add(sin(phi.mul(13.0).add(t.mul(0.39)).add(2.4)).mul(0.2))
      const arcEnvelope = smoothstep(-0.55, 0.72, macroWave).mul(0.72).add(0.28)

      // Vertical shimmer ripple rising along magnetic field lines
      const shimmer = sin(phi.mul(17.0).sub(t.mul(1.85)).add(v.mul(4.2)).add(phaseOffset))
        .mul(0.18)
        .add(0.82)

      // Vertical emission profile: sharp luminous bottom (~115-155 km), feathery upper tips (~220-330 km)
      const vRay = clamp(v.sub(curtainRays.mul(0.13)), 0.0, 1.0)
      const bottomEdge = smoothstep(0.0, 0.13, v)
      const topFade = pow(clamp(float(1.0).sub(vRay), 0.0, 1.0), 1.45)
      const lowerPeak = exp(v.sub(0.16).abs().mul(-5.0)).mul(0.8).add(0.42)
      const vertProfile = bottomEdge.mul(topFade).mul(lowerPeak)

      // Physical atmospheric emission spectrum:
      //  - 557.7 nm atomic oxygen emerald green at lower curtain (115-180 km)
      //  - cyan-teal transition mid-curtain
      //  - 630.0 nm atomic oxygen violet-magenta / crimson at upper tips (200-330 km)
      const emerald557 = vec3(0.1, 1.05, 0.5)
      const tealMid = vec3(0.16, 0.76, 0.86)
      const violet630 = vec3(0.7, 0.16, 0.8)
      const crimsonTop = vec3(0.95, 0.16, 0.36)

      const c0 = mix(emerald557, tealMid, smoothstep(0.24, 0.5, v))
      const c1 = mix(c0, violet630, smoothstep(0.42, 0.72, v))
      const emissionCol = mix(c1, crimsonTop, smoothstep(0.68, 0.96, v))

      // Night-side darkness modulation (equivalent to smoothstep(0.08, -0.22, ndl), WGSL-safe low < high)
      const surfaceDir = normalize(positionLocal)
      const sunDot = dot(surfaceDir, normalize(this._uSunDirECEF))
      const nightMask = float(1.0).sub(smoothstep(-0.22, 0.08, sunDot))

      const intensity = vertProfile
        .mul(curtainRays.mul(0.84).add(0.16))
        .mul(arcEnvelope)
        .mul(shimmer)
        .mul(nightMask)
        .mul(this._uKpIntensity)
        .mul(1.38)

      return vec4(emissionCol.mul(intensity), clamp(intensity, 0.0, 1.0))
    })()

    return mat
  }

  _buildAuroraCurtains(planetRoot) {
    this._auroraGroup = new THREE.Group()
    this._auroraGroup.name = 'AuroraCurtainsGroup'
    this._auroraGroup.scale.setScalar(R_EARTH)

    const northGeo = allocateAuroraCurtainGeometry()
    const northMat = this._createAuroraMaterial(0.0)
    this._northMesh = new THREE.Mesh(northGeo, northMat)
    this._northMesh.name = 'AuroraBorealisCurtain'
    this._northMesh.frustumCulled = false
    this._northMesh.renderOrder = 22

    const southGeo = allocateAuroraCurtainGeometry()
    const southMat = this._createAuroraMaterial(3.14159)
    this._southMesh = new THREE.Mesh(southGeo, southMat)
    this._southMesh.name = 'AuroraAustralisCurtain'
    this._southMesh.frustumCulled = false
    this._southMesh.renderOrder = 22

    this._auroraGroup.add(this._northMesh, this._southMesh)
    planetRoot.add(this._auroraGroup)
  }

  _syncCurtainOvalGeometry(kp) {
    if (!this._northMesh || !this._southMesh) return
    const clampedKp = clampJS(kp, 0, 9)
    if (Math.abs(clampedKp - this._builtKp) < 0.05) return

    this._builtKp = clampedKp
    const colatDeg = BASE_COLAT_DEG + clampedKp * KP_COLAT_STEP_DEG
    updateAuroraCurtainGeometry(this._northMesh.geometry, this._northBasis, colatDeg, 0.0)
    updateAuroraCurtainGeometry(this._southMesh.geometry, this._southBasis, colatDeg, 1.73)
  }

  async _fetchNoaaKp() {
    if (this._disposed || this._inFlight || typeof fetch !== 'function') return
    this._inFlight = true
    const controller = new AbortController()
    this._controllers.add(controller)
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

    try {
      const res = await fetch(NOAA_KP_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) return
      const payload = await res.json()
      if (this._disposed) return

      const parsed = parseNoaaKpPayload(payload)
      if (!parsed) return

      this._kpIndex = parsed.kpIndex
      this._stormScale = kpToStormScale(parsed.kpIndex)
      this._source = 'noaa-swpc'
      this._lastTimeTag = parsed.timeTag
      this._syncCurtainOvalGeometry(this._kpIndex)
      if (this.ctx?.worldState) {
        this._publishWorldState(this.ctx.worldState)
      }
    } catch {
      // Graceful offline fallback stays active (kp = 3.2)
    } finally {
      clearTimeout(timer)
      this._controllers.delete(controller)
      this._inFlight = false
    }
  }

  _isVisible(worldState) {
    const toggles = worldState?.toggles
    if (!toggles) return true
    return toggles.aurora !== false && toggles.atmosphere !== false
  }

  _publishWorldState(worldState) {
    const active = this._isVisible(worldState)
    worldState.aurora = {
      kpIndex: Number(this._kpIndex.toFixed(2)),
      stormScale: this._stormScale,
      source: this._source,
      active,
    }
  }

  tick(dt, worldState) {
    void dt
    if (this._disposed) return

    const nowMs = performance.now()
    if (!this._inFlight && nowMs - this._lastPollMs >= NOAA_POLL_INTERVAL_MS) {
      this._lastPollMs = nowMs
      this._fetchNoaaKp()
    }

    this._syncCurtainOvalGeometry(this._kpIndex)
    this._publishWorldState(worldState)
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const visible = this._isVisible(worldState)
    if (this._auroraGroup) {
      this._auroraGroup.visible = visible
    }
    if (!visible) return

    // Update TSL uniforms
    this._uTime.value = worldState.realElapsedSec ?? 0
    const sunDir = worldState.astronomy?.sunDirECEF
    if (sunDir) {
      this._uSunDirECEF.value.set(sunDir.x, sunDir.y, sunDir.z).normalize()
    }

    // Scale curtain brilliance smoothly with geomagnetic Kp activity
    this._uKpIntensity.value = clampJS(0.45 + this._kpIndex * 0.145, 0.38, 1.75)
  }

  getTelemetry() {
    const a = this.ctx?.worldState?.aurora
    if (!a) return {}
    const colatDeg = BASE_COLAT_DEG + a.kpIndex * KP_COLAT_STEP_DEG
    return {
      'NOAA Kp': `${a.kpIndex.toFixed(1)} (${a.stormScale})`,
      'Oval Lat': `±${(90 - colatDeg).toFixed(1)}° mag`,
      Source: a.source === 'noaa-swpc' ? 'Live NOAA SWPC' : 'Offline Fallback',
      Curtains: a.active ? 'Borealis + Australis' : 'Hidden',
    }
  }

  dispose() {
    this._disposed = true
    for (const c of this._controllers) {
      try {
        c.abort()
      } catch {
        // ignore
      }
    }
    this._controllers.clear()

    if (this._northMesh) {
      this._northMesh.geometry.dispose()
      this._northMesh.material.dispose()
    }
    if (this._southMesh) {
      this._southMesh.geometry.dispose()
      this._southMesh.material.dispose()
    }
    if (this._auroraGroup?.parent) {
      this._auroraGroup.parent.remove(this._auroraGroup)
    }
  }
}
