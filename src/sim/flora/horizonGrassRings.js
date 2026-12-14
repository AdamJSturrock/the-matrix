const TAU = Math.PI * 2

export const MAX_GRASS_INSTANCES = 12000

// Concentric world-snapped grass ring configuration
export const INNER_RING_RADIUS = 96
export const OUTER_RING_RADIUS = 420
export const INNER_CELL_STEP = 1.45
export const OUTER_CELL_STEP = 3.25
export const INNER_SCALE_BOOST = 1.08
export const OUTER_SCALE_COMP = 1.38
export const OUTER_MIN_DENSITY = 0.15

// Valid meadow elevation band (meters above MSL in local frame)
export const MIN_MEADOW_ELEVATION = 2.2
export const MAX_MEADOW_ELEVATION = 145.0

// Frustum shadow/edge guard band (meters) so swaying blades never pop at screen edges
export const FRUSTUM_GUARD_BAND = 6.0

// Radial 180 x 48 horizon occlusion table parameters
export const N_HORIZON_SECTORS = 180
export const MARCH_STEPS = 48
export const HORIZON_MIN_DIST = 8
export const HORIZON_MAX_DIST = 1800
export const HORIZON_SPAN = HORIZON_MAX_DIST - HORIZON_MIN_DIST

const WEBGPU_COORDINATE_SYSTEM = 2001

// Precomputed quadratic step distances (fine near camera, wide toward distant ridges)
export const STEP_DISTANCES = new Float32Array(MARCH_STEPS)
for (let s = 0; s < MARCH_STEPS; s++) {
  const u = s / (MARCH_STEPS - 1)
  STEP_DISTANCES[s] = HORIZON_MIN_DIST + HORIZON_SPAN * u * u
}

// Reusable scratch buffers for matrix multiplication (no per-frame heap churn)
const _scratchView = new Float64Array(16)
const _scratchClip = new Float64Array(16)

/**
 * 100% deterministic 32-bit unsigned PCG/triple32 spatial cell hash.
 * Maps any signed 32-bit integer world cell (ix, iz), channel, and ringId to [0, 1).
 */
export function cellHash(ix, iz, channel = 0, ringId = 0) {
  let h = (
    Math.imul(ix | 0, 0x1f1f1f1f) ^
    Math.imul(iz | 0, 0x9e3779b9) ^
    Math.imul(channel | 0, 0x85ebca6b) ^
    Math.imul((ringId + 1) | 0, 0xc2b2ae35)
  ) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return h / 4294967296
}

function valueNoise2D(x, z, seed) {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const xf = x - xi
  const zf = z - zi

  // C2 quintic interpolation prevents grid seams across meadow patches
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
  const v = zf * zf * zf * (zf * (zf * 6 - 15) + 10)

  const n00 = cellHash(xi, zi, seed, 7)
  const n10 = cellHash(xi + 1, zi, seed, 7)
  const n01 = cellHash(xi, zi + 1, seed, 7)
  const n11 = cellHash(xi + 1, zi + 1, seed, 7)

  const nx0 = n00 + (n10 - n00) * u
  const nx1 = n01 + (n11 - n01) * u
  return nx0 + (nx1 - nx0) * v
}

/**
 * Pure world-locked 2D FBM meadow clumping field in [0, 1].
 */
export function meadowFbm2D(x, z, octaves = 3, seed = 303) {
  let sum = 0
  let amp = 0.5
  let norm = 0
  let fx = x
  let fz = z
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(fx, fz, seed + i * 97) * amp
    norm += amp
    fx *= 2.03
    fz *= 2.01
    amp *= 0.5
  }
  return norm > 0 ? sum / norm : 0.5
}

/**
 * Smooth monotonic distance thinning curve for the Outer Ring (96 .. 420 m).
 * Falls off smoothly from 1.0 at INNER_RING_RADIUS (96 m) to 0.15 at OUTER_RING_RADIUS (420 m).
 */
