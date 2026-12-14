import * as THREE from 'three/webgpu'
import {
  Fn,
  attribute,
  cameraPosition,
  cos,
  dot,
  float,
  mix,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  uniform,
  varying,
  vec3,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import {
  DEG2RAD,
  R_EARTH,
  TAU,
  clamp,
  computeENUBasis,
  fbm2D,
  latLonAltToECEF,
  pcgHash,
  smoothstep as smoothstepJS,
} from '../../core/constants.js'

const MAX_MERC_LAT = 85.05112878
const CITY_ZOOM = 14
const WILD_ZOOM = 13
const MAX_VISIBILITY_ALT_M = 28_000
const FADE_START_ALT_M = 23_500
const MAX_WILD_BUILDS_PER_FRAME = 2
const MAX_WILD_TILE_CACHE = 72
const REANCHOR_DIST_M = 2_400

// Species indices shared across RealCitySystem & RealForestSystem (exactly 3 InstancedMeshes!)
export const SPECIES_CONIFER = 0 // Alpine Conifer (Spruce / Pine)
export const SPECIES_BROADLEAF = 1 // Temperate Broadleaf (Oak / Maple)
export const SPECIES_BIRCH = 2 // Park & Riparian Birch / Poplar

const SPECIES_DEFS = [
  {
    id: 'conifer',
    name: 'Alpine Conifer',
    capacity: 3600,
    height: 16.5,
    swayAmp: 0.42,
    flutterAmp: 0.055,
    tintCool: [0.84, 0.96, 1.05],
    tintWarm: [1.08, 1.04, 0.86],
  },
  {
    id: 'broadleaf',
    name: 'Temperate Broadleaf',
    capacity: 3600,
    height: 14.2,
    swayAmp: 0.52,
    flutterAmp: 0.085,
    tintCool: [0.86, 1.03, 0.90],
    tintWarm: [1.16, 1.06, 0.80],
  },
  {
    id: 'birch',
    name: 'Park & Riparian Birch',
    capacity: 2400,
    height: 15.8,
    swayAmp: 0.68,
    flutterAmp: 0.105,
    tintCool: [0.92, 1.06, 0.90],
    tintWarm: [1.16, 1.05, 0.78],
  },
]

// ============================================================================
// 1. GEODETIC, CLIPPING & BIOME HELPERS
// ============================================================================

function latLonToTileXY(latDeg, lonDeg, z) {
  const n = 1 << z
  const lat = clamp(latDeg, -MAX_MERC_LAT, MAX_MERC_LAT) * DEG2RAD
  const fx = ((lonDeg + 180) / 360) * n
  const fy = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) * 0.5) * n
  return {
    tx: ((Math.floor(fx) % n) + n) % n,
    ty: clamp(Math.floor(fy), 0, n - 1),
    u: fx - Math.floor(fx),
    v: fy - Math.floor(fy),
  }
}

function tileUVToLatLon(z, tx, ty, u, v) {
  const n = 1 << z
  const lonDeg = ((tx + u) / n) * 360 - 180
  const mercY = Math.PI * (1 - (2 * (ty + v)) / n)
  const latDeg = (Math.atan(Math.sinh(mercY)) * 180) / Math.PI
  return { latDeg, lonDeg }
}

/** Ray-casting point-in-ring test in normalized tile UV space. */
export function pointInRingUV(u, v, ring, invExtent) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x * invExtent
    const yi = ring[i].y * invExtent
    const xj = ring[j].x * invExtent
    const yj = ring[j].y * invExtent
    if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** Test if point (u, v) lies inside any polygon (respecting island/hole rings). */
export function pointInAnyPolyUV(u, v, polys, margin = 0) {
  if (!polys || polys.length === 0) return false
  for (let i = 0; i < polys.length; i++) {
    const p = polys[i]
    if (u < p.minU - margin || u > p.maxU + margin || v < p.minV - margin || v > p.maxV + margin) {
      continue
    }
    if (p.aabbOnly) return true
    if (pointInRingUV(u, v, p.rings[0], p.invExt)) {
      let inHole = false
      for (let ri = 1; ri < p.rings.length; ri++) {
        if (pointInRingUV(u, v, p.rings[ri], p.invExt)) {
          inHole = true
          break
        }
      }
      if (!inHole) return true
    }
  }
  return false
}

/** Test if point (u, v) lies within any road segment capsule [u0, v0, u1, v1, halfWUV]. */
export function pointNearAnyRoadUV(u, v, roadSegs) {
  if (!roadSegs || roadSegs.length === 0) return false
  for (let i = 0; i < roadSegs.length; i += 5) {
    const u0 = roadSegs[i]
    const v0 = roadSegs[i + 1]
    const u1 = roadSegs[i + 2]
    const v1 = roadSegs[i + 3]
    const hw = roadSegs[i + 4]
    const minU = u0 < u1 ? u0 : u1
    const maxU = u0 > u1 ? u0 : u1
    if (u < minU - hw || u > maxU + hw) continue
    const minV = v0 < v1 ? v0 : v1
    const maxV = v0 > v1 ? v0 : v1
    if (v < minV - hw || v > maxV + hw) continue

    const dx = u1 - u0
    const dy = v1 - v0
    const len2 = dx * dx + dy * dy
    const t = len2 > 1e-12 ? clamp(((u - u0) * dx + (v - v0) * dy) / len2, 0, 1) : 0
    const px = u0 + dx * t
    const py = v0 + dy * t
    const du = u - px
    const dv = v - py
    if (du * du + dv * dv <= hw * hw) return true
  }
  return false
}

/**
 * Local latitude-aware alpine treeline in meters.
 *  - Subtropical / Yosemite (37.8°N): ~2680 m
 *  - European Alps / Pacific Northwest (46°N): ~2450 m
 *  - Scottish Highlands (57°N): ~1420 m
 *  - Sub-Arctic (66°N): ~520 m
 *  - High Arctic / Antarctica (>= 71°): 0 m
 */
export function computeLocalTreelineMeters(latDeg) {
  const absLat = Math.abs(latDeg)
  if (absLat >= 71.0) return 0
  if (absLat <= 34.0) {
    return 2750 - absLat * 2.5
  }
  // Smooth drop from ~2665 m at 34° -> 0 m at 71°
  const t = (absLat - 34.0) / 37.0
  const curve = 1.0 - t * t * (1.35 - 0.35 * t)
  return clamp(2665 * curve, 0, 2750)
}

/** Smooth 2D geographic box helper returning [0..1] interior weight with feathered border. */
function geoBoxWeight(lat, lon, latMin, latMax, lonMin, lonMax, feather = 4.0) {
  const wLat = smoothstepJS(latMin - feather, latMin + feather, lat) *
    (1 - smoothstepJS(latMax - feather, latMax + feather, lat))
  const wLon = smoothstepJS(lonMin - feather, lonMin + feather, lon) *
    (1 - smoothstepJS(lonMax - feather, lonMax + feather, lon))
  return wLat * wLon
}

/**
 * Evaluate Real-Earth biome suitability and species weights for wilderness forests at
 * `(latDeg, lonDeg, elevM, slope)`.
 *
 * Returns `{ treelineM, aridity, density, speciesWeights: [conifer, broadleaf, birch] }`.
 */
export function evaluateForestBiome(latDeg, lonDeg, elevM, slope = 0) {
  const absLat = Math.abs(latDeg)
  const treelineM = computeLocalTreelineMeters(latDeg)

  if (elevM < 3.0 || treelineM <= 30 || elevM > treelineM || slope > 0.86) {
    return {
      treelineM,
      aridity: 0,
      density: 0,
      speciesWeights: [0.34, 0.33, 0.33],
    }
  }

  // Major real-world arid / desert regions (Sahara, Arabia, Central Asia/Gobi, Outback, Atacama, Namib, US SW)
  let aridity = 0
  aridity = Math.max(aridity, geoBoxWeight(latDeg, lonDeg, 13, 33, -17, 36, 4.0)) // Sahara
  aridity = Math.max(aridity, geoBoxWeight(latDeg, lonDeg, 13, 36, 35, 65, 4.0)) // Arabian / Iranian / Thar
  aridity = Math.max(aridity, geoBoxWeight(latDeg, lonDeg, 36, 47, 54, 108, 4.5) * 0.92) // Kara-Kum / Taklamakan / Gobi
  aridity = Math.max(aridity, geoBoxWeight(latDeg, lonDeg, -32, -18, 114, 142, 4.0)) // Australian Outback
  aridity = Math.max(aridity, geoBoxWeight(latDeg, lonDeg, -29, -15, -74, -67, 2.5)) // Atacama
  aridity = Math.max(aridity, geoBoxWeight(latDeg, lonDeg, -29, -17, 12, 25, 3.5)) // Namib / Kalahari
  aridity = Math.max(aridity, geoBoxWeight(latDeg, lonDeg, 24, 37, -118, -102, 3.0) * 0.85) // Mojave / Sonoran / Chihuahuan
  // High-elevation mountains inside semi-arid belts (e.g., Sierra Nevada, Atlas, Rockies) catch orographic rain!
  if (elevM > 900 && aridity > 0.1) {
    const orographicRelief = smoothstepJS(900, 1900, elevM) * 0.45
    aridity = clamp(aridity - orographicRelief, 0, 1)
  }

  // Elevation tapering: shoreline buffer (3..12 m) and timberline thinning (last 22% before treeline)
  const lowTaper = smoothstepJS(3.0, 14.0, elevM)
  const elevRatio = elevM / Math.max(100, treelineM)
  const alpineTaper = 1.0 - smoothstepJS(0.76, 1.0, elevRatio)
  const slopeTaper = 1.0 - smoothstepJS(0.54, 0.86, slope)

  // Latitudinal base lushness (temperate/boreal/tropical bands strong; dry subtropical belt moderated)
  const moisture = 1.0 - aridity * 0.94
  const polarTaper = 1.0 - smoothstepJS(63.0, 70.5, absLat)

  // Coherent multi-scale wilderness meadow/forest clumping so valleys & hillsides have natural glades
  const groveNoise = fbm2D(latDeg * 36.0 + 17.3, lonDeg * 36.0 - 9.7, 3, 4127)
  const gladeMask = smoothstepJS(0.32, 0.72, groveNoise)

  const density = clamp(
    0.88 * lowTaper * alpineTaper * slopeTaper * moisture * polarTaper * (0.28 + 0.72 * gladeMask),
    0,
    1,
  )

  // Species mix: Alpine Conifer [0], Temperate Broadleaf [1], Park & Riparian Birch [2]
  const alpineFactor = clamp(smoothstepJS(0.28, 0.72, elevRatio) + smoothstepJS(49, 60, absLat) * 0.65, 0, 1)
  // Pacific Northwest / Alpine belt gets extra conifer prominence
  const pnwBoost = geoBoxWeight(latDeg, lonDeg, 41, 56, -126, -114, 3.5) * 0.35
  const coniferBias = clamp(0.16 + alpineFactor * 0.68 + pnwBoost, 0.1, 0.88)

  const lowlandCool = smoothstepJS(42, 60, absLat) * (1 - alpineFactor * 0.5)
  const riparianBoost = (1 - smoothstepJS(40, 380, elevM)) * 0.14
  const birchBias = clamp(0.14 + lowlandCool * 0.22 + riparianBoost - alpineFactor * 0.08, 0.08, 0.38)
  const broadleafBias = Math.max(0.06, 1.0 - coniferBias - birchBias)
  const sum = coniferBias + broadleafBias + birchBias

  return {
    treelineM,
    aridity,
    density,
    speciesWeights: [coniferBias / sum, broadleafBias / sum, birchBias / sum],
  }
}

