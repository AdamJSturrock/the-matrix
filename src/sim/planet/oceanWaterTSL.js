import * as THREE from 'three/webgpu'
import {
  Fn,
  abs,
  clamp,
  cos,
  cross,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalize,
  pow,
  select,
  sin,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl'

export const DEFAULT_MAX_DEM_ZOOM = 14

/* ============================================================================
 * Pure JavaScript Helpers (Deterministic & Unit-Testable)
 * ========================================================================== */

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstepJS(edge0, edge1, x) {
  const denom = edge1 - edge0
  if (Math.abs(denom) < 1e-12) return x >= edge1 ? 1 : 0
  const t = clamp01((x - edge0) / denom)
  return t * t * (3 - 2 * t)
}

/**
 * Encode a decoded AWS Mapzen Terrarium DEM (`Float32Array` of meters above sea level)
 * into a 4-channel `RGBA8` bathymetry & water-mask byte buffer (ZERO extra network calls):
 *
 *  - R: shelf depth      `clamp((0 - elev) / 400, 0, 1) * 255`  (0..400 m coastal shelves & reefs)
 *  - G: abyssal depth    `clamp((0 - elev) / 5500, 0, 1) * 255` (deep ocean basins & trenches)
 *  - B: sea mask         `smoothstep(0.8, -0.5, elev) * 255`    (anti-aliased 256x256 coastline)
 *  - A: surf / reef zone `elev <= 0.5 ? clamp(1 - max(0, -elev) / 14, 0, 1) * 255 : 0` (0..14 m)
 */
export function encodeBathyTextureData(demData, width, height) {
  const count = width * height
  const out = new Uint8Array(count * 4)

  for (let i = 0; i < count; i++) {
    const raw = demData[i]
    const elev = Number.isFinite(raw) ? raw : 0
    const depth = -elev

    const r = clamp01(depth / 400.0)
    const g = clamp01(depth / 5500.0)
    const b = smoothstepJS(0.8, -0.5, elev)
    const a = elev <= 0.5 ? clamp01(1.0 - Math.max(0.0, depth) / 14.0) : 0.0

    const o = i * 4
    out[o + 0] = Math.round(r * 255)
    out[o + 1] = Math.round(g * 255)
    out[o + 2] = Math.round(b * 255)
    out[o + 3] = Math.round(a * 255)
  }

  return out
}

/**
 * Create a linear `THREE.DataTexture` (`RGBA8`, `flipY = true`) from a decoded Terrarium DEM
 * `{ data, width, height }` matching `satTex` UV orientation 1:1 (`row 0 = North -> UV.y = 1.0`).
 */
export function encodeBathyTexture(dem) {
  const rgba = encodeBathyTextureData(dem.data, dem.width, dem.height)
  const tex = new THREE.DataTexture(
    rgba,
    dem.width,
    dem.height,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  )
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.flipY = true
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Compute the UV transform `Vector4(offsetX, offsetY, scaleX, scaleY)` that maps a child tile's
 * `flipY = true` UVs (`vUv.y = 1 - v`, where `v = 0` is North) into its `maxDemZoom` parent's
 * bathymetry texture sub-quadrant (`bathyUv = vUv * transform.zw + transform.xy`).
 */
export function computeDemUvTransform(z, tx, ty, maxDemZoom = DEFAULT_MAX_DEM_ZOOM) {
  if (z <= maxDemZoom) {
    return new THREE.Vector4(0, 0, 1, 1)
  }
  const shift = z - maxDemZoom
  const subDiv = 1 << shift
  const subX = tx & (subDiv - 1)
  const subY = ty & (subDiv - 1)
  const invDiv = 1 / subDiv
  return new THREE.Vector4(subX * invDiv, (subDiv - 1 - subY) * invDiv, invDiv, invDiv)
}

/* ============================================================================
 * WebGPU TSL Ocean Water VFX Helpers
 * ========================================================================== */

/** Fast 2D periodic hash (4 corners vs 8 in 3D -> 2x faster wave shader!) */
const hash2Periodic = Fn(([c, period]) => {
  const w = c.sub(floor(c.div(period)).mul(period))
  return fract(sin(dot(w, vec2(127.1, 311.7))).mul(43758.5453))
})

/**
 * Periodic 2D cubic-Hermite value noise returning `vec3(value, d/du, d/dv)`.
 * Analytic derivatives give crisp animated ocean wave normals in just 4 corner lookups!
 */
const valueNoise2PeriodicGrad = Fn(([p, period]) => {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)))
  const du = f.mul(float(1.0).sub(f)).mul(6.0)

  const n00 = hash2Periodic(i.add(vec2(0.0, 0.0)), period)
  const n10 = hash2Periodic(i.add(vec2(1.0, 0.0)), period)
  const n01 = hash2Periodic(i.add(vec2(0.0, 1.0)), period)
  const n11 = hash2Periodic(i.add(vec2(1.0, 1.0)), period)

  const nx0 = mix(n00, n10, u.x)
  const nx1 = mix(n01, n11, u.x)

  const val = mix(nx0, nx1, u.y)
  const dx = mix(n10.sub(n00), n11.sub(n01), u.y).mul(du.x)
  const dy = nx1.sub(nx0).mul(du.y)

  return vec3(val, dx, dy)
})