export function computeOuterThinningFactor(dist) {
  if (dist <= INNER_RING_RADIUS) return 1.0
  if (dist >= OUTER_RING_RADIUS) return OUTER_MIN_DENSITY
  const t = (dist - INNER_RING_RADIUS) / (OUTER_RING_RADIUS - INNER_RING_RADIUS)
  const oneMinusT = 1.0 - t
  // Smooth monotonic curve (strictly decreasing across [96, 420] with rich mid-field density)
  return OUTER_MIN_DENSITY + (1.0 - OUTER_MIN_DENSITY) * oneMinusT * (1.0 - 0.55 * t)
}

const INNER_CACHE_DIM = 160 // 160 * 1.45 m = 232 m > 192 m inner diameter (zero collisions!)
const OUTER_CACHE_DIM = 288 // 288 * 3.25 m = 936 m > 840 m outer diameter (zero collisions!)
const INNER_CACHE_SLOTS = INNER_CACHE_DIM * INNER_CACHE_DIM
const TOTAL_CACHE_SLOTS = INNER_CACHE_SLOTS + OUTER_CACHE_DIM * OUTER_CACHE_DIM

/**
 * Zero-allocation 2D toroidal clipmap ring height cache keyed by exact (ringId, ix, iz).
 * Guarantees 0 collisions across the entire 360° inner and outer rings simultaneously,
 * and stores exact IEEE-754 Float64 heights so cached lookups are bit-identical to sampleH(x, z).
 */
export class HeightCellCache {
  constructor() {
    this._keysIx = new Int32Array(TOTAL_CACHE_SLOTS)
    this._keysIz = new Int32Array(TOTAL_CACHE_SLOTS)
    this._tags = new Uint8Array(TOTAL_CACHE_SLOTS)
    this._heights = new Float64Array(TOTAL_CACHE_SLOTS)
    this._sampleH = null
    this.hits = 0
    this.misses = 0
  }

  clear(sampleH = null) {
    this._tags.fill(0)
    this._sampleH = sampleH
    this.hits = 0
    this.misses = 0
  }

  sample(ringId, ix, iz, wx, wz, sampleH) {
    if (this._sampleH !== sampleH) {
      this.clear(sampleH)
    }

    const isInner = ringId === 0
    const dim = isInner ? INNER_CACHE_DIM : OUTER_CACHE_DIM
    const offset = isInner ? 0 : INNER_CACHE_SLOTS
    const ringTag = ((ringId + 1) & 0x7f) || 1

    let wxIdx = (ix | 0) % dim
    if (wxIdx < 0) wxIdx += dim
    let wzIdx = (iz | 0) % dim
    if (wzIdx < 0) wzIdx += dim
    const slot = offset + wzIdx * dim + wxIdx

    if (
      this._tags[slot] === ringTag &&
      this._keysIx[slot] === (ix | 0) &&
      this._keysIz[slot] === (iz | 0)
    ) {
      this.hits++
      return this._heights[slot]
    }

    this.misses++
    const y = sampleH(wx, wz)
    this._tags[slot] = ringTag
    this._keysIx[slot] = ix | 0
    this._keysIz[slot] = iz | 0
    this._heights[slot] = y
    return y
  }
}

/**
 * Create state buffers for the 180 x 48 radial terrain horizon culler.
 */
export function createHorizonState() {
  return {
    slopes: new Float32Array(N_HORIZON_SECTORS * MARCH_STEPS),
    ridgePoints: new Float32Array(N_HORIZON_SECTORS * 3),
    active: false,
    camX: 0,
    camY: 0,
    camZ: 0,
  }
}

/**
 * Build the 180 x 48 per-step running max terrain slope horizon table around camLocal.
 */