// ============================================================================
// 2. PROCEDURAL MULTI-PART 3D TREE ARCHETYPE BUILDERS (ZERO SINGLE-CONE BLOBS!)
// ============================================================================

function createMeshCollector() {
  return {
    pos: [],
    nrm: [],
    col: [],
    meta: [], // [isFoliage, height01, radial01]
    idx: [],
    vertCount: 0,
    push(x, y, z, nx, ny, nz, r, g, b, isFoliage, h01, rad01) {
      const id = this.vertCount++
      const nLen = Math.hypot(nx, ny, nz) || 1
      this.pos.push(x, y, z)
      this.nrm.push(nx / nLen, ny / nLen, nz / nLen)
      this.col.push(r, g, b)
      this.meta.push(isFoliage, clamp(h01, 0, 1), clamp(rad01, 0, 1))
      return id
    },
    tri(a, b, c) {
      this.idx.push(a, b, c)
    },
    toGeometry() {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3))
      geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
      geo.setAttribute('aTreeMeta', new THREE.Float32BufferAttribute(this.meta, 3))
      geo.setIndex(
        this.vertCount > 65535
          ? new THREE.Uint32BufferAttribute(this.idx, 1)
          : new THREE.Uint16BufferAttribute(this.idx, 1),
      )
      geo.computeBoundingSphere()
      geo.computeBoundingBox()
      return geo
    },
  }
}

/**
 * Append a smooth curved tapered bark tube (trunk or limb) with parallel-transport frames
 * and CCW outward winding.
 */
function appendBarkTube(mc, points, radii, radialSegs, treeH, colorFn) {
  const rings = []
  let prevN = [1, 0, 0]

  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const pPrev = points[Math.max(0, i - 1)]
    const pNext = points[Math.min(points.length - 1, i + 1)]
    let tx = pNext[0] - pPrev[0]
    let ty = pNext[1] - pPrev[1]
    let tz = pNext[2] - pPrev[2]
    const tLen = Math.hypot(tx, ty, tz) || 1
    tx /= tLen
    ty /= tLen
    tz /= tLen

    // Orthogonalize reference normal against tangent
    let dotNT = prevN[0] * tx + prevN[1] * ty + prevN[2] * tz
    let nx = prevN[0] - tx * dotNT
    let ny = prevN[1] - ty * dotNT
    let nz = prevN[2] - tz * dotNT
    let nLen = Math.hypot(nx, ny, nz)
    if (nLen < 1e-4) {
      const ref = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0]
      dotNT = ref[0] * tx + ref[1] * ty + ref[2] * tz
      nx = ref[0] - tx * dotNT
      ny = ref[1] - ty * dotNT
      nz = ref[2] - tz * dotNT
      nLen = Math.hypot(nx, ny, nz) || 1
    }
    nx /= nLen
    ny /= nLen
    nz /= nLen
    prevN = [nx, ny, nz]

    // Binormal B = T x N (right-handed: N x B = T)
    const bx = ty * nz - tz * ny
    const by = tz * nx - tx * nz
    const bz = tx * ny - ty * nx

    const r = radii[i]
    const tFrac = i / Math.max(1, points.length - 1)
    const ring = []
    for (let s = 0; s < radialSegs; s++) {
      const ang = (s / radialSegs) * TAU
      const ca = Math.cos(ang)
      const sa = Math.sin(ang)
      const ox = nx * ca + bx * sa
      const oy = ny * ca + by * sa
      const oz = nz * ca + bz * sa

      const vx = p[0] + ox * r
      const vy = p[1] + oy * r
      const vz = p[2] + oz * r
      const h01 = clamp(vy / treeH, 0, 1)
      const rad01 = clamp(Math.hypot(vx, vz) / 4.2, 0, 1)
      const [cr, cg, cb] = colorFn(tFrac, ang, vy)
      ring.push(mc.push(vx, vy, vz, ox, oy, oz, cr, cg, cb, 0.0, h01, rad01))
    }
    rings.push(ring)
  }

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i]
    const r1 = rings[i + 1]
    for (let s = 0; s < radialSegs; s++) {
      const sn = (s + 1) % radialSegs
      // Since N x B = T (upward), increasing angle from N -> B moves CCW around -T,
      // so (r0[s], r0[sn], r1[s]) gives (e_ang x e_up) = outward!
      mc.tri(r0[s], r0[sn], r1[s])
      mc.tri(r0[sn], r1[sn], r1[s])
    }
  }
}