/**
 * Per-pixel 256x256 bathymetry water mask with subtle Esri coastal refinement for harbors,
 * piers & bays plus the live tide bias. Shared by every water style so switching styles never
 * moves the coastline.
 */
export function oceanWaterMaskTSL({ satRgb, bathySample, tideMeters = float(0.0), waterVisible = float(1.0) }) {
  const rawSeaMask = bathySample.b
  const isCoastalBand = smoothstep(0.15, 0.85, rawSeaMask).mul(
    float(1.0).sub(smoothstep(0.84, 0.99, rawSeaMask)),
  )
  const blueOverRed = smoothstep(0.015, 0.06, satRgb.b.sub(satRgb.r))
  const greenOverRed = smoothstep(-0.025, 0.02, satRgb.g.sub(satRgb.r))
  const notBrightCloud = float(1.0).sub(smoothstep(0.55, 0.82, satRgb.r))
  const satWaterScore = blueOverRed.mul(greenOverRed).mul(notBrightCloud)

  const tideBias = clamp(tideMeters.mul(0.055), -0.10, 0.10).mul(isCoastalBand)
  const refinedSea = clamp(
    rawSeaMask.add(satWaterScore.sub(0.38).mul(isCoastalBand).mul(0.72)).add(tideBias),
    0.0,
    1.0,
  )
  return smoothstep(0.22, 0.72, refinedSea).mul(waterVisible)
}

/**
 * Evaluate Real WebGPU TSL Ocean Water VFX for Earth tiles in a single unified pass:
 *  - Per-pixel 256x256 bathymetry water mask + Esri coastal harbor/pier refinement
 *  - Beer-Lambert bathymetric coloring (turquoise reefs -> cerulean shelf -> unified sapphire abyss)
 *  - True spherical orthonormal tangent frame `(T, B, N)` from `nWorld` (global accuracy, zero `(0,1,0)` bug!)
 *  - 2-octave live-wind animated periodic waves with analytic gradients (fades cleanly with distance/altitude)
 *  - Animated breaking coastal surf foam + storm whitecaps (`windSpeed > 8.5 m/s`)
 *  - Physical Schlick Fresnel sky/sunset/night reflection + Cox-Munk solar sun-glitter
 *  - Animated wave-streaked night-city skyline reflections + subtle daytime urban shoreline occlusion
 *
 * Returns `{ waterMask, color, roughness, emissive }` TSL nodes.
 */