export function rebuildHorizonTable(state, camLocal, sampleH) {
  const cx = camLocal.x
  const cy = camLocal.y
  const cz = camLocal.z
  state.camX = cx
  state.camY = cy
  state.camZ = cz

  const slopes = state.slopes
  const ridgePoints = state.ridgePoints

  for (let az = 0; az < N_HORIZON_SECTORS; az++) {
    const ang = (az / N_HORIZON_SECTORS) * TAU
    const dx = Math.cos(ang)
    const dz = Math.sin(ang)
    const rowOffset = az * MARCH_STEPS

    let runningMax = -1e9
    let bestX = cx + dx * HORIZON_MAX_DIST
    let bestY = cy
    let bestZ = cz + dz * HORIZON_MAX_DIST

    for (let step = 0; step < MARCH_STEPS; step++) {
      const dist = STEP_DISTANCES[step]
      const sx = cx + dx * dist
      const sz = cz + dz * dist
      const th = sampleH(sx, sz)
      const slope = (th - cy) / dist
      if (slope > runningMax) {
        runningMax = slope
        bestX = sx
        bestY = th
        bestZ = sz
      }
      slopes[rowOffset + step] = runningMax
    }

    ridgePoints[az * 3] = bestX
    ridgePoints[az * 3 + 1] = bestY + 1.8
    ridgePoints[az * 3 + 2] = bestZ
  }
}

/**
 * Radial terrain horizon occlusion test against a built 180 x 48 horizon table.
 */
export function isPointHorizonOccluded(state, x, z, topY) {
  if (!state.active) return false

  const dx = x - state.camX
  const dz = z - state.camZ
  const dist = Math.hypot(dx, dz)

  if (dist <= HORIZON_MIN_DIST + 4 || dist >= HORIZON_MAX_DIST) return false

  const u = Math.sqrt((dist - HORIZON_MIN_DIST) / HORIZON_SPAN)
  const step = Math.floor(u * (MARCH_STEPS - 1)) - 1
  if (step < 0) return false

  let ang = Math.atan2(dz, dx)
  if (ang < 0) ang += TAU
  const fSector = (ang / TAU) * N_HORIZON_SECTORS
  const az0 = Math.floor(fSector) % N_HORIZON_SECTORS
  const az1 = (az0 + 1) % N_HORIZON_SECTORS

  const s0 = state.slopes[az0 * MARCH_STEPS + step]
  const s1 = state.slopes[az1 * MARCH_STEPS + step]
  const interveningSlope = s0 < s1 ? s0 : s1

  const objTopSlope = (topY - state.camY) / dist
  return objTopSlope < interveningSlope - 0.012
}

/**
 * Column-major 4x4 matrix multiplication: out = a * b.
 */
export function multiplyMat4(out, a, b) {
  const a00 = a[0], a01 = a[4], a02 = a[8], a03 = a[12]
  const a10 = a[1], a11 = a[5], a12 = a[9], a13 = a[13]
  const a20 = a[2], a21 = a[6], a22 = a[10], a23 = a[14]
  const a30 = a[3], a31 = a[7], a32 = a[11], a33 = a[15]

  for (let col = 0; col < 4; col++) {
    const off = col * 4
    const b0 = b[off]
    const b1 = b[off + 1]
    const b2 = b[off + 2]
    const b3 = b[off + 3]
    out[off] = a00 * b0 + a01 * b1 + a02 * b2 + a03 * b3
    out[off + 1] = a10 * b0 + a11 * b1 + a12 * b2 + a13 * b3
    out[off + 2] = a20 * b0 + a21 * b1 + a22 * b2 + a23 * b3
    out[off + 3] = a30 * b0 + a31 * b1 + a32 * b2 + a33 * b3
  }
  return out
}

function setNormalizedPlane(out, planeIdx, nx, ny, nz, d) {
  const len = Math.hypot(nx, ny, nz)
  if (!(len > 1e-12)) return false
  const inv = 1 / len
  const off = planeIdx * 4
  out[off] = nx * inv
  out[off + 1] = ny * inv
  out[off + 2] = nz * inv
  out[off + 3] = d * inv
  return true
}

