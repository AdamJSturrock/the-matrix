/**
 * Sierra water for The Matrix — native WebGPU TSL nodes.
 *
 * Adapted from "Sierra Water" by Rehan — https://patch.gg/rehan/sierra-water (MIT License).
 * The optics follow `lake-optics.js` (RGB spectral extinction .298/.058/.044 per metre, beam loss
 * .22, diffuse loss .03, refracted sun & view paths, multiple-reflection bed return), the waves
 * follow `lake-swell.js` (four crossing gravity modes with bounded CPU phases) and `shoal.js`
 * (fixed-frequency shoaling), and the ripples reuse the procedural surface atlas and flow-map
 * advection of `water.js`. GLSL ShaderMaterial code was rewritten as TSL for The Matrix's
 * spherical, floating-origin WebGPU renderer. See `SIERRA_WATER_NOTICE.md` for details.
 *
 * Everything here is created lazily: nothing is allocated, compiled or updated until the user
 * selects the Sierra water style. Classic water keeps its original node graphs untouched.
 */
import * as THREE from 'three/webgpu'
import {
  abs,
  attribute,
  cameraPosition,
  clamp,
  cos,
  cross,
  dot,
  exp,
  float,
  inverseSqrt,
  length,
  max,
  min,
  mix,
  normalLocal,
  normalize,
  positionWorld,
  pow,
  reflect,
  refract,
  select,
  sin,
  smoothstep,
  sqrt,
  tanh,
  texture,
  transformNormalToView,
  uniform,
  varying,
  vec2,
  vec3,
} from 'three/tsl'
import { oceanWaterMaskTSL } from '../planet/oceanWaterTSL.js'
import {
  SIERRA_ABSORPTION,
  SIERRA_BEAM_LOSS,
  SIERRA_BODY_GAIN,
  SIERRA_DIFFUSE_LOSS,
  SIERRA_FLOW_PERIOD,
  SIERRA_K0,
  SIERRA_RETURN_FIT,
  SIERRA_WRAP_METERS,
  WATER_IOR,
  createSierraWaveState,
} from './sierraOptics.js'
import { getSierraSurfaceAtlas } from './sierraSurfaceAtlas.js'
import {
  SHORE_DEPTH_MAX,
  SHORE_ENC_KNEE,
  SHORE_FLOW_MAX,
  SHORE_SD_KNEE,
  SHORE_SD_MAX,
  SHORE_SD_MIN,
  encodeShoreDistance,
} from './sierraShoreField.js'

// Atlas lattice scales (cycles per metre) snapped to the 256 m wrap: n / 256 with integer n.
const W = SIERRA_WRAP_METERS
const SWELL_SCALE = [10 / W, 18 / W]
const WIND_SCALE = [85 / W, 151 / W]
const FLECK_SCALE = [160 / W, 215 / W]
const ADVECT_SCALE = 64 / W
const BED_SCALE = 80 / W
const CAUSTIC_SCALE = 130 / W

/* ============================================================================
 * Shared runtime (one set of uniforms for planet tiles and street-level water)
 * ========================================================================== */

export class SierraWaterRuntime {
  constructor() {
    this.wave = createSierraWaveState()
    this.uniforms = {
      kxA: uniform(new THREE.Vector4()),
      kzA: uniform(new THREE.Vector4()),
      ampA: uniform(new THREE.Vector4()),
      phaseA: uniform(new THREE.Vector4()),
      kxB: uniform(new THREE.Vector4()),
      kzB: uniform(new THREE.Vector4()),
      ampB: uniform(new THREE.Vector4()),
      phaseB: uniform(new THREE.Vector4()),
      offsets0: uniform(new THREE.Vector4()),
      offsets1: uniform(new THREE.Vector4(0, 0, 0, 0.5)),
      windDir: uniform(new THREE.Vector2(1, 0)),
      strength: uniform(1),
      turbidity: uniform(1),
      storm: uniform(0),
      windSpeed: uniform(6.5),
      camOffsetMod: uniform(new THREE.Vector3()),
    }
    this._lastTime = Number.NaN
    this.updates = 0
  }

  /** Shared procedural atlas (built on first access, ~20 ms once). */
  get atlas() {
    return getSierraSurfaceAtlas()
  }

