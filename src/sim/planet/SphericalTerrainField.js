import { R_EARTH, clamp, lerp, smoothstep } from '../../core/constants.js'

/**
 * Fast deterministic 3D integer hash -> [0, 1) with zero trig aliasing.
 */
function hash3(ix, iy, iz, seed = 0) {
  let h =
    (Math.imul(ix | 0, 374761393) ^
      Math.imul(iy | 0, 668265263) ^
      Math.imul(iz | 0, 2147483647) ^
      Math.imul(seed | 0, 1274126177)) >>>
    0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * Smooth trilinear 3D value noise on continuous Float64 coordinates.
 */
export function valueNoise3D(x, y, z, seed = 1337) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = x - ix
  const fy = y - iy
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const uz = fz * fz * (3 - 2 * fz)

  const n000 = hash3(ix, iy, iz, seed)
  const n100 = hash3(ix + 1, iy, iz, seed)
  const n010 = hash3(ix, iy + 1, iz, seed)
  const n110 = hash3(ix + 1, iy + 1, iz, seed)
  const n001 = hash3(ix, iy, iz + 1, seed)
  const n101 = hash3(ix + 1, iy, iz + 1, seed)
  const n011 = hash3(ix, iy + 1, iz + 1, seed)
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed)

  const nx00 = n000 + (n100 - n000) * ux
  const nx10 = n010 + (n110 - n010) * ux
  const nx01 = n001 + (n101 - n001) * ux
  const nx11 = n011 + (n111 - n011) * ux

  const nxy0 = nx00 + (nx10 - nx00) * uy
  const nxy1 = nx01 + (nx11 - nx01) * uy
  return nxy0 + (nxy1 - nxy0) * uz
}

export function fbm3D(x, y, z, octaves = 4, seed = 1337) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise3D(x * freq, y * freq, z * freq, seed + i * 101)
    norm += amp
    amp *= 0.5
    freq *= 2.04
  }
  return sum / norm
}

export function ridged3D(x, y, z, octaves = 4, seed = 7331) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  let weight = 1
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise3D(x * freq, y * freq, z * freq, seed + i * 131) * 2 - 1)
    const sq = n * n * weight
    weight = clamp(sq * 1.8, 0.2, 1.0)
    sum += sq * amp
    norm += amp
    amp *= 0.5
    freq *= 2.07
  }
  return sum / norm
}

/**
 * Evaluate macro Real-Earth continent elevation factor in [-0.6, +0.9] on unit ECEF vector:
 *   +X = 0°E equator, +Y = North Pole, +Z = 90°W equator.
 */
function sampleRealEarthMacro(ux, uy, uz) {
  // Gaussian-like tectonic lobes roughly matching real Earth geography
  const lobe = (cx, cy, cz, rx, ry, rz, w) => {
    const dx = (ux - cx) / rx
    const dy = (uy - cy) / ry
    const dz = (uz - cz) / rz
    return w * Math.exp(-(dx * dx + dy * dy + dz * dz))
  }
  const nAmerica = lobe(-0.28, 0.68, 0.68, 0.36, 0.32, 0.38, 0.92)
  const sAmerica = lobe(0.32, -0.32, 0.88, 0.22, 0.42, 0.24, 0.88)
  const europe = lobe(0.62, 0.74, -0.26, 0.28, 0.22, 0.28, 0.78)
  const asia = lobe(-0.18, 0.64, -0.74, 0.54, 0.36, 0.48, 0.98)
  const africa = lobe(0.88, 0.08, -0.38, 0.30, 0.44, 0.30, 0.90)
  const australia = lobe(-0.62, -0.42, -0.66, 0.26, 0.20, 0.26, 0.78)
  const greenland = lobe(0.28, 0.94, 0.22, 0.16, 0.12, 0.16, 0.75)
  const antarctica = smoothstep(-0.76, -0.90, uy) * 0.82

  const macro = Math.max(
    nAmerica,
    sAmerica,
    europe,
    asia,
    africa,
    australia,
    greenland,
    antarctica,
  )
  const coastNoise = (fbm3D(ux * 3.8, uy * 3.8, uz * 3.8, 4, 411) - 0.5) * 0.44
  const mtnChain = ridged3D(ux * 6.5, uy * 6.5, uz * 6.5, 4, 821) * 0.46
  return macro + coastNoise - 0.36 + mtnChain * smoothstep(0.02, 0.42, macro + coastNoise - 0.36)
}