/**
 * Extract 6 inward-facing normalized frustum planes [nx, ny, nz, d] from column-major
 * projectionMatrix * viewMatrix (* optional localToWorldMatrix).
 */
export function extractFrustumPlanes(
  projectionMatrix,
  viewMatrix,
  localToWorldMatrix = null,
  coordinateSystem = 2000,
  outPlanes = null,
) {
  const p = projectionMatrix?.elements ?? projectionMatrix
  const v = viewMatrix?.elements ?? viewMatrix
  const l = localToWorldMatrix?.elements ?? localToWorldMatrix
  if (!p || !v || p.length < 16 || v.length < 16) return null

  let effView = v
  if (l && l.length >= 16) {
    effView = multiplyMat4(_scratchView, v, l)
  }

  const m = multiplyMat4(_scratchClip, p, effView)
  const planes = outPlanes ?? new Float64Array(24)

  // Left, Right, Bottom, Top, Far
  if (!setNormalizedPlane(planes, 0, m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12])) return null
  if (!setNormalizedPlane(planes, 1, m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12])) return null
  if (!setNormalizedPlane(planes, 2, m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13])) return null
  if (!setNormalizedPlane(planes, 3, m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13])) return null
  if (!setNormalizedPlane(planes, 4, m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14])) return null

  // Near plane: WebGPU uses [0, 1] NDC depth, WebGL uses [-1, 1]
  if (coordinateSystem === WEBGPU_COORDINATE_SYSTEM) {
    if (!setNormalizedPlane(planes, 5, m[2], m[6], m[10], m[14])) return null
  } else {
    if (!setNormalizedPlane(planes, 5, m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14])) return null
  }

  return planes
}

function areSidePlanesConsistentWithEye(planes, eye) {
  for (let i = 0; i < 4; i++) {
    const off = i * 4
    const sd = planes[off] * eye.x + planes[off + 1] * eye.y + planes[off + 2] * eye.z + planes[off + 3]
    if (!Number.isFinite(sd) || sd < -32) return false
  }
  return true
}

/**
 * Safely extract frustum planes in localRoot coordinates from a Three.js Camera (or null/mock).
 */
export function extractCameraFrustumPlanes(
  camera,
  localToWorldMatrix = null,
  localCamPos = null,
  outPlanes = null,
) {
  if (!camera?.projectionMatrix?.elements || !camera?.matrixWorldInverse?.elements) {
    return null
  }
  if (typeof camera.updateMatrixWorld === 'function') {
    camera.updateMatrixWorld()
  }

  const coordSys = camera.coordinateSystem ?? 2000
  let planes = extractFrustumPlanes(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
    localToWorldMatrix,
    coordSys,
    outPlanes,
  )
  if (!planes) return null

  if (localCamPos) {
    if (!areSidePlanesConsistentWithEye(planes, localCamPos)) {
      // Fallback check in case camera is already expressed directly in localRoot coordinates
      if (localToWorldMatrix) {
        planes = extractFrustumPlanes(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
          null,
          coordSys,
          outPlanes,
        )
        if (!planes || !areSidePlanesConsistentWithEye(planes, localCamPos)) {
          return null
        }
      } else {
        return null
      }
    }
  }

  return planes
}

/**
 * Test sphere (x, y, z, guardRadius) against 6 inward-facing normalized frustum planes.
 */
export function isSphereInFrustum(planes, x, y, z, guardRadius) {
  for (let i = 0; i < 24; i += 4) {
    if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -guardRadius) {
      return false
    }
  }
  return true
}

/**
 * Fast conservative vertical-segment frustum test for (x, y in [minY, maxY], z)
 * before sampling terrain height sampleH(x, z).
 */