  /** Idempotent per frame: both the planet and the city systems may call it. */
  update(ws) {
    const t = Number.isFinite(ws?.realElapsedSec) ? ws.realElapsedSec : 0
    if (t === this._lastTime) return false
    this._lastTime = t
    this.updates++
    const water = ws?.water || {}
    const weather = ws?.weather || {}
    const wv = weather.windVector || {}
    const s = this.wave.update({
      time: t,
      windX: wv.x,
      windZ: wv.z,
      windSpeedMs: weather.windSpeedMs,
      waves: Number.isFinite(water.waves) ? water.waves : 1,
    })
    const u = this.uniforms
    u.kxA.value.fromArray(s.kxA)
    u.kzA.value.fromArray(s.kzA)
    u.ampA.value.fromArray(s.ampA)
    u.phaseA.value.fromArray(s.phaseA)
    u.kxB.value.fromArray(s.kxB)
    u.kzB.value.fromArray(s.kzB)
    u.ampB.value.fromArray(s.ampB)
    u.phaseB.value.fromArray(s.phaseB)
    u.offsets0.value.fromArray(s.offsets0)
    u.offsets1.value.fromArray(s.offsets1)
    u.windDir.value.set(s.windDir[0], s.windDir[1])
    u.strength.value = s.strength

    const clarity = Math.max(0.4, Math.min(1.6, Number.isFinite(water.clarity) ? water.clarity : 1))
    const storm = Math.max(0, Math.min(1, Number.isFinite(weather.stormIndex) ? weather.stormIndex : 0))
    // Rain and storm runoff stir silt: lower clarity during storms.
    u.turbidity.value = (1 / clarity) * (1 + 1.2 * storm)
    u.storm.value = storm
    u.windSpeed.value = Number.isFinite(weather.windSpeedMs) ? weather.windSpeedMs : 6.5

    const lp = ws?.camera?.localPos
    if (lp && Number.isFinite(lp.x) && Number.isFinite(lp.y) && Number.isFinite(lp.z)) {
      u.camOffsetMod.value.set(
        lp.x - Math.floor(lp.x / W) * W,
        lp.y - Math.floor(lp.y / W) * W,
        lp.z - Math.floor(lp.z / W) * W,
      )
    }
    return true
  }
}

let sharedRuntime = null

/** Lazily created singleton shared by every Sierra material. */
export function getSierraWaterRuntime() {
  if (!sharedRuntime) sharedRuntime = new SierraWaterRuntime()
  return sharedRuntime
}

/* ============================================================================
 * Shared TSL building blocks
 * ========================================================================== */

/** Tangent basis matching the classic ocean shader so both styles share one plane frame. */
export function sierraPlaneBasis(N) {
  const refAxis = select(abs(N.y).lessThan(0.92), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0))
  const T = normalize(cross(refAxis, N))
  const B = normalize(cross(N, T))
  return { T, B }
}

/** Fixed-frequency shoaling (closed-form Fenton-McKee wavenumber + exact group-velocity gain). */
export function sierraShoalTSL(depth) {
  const h = max(depth, 0.18)
  const x = h.mul(SIERRA_K0)
  const deep = smoothstep(14.0, 16.0, h)
  const ratioRaw = float(1.0).div(max(pow(tanh(pow(x, 0.75)), 2.0 / 3.0), 1e-4))
  const ratio = mix(ratioRaw, float(1.0), deep)
  const kh = ratio.mul(x)
  const t = tanh(kh)
  const gainRaw = inverseSqrt(max(t.add(kh.mul(float(1.0).sub(t.mul(t)))), 1e-4))
  const gain = mix(gainRaw, float(1.0), deep)
  const index = float(1.0).add(smoothstep(0.01, 0.36, depth).mul(min(ratio, 1.48).sub(1.0)))
  const damped = gain.mul(float(0.34).add(smoothstep(0.05, 0.35, depth).mul(0.66)))
  return { ratio: index, gain: damped }
}

/** Four crossing lake modes in two heading sets (energy-normalized weights folded into amplitudes). */
export function sierraLakeModesTSL(p, R) {
  const phA = R.kxA.mul(p.x).add(R.kzA.mul(p.y)).add(R.phaseA)
  const phB = R.kxB.mul(p.x).add(R.kzB.mul(p.y)).add(R.phaseB)
  const sA = R.ampA.mul(sin(phA))
  const sB = R.ampB.mul(sin(phB))
  const slope = vec2(
    dot(sA, R.kxA).add(dot(sB, R.kxB)).negate(),
    dot(sA, R.kzA).add(dot(sB, R.kzB)).negate(),
  )
  const height = dot(R.ampA, cos(phA)).add(dot(R.ampB, cos(phB)))
  return { slope, height }
}