/**
 * ONE SINGLE UNIFIED 3D SPHERICAL PLANET ELEVATION FIELD (meters above mean sea level).
 *
 * Evaluated identically for:
 *  - All 6 Cubesphere Quadtree faces from 10,000 km Orbit tiles down to 6 m Street tiles
 *  - Trees (ProcForest), Grass (HorizonGrassSystem), Vineyards (WeedsHabitats)
 *  - Walkers/Wildlife (CrowdSim), Rovers (LiveTelemetrySim) & CameraRig ground clamping
 *
 * Zero flat-plane sticker! Every tree, rover, mountain, and ocean wave sits on the actual
 * 6,371 km sphere surface at EVERY latitude and longitude on Earth.
 */
export function createSphericalTerrainField(anchorFrame) {
  const aLen = Math.hypot(
    anchorFrame.anchorECEF.x,
    anchorFrame.anchorECEF.y,
    anchorFrame.anchorECEF.z,
  )
  const anchorU = {
    x: anchorFrame.anchorECEF.x / aLen,
    y: anchorFrame.anchorECEF.y / aLen,
    z: anchorFrame.anchorECEF.z / aLen,
  }
  const east = anchorFrame.basis.east
  const south = anchorFrame.south

  /**
   * Sample elevation in meters above mean sea level at unit-sphere direction (ux, uy, uz).
   * @param {number} ux
   * @param {number} uy
   * @param {number} uz
   * @param {object} [opts]
   * @param {'procedural'|'real-earth'} [opts.mode='procedural']
   * @param {number} [opts.eraMa=0]
   * @param {number} [opts.detailLevel=15] Higher level includes finer micro-terrain octaves
   */
  function sampleElevationMeters(ux, uy, uz, opts = {}) {
    const mode = opts.mode || 'procedural'
    const eraMa = opts.eraMa || 0
    const detailLevel = opts.detailLevel ?? 15

    // 1) Macro Plate-Tectonic Continents & Ocean Basins (scales: 10,000 km -> 300 km)
    let macro = 0
    if (mode === 'real-earth') {
      macro = sampleRealEarthMacro(ux, uy, uz)
    } else {
      const eraRad = eraMa * 0.011
      const c = Math.cos(eraRad)
      const s = Math.sin(eraRad)
      const rx = ux * c - uz * s
      const ry = uy
      const rz = ux * s + uz * c
      // Domain-warped tectonic plates
      const wX = (fbm3D(rx * 1.45 + 1.7, ry * 1.45, rz * 1.45 - 0.9, 3, 101) - 0.5) * (0.48 + eraMa * 0.0022)
      const wY = (fbm3D(rx * 1.45 - 2.3, ry * 1.45 + 1.1, rz * 1.45, 3, 211) - 0.5) * (0.48 + eraMa * 0.0022)
      const wZ = (fbm3D(rx * 1.45, ry * 1.45 - 1.9, rz * 1.45 + 2.4, 3, 307) - 0.5) * (0.48 + eraMa * 0.0022)
      const px = rx + wX
      const py = ry + wY
      const pz = rz + wZ

      const cont = (fbm3D(px * 1.85, py * 1.85, pz * 1.85, 5, 503) - 0.515) * 2.15
      const mtn = ridged3D(px * 4.8, py * 4.8, pz * 4.8, 4, 709) * 0.68
      const trench = Math.pow(
        1 - Math.abs(fbm3D(px * 2.7 + 4.1, py * 2.7 - 1.8, pz * 2.7 + 6.3, 3, 911) - 0.5) * 2,
        3.2,
      )
      macro = cont + mtn * smoothstep(-0.06, 0.34, cont) - trench * 0.34
    }

    // 2) Smoothly ensure our Pacific Highland Valley anchor sits on a scenic coastal continent
    //    (broad 160 km continental shelf transition — ZERO hard sticker or square edge!)
    const dotA = ux * anchorU.x + uy * anchorU.y + uz * anchorU.z
    // Angular distance from anchor in radians (0.025 rad ≈ 160 km, 0.004 rad ≈ 25 km)
    const angDist = Math.acos(clamp(dotA, -1, 1))
    const regionalBlend = 1 - smoothstep(0.0045, 0.028, angDist)

    // Convert macro [-0.65..+1.1] -> true Earth-scale meters [-4200 m .. +4600 m]
    let elevMeters = macro >= 0 ? Math.pow(macro, 1.18) * 4400 : macro * 5200

    // 3) Mid-Scale Mountain Ranges, Fjords & Coastal Foothills EVERYWHERE on the 6,371 km sphere!
    if (detailLevel >= 4) {
      const landMask = smoothstep(-280, 140, elevMeters)
      const midRidge = ridged3D(ux * 34, uy * 34, uz * 34, 3, 1201)
      const midFbm = fbm3D(ux * 88, uy * 88, uz * 88, 3, 1607) - 0.5
      elevMeters += (midRidge * 520 * smoothstep(20, 900, elevMeters) + midFbm * 240) * (0.25 + 0.75 * landMask)
    }

    // 4) Fine Local Hills, Ridges & Walkable Micro-Relief EVERYWHERE on the sphere (levels 9..16!)
    if (detailLevel >= 9) {
      const fineAmp = smoothstep(-120, 40, elevMeters)
      const hills = (fbm3D(ux * 420, uy * 420, uz * 420, 3, 2111) - 0.48) * 95
      const micro = detailLevel >= 12 ? (fbm3D(ux * 2400, uy * 2400, uz * 2400, 2, 3119) - 0.5) * 14 : 0
      elevMeters += (hills + micro) * (0.2 + 0.8 * fineAmp)
    }

    // 5) Seamless Anchor Valley Blending (only within ~25 km of DEFAULT_ANCHOR in Present 0 Ma!)
    //    Shapes our landing site into a lush walkable coastal valley opening to a Pacific bay SW (-x, +z)
    //    while smoothly merging into the surrounding 160 km spherical mountain continent!
    if (regionalBlend > 0.0001 && eraMa < 15) {
      const eraFade = 1 - smoothstep(0, 15, eraMa)
      const w = regionalBlend * eraFade
      // Local tangent meters relative to anchor
      const lx = (ux - anchorU.x) * R_EARTH * east.x + (uy - anchorU.y) * R_EARTH * east.y + (uz - anchorU.z) * R_EARTH * east.z
      const lz = (ux - anchorU.x) * R_EARTH * south.x + (uy - anchorU.y) * R_EARTH * south.y + (uz - anchorU.z) * R_EARTH * south.z
      const distM = Math.hypot(lx, lz)
      const coastSlope = lx * 0.042 - lz * 0.058 // rises NE into dramatic coastal alpine range, dips SW into deep Pacific bay
      const nVal = fbm3D(ux * 1450 + 3.1, uy * 1450 - 1.4, uz * 1450 + 2.2, 4, 4049)
      const nRdg = ridged3D(ux * 780 - 1.7, uy * 780 + 2.9, uz * 780 - 0.6, 4, 5051)
      const nMic = (fbm3D(ux * 9800, uy * 9800, uz * 9800, 2, 6067) - 0.5) * 6.5
      const basinMask = smoothstep(140, 1450, distM)
      const peakLift = smoothstep(450, 3200, lx - lz) * 340
      const anchorElev = 16 + coastSlope + (nVal - 0.45) * 190 + nRdg * (320 * basinMask + peakLift) + nMic
      // Tight blend near anchor (< 6 km = 100% anchor valley; 6..25 km = smooth transition to spherical continent)
      const innerW = (1 - smoothstep(4500, 22000, distM)) * eraFade
      // Also gently lift the 22..140 km surrounding coast so the bay opens to real ocean SW & mountains NE
      const coastBias = smoothstep(4500, 140000, distM) * (coastSlope > 0 ? 180 : -320) * w
      elevMeters = lerp(elevMeters + coastBias, anchorElev, innerW)
    }

    return elevMeters
  }

  /**
   * Compute rich physically-plausible surface biome RGB [0..1] for any spherical point.
   */
  function sampleSurfaceColor(ux, uy, uz, elevMeters, slope, waterVisible, outRGB) {
    const latAbs = Math.abs(uy)
    const micro = fbm3D(ux * 18, uy * 18, uz * 18, 3, 8191)
    const fine = fbm3D(ux * 180, uy * 180, uz * 180, 2, 9127)

    // 1) Bathymetry palette (vivid oceanic abyss, mid-ocean ridges & continental shelves!)
    if (elevMeters < -1.5) {
      const tAbyss = smoothstep(-3800, -1100, elevMeters)
      const tShelf = smoothstep(-450, -2, elevMeters)
      let r = lerp(lerp(0.05, 0.17, tAbyss), 0.34, tShelf)
      let g = lerp(lerp(0.08, 0.22, tAbyss), 0.38, tShelf)
      let b = lerp(lerp(0.14, 0.28, tAbyss), 0.34, tShelf)
      // Subtle geothermal glow in deepest oceanic trenches when Water is drained OFF!
      if (!waterVisible && elevMeters < -2600) {
        const gGlow = smoothstep(-2600, -4000, elevMeters) * 0.45
        r += 0.42 * gGlow
        g += 0.16 * gGlow
        b += 0.04 * gGlow
      }
      outRGB[0] = r
      outRGB[1] = g
      outRGB[2] = b
      return
    }

    // 2) Hadley-Cell Climate Belts + Elevation + Slope Biomes
    const desertBelt = smoothstep(0.13, 0.31, latAbs) * (1 - smoothstep(0.39, 0.56, latAbs)) * smoothstep(0.36, 0.68, micro)
    const polarIce = smoothstep(0.79, 0.90, latAbs + (micro - 0.5) * 0.1)

    // Coastal wet sand / shingle
    const beachW = 1 - smoothstep(1.2, 8.5, elevMeters)
    // Lush emerald boreal / temperate forest
    const forR = 0.09 + fine * 0.08 + micro * 0.05
    const forG = 0.22 + fine * 0.11 + micro * 0.06
    const forB = 0.08 + fine * 0.04
    // Warm ochre subtropical arid desert / savanna
    const aridR = 0.52 + fine * 0.12
    const aridG = 0.41 + fine * 0.09
    const aridB = 0.25 + fine * 0.06

    let r = lerp(forR, aridR, desertBelt * 0.85)
    let g = lerp(forG, aridG, desertBelt * 0.85)
    let b = lerp(forB, aridB, desertBelt * 0.85)

    // Shoreline sand transition
    r = lerp(r, 0.56 + fine * 0.08, beachW * 0.88)
    g = lerp(g, 0.50 + fine * 0.07, beachW * 0.88)
    b = lerp(b, 0.37 + fine * 0.05, beachW * 0.88)

    // Fractured alpine granite cliffs (steep slope OR high elevation above 950m)
    const rockW = clamp(smoothstep(750, 1750, elevMeters) + smoothstep(0.38, 0.68, slope) * 0.85, 0, 1)
    const rockShade = 0.28 + fine * 0.16 + micro * 0.08
    r = lerp(r, rockShade * 1.04, rockW)
    g = lerp(g, rockShade * 1.02, rockW)
    b = lerp(b, rockShade * 1.05, rockW)

    // Alpine snowpack (collects on high ridges/peaks & flat benches, blows off sheer vertical cliffs!)
    const snowElev = smoothstep(1650, 2650, elevMeters + (micro - 0.5) * 420)
    const snowSlope = 1 - smoothstep(0.52, 0.82, slope)
    const snowW = clamp(Math.max(snowElev * snowSlope, waterVisible ? polarIce : 0), 0, 1)
    r = lerp(r, 0.88 + fine * 0.08, snowW)
    g = lerp(g, 0.91 + fine * 0.07, snowW)
    b = lerp(b, 0.96 + fine * 0.04, snowW)

    outRGB[0] = r
    outRGB[1] = g
    outRGB[2] = b
  }

  /**
   * Local (x, z) meters height sampler relative to anchorFrame — evaluates the EXACT same
   * spherical terrain field so trees, grass, rovers, and cameras sit 100% flush on the sphere!
   */
  function sampleLocalHeight(x, z, opts = {}) {
    const ecef = anchorFrame.localMetersToECEF(x, 0, z)
    const r = Math.hypot(ecef.x, ecef.y, ecef.z) || R_EARTH
    const elev = sampleElevationMeters(ecef.x / r, ecef.y / r, ecef.z / r, opts)
    // Subtract Earth curvature drop relative to the flat tangent plane at anchor
    const earthDrop = -(x * x + z * z) / (2 * R_EARTH)
    return elev + earthDrop
  }

  return {
    sampleElevationMeters,
    sampleSurfaceColor,
    sampleLocalHeight,
  }
}