export function isXZColumnInFrustum(planes, x, z, minY, maxY, guardRadius) {
  for (let i = 0; i < 24; i += 4) {
    const ny = planes[i + 1]
    const bestY = ny >= 0 ? maxY : minY
    if (planes[i] * x + ny * bestY + planes[i + 2] * z + planes[i + 3] < -guardRadius) {
      return false
    }
  }
  return true
}

/**
 * Write a column-major 4x4 Y-rotated uniform-scaled TRS matrix directly into a Float32Array
 * in 2 trig calls + 2 multiplies (zero Object3D / Euler / Quaternion allocations).
 */
export function writeInstanceTRS(matrixArray, instanceIndex, x, y, z, rotY, scale) {
  const c = Math.cos(rotY) * scale
  const s = Math.sin(rotY) * scale
  const base = instanceIndex * 16

  matrixArray[base] = c
  matrixArray[base + 1] = 0
  matrixArray[base + 2] = -s
  matrixArray[base + 3] = 0

  matrixArray[base + 4] = 0
  matrixArray[base + 5] = scale
  matrixArray[base + 6] = 0
  matrixArray[base + 7] = 0

  matrixArray[base + 8] = s
  matrixArray[base + 9] = 0
  matrixArray[base + 10] = c
  matrixArray[base + 11] = 0

  matrixArray[base + 12] = x
  matrixArray[base + 13] = y
  matrixArray[base + 14] = z
  matrixArray[base + 15] = 1
}

const RING_SPECS = [
  {
    ringId: 0,
    step: INNER_CELL_STEP,
    minRadius: 0,
    maxRadius: INNER_RING_RADIUS,
    scaleMult: INNER_SCALE_BOOST,
    thinByDistance: false,
  },
  {
    ringId: 1,
    step: OUTER_CELL_STEP,
    minRadius: INNER_RING_RADIUS,
    maxRadius: OUTER_RING_RADIUS,
    scaleMult: OUTER_SCALE_COMP,
    thinByDistance: true,
  },
]

/**
 * Evaluate and tightly compact visible world-locked concentric ring grass & wildflower tufts
 * directly into pre-allocated InstancedMesh matrix & color Float32Arrays.
 */