/**
 * Sierra wind-wave surface: shoaled crossing gravity modes plus three scrolled atlas octaves
 * (long swell, wind ripples, fine flecks). Every term fades with distance before aliasing.
 */
export function sierraSurfaceTSL({ p, camDist, depth, R, atlas, extraGain = float(0.0) }) {
  const shoal = sierraShoalTSL(depth)
  const modes = sierraLakeModesTSL(p, R)
  const modesFade = float(1.0).sub(smoothstep(90.0, 650.0, camDist))
  const windFade = float(1.0).sub(smoothstep(150.0, 1100.0, camDist))
  const fleckFade = float(1.0).sub(smoothstep(40.0, 300.0, camDist))
  const swellFade = float(1.0).sub(smoothstep(1500.0, 14000.0, camDist))

  const swell = texture(atlas, p.mul(vec2(...SWELL_SCALE)).add(R.offsets0.xy))
  const wind = texture(atlas, p.mul(vec2(...WIND_SCALE)).add(R.offsets0.zw))
  const fleck = texture(atlas, p.yx.mul(vec2(...FLECK_SCALE)).add(R.offsets1.xy))

  // Waves lose energy over the last half metre of the beach, then lap at the waterline.
  const waterline = mix(float(0.25), float(1.0), smoothstep(0.02, 0.5, depth))
  const atlasGain = float(0.036).add(R.strength.mul(0.15)).add(extraGain)
  const atlasSlope = swell.rg
    .sub(0.5)
    .mul(swellFade.mul(0.46))
    .add(wind.rg.sub(0.5).mul(windFade.mul(0.39)))
    .add(fleck.rg.sub(0.5).mul(fleckFade.mul(0.4)))
    .mul(vec2(0.78, 1.0))
    .mul(atlasGain)
  const modeSlope = modes.slope.mul(shoal.gain.mul(shoal.ratio).mul(modesFade))
  const slope = modeSlope.add(atlasSlope).mul(waterline)
  const height = modes.height.mul(shoal.gain).mul(modesFade)
  return { slope, height, swell, wind, fleck, windFade, fleckFade, swellFade, shoal }
}

/**
 * Sierra two-flow water-leaving reflectance: the refracted bed seen through the spectral column
 * (with the multiple-reflection bed return) plus the optically deep veil.
 */
export function sierraWaterLeavingTSL({ depth, bed, cosView, cosSun, turbidity }) {
  const n2 = WATER_IOR * WATER_IOR
  const absorption = vec3(...SIERRA_ABSORPTION)
  const cv = sqrt(max(float(1.0).sub(float(1.0).sub(cosView.mul(cosView)).div(n2)), 0.04))
  const cs = sqrt(max(float(1.0).sub(float(1.0).sub(cosSun.mul(cosSun)).div(n2)), 0.04))
  const d = max(depth, 0.0)
  const path = d.div(cv)
  const incoming = d.div(cs)
  const tau = absorption
    .mul(path.add(incoming))
    .add(vec3(path.mul(SIERRA_BEAM_LOSS)))
    .add(vec3(d.mul(SIERRA_DIFFUSE_LOSS)))
    .mul(turbidity)
  const trans = exp(tau.negate())

  const [r, a, b, c] = SIERRA_RETURN_FIT
  const tauR = absorption.add(SIERRA_DIFFUSE_LOSS).mul(d.mul(turbidity))
  const poly = float(1.0).add(tauR.mul(float(a).add(tauR.mul(float(b).add(tauR.mul(c))))))
  const weight = smoothstep(0.04, 0.28, d)
  const lit = bed.mul(poly).div(poly.sub(min(bed, vec3(0.81)).mul(weight.mul(r))))

  const bb = turbidity.mul(SIERRA_DIFFUSE_LOSS)
  const deep = vec3(bb.mul(SIERRA_BODY_GAIN)).div(absorption.add(bb))
  return lit.mul(trans).add(deep.mul(float(1.0).sub(trans)))
}

/** Sky colour seen in a reflected ray (zenith/horizon gradient, sunset, night, storm grey). */
function sierraSkyTSL(reflElev, dayLit, sunsetBand, storm) {
  const t = smoothstep(-0.02, 0.55, reflElev)
  const dayZenith = vec3(0.2, 0.42, 0.78)
  const dayHorizon = vec3(0.62, 0.76, 0.9)
  const nightZenith = vec3(0.012, 0.024, 0.06)
  const nightHorizon = vec3(0.03, 0.05, 0.1)
  const day = mix(dayHorizon, dayZenith, t)
  const night = mix(nightHorizon, nightZenith, t)
  const sunset = mix(vec3(0.96, 0.52, 0.24), vec3(0.42, 0.36, 0.52), t)
  const sky = mix(mix(night, day, dayLit), sunset, sunsetBand.mul(float(1.0).sub(t.mul(0.6))).mul(0.72))
  return mix(sky, vec3(0.4, 0.44, 0.48).mul(dayLit.mul(0.9).add(0.05)), storm.mul(0.6))
}