/** Build a subdivided detail-1 unit icosahedron (42 vertices, 80 outward CCW triangles). */
const UNIT_ICO_CACHE = (() => {
  const t = (1 + Math.sqrt(5)) * 0.5
  const rawVerts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z)
    return [x / l, y / l, z / l]
  })

  const rawFaces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ]

  const verts = rawVerts.slice()
  const midMap = new Map()
  const getMid = (a, b) => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`
    const cached = midMap.get(key)
    if (cached !== undefined) return cached
    const va = verts[a]
    const vb = verts[b]
    const mx = va[0] + vb[0]
    const my = va[1] + vb[1]
    const mz = va[2] + vb[2]
    const len = Math.hypot(mx, my, mz) || 1
    const id = verts.length
    verts.push([mx / len, my / len, mz / len])
    midMap.set(key, id)
    return id
  }

  const faces = []
  for (let i = 0; i < rawFaces.length; i++) {
    const [a, b, c] = rawFaces[i]
    const ab = getMid(a, b)
    const bc = getMid(b, c)
    const ca = getMid(c, a)
    const quads = [
      [a, ab, ca],
      [b, bc, ab],
      [c, ca, bc],
      [ab, bc, ca],
    ]
    for (const f of quads) {
      const v0 = verts[f[0]]
      const v1 = verts[f[1]]
      const v2 = verts[f[2]]
      const e1x = v1[0] - v0[0], e1y = v1[1] - v0[1], e1z = v1[2] - v0[2]
      const e2x = v2[0] - v0[0], e2y = v2[1] - v0[1], e2z = v2[2] - v0[2]
      const cx = e1y * e2z - e1z * e2y
      const cy = e1z * e2x - e1x * e2z
      const cz = e1x * e2y - e1y * e2x
      const mx = v0[0] + v1[0] + v2[0]
      const my = v0[1] + v1[1] + v2[1]
      const mz = v0[2] + v1[2] + v2[2]
      if (cx * mx + cy * my + cz * mz >= 0) {
        faces.push([f[0], f[1], f[2]])
      } else {
        faces.push([f[0], f[2], f[1]])
      }
    }
  }
  return { verts, faces }
})()

/**
 * Append an organically sculpted icosahedral foliage cluster with baked crown AO,
 * sunlit crown tips, shaded underside bounce, and smooth blended canopy normals.
 */
function appendFoliageCluster(mc, opts) {
  const {
    cx,
    cy,
    cz,
    rx,
    ry,
    rz,
    seed,
    crownCenter,
    crownRadius,
    treeH,
    colorDeep,
    colorMid,
    colorSunTip,
    colorUnderBounce,
    flatBottom = 0.78,
  } = opts

  const { verts, faces } = UNIT_ICO_CACHE
  const idMap = new Array(verts.length)

  for (let i = 0; i < verts.length; i++) {
    const [dx, dy, dz] = verts[i]
    // Multi-frequency organic foliage lobing so clusters look leafy, not spherical!
    const w1 = Math.sin(dx * 4.3 + dy * 3.1 + seed * 11.7) * Math.cos(dz * 4.7 - seed * 7.3)
    const w2 = Math.sin((dx - dz) * 6.1 + dy * 5.2 + seed * 19.1)
    const ruff = 1.0 + w1 * 0.14 + w2 * 0.075
    const yShape = dy < 0 ? dy * flatBottom : dy * 1.04

    const vx = cx + dx * rx * ruff
    const vy = cy + yShape * ry * ruff
    const vz = cz + dz * rz * ruff

    // Smooth blended canopy normal (cluster outward + overall crown dome normal)
    const gx = vx - crownCenter[0]
    const gy = vy - crownCenter[1]
    const gz = vz - crownCenter[2]
    const gLen = Math.hypot(gx, gy, gz) || 1
    let nx = dx * 0.58 + (gx / gLen) * 0.42
    let ny = dy * 0.55 + (gy / gLen) * 0.45 + 0.12
    let nz = dz * 0.58 + (gz / gLen) * 0.42
    const nLen = Math.hypot(nx, ny, nz) || 1
    nx /= nLen
    ny /= nLen
    nz /= nLen

    // Baked soft crown AO + sunlit tips + shaded underside ground bounce
    const outer01 = clamp(gLen / crownRadius, 0, 1)
    const up01 = clamp(ny * 0.5 + 0.5, 0, 1)
    const crownY01 = clamp((vy - (crownCenter[1] - crownRadius * 0.7)) / (crownRadius * 1.55), 0, 1)
    const sunTip = clamp(up01 * 0.55 + outer01 * 0.35 + crownY01 * 0.30 - 0.25, 0, 1)
    const underBounce = clamp((-dy - 0.18) * 1.1, 0, 1) * (1 - crownY01 * 0.65)
    const ao = clamp(0.40 + outer01 * 0.34 + up01 * 0.26 + crownY01 * 0.14, 0.36, 1.15)

    // Mix deep interior -> mid foliage -> sunlit tip, plus subtle underside bounce tint
    let r = colorDeep[0] + (colorMid[0] - colorDeep[0]) * outer01
    let g = colorDeep[1] + (colorMid[1] - colorDeep[1]) * outer01
    let b = colorDeep[2] + (colorMid[2] - colorDeep[2]) * outer01

    r += (colorSunTip[0] - r) * sunTip * 0.72
    g += (colorSunTip[1] - g) * sunTip * 0.72
    b += (colorSunTip[2] - b) * sunTip * 0.72

    if (colorUnderBounce && underBounce > 0.01) {
      r += (colorUnderBounce[0] - r) * underBounce * 0.38
      g += (colorUnderBounce[1] - g) * underBounce * 0.38
      b += (colorUnderBounce[2] - b) * underBounce * 0.38
    }

    r *= ao
    g *= ao
    b *= ao

    const h01 = clamp(vy / treeH, 0, 1)
    const rad01 = clamp(Math.hypot(vx, vz) / (crownRadius * 1.05), 0, 1)
    idMap[i] = mc.push(vx, vy, vz, nx, ny, nz, r, g, b, 1.0, h01, rad01)
  }

  for (let i = 0; i < faces.length; i++) {
    const [a, b, c] = faces[i]
    mc.tri(idMap[a], idMap[b], idMap[c])
  }
}

/**
 * Archetype 0 — Alpine Conifer (Spruce / Pine, 16.5 m tall):
 *  - Tapered dark-bark trunk with subtle root flare
 *  - 4 tiered irregular drooping bough whorls (with jagged alternating bough tips & notches,
 *    drooping undersides, dark interior AO, and sunlit needle-tip color variation) + apical leader spire.
 */
export function buildAlpineConiferGeometry() {
  const mc = createMeshCollector()
  const H = SPECIES_DEFS[SPECIES_CONIFER].height

  // 1) Tapered dark cedar-spruce trunk (sunk -0.75 m so sloped Alpine hillsides never gap)
  appendBarkTube(
    mc,
    [
      [0, -0.75, 0],
      [0, 0.0, 0],
      [0.04, 3.2, -0.02],
      [-0.03, 7.6, 0.03],
      [0.02, 11.8, -0.02],
      [0, 14.8, 0],
    ],
    [0.54, 0.44, 0.32, 0.22, 0.13, 0.05],
    7,
    H,
    (tFrac, ang) => {
      const groove = 0.88 + 0.16 * Math.sin(ang * 5.0 + tFrac * 9.0)
      const shadow = 1.0 - tFrac * 0.35
      return [0.135 * groove * shadow, 0.088 * groove * shadow, 0.058 * groove * shadow]
    },
  )

  // 2) 4 tiered irregular drooping bough whorls + crowning spire
  const whorls = [
    { yBase: 2.75, tierH: 3.95, radius: 3.85, lobes: 7, rot: 0.15, seed: 11.3, droop: 0.72 },
    { yBase: 5.75, tierH: 3.65, radius: 3.20, lobes: 7, rot: 0.62, seed: 23.7, droop: 0.60 },
    { yBase: 8.60, tierH: 3.35, radius: 2.48, lobes: 6, rot: 0.28, seed: 37.1, droop: 0.46 },
    { yBase: 11.25, tierH: 2.95, radius: 1.72, lobes: 6, rot: 0.84, seed: 51.9, droop: 0.32 },
  ]

  const colorCore = [0.026, 0.082, 0.036] // Dark shaded interior pine
  const colorMid = [0.052, 0.165, 0.068] // Rich spruce mid-bough
  const colorTip = [0.098, 0.245, 0.096] // Sunlit fresh conifer bough tips

  const maxR = 4.0

  for (let wi = 0; wi < whorls.length; wi++) {
    const w = whorls[wi]
    const nSegs = w.lobes * 2 // Alternating protruding bough tips (even) and recessed notches (odd)
    const innerRing = []
    const tipRing = []
    const shoulderRing = []
    const neckRing = []
    const tierSun = 0.84 + (wi / (whorls.length - 1)) * 0.28

    for (let s = 0; s < nSegs; s++) {
      const isTip = (s & 1) === 0
      const jitterAng = (pcgHash(s, wi, 913) - 0.5) * (TAU / nSegs) * 0.28
      const ang = w.rot + (s / nSegs) * TAU + jitterAng
      const ca = Math.cos(ang)
      const sa = Math.sin(ang)

      const randA = pcgHash(s * 3 + 1, wi, 401)
      const randB = pcgHash(s * 3 + 2, wi, 409)

      const tipScale = isTip ? 0.94 + randA * 0.22 : 0.56 + randA * 0.14
      const rInner = w.radius * 0.22
      const rTip = w.radius * tipScale
      const rShoulder = w.radius * (isTip ? 0.64 + randB * 0.12 : 0.42 + randB * 0.08)
      const rNeck = w.radius * 0.20

      const yInner = w.yBase + w.tierH * 0.14
      const yTip = isTip
        ? w.yBase - w.droop * (0.78 + randB * 0.42)
        : w.yBase + w.tierH * 0.18 + randB * 0.18
      const yShoulder = w.yBase + w.tierH * (isTip ? 0.45 : 0.50)
      const yNeck = w.yBase + w.tierH * 0.96

      // Downward-darkened interior underside collar
      const aoIn = 0.36
      innerRing.push(
        mc.push(
          ca * rInner,
          yInner,
          sa * rInner,
          ca * 0.35,
          -0.92,
          sa * 0.35,
          colorCore[0] * aoIn,
          colorCore[1] * aoIn,
          colorCore[2] * aoIn,
          1.0,
          yInner / H,
          rInner / maxR,
        ),
      )

      // Drooping bough tip / notch edge
      const tipMix = isTip ? 0.85 : 0.32
      const tipShade = (isTip ? 0.92 + randA * 0.22 : 0.54) * tierSun
      const nTipY = isTip ? -0.18 : -0.32
      const nTipL = Math.hypot(ca, nTipY, sa) || 1
      tipRing.push(
        mc.push(
          ca * rTip,
          yTip,
          sa * rTip,
          ca / nTipL,
          nTipY / nTipL,
          sa / nTipL,
          (colorMid[0] + (colorTip[0] - colorMid[0]) * tipMix) * tipShade,
          (colorMid[1] + (colorTip[1] - colorMid[1]) * tipMix) * tipShade,
          (colorMid[2] + (colorTip[2] - colorMid[2]) * tipMix) * tipShade,
          1.0,
          yTip / H,
          rTip / maxR,
        ),
      )

      // Sunlit upper bough shoulder ridge
      const shShade = (isTip ? 1.06 : 0.74) * tierSun
      const nShY = 0.58
      const nShL = Math.hypot(ca * 0.82, nShY, sa * 0.82) || 1
      shoulderRing.push(
        mc.push(
          ca * rShoulder,
          yShoulder,
          sa * rShoulder,
          (ca * 0.82) / nShL,
          nShY / nShL,
          (sa * 0.82) / nShL,
          (colorMid[0] + (colorTip[0] - colorMid[0]) * (isTip ? 0.52 : 0.15)) * shShade,
          (colorMid[1] + (colorTip[1] - colorMid[1]) * (isTip ? 0.52 : 0.15)) * shShade,
          (colorMid[2] + (colorTip[2] - colorMid[2]) * (isTip ? 0.52 : 0.15)) * shShade,
          1.0,
          yShoulder / H,
          rShoulder / maxR,
        ),
      )

      // Upper tucked neck (darkened AO beneath next whorl overhang)
      const aoNeck = 0.48 * tierSun
      const nNeckL = Math.hypot(ca * 0.7, 0.72, sa * 0.7) || 1
      neckRing.push(
        mc.push(
          ca * rNeck,
          yNeck,
          sa * rNeck,
          (ca * 0.7) / nNeckL,
          0.72 / nNeckL,
          (sa * 0.7) / nNeckL,
          colorCore[0] * aoNeck * 1.4,
          colorCore[1] * aoNeck * 1.4,
          colorCore[2] * aoNeck * 1.4,
          1.0,
          yNeck / H,
          rNeck / maxR,
        ),
      )
    }

    // Connect rings with verified outward CCW winding:
    // As s increases from 0 -> 2π around +Y (x=cos, z=sin), e_ang points clockwise from above,
    // so for outward normals: (lower[s], upper[s], lower[sn]) & (lower[sn], upper[s], upper[sn])!
    for (let s = 0; s < nSegs; s++) {
      const sn = (s + 1) % nSegs
      // Underside skirt (faces down/outward: innerRing -> tipRing)
      mc.tri(innerRing[s], tipRing[s], innerRing[sn])
      mc.tri(innerRing[sn], tipRing[s], tipRing[sn])
      // Outer bough slope (tipRing -> shoulderRing)
      mc.tri(tipRing[s], shoulderRing[s], tipRing[sn])
      mc.tri(tipRing[sn], shoulderRing[s], shoulderRing[sn])
      // Upper crown shoulder -> neck (shoulderRing -> neckRing)
      mc.tri(shoulderRing[s], neckRing[s], shoulderRing[sn])
      mc.tri(shoulderRing[sn], neckRing[s], neckRing[sn])
    }
  }

  // 3) Crisp apical leader spire (y = 13.5 .. 16.5 m)
  const spireSegs = 8
  const spBase = []
  const spMid = []
  for (let s = 0; s < spireSegs; s++) {
    const ang = (s / spireSegs) * TAU + 0.3
    const ca = Math.cos(ang)
    const sa = Math.sin(ang)
    const wob = 0.85 + pcgHash(s, 99, 773) * 0.28
    const rB = 1.05 * wob
    const rM = 0.56 * wob
    const nL = Math.hypot(ca, 0.55, sa) || 1
    spBase.push(
      mc.push(
        ca * rB,
        13.55,
        sa * rB,
        ca / nL,
        0.35 / nL,
        sa / nL,
        colorMid[0] * 0.92,
        colorMid[1] * 0.92,
        colorMid[2] * 0.92,
        1.0,
        13.55 / H,
        rB / maxR,
      ),
    )
    spMid.push(
      mc.push(
        ca * rM,
        14.95,
        sa * rM,
        ca / nL,
        0.58 / nL,
        sa / nL,
        colorTip[0] * 1.04,
        colorTip[1] * 1.04,
        colorTip[2] * 1.04,
        1.0,
        14.95 / H,
        rM / maxR,
      ),
    )
  }
  const spApex = mc.push(
    0,
    H,
    0,
    0,
    1,
    0,
    colorTip[0] * 1.18,
    colorTip[1] * 1.18,
    colorTip[2] * 1.12,
    1.0,
    1.0,
    0.04,
  )
  const spUnder = mc.push(
    0,
    13.65,
    0,
    0,
    -1,
    0,
    colorCore[0] * 0.45,
    colorCore[1] * 0.45,
    colorCore[2] * 0.45,
    1.0,
    13.65 / H,
    0.05,
  )
  for (let s = 0; s < spireSegs; s++) {
    const sn = (s + 1) % spireSegs
    mc.tri(spUnder, spBase[s], spBase[sn])
    mc.tri(spBase[s], spMid[s], spBase[sn])
    mc.tri(spBase[sn], spMid[s], spMid[sn])
    mc.tri(spMid[s], spApex, spMid[sn])
  }

  return mc.toGeometry()
}

/**
 * Archetype 1 — Temperate Broadleaf (Oak / Maple, 14.2 m tall):
 *  - Branching furrowed dark-oak trunk splitting into 4 structural limbs
 *  - 5 overlapping organically sculpted icosahedral foliage clusters with sunlit crown tips,
 *    soft baked interior AO, and warm shaded underside bounce.
 */
export function buildTemperateBroadleafGeometry() {
  const mc = createMeshCollector()
  const H = SPECIES_DEFS[SPECIES_BROADLEAF].height

  const oakBark = (tFrac, ang) => {
    const furrow = 0.86 + 0.2 * Math.sin(ang * 6.0 + tFrac * 5.0)
    const ao = 0.92 - tFrac * 0.22
    return [0.155 * furrow * ao, 0.105 * furrow * ao, 0.068 * furrow * ao]
  }

  // 1) Sturdy curved main bole with flared root buttress
  appendBarkTube(
    mc,
    [
      [0, -0.65, 0],
      [0, 0.0, 0],
      [0.10, 1.8, 0.05],
      [0.16, 3.6, 0.08],
      [0.06, 5.2, -0.04],
    ],
    [0.68, 0.52, 0.42, 0.36, 0.28],
    7,
    H,
    oakBark,
  )

  // 2) 4 sturdy branching primary limbs reaching into the crown clusters
  const limbs = [
    [[0.12, 3.8, 0.06], [1.25, 5.6, 0.72], [2.35, 7.4, 1.25]],
    [[0.12, 4.1, 0.04], [-1.35, 5.8, 0.92], [-2.55, 7.7, 1.48]],
    [[0.08, 4.3, -0.02], [-0.85, 6.2, -1.35], [-1.65, 8.2, -2.35]],
    [[0.10, 4.5, -0.04], [1.15, 6.4, -1.10], [2.15, 8.5, -1.95]],
  ]
  for (let li = 0; li < limbs.length; li++) {
    appendBarkTube(mc, limbs[li], [0.26, 0.17, 0.09], 5, H, oakBark)
  }

  // 3) 5 overlapping organic icosahedral foliage clusters
  const crownCenter = [0.05, 9.2, -0.05]
  const crownRadius = 5.4
  const clusters = [
    { cx: 0.10, cy: 11.1, cz: -0.08, rx: 3.65, ry: 2.95, rz: 3.45, seed: 1.7 }, // Crown dome
    { cx: 2.65, cy: 8.35, cz: 1.45, rx: 2.75, ry: 2.25, rz: 2.55, seed: 4.3 }, // SE bough
    { cx: -2.85, cy: 8.65, cz: 1.60, rx: 2.85, ry: 2.35, rz: 2.65, seed: 7.9 }, // SW bough
    { cx: -1.85, cy: 9.20, cz: -2.55, rx: 2.70, ry: 2.30, rz: 2.55, seed: 11.2 }, // NW bough
    { cx: 2.35, cy: 9.40, cz: -2.15, rx: 2.65, ry: 2.25, rz: 2.45, seed: 15.6 }, // NE bough
  ]

  for (let ci = 0; ci < clusters.length; ci++) {
    appendFoliageCluster(mc, {
      ...clusters[ci],
      crownCenter,
      crownRadius,
      treeH: H,
      colorDeep: [0.042, 0.118, 0.036],
      colorMid: [0.088, 0.228, 0.062],
      colorSunTip: [0.175, 0.345, 0.092],
      colorUnderBounce: [0.095, 0.145, 0.055],
      flatBottom: 0.76,
    })
  }

  return mc.toGeometry()
}

/**
 * Archetype 2 — Park & Riparian Birch / Poplar (15.8 m tall):
 *  - Slender gracefully swaying pale papery-bark trunk with dark basal collar & subtle dark rings
 *  - 3 delicate ascending branches + 6 tall airy vertically-staggered organic foliage lobes
 */
export function buildBirchPoplarGeometry() {
  const mc = createMeshCollector()
  const H = SPECIES_DEFS[SPECIES_BIRCH].height

  const birchBark = (tFrac, ang, vy) => {
    // Dark rough bark collar near ground (y < 1.3 m) transitioning cleanly to pale silver-white bark
    const whiteMask = smoothstepJS(0.4, 1.65, vy)
    // Subtle dark horizontal lenticel bands on pale birch bark
    const bandWave = Math.sin(vy * 5.2 + Math.sin(ang * 2.0) * 0.4)
    const lenticel = smoothstepJS(0.76, 0.94, bandWave) * whiteMask
    const darkR = 0.16
    const darkG = 0.13
    const darkB = 0.105
    const paleR = 0.62 * (1 - lenticel * 0.58)
    const paleG = 0.59 * (1 - lenticel * 0.58)
    const paleB = 0.54 * (1 - lenticel * 0.56)
    const canopyShade = 1.0 - smoothstepJS(0.45, 0.95, tFrac) * 0.25
    return [
      (darkR + (paleR - darkR) * whiteMask) * canopyShade,
      (darkG + (paleG - darkG) * whiteMask) * canopyShade,
      (darkB + (paleB - darkB) * whiteMask) * canopyShade,
    ]
  }

  // 1) Slender graceful pale-barked trunk
  appendBarkTube(
    mc,
    [
      [0, -0.65, 0],
      [0, 0.0, 0],
      [0.08, 3.0, -0.05],
      [0.14, 6.2, 0.04],
      [0.05, 9.6, 0.08],
      [-0.04, 12.6, 0.02],
    ],
    [0.34, 0.26, 0.21, 0.16, 0.11, 0.05],
    6,
    H,
    birchBark,
  )

  // 2) 3 delicate ascending pale branches
  const limbs = [
    [[0.12, 5.4, 0.02], [0.78, 7.3, 0.45], [1.25, 9.2, 0.72]],
    [[0.10, 6.5, 0.05], [-0.72, 8.4, 0.58], [-1.18, 10.4, 0.92]],
    [[0.06, 7.6, 0.06], [0.32, 9.8, -0.82], [0.58, 11.8, -1.25]],
  ]
  for (let li = 0; li < limbs.length; li++) {
    appendBarkTube(mc, limbs[li], [0.11, 0.075, 0.04], 5, H, birchBark)
  }

  // 3) 6 tall airy multi-lobe foliage crown clusters (narrow columnar/oval silhouette!)
  const crownCenter = [0.02, 10.6, 0.02]
  const crownRadius = 5.2
  const lobes = [
    { cx: 1.15, cy: 7.4, cz: 0.65, rx: 1.85, ry: 1.95, rz: 1.75, seed: 3.1 },
    { cx: -1.10, cy: 8.6, cz: 0.78, rx: 1.95, ry: 2.10, rz: 1.85, seed: 6.4 },
    { cx: 0.55, cy: 9.8, cz: -1.15, rx: 1.90, ry: 2.15, rz: 1.85, seed: 9.8 },
    { cx: -0.78, cy: 11.3, cz: -0.65, rx: 2.05, ry: 2.25, rz: 1.90, seed: 13.5 },
    { cx: 0.62, cy: 12.7, cz: 0.55, rx: 1.80, ry: 2.15, rz: 1.72, seed: 17.2 },
    { cx: -0.06, cy: 14.2, cz: 0.04, rx: 1.48, ry: 1.95, rz: 1.45, seed: 21.9 }, // Airy spire top
  ]

  for (let li = 0; li < lobes.length; li++) {
    appendFoliageCluster(mc, {
      ...lobes[li],
      crownCenter,
      crownRadius,
      treeH: H,
      colorDeep: [0.058, 0.155, 0.048],
      colorMid: [0.118, 0.275, 0.072],
      colorSunTip: [0.215, 0.395, 0.102],
      colorUnderBounce: [0.115, 0.185, 0.068],
      flatBottom: 0.84,
    })
  }

  return mc.toGeometry()
}

// ============================================================================
// 3. WEBGPU TSL TRAVELLING WIND GUST SWAY & CANOPY SHADER MATERIAL
// ============================================================================

/**
 * Create a WebGPU TSL `MeshStandardNodeMaterial` with:
 *  - Vertex colors + `InstancedMesh.instanceColor` per-tree foliage variety
 *  - GPU Travelling Wind Gust Sway (`uTime`, `uWindStrength`, `uWindDir`) using
 *    height-squared (`h01 * h01`) crown sway so trunks stay rooted in terrain!
 *  - Close-range dappled foliage detail & daytime solar subsurface translucency.
 */
export function createForestWindMaterial(sharedUniforms, { swayAmp = 0.5, flutterAmp = 0.08 } = {}) {
  const mat = new THREE.MeshStandardNodeMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.02,
  })

  // aTreeMeta = (isFoliage [0|1], height01 [0..1], radial01 [0..1])
  const aMeta = attribute('aTreeMeta', 'vec3')
  const vMeta = varying(aMeta)

  const {
    uTime,
    uWindStrength,
    uWindDir,
    uLocalEast,
    uLocalUp,
    uLocalSouth,
    uSunLit,
  } = sharedUniforms

  const cSwayAmp = float(swayAmp)
  const cFlutterAmp = float(flutterAmp)

  // Vertex displacement: root-locked height-squared travelling wind gusts + foliage tip flutter!
  mat.positionNode = Fn(() => {
    const isFoliage = aMeta.x
    const h01 = aMeta.y
    const rad01 = aMeta.z

    // Height-squared sway ensures trunk roots (h01 = 0) stay 100% locked into the terrain
    const swayW = h01.mul(h01)

    // Project post-instance local position onto curved-Earth horizontal tangent plane (meters)
    const horizX = dot(positionLocal, uLocalEast)
    const horizZ = dot(positionLocal, uLocalSouth)

    const alongWind = horizX.mul(uWindDir.x).add(horizZ.mul(uWindDir.y))
    const acrossWind = horizZ.mul(uWindDir.x).sub(horizX.mul(uWindDir.y))

    // Coherent travelling gust fronts sweeping downwind across valleys, parks & alpine slopes
    const front1 = sin(alongWind.mul(0.042).add(acrossWind.mul(0.013)).sub(uTime.mul(1.25)))
    const front2 = sin(alongWind.mul(0.095).sub(acrossWind.mul(0.028)).sub(uTime.mul(1.95)))
    const gustCrest = smoothstep(-0.45, 0.85, front1.mul(0.62).add(front2.mul(0.38)))
    const gustEnvelope = float(0.45).add(gustCrest.mul(0.95))

    // Per-tree harmonic sway + fine high-frequency foliage tip flutter
    const treePhase = uTime.mul(1.65).add(horizX.mul(0.11)).add(horizZ.mul(0.14))
    const primaryOsc = sin(treePhase).mul(0.55).add(cos(treePhase.mul(0.57)).mul(0.25)).add(0.45)

    const bendMag = uWindStrength.mul(cSwayAmp).mul(swayW).mul(gustEnvelope).mul(primaryOsc)
    const dx = uWindDir.x.mul(bendMag)
    const dz = uWindDir.y.mul(bendMag)

    // Cross-wind organic crown twist & leaf-cluster flutter on outer tips
    const flutterPhase = uTime
      .mul(4.3)
      .add(horizX.mul(0.85))
      .add(horizZ.mul(0.73))
      .add(h01.mul(4.1))
    const flutter = sin(flutterPhase)
      .mul(cFlutterAmp)
      .mul(uWindStrength.add(0.15))
      .mul(isFoliage)
      .mul(rad01)
      .mul(h01)
    const crossX = uWindDir.y.negate().mul(flutter)
    const crossZ = uWindDir.x.mul(flutter)

    // Slight arc-preserving downward settle as tall crowns bend in strong gusts
    const dipY = bendMag.abs().mul(-0.085)

    return positionLocal
      .add(uLocalEast.mul(dx.add(crossX)))
      .add(uLocalSouth.mul(dz.add(crossZ)))
      .add(uLocalUp.mul(dipY))
  })()

  // Subtle close-range organic canopy dapple (multiplies cleanly with vertexColors * instanceColor!)
  mat.colorNode = Fn(() => {
    const isFoliage = vMeta.x
    const h01 = vMeta.y
    const dist = cameraPosition.sub(positionWorld).length()
    const nearFade = float(1.0).sub(smoothstep(220.0, 1800.0, dist))
    const dapple = sin(positionWorld.x.mul(1.45).add(positionWorld.z.mul(1.65)))
      .mul(cos(positionWorld.y.mul(1.85)))
      .mul(0.085)
      .mul(nearFade)
      .mul(isFoliage)
    const crownLift = mix(float(1.0), mix(float(0.92), float(1.12), h01), isFoliage)
    return vec3(crownLift.add(dapple))
  })()

  mat.roughnessNode = Fn(() => mix(float(0.94), float(0.76), vMeta.x))()

  // Gentle sunlit crown translucency so daytime forests feel lush and organic, dark at night
  mat.emissiveNode = Fn(() => {
    const isFoliage = vMeta.x
    const h01 = vMeta.y
    const rad01 = vMeta.z
    const tipGlow = h01.mul(0.55).add(rad01.mul(0.45))
    return vec3(0.028, 0.068, 0.018).mul(isFoliage).mul(tipGlow).mul(uSunLit)
  })()

  return mat
}

// ============================================================================
// 4. REALFORESTSYSTEM SUBSYSTEM (3 INSTANCED MESHES TOTAL ACROSS REAL EARTH!)
// ============================================================================

/**
 * RealForestSystem — Multi-Species 3D Procedural Forest & Biome Engine for Real Earth!
 *
 * Renders two complementary forest layers across the entire 6,371 km Earth in just
 * **3 GPU InstancedMesh draw calls total** (1 per procedural multi-part species):
 *  - Species 0: Alpine Conifer (Spruce / Pine)
 *  - Species 1: Temperate Broadleaf (Oak / Maple)
 *  - Species 2: Park & Riparian Birch / Poplar
 *
 * Layer 1 — Urban Park & Woodland Forests (from OpenFreeMap `park`, `wood`, `forest`,
 *   `grass`, `cemetery`, `recreation_ground` polygons published by `RealCitySystem`).
 * Layer 2 — Biome-Aware Real-Earth Wilderness Forests (`z = 13` tiles, `3 m .. local treeline`,
 *   latitude/elevation/aridity-weighted, strictly clipped against water/oceans/roads/buildings).
 */
export class RealForestSystem extends Subsystem {
  constructor() {
    super({ id: 'real-forest', label: 'Real-Earth 3D Forests', priority: 34 })

    this._group = null
    this._geometries = []
    this._materials = []
    this._meshes = [] // Exactly 3 InstancedMeshes total!

    // Shared GPU uniforms updated every frame
    this._uTime = uniform(0)
    this._uWindStrength = uniform(0.4)
    this._uWindDir = uniform(new THREE.Vector2(0.8944, 0.4472))
    this._uLocalEast = uniform(new THREE.Vector3(1, 0, 0))
    this._uLocalUp = uniform(new THREE.Vector3(0, 1, 0))
    this._uLocalSouth = uniform(new THREE.Vector3(0, 0, 1))
    this._uSunLit = uniform(1.0)

    // Float64 RTE anchor for millimeter-accurate instancing anywhere on Earth
    this._anchorECEF = { x: 0, y: 0, z: 0 }
    this._hasAnchor = false

    // Wilderness z=13 tile cache: key `13/${tx}/${ty}` -> record
    this._wildTiles = new Map()
    this._frameCounter = 0

    // Change tracking to avoid unnecessary CPU matrix repacks on steady camera frames
    this._lastCitySiteVersion = -1
    this._lastMaskVersion = -1
    this._wildDataVersion = 0
    this._lastPackedWildVersion = -1
    this._lastPackCamECEF = null
    this._lastPackLookDir = null
    this._lastPackAlt = -1
    this._needsRepack = true

    // Scratch math objects (zero per-frame GC allocations)
    this._tmpPos = new THREE.Vector3()
    this._tmpEast = new THREE.Vector3()
    this._tmpUp = new THREE.Vector3()
    this._tmpSouth = new THREE.Vector3()
    this._tmpColor = new THREE.Color()

    this.stats = {
      visibleTrees: 0,
      parkTrees: 0,
      wildTrees: 0,
      wildTilesCached: 0,
      drawCalls: 0,
      speciesCounts: [0, 0, 0],
    }
  }

  async init(ctx) {
    this.ctx = ctx
    const { scene, worldState } = ctx

    this._group = new THREE.Group()
    this._group.name = 'RealForestSystemRoot'
    this._group.visible = false
    scene.add(this._group)

    const sharedUniforms = {
      uTime: this._uTime,
      uWindStrength: this._uWindStrength,
      uWindDir: this._uWindDir,
      uLocalEast: this._uLocalEast,
      uLocalUp: this._uLocalUp,
      uLocalSouth: this._uLocalSouth,
      uSunLit: this._uSunLit,
    }

    const builders = [
      buildAlpineConiferGeometry,
      buildTemperateBroadleafGeometry,
      buildBirchPoplarGeometry,
    ]
    const white = new THREE.Color(1, 1, 1)

    for (let s = 0; s < SPECIES_DEFS.length; s++) {
      const def = SPECIES_DEFS[s]
      const geo = builders[s]()
      const mat = createForestWindMaterial(sharedUniforms, {
        swayAmp: def.swayAmp,
        flutterAmp: def.flutterAmp,
      })

      const mesh = new THREE.InstancedMesh(geo, mat, def.capacity)
      mesh.name = `RealForest_${def.id}`
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)

      // Initialize instanceColor buffer upfront so WebGPU pipeline compiles once with instanceColor enabled!
      mesh.setColorAt(0, white)
      if (mesh.instanceColor) {
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
        mesh.instanceColor.needsUpdate = true
      }

      this._geometries.push(geo)
      this._materials.push(mat)
      this._meshes.push(mesh)
      this._group.add(mesh)
    }

    // Signal RealCitySystem & ProcForest that RealForestSystem owns Real-Earth multi-species forests
    if (!worldState.cities) {
      worldState.cities = {
        treeSites: [],
        parkSites: [],
        tileMasks: new Map(),
        siteVersion: 0,
        maskVersion: 0,
        procTreesActive: false,
        realForestActive: true,
      }
    } else {
      worldState.cities.realForestActive = true
      if (!worldState.cities.tileMasks) worldState.cities.tileMasks = new Map()
      if (typeof worldState.cities.maskVersion !== 'number') worldState.cities.maskVersion = 0
    }
  }

  /**
   * Direct frame-parameter update hook (can be driven by `RealCitySystem` or `render()`).
   * Passes live elapsed time, sun direction, camera altitude, and wind vector into TSL uniforms.
   */
  updateFrameParams({ time, sunDirECEF, camAlt, camLatDeg, camLonDeg, windVector, windSpeedMs, stormIndex }) {
    this._uTime.value = Number.isFinite(time) ? time : 0

    // Curved-Earth local tangent frame at camera location for horizontal wind advection
    const af = this.ctx?.anchorFrame
    if (af && Number.isFinite(camLatDeg) && Number.isFinite(camLonDeg)) {
      const enu = computeENUBasis(camLatDeg, camLonDeg)
      af.ecefDirToScene(enu.east, this._uLocalEast.value).normalize()
      af.ecefDirToScene(enu.up, this._uLocalUp.value).normalize()
      af.ecefDirToScene(
        { x: -enu.north.x, y: -enu.north.y, z: -enu.north.z },
        this._uLocalSouth.value,
      ).normalize()

      if (sunDirECEF) {
        const ndl = enu.up.x * sunDirECEF.x + enu.up.y * sunDirECEF.y + enu.up.z * sunDirECEF.z
        this._uSunLit.value = smoothstepJS(-0.08, 0.28, ndl)
      }
    }

    const wx = Number.isFinite(windVector?.x) ? windVector.x : 4.2
    const wz = Number.isFinite(windVector?.z) ? windVector.z : 2.1
    const wMag = Math.hypot(wx, wz)
    if (wMag > 1e-3) {
      this._uWindDir.value.set(wx / wMag, wz / wMag)
    }
    const speed = Number.isFinite(windSpeedMs) ? windSpeedMs : wMag
    const storm = clamp(stormIndex ?? 0.12, 0, 1)
    this._uWindStrength.value = clamp((speed / 12.0) * (0.85 + storm * 0.65), 0.12, 1.85)

    // Shadows only cast below 2.5 km altitude for 60 FPS high-altitude flight
    const wantShadows = (camAlt ?? 0) < 2_500
    for (let i = 0; i < this._meshes.length; i++) {
      this._meshes[i].castShadow = wantShadows
    }
  }

  // =========================================================================
  // 5. BIOME-AWARE REAL-EARTH WILDERNESS TILE SCATTER (z = 13)
  // =========================================================================

  _getChildMaskSig(tx13, ty13, tileMasks) {
    if (!tileMasks || tileMasks.size === 0) return ''
    let sig = ''
    const bx = tx13 << 1
    const by = ty13 << 1
    for (let oy = 0; oy < 2; oy++) {
      for (let ox = 0; ox < 2; ox++) {
        const key = `${CITY_ZOOM}/${bx + ox}/${by + oy}`
        const m = tileMasks.get(key)
        if (m) sig += `${ox}${oy}:${m.revision};`
      }
    }
    return sig
  }

  _buildWildernessTile(tx13, ty13, worldState) {
    const sampleElev = worldState.planet?.sampleRealElevation
    const sampleZoom = worldState.planet?.sampleRealElevationWithZoom
    if (typeof sampleElev !== 'function') return { sites: [], minDemZoom: 0 }

    const tileMasks = worldState.cities?.tileMasks
    const midLL = tileUVToLatLon(WILD_ZOOM, tx13, ty13, 0.5, 0.5)
    const maxTreeline = computeLocalTreelineMeters(midLL.latDeg)
    if (maxTreeline <= 30) return { sites: [], minDemZoom: 14 }

    const n13 = 1 << WILD_ZOOM
    const tileMeters = ((2 * Math.PI * R_EARTH) / n13) * Math.max(0.22, Math.cos(midLL.latDeg * DEG2RAD))
    const probeDegLat = 36.0 / 111_320
    const probeDegLon = 36.0 / (111_320 * Math.max(0.22, Math.cos(midLL.latDeg * DEG2RAD)))

    const GRID = 20
    const TOTAL = GRID * GRID // 400; gcd(137, 400) = 1
    const MAX_PER_WILD_TILE = 175
    const startOff = ((tx13 * 59 + ty13 * 107) & 255) % TOTAL
    const sites = []
    let minDemZoom = 14

    for (let step = 0; step < TOTAL && sites.length < MAX_PER_WILD_TILE; step++) {
      const idx = (startOff + step * 137) % TOTAL
      const gx = idx % GRID
      const gy = (idx / GRID) | 0

      const jx = pcgHash(tx13 * 31 + gx, ty13 * 17 + gy, 1009)
      const jy = pcgHash(tx13 * 19 + gx, ty13 * 43 + gy, 2027)
      const u13 = (gx + 0.12 + jx * 0.76) / GRID
      const v13 = (gy + 0.12 + jy * 0.76) / GRID

      // Check matching child z=14 OpenFreeMap MVT exclusion mask (water / buildings / roads / urban core)
      const ox = u13 >= 0.5 ? 1 : 0
      const oy = v13 >= 0.5 ? 1 : 0
      const tx14 = (tx13 << 1) + ox
      const ty14 = (ty13 << 1) + oy
      const u14 = u13 * 2 - ox
      const v14 = v13 * 2 - oy
      const mask = tileMasks?.get(`${CITY_ZOOM}/${tx14}/${ty14}`)

      if (mask) {
        // Dense urban core tiles get their trees from Layer 1 Urban Parks, NOT wilderness scatter!
        if (mask.buildingCount > 110) continue
        if (pointInAnyPolyUV(u14, v14, mask.waterPolys, 0.008)) continue
        if (pointInAnyPolyUV(u14, v14, mask.buildingPolys, mask.bldgMarginUV ?? 0.004)) continue
        if (pointInAnyPolyUV(u14, v14, mask.pavedPolys, 0.003)) continue
        if (pointNearAnyRoadUV(u14, v14, mask.roadSegs)) continue
        // Avoid double-populating right on top of Layer 1 park/woodland polygons already densely forested
        if (pointInAnyPolyUV(u14, v14, mask.parkPolys, 0.0)) continue
      }

      const ll = tileUVToLatLon(WILD_ZOOM, tx13, ty13, u13, v13)
      let elev = 0
      if (typeof sampleZoom === 'function') {
        const res = sampleZoom(ll.latDeg, ll.lonDeg)
        elev = Number.isFinite(res?.elev) ? res.elev : sampleElev(ll.latDeg, ll.lonDeg)
        const z = Number.isFinite(res?.zoom) ? res.zoom : 0
        if (z < minDemZoom) minDemZoom = z
        // Wait for at least regional DEM (z >= 5) before committing wilderness trees on coasts/mountains
        if (z < 5) continue
      } else {
        elev = sampleElev(ll.latDeg, ll.lonDeg)
      }

      if (elev < 3.0 || elev > maxTreeline) continue

      // 4-point cardinal DEM probe: shoreline ocean/lake buffer + cliff slope calculation
      const eN = sampleElev(ll.latDeg + probeDegLat, ll.lonDeg)
      const eS = sampleElev(ll.latDeg - probeDegLat, ll.lonDeg)
      const eE = sampleElev(ll.latDeg, ll.lonDeg + probeDegLon)
      const eW = sampleElev(ll.latDeg, ll.lonDeg - probeDegLon)

      const minNbr = Math.min(eN, eS, eE, eW)
      const maxNbr = Math.max(eN, eS, eE, eW)
      if (minNbr < 1.2) continue // Strictly clipped out of oceans & tidal flats!

      // Detect completely flat unmasked inland lakes / reservoirs (when outside MVT mask)
      const localRelief = Math.max(Math.abs(maxNbr - elev), Math.abs(elev - minNbr))
      if (!mask && localRelief < 0.035 && elev < 650) continue

      const dzdx = (eE - eW) / 72.0
      const dzdy = (eN - eS) / 72.0
      const slope = Math.hypot(dzdx, dzdy)

      const biome = evaluateForestBiome(ll.latDeg, ll.lonDeg, elev, slope)
      if (biome.density <= 0.02) continue

      const densRoll = pcgHash(tx13 * 71 + gx, ty13 * 97 + gy, 3049)
      if (densRoll > biome.density) continue

      // Pick species deterministically from biome weights with mild local stand clustering
      const standNoise = fbm2D(ll.latDeg * 120.0 + 4.1, ll.lonDeg * 120.0 - 7.3, 2, 5501)
      const spRand = clamp(
        standNoise * 0.55 + pcgHash(tx13 * 13 + gx, ty13 * 29 + gy, 4099) * 0.45,
        0,
        0.9999,
      )
      const [wCon, wBrd] = biome.speciesWeights
      const speciesIdx =
        spRand < wCon ? SPECIES_CONIFER : spRand < wCon + wBrd ? SPECIES_BROADLEAF : SPECIES_BIRCH

      const seedA = pcgHash(tx13 * 47 + gx, ty13 * 61 + gy, 6113)
      const seedB = pcgHash(tx13 * 83 + gy, ty13 * 37 + gx, 7219)
      const seedC = pcgHash(tx13 * 23 + gx, ty13 * 89 + gy, 8353)

      // Timberline stunting: trees near local treeline grow shorter & wind-sculpted!
      const elevRatio = elev / Math.max(100, biome.treelineM)
      const altitudeScale = 1.0 - smoothstepJS(0.62, 0.98, elevRatio) * 0.42
      const baseScale = (0.78 + seedA * 0.58) * altitudeScale
      // Slightly boost scale on huge mountain valleys so high-altitude conifer belts read richly
      const tileScaleBoost = clamp(tileMeters / 3500, 0.92, 1.15)
      const scale = clamp(baseScale * tileScaleBoost, 0.55, 1.48)

      // Sink trunk base slightly deeper on steep mountain slopes so zero roots ever float!
      const sinkM = 0.45 + slope * 0.85
      const ecef = latLonAltToECEF(ll.latDeg, ll.lonDeg, elev - sinkM)

      sites.push({
        latDeg: ll.latDeg,
        lonDeg: ll.lonDeg,
        groundElev: elev,
        ecef,
        scale,
        rotY: seedB * TAU,
        speciesIdx,
        tint: seedC,
        layer: 'wild',
      })
    }

    return { sites, minDemZoom }
  }

  _updateWildernessTiles(worldState, camAlt) {
    const lat = worldState.camera.latDeg
    const lon = worldState.camera.lonDeg
    const { tx: cx, ty: cy } = latLonToTileXY(lat, lon, WILD_ZOOM)
    const n = 1 << WILD_ZOOM
    const curDemVer = worldState.planet?.demVersion ?? 0
    const tileMasks = worldState.cities?.tileMasks

    // 3x3 ring near street/valley, expanding to 5x5 diamond at higher sky altitudes (< 28 km)
    const radius = camAlt > 4_000 ? 2 : 1
    const maxD2 = radius === 2 ? 5.1 : 2.1
    const wantedKeys = new Set()
    const candidates = []

    for (let dy = -radius; dy <= radius; dy++) {
      const ty = cy + dy
      if (ty < 0 || ty >= n) continue
      for (let dx = -radius; dx <= radius; dx++) {
        const d2 = dx * dx + dy * dy
        if (d2 > maxD2) continue
        const tx = ((cx + dx) % n + n) % n
        const key = `${WILD_ZOOM}/${tx}/${ty}`
        wantedKeys.add(key)
        candidates.push({ key, tx, ty, d2 })
      }
    }

    candidates.sort((a, b) => a.d2 - b.d2)

    let builtThisFrame = 0
    for (let i = 0; i < candidates.length; i++) {
      const { key, tx, ty } = candidates[i]
      const maskSig = this._getChildMaskSig(tx, ty, tileMasks)
      let rec = this._wildTiles.get(key)

      if (!rec) {
        if (builtThisFrame >= MAX_WILD_BUILDS_PER_FRAME) continue
        const built = this._buildWildernessTile(tx, ty, worldState)
        rec = {
          key,
          tx,
          ty,
          sites: built.sites,
          minDemZoom: built.minDemZoom,
          demVersion: curDemVer,
          maskSig,
          lastUsedFrame: this._frameCounter,
        }
        this._wildTiles.set(key, rec)
        this._wildDataVersion++
        builtThisFrame++
      } else {
        rec.lastUsedFrame = this._frameCounter
        const maskChanged = maskSig !== rec.maskSig
        const demImproved = curDemVer !== rec.demVersion && rec.minDemZoom < 13
        if ((maskChanged || demImproved) && builtThisFrame < MAX_WILD_BUILDS_PER_FRAME) {
          const built = this._buildWildernessTile(tx, ty, worldState)
          rec.sites = built.sites
          rec.minDemZoom = built.minDemZoom
          rec.demVersion = curDemVer
          rec.maskSig = maskSig
          this._wildDataVersion++
          builtThisFrame++
        }
      }
    }

    // Evict LRU wilderness tiles outside cache budget
    if (this._wildTiles.size > MAX_WILD_TILE_CACHE) {
      const stale = []
      for (const rec of this._wildTiles.values()) {
        if (!wantedKeys.has(rec.key)) stale.push(rec)
      }
      stale.sort((a, b) => a.lastUsedFrame - b.lastUsedFrame)
      const toRemove = Math.min(stale.length, this._wildTiles.size - MAX_WILD_TILE_CACHE)
      for (let i = 0; i < toRemove; i++) {
        this._wildTiles.delete(stale[i].key)
      }
    }

    return wantedKeys
  }

  // =========================================================================
  // 6. FAST GPU INSTANCE COMPACTION (3 DRAW CALLS TOTAL + FRUSTUM / ALT CULL)
  // =========================================================================

  _repackVisibleInstances(worldState, wantedWildKeys) {
    const af = this.ctx.anchorFrame
    const camECEF = worldState.camera.ecef
    const camAlt = worldState.camera.altitude
    const fwd = worldState.camera.lookDirECEF
    const hasFwd = Boolean(fwd)

    // Keep RTE anchor near camera so all Float32 instance positions have sub-millimeter precision
    if (
      !this._hasAnchor ||
      Math.hypot(
        camECEF.x - this._anchorECEF.x,
        camECEF.y - this._anchorECEF.y,
        camECEF.z - this._anchorECEF.z,
      ) > REANCHOR_DIST_M
    ) {
      const groundAlt = worldState.planet?.sampleRealElevation
        ? Math.max(0, worldState.planet.sampleRealElevation(worldState.camera.latDeg, worldState.camera.lonDeg))
        : 0
      const a = latLonAltToECEF(worldState.camera.latDeg, worldState.camera.lonDeg, groundAlt)
      this._anchorECEF.x = a.x
      this._anchorECEF.y = a.y
      this._anchorECEF.z = a.z
      this._hasAnchor = true
    }

    const camR = Math.hypot(camECEF.x, camECEF.y, camECEF.z) || R_EARTH
    const camDirX = camECEF.x / camR
    const camDirY = camECEF.y / camR
    const camDirZ = camECEF.z / camR
    const cosHorizon = R_EARTH / Math.max(R_EARTH + 1, camR)

    // Dynamic draw distance scales smoothly with altitude (street ~3.2 km -> high sky ~15 km)
    const maxDist = clamp(3000 + camAlt * 0.72, 3000, 15_500)
    const fadeStartDist = maxDist * 0.76
    const maxDist2 = maxDist * maxDist
    const altScaleFade = 1.0 - smoothstepJS(FADE_START_ALT_M, MAX_VISIBILITY_ALT_M, camAlt)

    const counts = [0, 0, 0]
    const capacities = [
      SPECIES_DEFS[0].capacity,
      SPECIES_DEFS[1].capacity,
      SPECIES_DEFS[2].capacity,
    ]
    const tmpPos = this._tmpPos
    const tmpEast = this._tmpEast
    const tmpUp = this._tmpUp
    const tmpSouth = this._tmpSouth
    const tmpColor = this._tmpColor

    let parkVisible = 0
    let wildVisible = 0

    const pushSite = (st, isPark) => {
      const sIdx = clamp(st.speciesIdx | 0, 0, 2)
      const visIdx = counts[sIdx]
      if (visIdx >= capacities[sIdx]) return

      const ecef = st.ecef || latLonAltToECEF(st.latDeg, st.lonDeg, (st.groundElev ?? 0) - 0.5)
      const dx = ecef.x - camECEF.x
      const dy = ecef.y - camECEF.y
      const dz = ecef.z - camECEF.z
      const dist2 = dx * dx + dy * dy + dz * dz
      if (dist2 > maxDist2) return

      // Fast behind-camera frustum cull (keep 75 m near margin for nearby canopies & shadows)
      if (hasFwd && dist2 > 75 * 75 && dx * fwd.x + dy * fwd.y + dz * fwd.z < -55) return

      // Curved-Earth spherical horizon cull
      const sR = Math.hypot(ecef.x, ecef.y, ecef.z) || R_EARTH
      const dotCam = (ecef.x * camDirX + ecef.y * camDirY + ecef.z * camDirZ) / sR
      if (dotCam < cosHorizon - 0.005) return

      // Smooth outer-distance + high-altitude scale taper (no harsh popping!)
      let distFade = 1.0
      if (dist2 > fadeStartDist * fadeStartDist) {
        const dist = Math.sqrt(dist2)
        distFade = 1.0 - smoothstepJS(fadeStartDist, maxDist, dist)
      }
      const scale = (Number.isFinite(st.scale) ? st.scale : 1.0) * (0.25 + 0.75 * distFade) * altScaleFade
      if (scale < 0.08) return

      af.ecefToCameraRel(ecef, this._anchorECEF, tmpPos)

      // Exact curved-Earth ENU tangent frame so every tree stands strictly vertical on the 6,371 km sphere!
      const enu = computeENUBasis(st.latDeg, st.lonDeg)
      af.ecefDirToScene(enu.east, tmpEast).normalize()
      af.ecefDirToScene(enu.up, tmpUp).normalize()
      af.ecefDirToScene(
        { x: -enu.north.x, y: -enu.north.y, z: -enu.north.z },
        tmpSouth,
      ).normalize()

      const rotY = Number.isFinite(st.rotY) ? st.rotY : 0.0
      const c = Math.cos(rotY) * scale
      const s = Math.sin(rotY) * scale

      const mesh = this._meshes[sIdx]
      const arr = mesh.instanceMatrix.array
      const o = visIdx * 16

      // Column 0: rotated local East (+X)
      arr[o + 0] = tmpEast.x * c - tmpSouth.x * s
      arr[o + 1] = tmpEast.y * c - tmpSouth.y * s
      arr[o + 2] = tmpEast.z * c - tmpSouth.z * s
      arr[o + 3] = 0
      // Column 1: local curved-Earth Up (+Y)
      arr[o + 4] = tmpUp.x * scale
      arr[o + 5] = tmpUp.y * scale
      arr[o + 6] = tmpUp.z * scale
      arr[o + 7] = 0
      // Column 2: rotated local South (+Z)
      arr[o + 8] = tmpEast.x * s + tmpSouth.x * c
      arr[o + 9] = tmpEast.y * s + tmpSouth.y * c
      arr[o + 10] = tmpEast.z * s + tmpSouth.z * c
      arr[o + 11] = 0
      // Column 3: Float64 RTE offset from _anchorECEF
      arr[o + 12] = tmpPos.x
      arr[o + 13] = tmpPos.y
      arr[o + 14] = tmpPos.z
      arr[o + 15] = 1

      // Per-instance warm/cool foliage tint variety via instanceColor
      const def = SPECIES_DEFS[sIdx]
      const tint = clamp(st.tint ?? 0.5, 0, 1)
      const shade = 0.88 + pcgHash(visIdx, sIdx, 991) * 0.22
      const r = (def.tintCool[0] + (def.tintWarm[0] - def.tintCool[0]) * tint) * shade
      const g = (def.tintCool[1] + (def.tintWarm[1] - def.tintCool[1]) * tint) * shade
      const b = (def.tintCool[2] + (def.tintWarm[2] - def.tintCool[2]) * tint) * shade
      tmpColor.setRGB(r, g, b)
      mesh.setColorAt(visIdx, tmpColor)

      counts[sIdx] = visIdx + 1
      if (isPark) parkVisible++
      else wildVisible++
    }

    // Layer 1 FIRST: Urban Park & Woodland Groves from OpenFreeMap MVT (always prioritized in cities!)
    const parkSites = worldState.cities?.treeSites
    if (Array.isArray(parkSites) && parkSites.length > 0) {
      for (let i = 0; i < parkSites.length; i++) {
        pushSite(parkSites[i], true)
      }
    }

    // Layer 2: Biome-Aware Real-Earth Wilderness Forests from active z=13 tiles
    for (const key of wantedWildKeys) {
      const rec = this._wildTiles.get(key)
      if (!rec || !rec.sites.length) continue
      for (let i = 0; i < rec.sites.length; i++) {
        pushSite(rec.sites[i], false)
      }
    }

    let drawCalls = 0
    for (let s = 0; s < 3; s++) {
      const mesh = this._meshes[s]
      mesh.count = counts[s]
      mesh.visible = counts[s] > 0
      if (counts[s] > 0) {
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
        drawCalls++
      }
    }

    this.stats.visibleTrees = counts[0] + counts[1] + counts[2]
    this.stats.parkTrees = parkVisible
    this.stats.wildTrees = wildVisible
    this.stats.wildTilesCached = this._wildTiles.size
    this.stats.drawCalls = drawCalls
    this.stats.speciesCounts[0] = counts[0]
    this.stats.speciesCounts[1] = counts[1]
    this.stats.speciesCounts[2] = counts[2]

    this._lastPackCamECEF = { x: camECEF.x, y: camECEF.y, z: camECEF.z }
    this._lastPackLookDir = fwd ? { x: fwd.x, y: fwd.y, z: fwd.z } : null
    this._lastPackAlt = camAlt
    this._lastCitySiteVersion = worldState.cities?.siteVersion ?? -1
    this._lastMaskVersion = worldState.cities?.maskVersion ?? -1
    this._lastPackedWildVersion = this._wildDataVersion
    this._needsRepack = false
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    this._frameCounter++
    const ws = worldState
    const isRealEarth = ws.planet?.mode === 'real-earth'

    if (ws.cities) {
      ws.cities.realForestActive = true
    }

    const camAlt = ws.camera.altitude
    const showForest = isRealEarth && Boolean(ws.toggles.cities) && camAlt < MAX_VISIBILITY_ALT_M

    if (!showForest) {
      if (this._group) this._group.visible = false
      this.stats.visibleTrees = 0
      this.stats.parkTrees = 0
      this.stats.wildTrees = 0
      this.stats.drawCalls = 0
      if (isRealEarth && ws.flora?.culling) {
        ws.flora.culling.trees = { visible: 0, total: 0, culled: 0 }
      }
      return
    }

    // 1. Update GPU wind sway, sun translucency & altitude shadow parameters
    this.updateFrameParams({
      time: ws.realElapsedSec ?? 0,
      sunDirECEF: ws.astronomy?.sunDirECEF,
      camAlt,
      camLatDeg: ws.camera.latDeg,
      camLonDeg: ws.camera.lonDeg,
      windVector: ws.weather?.windVector,
      windSpeedMs: ws.weather?.windSpeedMs,
      stormIndex: ws.weather?.stormIndex,
    })

    // 2. Stream / update z=13 Biome-Aware Wilderness forest tiles (budgeted <= 2 tiles/frame)
    const wantedWildKeys = this._updateWildernessTiles(ws, camAlt)

    // 3. Determine whether instance buffers need repacking
    const camECEF = ws.camera.ecef
    const fwd = ws.camera.lookDirECEF
    const moved =
      !this._lastPackCamECEF ||
      Math.hypot(
        camECEF.x - this._lastPackCamECEF.x,
        camECEF.y - this._lastPackCamECEF.y,
        camECEF.z - this._lastPackCamECEF.z,
      ) > 32.0
    const rotated =
      Boolean(fwd) &&
      (!this._lastPackLookDir ||
        fwd.x * this._lastPackLookDir.x +
          fwd.y * this._lastPackLookDir.y +
          fwd.z * this._lastPackLookDir.z <
          0.985)
    const altChanged = Math.abs(camAlt - this._lastPackAlt) > Math.max(40, camAlt * 0.08)
    const cityChanged = (ws.cities?.siteVersion ?? -1) !== this._lastCitySiteVersion
    const wildChanged = this._wildDataVersion !== this._lastPackedWildVersion

    if (this._needsRepack || moved || rotated || altChanged || cityChanged || wildChanged) {
      this._repackVisibleInstances(ws, wantedWildKeys)
    }

    // 4. Float64 RTE group positioning every frame -> zero street-level jitter
    if (this._group) {
      this._group.visible = this.stats.visibleTrees > 0
      if (this._group.visible && this._hasAnchor) {
        this.ctx.anchorFrame.ecefToCameraRel(this._anchorECEF, camECEF, this._group.position)
      }
    }

    if (ws.flora?.culling) {
      const total = (ws.cities?.treeSites?.length ?? 0) + this._countWildSites(wantedWildKeys)
      const vis = this.stats.visibleTrees
      ws.flora.culling.trees = {
        visible: vis,
        total: Math.max(total, vis),
        culled: Math.max(0, total - vis),
      }
    }
  }

  _countWildSites(wantedKeys) {
    let total = 0
    for (const key of wantedKeys) {
      const rec = this._wildTiles.get(key)
      if (rec) total += rec.sites.length
    }
    return total
  }

  getTelemetry() {
    const on =
      this.ctx?.worldState?.planet?.mode === 'real-earth' &&
      this.ctx?.worldState?.toggles?.cities &&
      this.ctx?.worldState?.camera?.altitude < MAX_VISIBILITY_ALT_M
    if (!on) {
      return {
        Status: 'Standby (> 28 km)',
        '3D Trees': 0,
        'Draw Calls': 0,
      }
    }
    const [c0, c1, c2] = this.stats.speciesCounts
    return {
      Archetypes: 'Conifer · Broadleaf · Birch',
      'Visible Trees': `${this.stats.visibleTrees.toLocaleString()} (${this.stats.parkTrees} park · ${this.stats.wildTrees} wild)`,
      Mix: `${c0}C / ${c1}B / ${c2}P`,
      'Draw Calls': `${this.stats.drawCalls} / 3 instanced`,
    }
  }

  dispose() {
    for (const m of this._meshes) m.dispose()
    for (const g of this._geometries) g.dispose()
    for (const mat of this._materials) mat.dispose()
    this._meshes.length = 0
    this._geometries.length = 0
    this._materials.length = 0
    this._wildTiles.clear()
    if (this._group) {
      this.ctx?.scene.remove(this._group)
      this._group = null
    }
  }
}