export function packHorizonGrassRings({
  camX,
  camZ,
  sampleH,
  matrixArray,
  colorArray = null,
  maxInstances = MAX_GRASS_INSTANCES,
  frustumPlanes = null,
  guardBand = FRUSTUM_GUARD_BAND,
  cullingEnabled = true,
  isHorizonOccluded = null,
  heightCache = null,
  outRecords = null,
}) {
  let visibleCount = 0
  let candidateTotal = 0
  let culledCount = 0

  const colMinY = MIN_MEADOW_ELEVATION - 0.5
  const colMaxY = MAX_MEADOW_ELEVATION + 3.0
  const colGuard = guardBand + 2.8

  for (let rIdx = 0; rIdx < RING_SPECS.length; rIdx++) {
    if (visibleCount >= maxInstances) break

    const spec = RING_SPECS[rIdx]
    const { ringId, step, minRadius, maxRadius, scaleMult, thinByDistance } = spec
    const minRadiusSq = minRadius * minRadius
    const maxRadiusSq = maxRadius * maxRadius
    const chordPad = step * 1.42

    const minIz = Math.floor((camZ - maxRadius) / step)
    const maxIz = Math.floor((camZ + maxRadius) / step)

    for (let iz = minIz; iz <= maxIz; iz++) {
      if (visibleCount >= maxInstances) break

      // Circular row chord bound skips corner cells outside the outer circle
      const rowZMin = iz * step
      const rowZMax = rowZMin + step
      const dzClosest = camZ < rowZMin ? rowZMin - camZ : camZ > rowZMax ? camZ - rowZMax : 0
      const remSq = maxRadiusSq - dzClosest * dzClosest
      if (remSq < 0) continue
      const halfSpanX = Math.sqrt(remSq) + chordPad
      const minIx = Math.floor((camX - halfSpanX) / step)
      const maxIx = Math.floor((camX + halfSpanX) / step)

      for (let ix = minIx; ix <= maxIx; ix++) {
        if (visibleCount >= maxInstances) break

        // 1. 100% world-locked deterministic position inside world cell (ix, iz)
        const x = (ix + 0.1 + 0.8 * cellHash(ix, iz, 1, ringId)) * step
        const z = (iz + 0.1 + 0.8 * cellHash(ix, iz, 2, ringId)) * step

        // 2. Radial ring membership around camera
        const dx = x - camX
        const dz = z - camZ
        const distSq = dx * dx + dz * dz
        if (distSq > maxRadiusSq || (minRadius > 0 && distSq <= minRadiusSq)) continue

        // 3. Smooth deterministic outer-ring distance thinning (1.0 -> 0.15)
        if (thinByDistance) {
          const keepProb = computeOuterThinningFactor(Math.sqrt(distSq))
          if (cellHash(ix, iz, 8, ringId) > keepProb) continue
        }

        // 4. Fast vertical-column frustum pre-filter before FBM & terrain height lookup
        if (
          frustumPlanes &&
          !isXZColumnInFrustum(frustumPlanes, x, z, colMinY, colMaxY, colGuard)
        ) {
          continue
        }

        // 5. Organic world-locked FBM meadow clumping
        const density = meadowFbm2D(x * 0.018 + 3.1, z * 0.018 - 1.7, 3, 303)
        if (cellHash(ix, iz, 3, ringId) > density * 1.18) continue

        // 6. Cached world-locked terrain height & meadow elevation gate (2.2 m .. 145 m)
        const y = heightCache
          ? heightCache.sample(ringId, ix, iz, x, z, sampleH)
          : sampleH(x, z)
        if (y < MIN_MEADOW_ELEVATION || y > MAX_MEADOW_ELEVATION) continue

        // 7. 100% world-locked deterministic scale, yaw, wildflower & tint
        const baseScale = 0.72 + cellHash(ix, iz, 4, ringId) * 1.18
        const scale = baseScale * scaleMult

        // 8. Exact 3D frustum test with generous 6 m shadow/edge guard band
        if (
          frustumPlanes &&
          !isSphereInFrustum(frustumPlanes, x, y + scale * 0.5, z, guardBand + scale * 0.5)
        ) {
          continue
        }

        candidateTotal++

        // 9. Radial 180 x 48 terrain horizon occlusion test against blade top
        if (cullingEnabled && isHorizonOccluded && isHorizonOccluded(x, z, y + scale * 0.95)) {
          culledCount++
          continue
        }

        // 10. Tight compaction into 0 .. visibleCount - 1
        const rotY = cellHash(ix, iz, 5, ringId) * TAU
        const isWildflower = cellHash(ix, iz, 6, ringId) > 0.92
        const tint = cellHash(ix, iz, 7, ringId)

        let r
        let g
        let b
        if (isWildflower) {
          if (tint > 0.5) {
            r = 0.96
            g = 0.72
            b = 0.16
          } else {
            r = 0.62
            g = 0.56
            b = 0.96
          }
        } else {
          const shade = 0.78 + tint * 0.36
          r = 0.76 * shade
          g = 0.98 * shade
          b = 0.72 * shade
        }

        writeInstanceTRS(matrixArray, visibleCount, x, y, z, rotY, scale)

        if (colorArray) {
          const cBase = visibleCount * 3
          colorArray[cBase] = r
          colorArray[cBase + 1] = g
          colorArray[cBase + 2] = b
        }

        if (outRecords) {
          outRecords.push({
            key: `${ringId}:${ix}:${iz}`,
            ringId,
            ix,
            iz,
            index: visibleCount,
            x,
            y,
            z,
            scale,
            rotY,
            r,
            g,
            b,
            isWildflower,
          })
        }

        visibleCount++
      }
    }
  }

  return {
    visibleCount,
    candidateTotal,
    culledCount,
  }
}