function schlickWater(cosView) {
  return float(0.0204).add(float(0.9796).mul(pow(clamp(float(1.0).sub(cosView), 0.0, 1.0), 5.0)))
}

/* ============================================================================
 * Planet tiles (RealEarthQuadtree): oceans, seas, bays & shelves with DEM bathymetry
 * ========================================================================== */

/**
 * Drop-in Sierra replacement for `evaluateOceanWaterTSL` (same inputs, same outputs).
 * Depth comes from the Terrarium bathymetry shelf channel plus the live tide.
 * Returns `{ waterMask, color, roughness, emissive }` TSL nodes.
 */
export function evaluateSierraOceanTSL({
  satRgb,
  bathySample,
  uDir,
  nWorld,
  viewDir,
  sunDirECEF,
  sunDirScene,
  wPos,
  camDist,
  camAlt,
  windSpeed,
  tideMeters = float(0.0),
  waterVisible = float(1.0),
  nightRgb = vec3(0.0, 0.0, 0.0),
  nightReflRgb = vec3(0.0, 0.0, 0.0),
  sampleNightRefl = null,
  runtime = getSierraWaterRuntime(),
}) {
  const R = runtime.uniforms
  const atlas = runtime.atlas
  const waterMask = oceanWaterMaskTSL({ satRgb, bathySample, tideMeters, waterVisible })
  const surfZone01 = bathySample.a
  const depthShelf = bathySample.r.mul(400.0)
  const depth = max(depthShelf.add(tideMeters), 0.0)

  const N = normalize(nWorld)
  const { T, B } = sierraPlaneBasis(N)
  const p = vec2(dot(wPos, T), dot(wPos, B))
  const altFade = float(1.0).sub(smoothstep(18000.0, 35000.0, camAlt))
  const surf = sierraSurfaceTSL({ p, camDist, depth, R, atlas })
  const slope = surf.slope.mul(altFade)
  const waveN = normalize(N.sub(T.mul(slope.x)).sub(B.mul(slope.y)))

  const V = normalize(viewDir)
  const L = normalize(sunDirScene)
  const ndl = dot(normalize(uDir), normalize(sunDirECEF))
  const dayLit = smoothstep(-0.14, 0.28, ndl)
  const sunsetBand = pow(clamp(float(1.0).sub(abs(ndl.sub(0.02)).div(0.22)), 0.0, 1.0), 1.8)
  const stormDim = float(1.0).sub(R.storm.mul(0.38))
  const cosView = clamp(dot(waveN, V), 0.0, 1.0)

  // Sierra spectral column over the satellite seabed (bed proxy in the shallows).
  const bed = clamp(satRgb.mul(1.12), 0.0, 1.0)
  const leaving = sierraWaterLeavingTSL({
    depth,
    bed,
    cosView,
    cosSun: clamp(ndl, 0.0, 1.0),
    turbidity: R.turbidity,
  })
  const underwaterLight = mix(vec3(0.6, 0.68, 0.84), vec3(0.88, 0.95, 1.0), dayLit).mul(stormDim)
  const body = leaving.mul(underwaterLight)

  // Swash: crests lift the waterline so the foam laps up and down the beach with each wave.
  const ws = max(float(0.5), windSpeed)
  const windNorm = clamp(ws.div(18.0), 0.0, 1.0)
  const foamFade = float(1.0).sub(smoothstep(3000.0, 16000.0, camDist)).mul(altFade)
  const lapping = depth.sub(surf.height.mul(6.0))
  const flecks = smoothstep(
    0.49,
    0.8,
    surf.fleck.g.add(surf.wind.r.sub(0.5).mul(0.62)).add(surf.swell.b.sub(0.5).mul(0.39)),
  )
  const swashBand = float(1.0)
    .sub(smoothstep(0.15, 1.6, lapping))
    .mul(smoothstep(0.0, 0.12, lapping.add(0.1)))
    .mul(smoothstep(0.2, 0.85, surfZone01))
  const swash = swashBand.mul(float(0.12).add(flecks.mul(0.71))).mul(foamFade)
  const stormStrength = smoothstep(8.5, 17.5, ws)
  const crest = surf.wind.b.mul(0.55).add(surf.swell.b.mul(0.45))
  const whitecaps = smoothstep(0.66, 0.86, crest).mul(stormStrength).mul(surf.windFade).mul(altFade)
  const totalFoam = clamp(swash.mul(0.9).add(whitecaps.mul(0.72)), 0.0, 1.0)
  const foamDamp = float(1.0).sub(totalFoam.mul(0.8))
  const foamCol = vec3(0.69, 0.78, 0.75)
    .mul(float(0.24).add(dayLit.mul(0.83)))
    .mul(float(0.68).add(surf.wind.b.mul(0.58)))
    .add(vec3(0.2, 0.17, 0.17).mul(dayLit))

  // Fresnel sky reflection along the reflected ray.
  const fresnel = schlickWater(cosView)
  const reflDir = reflect(V.negate(), waveN)
  const skyCol = sierraSkyTSL(dot(reflDir, N), dayLit, sunsetBand, R.storm)

  // Sun glitter: crisp sparkles close up, broad orbital glint from space (classic continuity).
  const H = normalize(L.add(V))
  const NdotH = max(float(0.0), dot(waveN, H))
  const NdotL = max(float(0.0), dot(waveN, L))
  const lowAltVis = float(1.0).sub(smoothstep(10000.0, 65000.0, camAlt))
  const orbitVis = smoothstep(8000.0, 85000.0, camAlt)
  const crispExp = mix(float(260.0), float(80.0), windNorm)
  const sparkle = pow(NdotH, crispExp).mul(1.05).add(pow(NdotH, 32.0).mul(0.2))
  const NdotHOrb = max(float(0.0), dot(N, H))
  const NdotLOrb = max(float(0.0), dot(N, L))
  const orbGlint = pow(NdotHOrb, 22.0).mul(0.22).add(pow(NdotHOrb, 75.0).mul(0.18))
  const sunCol = mix(vec3(1.0, 0.95, 0.86), vec3(1.0, 0.62, 0.3), sunsetBand.mul(0.85))
  const sunGlint = sunCol
    .mul(
      sparkle
        .mul(lowAltVis)
        .mul(smoothstep(0.0, 0.14, NdotL))
        .add(orbGlint.mul(orbitVis).mul(smoothstep(0.0, 0.14, NdotLOrb))),
    )
    .mul(dayLit)
    .mul(foamDamp)
    .mul(stormDim)

  // Night: VIIRS city lights rippled by the Sierra surface on nearshore bays & harbours.
  const viewTan = vec2(dot(V, T), dot(V, B))
  const viewTanDir = viewTan.div(max(float(0.001), length(viewTan)))
  const reflUvOffset = clamp(
    slope.mul(vec2(0.32, 0.55)).add(viewTan.mul(0.018)),
    vec2(-0.06, -0.06),
    vec2(0.06, 0.06),
  )
  const activeNightRefl = sampleNightRefl ? sampleNightRefl(reflUvOffset) : nightReflRgb
  const nightMask = smoothstep(0.1, -0.14, ndl)
  const luma = vec3(0.3, 0.59, 0.11)
  const baseNightLuma = dot(nightRgb, luma)
  const reflNightLuma = dot(activeNightRefl, luma)
  const cityLightSignal = max(reflNightLuma, baseNightLuma.mul(0.85))
  const cityLightBoost = pow(clamp(cityLightSignal, 0.0, 1.0), 0.72)
  const cityReflAltFade = float(1.0).sub(smoothstep(16000.0, 35000.0, camAlt))
  const nearshoreMask = max(
    float(1.0).sub(smoothstep(18.0, 55.0, depthShelf)),
    smoothstep(0.05, 0.28, surfZone01),
  )
  const waveTilt = dot(slope, viewTanDir)
  const shimmer = mix(
    float(0.36),
    float(1.7),
    pow(clamp(surf.wind.b.mul(0.55).add(abs(waveTilt).mul(9.0)).add(surf.height.mul(4.0)), 0.0, 1.0), 2.5),
  )
  const cityReflTint = mix(vec3(1.0, 0.66, 0.24), vec3(0.84, 0.92, 1.0), smoothstep(0.55, 0.95, cityLightSignal).mul(0.3))
  const cityWaterRefl = cityReflTint
    .mul(cityLightBoost)
    .mul(shimmer)
    .mul(mix(float(0.32), float(1.0), clamp(fresnel.mul(1.85), 0.0, 1.0)))
    .mul(nearshoreMask)
    .mul(cityReflAltFade)
    .mul(nightMask)
    .mul(foamDamp)
    .mul(2.35)
  const nightWaveSheen = vec3(0.05, 0.11, 0.2)
    .mul(pow(clamp(waveTilt.mul(14.0).add(0.42), 0.0, 1.0), 3.0))
    .mul(surf.swellFade)
    .mul(nightMask)
    .mul(foamDamp)
    .mul(0.65)

  const waterWithFoam = mix(body, foamCol, totalFoam)
  const color = mix(waterWithFoam, skyCol, fresnel.mul(0.28).mul(foamDamp))
  const windRough = mix(float(0.07), float(0.24), windNorm)
  const baseRough = mix(windRough, float(0.24), smoothstep(15000.0, 90000.0, camAlt))
  const roughness = mix(baseRough, float(0.68), totalFoam)
  const bodyFill = waterWithFoam.mul(dayLit.mul(0.32).add(0.02))
  const skyRefl = skyCol.mul(fresnel).mul(mix(float(0.16), float(0.64), dayLit)).mul(foamDamp)
  const emissive = bodyFill.add(skyRefl).add(sunGlint).add(cityWaterRefl).add(nightWaveSheen)
  return { waterMask, color, roughness, emissive }
}