export function evaluateOceanWaterTSL({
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
  time,
  windVec,
  windSpeed,
  tideMeters = float(0.0),
  waterVisible = float(1.0),
  nightRgb = vec3(0.0, 0.0, 0.0),
  nightReflRgb = vec3(0.0, 0.0, 0.0),
  sampleNightRefl = null,
}) {
  // 1. Per-pixel 256x256 water mask with subtle Esri coastal refinement for harbors, piers & bays
  const surfZone01 = bathySample.a
  const waterMask = oceanWaterMaskTSL({ satRgb, bathySample, tideMeters, waterVisible })

  // 2. Beer-Lambert Bathymetric Ocean Coloring (eliminates mismatched Esri deep-ocean tile seams!)
  const depthShelf = bathySample.r.mul(400.0)
  const depthAbyss = bathySample.g.mul(5500.0)

  const tShoalToShelf = smoothstep(2.0, 22.0, depthShelf)
  const tShelfToAbyss = smoothstep(45.0, 380.0, depthShelf)
  const tDeepBasin = smoothstep(1200.0, 5200.0, depthAbyss)

  const shallowCol = vec3(0.055, 0.36, 0.44)
  const shelfCol = vec3(0.022, 0.145, 0.28)
  const abyssCol = vec3(0.007, 0.036, 0.11)
  const trenchCol = vec3(0.004, 0.022, 0.075)
  const bathyBase = mix(
    mix(shallowCol, shelfCol, tShoalToShelf),
    mix(abyssCol, trenchCol, tDeepBasin.mul(0.55)),
    tShelfToAbyss,
  )

  // Beer-Lambert optical attenuation lets coral reefs & shallow shoals shine through while
  // unifying harbor/bay/shelf water color (eliminates Esri pale-cyan ocean tile color seams!).
  const beerTrans = vec3(
    exp(depthShelf.mul(-0.26)),
    exp(depthShelf.mul(-0.095)),
    exp(depthShelf.mul(-0.05)),
  )
  const seabedTinted = satRgb.mul(mix(vec3(0.56, 0.86, 0.94), vec3(1.0, 1.0, 1.0), beerTrans))
  const deepOverride = mix(float(0.62), float(0.92), smoothstep(4.0, 140.0, depthShelf))
  const shallowBoost = exp(depthShelf.mul(-0.22)).mul(0.16)
  const satBlend = clamp(float(1.0).sub(deepOverride).add(shallowBoost), 0.08, 0.46)
  const oceanBaseCol = mix(bathyBase, seabedTinted, satBlend)

  // 3. True Spherical Orthonormal Tangent Basis `(T, B, N)` from `nWorld`
  const N = normalize(nWorld)
  const refAxis = select(abs(N.y).lessThan(0.92), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0))
  const T = normalize(cross(refAxis, N))
  const B = normalize(cross(N, T))

  // 4. Fast 2D Tangent-Plane Live-Wind Animated Waves (2 octaves, 8 hashes vs 24 -> 3x faster!)
  const windLen = max(float(0.001), length(windVec))
  const windDir2 = windVec.div(windLen)
  const crossWind2 = vec2(windDir2.y.negate(), windDir2.x)

  const ws = max(float(0.5), windSpeed)
  const beaufort = clamp(ws.div(15.0), 0.18, 1.35)
  const advectRate = clamp(ws.mul(0.14), 0.25, 2.4)

  const altFade = float(1.0).sub(smoothstep(18000.0, 35000.0, camAlt))
  const fadeSwell = float(1.0).sub(smoothstep(4500.0, 32000.0, camDist)).mul(altFade)
  const fadeChop = float(1.0).sub(smoothstep(900.0, 6500.0, camDist)).mul(altFade)

  // Project world-locked wPos onto local tangent plane (T, B)
  const uvOcean = vec2(dot(wPos, T), dot(wPos, B))
  const pSwell = uvOcean.mul(0.0625).sub(windDir2.mul(time.mul(advectRate.mul(0.55))))
  const pChop = uvOcean
    .mul(0.25)
    .sub(windDir2.mul(0.65).add(crossWind2.mul(0.76)).mul(time.mul(advectRate.mul(1.25))))

  const oct1 = valueNoise2PeriodicGrad(pSwell, float(16.0))
  const oct2 = valueNoise2PeriodicGrad(pChop, float(64.0))

  // Shape primary wind swell into rolling crests with analytic chain-rule derivative
  const swellPhase = oct1.x.sub(0.5).mul(4.2)
  const swellGrad2 = oct1.yz.mul(cos(swellPhase).mul(0.65))

  const shelterDamp = mix(float(0.55), float(1.0), smoothstep(0.0, 14.0, depthShelf))
  const grad2 = swellGrad2
    .mul(0.14)
    .mul(fadeSwell)
    .add(oct2.yz.mul(0.15).mul(fadeChop))
    .mul(beaufort)
    .mul(shelterDamp)

  const waveN = normalize(N.sub(T.mul(grad2.x)).sub(B.mul(grad2.y)))

  // 5. Animated Breaking Coastal Surf Foam & Storm Whitecaps
  const surfFade = float(1.0)
    .sub(smoothstep(5500.0, 18000.0, camAlt))
    .mul(float(1.0).sub(smoothstep(4500.0, 16000.0, camDist)))
  const surfZone = smoothstep(0.35, 0.92, surfZone01)
  const shoreKiss = smoothstep(0.76, 0.98, surfZone01)
  const waveNoise = oct1.x.mul(0.6).add(oct2.x.mul(0.4))
  const surfWave = sin(surfZone01.mul(14.0).add(time.mul(2.2)).add(waveNoise.mul(4.0)))
  const foamBreakup = smoothstep(0.28, 0.72, oct2.x)
  const coastalFoam = clamp(
    smoothstep(0.42, 0.88, surfWave)
      .mul(surfZone)
      .mul(mix(float(0.45), float(1.0), foamBreakup))
      .add(shoreKiss.mul(0.52)),
    0.0,
    1.0,
  ).mul(surfFade)

  const stormStrength = smoothstep(8.5, 17.5, ws)
  const crestHeight = oct1.x.mul(0.55).add(oct2.x.mul(0.45))
  const whitecaps = smoothstep(0.66, 0.86, crestHeight).mul(stormStrength).mul(fadeChop)

  const totalFoam = clamp(coastalFoam.mul(0.82).add(whitecaps.mul(0.72)), 0.0, 1.0)
  const foamCol = vec3(0.88, 0.93, 0.96)

  // 6. Physical Schlick Fresnel Sky/Sunset/Night Reflection + Cox-Munk Sun Glitter
  const ndl = dot(normalize(uDir), normalize(sunDirECEF))
  const dayLit = smoothstep(-0.14, 0.28, ndl)
  const sunsetBand = pow(clamp(float(1.0).sub(abs(ndl.sub(0.02)).div(0.22)), 0.0, 1.0), 1.8)

  const V = normalize(viewDir)
  const L = normalize(sunDirScene)
  const H = normalize(L.add(V))

  const NdotV = max(float(0.0), dot(waveN, V))
  const fresnel = float(0.02).add(float(0.98).mul(pow(clamp(float(1.0).sub(NdotV), 0.0, 1.0), 5.0)))

  const nightSkyCol = vec3(0.022, 0.042, 0.095)
  const daySkyCol = vec3(0.26, 0.54, 0.88)
  const sunsetSkyCol = vec3(0.95, 0.50, 0.22)
  const reflSkyCol = mix(mix(nightSkyCol, daySkyCol, dayLit), sunsetSkyCol, sunsetBand.mul(0.72))

  // Dual-lobe Cox-Munk sun glitter: crisp dancing sparkles close up, silky NASA-ISS glint from Orbit
  const windNorm = clamp(ws.div(18.0), 0.0, 1.0)
  const NdotH = max(float(0.0), dot(waveN, H))
  const NdotL = max(float(0.0), dot(waveN, L))
  const lowAltVis = float(1.0).sub(smoothstep(10000.0, 65000.0, camAlt))
  const orbitVis = smoothstep(8000.0, 85000.0, camAlt)

  const crispExp = mix(float(220.0), float(70.0), windNorm)
  const localSparkle = pow(NdotH, crispExp).mul(0.95).add(pow(NdotH, 28.0).mul(0.22))

  const NdotHOrb = max(float(0.0), dot(N, H))
  const NdotLOrb = max(float(0.0), dot(N, L))
  const orbGlint = pow(NdotHOrb, 22.0).mul(0.22).add(pow(NdotHOrb, 75.0).mul(0.18))

  const sunCol = mix(vec3(1.0, 0.95, 0.86), vec3(1.0, 0.62, 0.30), sunsetBand.mul(0.85))
  const foamDamp = float(1.0).sub(totalFoam.mul(0.8))
  const sunGlint = sunCol
    .mul(
      localSparkle
        .mul(lowAltVis)
        .mul(smoothstep(0.0, 0.14, NdotL))
        .add(orbGlint.mul(orbitVis).mul(smoothstep(0.0, 0.14, NdotLOrb))),
    )
    .mul(dayLit)
    .mul(foamDamp)

  // 7. Animated Night-City Shoreline Reflections + Subtle Daytime Urban Waterfront Occlusion
  // Reuses oct1/oct2/grad2 (ZERO extra noise octaves -> stays 60-120 FPS!)
  const viewTan = vec2(dot(V, T), dot(V, B))
  const reflUvOffset = clamp(
    grad2.mul(vec2(0.055, 0.095)).add(viewTan.mul(0.018)),
    vec2(-0.06, -0.06),
    vec2(0.06, 0.06),
  )
  const activeNightRefl = sampleNightRefl ? sampleNightRefl(reflUvOffset) : nightReflRgb

  const nightMask = smoothstep(0.10, -0.14, ndl)
  const baseNightLuma = dot(nightRgb, vec3(0.3, 0.59, 0.11))
  const reflNightLuma = dot(activeNightRefl, vec3(0.3, 0.59, 0.11))
  const cityLightSignal = max(reflNightLuma, baseNightLuma.mul(0.85))
  const cityLightBoost = pow(clamp(cityLightSignal, 0.0, 1.0), 0.72)

  // Active on nearshore bays, harbors, rivers & canals (surfZone01 > 0.05 or depthShelf < 55 m, below 35 km alt)
  const cityReflAltFade = float(1.0).sub(smoothstep(16000.0, 35000.0, camAlt))
  const nearshoreDepthMask = float(1.0).sub(smoothstep(18.0, 55.0, depthShelf))
  const nearshoreSurfMask = smoothstep(0.05, 0.28, surfZone01)
  const nearshoreMask = max(nearshoreDepthMask, nearshoreSurfMask)

  // Shimmering vertical/wave-streaked golden-amber & cool-white skyline reflections
  const viewTanLen = max(float(0.001), length(viewTan))
  const waveTilt = dot(grad2, viewTan.div(viewTanLen))
  const streakWave = sin(
    oct1.x.mul(10.0).add(oct2.x.mul(16.0)).sub(time.mul(2.8)),
  )
    .mul(0.5)
    .add(0.5)
  const waveSparkle = pow(
    clamp(
      oct2.x.mul(0.62).add(streakWave.mul(0.38)).add(abs(waveTilt).mul(1.85)),
      0.0,
      1.0,
    ),
    2.5,
  )
  const shimmerFactor = mix(float(0.36), float(1.70), waveSparkle)

  const warmAmberCol = vec3(1.0, 0.66, 0.24)
  const coolWhiteCol = vec3(0.84, 0.92, 1.0)
  const coolMix = clamp(
    smoothstep(0.48, 0.88, oct1.x.mul(0.55).add(waveSparkle.mul(0.45)))
      .mul(0.46)
      .add(smoothstep(0.55, 0.95, cityLightSignal).mul(0.24)),
    0.0,
    0.62,
  )
  const cityReflTint = mix(warmAmberCol, coolWhiteCol, coolMix)
  const fresnelCity = mix(float(0.32), float(1.0), clamp(fresnel.mul(1.85), 0.0, 1.0))

  const cityWaterRefl = cityReflTint
    .mul(cityLightBoost)
    .mul(shimmerFactor)
    .mul(fresnelCity)
    .mul(nearshoreMask)
    .mul(cityReflAltFade)
    .mul(nightMask)
    .mul(foamDamp)
    .mul(2.35)

  // Subtle dark-water night wave-crest sheen so offshore bays/oceans show live animated ripples at night
  const nightWaveSheen = vec3(0.06, 0.12, 0.22)
    .mul(pow(clamp(waveTilt.mul(2.4).add(0.42), 0.0, 1.0), 3.0))
    .mul(fadeSwell)
    .mul(nightMask)
    .mul(foamDamp)
    .mul(0.65)

  // Subtle daytime coastal water darkening/occlusion along busy urban shorelines (depthShelf < 8 m)
  const urbanShoreAltFade = float(1.0).sub(smoothstep(6000.0, 22000.0, camAlt))
  const shallowShoreMask = float(1.0).sub(smoothstep(1.5, 8.0, depthShelf))
  const urbanProxy = clamp(
    pow(clamp(baseNightLuma.add(reflNightLuma.mul(0.5)), 0.0, 1.0), 0.65).mul(1.35),
    0.0,
    1.0,
  )
  const urbanShoreAO = shallowShoreMask
    .mul(mix(float(0.06), float(0.28), urbanProxy))
    .mul(dayLit)
    .mul(urbanShoreAltFade)
    .mul(foamDamp)
  const shadedOceanBase = oceanBaseCol.mul(float(1.0).sub(urbanShoreAO))

  // Final blended ocean PBR albedo, roughness & emissive sky-fill/reflection/glitter
  const waterWithFoam = mix(shadedOceanBase, foamCol, totalFoam)
  const color = mix(waterWithFoam, reflSkyCol, fresnel.mul(0.28).mul(foamDamp))

  const windRough = mix(float(0.10), float(0.26), windNorm)
  const baseRough = mix(windRough, float(0.24), smoothstep(15000.0, 90000.0, camAlt))
  const urbanGlassFactor = shallowShoreMask.mul(urbanProxy).mul(urbanShoreAltFade).mul(foamDamp)
  const shelteredRough = mix(baseRough, baseRough.mul(0.76), urbanGlassFactor)
  const roughness = mix(shelteredRough, float(0.68), totalFoam)

  const oceanSkyFill = waterWithFoam.mul(dayLit.mul(0.32).add(0.02))
  const skyRefl = reflSkyCol
    .mul(fresnel)
    .mul(mix(float(0.16), float(0.64), dayLit))
    .mul(foamDamp)
  const emissive = oceanSkyFill.add(skyRefl).add(sunGlint).add(cityWaterRefl).add(nightWaveSheen)

  return { waterMask, color, roughness, emissive }
}