/* ============================================================================
 * Street-level rivers, canals, lakes & ponds (RealCitySystem OpenFreeMap polygons)
 * ========================================================================== */

/** 1x1 fallback shore field: 3 m deep still water until the tile's field is rasterized. */
export function createFallbackShoreTexture() {
  const enc = (v) => Math.round(v * 255)
  const data = new Uint8Array([encodeShoreDistance(30), enc(Math.sqrt(3 / SHORE_DEPTH_MAX)), 128, 128])
  return createShoreTexture(data, 1)
}

/** Upload a Sierra shore field (`buildSierraShoreField`) as a linear RGBA8 texture. */
export function createShoreTexture(data, size) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.flipY = false
  tex.colorSpace = THREE.NoColorSpace
  tex.name = 'SierraShoreField'
  tex.needsUpdate = true
  return tex
}

/**
 * Create a per-tile Sierra material for OpenFreeMap water meshes (`aUnitDir`, `aWaterUV`,
 * `aWaterClass` attributes, identical geometry to the classic material).
 *
 * @returns {{ material: THREE.MeshStandardNodeMaterial, shoreNode: any, tileOrigin: any,
 *   tileEast: any, tileSouth: any, tileTide: any }}
 */
export function createSierraCityWaterMaterial({
  sunDirECEF,
  sunDirScene,
  nightGlow = uniform(0),
  shoreTexture,
  runtime = getSierraWaterRuntime(),
}) {
  const R = runtime.uniforms
  const atlas = runtime.atlas
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.08,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  mat.name = 'SierraCityWater'

  const tileOrigin = uniform(new THREE.Vector4(0, 0, 1, 0))
  const tileEast = uniform(new THREE.Vector3(1, 0, 0))
  const tileSouth = uniform(new THREE.Vector3(0, 0, 1))
  const tileTide = uniform(0)

  const vUnitDir = varying(attribute('aUnitDir', 'vec3'))
  const vWaterUV = varying(attribute('aWaterUV', 'vec2'))
  const vWaterClass = varying(attribute('aWaterClass', 'float'))

  const N = normalize(normalLocal)
  const { T, B } = sierraPlaneBasis(N)
  const wPos = positionWorld.add(R.camOffsetMod)
  const p = vec2(dot(wPos, T), dot(wPos, B))
  const camDist = cameraPosition.sub(positionWorld).length()

  // Shore field: signed bank distance, body depth and bank-parallel current.
  const tileUV = vWaterUV.sub(tileOrigin.xy).mul(tileOrigin.z)
  // Keep this exact node: swapping `shoreNode.value` rebinds the tile's field once rasterized.
  const shoreNode = texture(shoreTexture, tileUV)
  const shore = shoreNode
  const sdNear = shore.r.mul((SHORE_SD_KNEE - SHORE_SD_MIN) / SHORE_ENC_KNEE).add(SHORE_SD_MIN)
  const sdFar = shore.r
    .sub(SHORE_ENC_KNEE)
    .mul((SHORE_SD_MAX - SHORE_SD_KNEE) / (1 - SHORE_ENC_KNEE))
    .add(SHORE_SD_KNEE)
  const sd = select(shore.r.lessThanEqual(SHORE_ENC_KNEE), sdNear, sdFar)
  const maxDepth = shore.g.mul(shore.g).mul(SHORE_DEPTH_MAX)
  const bankDepth = maxDepth.mul(float(1.0).sub(exp(max(sd, 0.0).negate().div(maxDepth.mul(3.5).add(1.0)))))
  const depth = max(bankDepth.add(tileTide), 0.0)
  const flowTile = shore.ba.sub(0.5).mul(2.0 * SHORE_FLOW_MAX)
  const flowScene = tileEast.mul(flowTile.x).add(tileSouth.mul(flowTile.y))
  const current = vec2(dot(flowScene, T), dot(flowScene, B))
  const speed = length(current)
  // Surface wind drift keeps still lakes alive (about 3% of the wind speed).
  const drift = current.add(R.windDir.mul(R.strength.mul(0.08)))

  // Sierra flow-map advection: two half-period-offset samples, variance-preserving blend.
  const ph0 = R.offsets1.z
  const ph1 = R.offsets1.w
  const travel = drift.mul(SIERRA_FLOW_PERIOD)
  const pa = p.sub(travel.mul(ph0.sub(0.5)))
  const pb = p.sub(travel.mul(ph1.sub(0.5)))
  const kBlend = smoothstep(0.0, 1.0, abs(ph0.mul(2.0).sub(1.0)))
  const advA = texture(atlas, pa.mul(ADVECT_SCALE))
  const advB = texture(atlas, pb.mul(ADVECT_SCALE))
  const adv = mix(advA, advB, kBlend)
  const advGain = inverseSqrt(kBlend.mul(kBlend).add(float(1.0).sub(kBlend).mul(float(1.0).sub(kBlend))))
  const advFade = float(1.0).sub(smoothstep(60.0, 500.0, camDist))
  const tke = smoothstep(0.25, 2.2, speed).mul(0.32)

  const surf = sierraSurfaceTSL({ p, camDist, depth, R, atlas, extraGain: tke.mul(0.4) })
  const advSlope = adv.rg
    .sub(0.5)
    .mul(advGain)
    .mul(vec2(0.78, 1.0))
    .mul(float(0.036).add(tke.mul(0.76)).add(R.strength.mul(0.05)).mul(0.61).mul(advFade))
  const slope = surf.slope.add(advSlope)
  const waveN = normalize(N.sub(T.mul(slope.x)).sub(B.mul(slope.y)))

  const V = normalize(cameraPosition.sub(positionWorld))
  const L = normalize(sunDirScene)
  const ndl = dot(normalize(vUnitDir), normalize(sunDirECEF))
  const dayLit = smoothstep(-0.12, 0.24, ndl)
  const sunsetBand = pow(clamp(float(1.0).sub(abs(ndl.sub(0.03)).div(0.22)), 0.0, 1.0), 2.0)
  const stormDim = float(1.0).sub(R.storm.mul(0.38))
  const cosView = clamp(dot(waveN, V), 0.0, 1.0)

  // Refract the view ray to the bed and shade a procedural sand/gravel/silt bed with caustics.
  const ray = refract(V.negate(), waveN, 1.0 / WATER_IOR)
  const down = max(dot(ray, N).negate(), 0.35)
  const bedP = p.add(vec2(dot(ray, T), dot(ray, B)).mul(depth.div(down)))
  const bedS = texture(atlas, bedP.mul(BED_SCALE))
  const pebble = smoothstep(0.05, 0.32, bedS.a)
  const sand = vec3(0.46, 0.41, 0.32)
  const gravel = vec3(0.33, 0.31, 0.27).mul(bedS.b.mul(0.7).add(0.65))
  const silt = vec3(0.17, 0.18, 0.13)
  const siltMix = clamp(smoothstep(1.5, 8.0, depth).mul(0.7).add(vWaterClass.mul(0.2)), 0.0, 0.9)
  const caustic = float(1.0)
    .sub(smoothstep(0.0, 0.16, texture(atlas, bedP.mul(CAUSTIC_SCALE).add(slope.mul(0.9)).add(R.offsets0.zw.mul(0.5))).a))
    .mul(smoothstep(0.05, 0.5, depth))
    .mul(exp(depth.mul(-0.32)))
    .mul(dayLit)
    .mul(stormDim)
    .mul(advFade)
  const bedCol = mix(mix(sand, gravel, pebble.mul(0.75)), silt, siltMix)
    .mul(mix(float(0.55), float(1.0), pebble))
    .mul(caustic.mul(1.5).add(1.0))
  const leaving = sierraWaterLeavingTSL({
    depth,
    bed: bedCol,
    cosView,
    cosSun: clamp(ndl, 0.0, 1.0),
    turbidity: R.turbidity,
  })
  const underwaterLight = mix(vec3(0.6, 0.68, 0.84), vec3(0.88, 0.95, 1.0), dayLit).mul(stormDim)
  // Wet contact darkening right at the waterline (Sierra contact tint).
  const contact = float(1.0).sub(smoothstep(0.01, 0.14, depth)).mul(0.39)
  const body = leaving.mul(underwaterLight).mul(vec3(1.0).sub(vec3(0.98, 0.88, 0.75).mul(contact)))

  // Sierra swash line: foam laps with each crest; current streaks on faster rivers.
  const lapping = depth.sub(surf.height.mul(2.5))
  const flecks = smoothstep(
    0.49,
    0.8,
    surf.fleck.g.add(adv.r.sub(0.5).mul(0.62)).add(surf.swell.b.sub(0.5).mul(0.39)),
  )
  const swash = float(1.0)
    .sub(smoothstep(0.016, 0.2, lapping))
    .mul(smoothstep(0.002, 0.019, lapping))
    .mul(float(0.057).add(flecks.mul(0.71)))
    .mul(float(1.0).sub(smoothstep(120.0, 900.0, camDist)))
  const streaks = smoothstep(0.68, 0.86, adv.b.add(float(0.42).sub(adv.a).mul(0.34)))
    .mul(smoothstep(0.4, 1.6, speed))
    .mul(0.3)
    .mul(advFade)
  const totalFoam = clamp(swash.add(streaks), 0.0, 1.0)
  const foamDamp = float(1.0).sub(totalFoam.mul(0.8))
  const foamCol = vec3(0.69, 0.78, 0.75)
    .mul(float(0.24).add(dayLit.mul(0.83)))
    .mul(float(0.68).add(surf.wind.b.mul(0.58)))

  const fresnel = schlickWater(cosView)
  const reflDir = reflect(V.negate(), waveN)
  const skyCol = sierraSkyTSL(dot(reflDir, N), dayLit, sunsetBand, R.storm)

  const H = normalize(V.add(L))
  const NdotH = max(float(0.0), dot(waveN, H))
  const windNorm = clamp(R.windSpeed.div(18.0), 0.0, 1.0)
  const sparkle = pow(NdotH, mix(float(300.0), float(110.0), windNorm)).mul(1.9).add(pow(NdotH, 30.0).mul(0.2))
  const sunGlint = mix(vec3(1.0, 0.94, 0.82), vec3(1.0, 0.62, 0.3), sunsetBand.mul(0.85))
    .mul(sparkle)
    .mul(smoothstep(-0.02, 0.18, ndl))
    .mul(foamDamp)
    .mul(stormDim)

  // Night: cool sky sheen plus warm grazing shimmer from the lit city when streetlights are on.
  const nightMask = smoothstep(0.08, -0.1, ndl)
  const nightSheen = vec3(0.09, 0.11, 0.18).mul(fresnel.mul(0.8).add(0.2)).mul(nightMask).mul(0.55)
  const viewTan = vec2(dot(V, T), dot(V, B))
  const waveTilt = dot(slope, viewTan.div(max(float(0.001), length(viewTan))))
  const warmShimmer = vec3(1.0, 0.7, 0.32)
    .mul(pow(clamp(abs(waveTilt).mul(7.0).add(surf.fleck.b.mul(0.35)), 0.0, 1.0), 2.4))
    .mul(clamp(fresnel.mul(2.2), 0.0, 1.0))
    .mul(nightGlow)
    .mul(foamDamp)
    .mul(0.42)

  mat.normalNode = transformNormalToView(waveN)
  mat.colorNode = mix(mix(body, foamCol, totalFoam), skyCol, fresnel.mul(0.3).mul(foamDamp))
  mat.roughnessNode = mix(
    mix(float(0.05), float(0.16), windNorm).add(smoothstep(260.0, 4200.0, camDist).mul(0.1)),
    float(0.62),
    totalFoam,
  )
  mat.emissiveNode = body
    .mul(dayLit.mul(0.3).add(0.02))
    .add(skyCol.mul(fresnel).mul(mix(float(0.18), float(0.6), dayLit)).mul(foamDamp))
    .add(sunGlint)
    .add(nightSheen)
    .add(warmShimmer)

  return { material: mat, shoreNode, tileOrigin, tileEast, tileSouth, tileTide }
}
