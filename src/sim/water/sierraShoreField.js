/**
 * Sierra shoreline & current field for street-level rivers, canals, lakes and ponds.
 *
 * The Matrix streams OpenFreeMap water polygons with no bathymetry or flow data. When Sierra
 * water is enabled, each city tile lazily rasterizes its polygons into a small RGBA8 field
 * (pure CPU, zero network, never built in Classic mode):
 *
 *   R  signed distance to the nearest bank (metres, piecewise-linear, exact within ~2.5 texels)
 *   G  representative maximum depth of the water body (sqrt-encoded, 0..40 m)
 *   B  current along tile east  (m/s, 0.5 +/- v / 4)
 *   A  current along tile south (m/s, 0.5 +/- v / 4)
 *
 * Shaders turn this into a shelving bank profile (shallow clear margins, deep centre), a
 * swash line at the waterline and a bank-parallel current for flow-map advection. The depth
 * profile and the bank-parallel current are approximations inspired by the Sierra Water river
 * model (https://patch.gg/rehan/sierra-water, MIT); the raster itself is original to The Matrix.
 */

export const SHORE_FIELD_SIZE = 192
export const SHORE_SD_MIN = -6
export const SHORE_SD_MAX = 42
export const SHORE_DEPTH_MAX = 40
export const SHORE_FLOW_MAX = 2

// Water body kinds.
export const WATER_KIND_RIVER = 0
export const WATER_KIND_LAKE = 1
export const WATER_KIND_POND = 2
export const WATER_KIND_POOL = 3
export const WATER_KIND_OTHER = 4

const FLOWING_CLASSES = new Set(['river', 'canal', 'stream', 'ditch', 'drain'])
const LAKE_CLASSES = new Set(['lake', 'reservoir', 'basin', 'lagoon'])

/** Map an OpenMapTiles water `class` to a Sierra water kind. */
export function classifyWaterKind(cls) {
  const c = String(cls || '').toLowerCase()
  if (FLOWING_CLASSES.has(c)) return WATER_KIND_RIVER
  if (LAKE_CLASSES.has(c)) return WATER_KIND_LAKE
  if (c === 'pond') return WATER_KIND_POND
  if (c === 'swimming_pool' || c === 'fountain') return WATER_KIND_POOL
  return WATER_KIND_OTHER
}

// Piecewise-linear distance encoding: fine 8 cm steps across the waterline band
// [SHORE_SD_MIN, SHORE_SD_KNEE] (exact under bilinear filtering for straight banks), coarse
// steps offshore where only the shelving depth profile reads it.
export const SHORE_SD_KNEE = 10
export const SHORE_ENC_KNEE = 0.75

/** Encode a signed bank distance (metres) into an 8-bit value. */
export function encodeShoreDistance(sd) {
  const d = Math.max(SHORE_SD_MIN, Math.min(SHORE_SD_MAX, sd))
  const e =
    d <= SHORE_SD_KNEE
      ? ((d - SHORE_SD_MIN) / (SHORE_SD_KNEE - SHORE_SD_MIN)) * SHORE_ENC_KNEE
      : SHORE_ENC_KNEE + ((d - SHORE_SD_KNEE) / (SHORE_SD_MAX - SHORE_SD_KNEE)) * (1 - SHORE_ENC_KNEE)
  return Math.max(0, Math.min(255, Math.round(e * 255)))
}

/** Decode (CPU mirror of the shader) a filtered R value in [0, 1] back to metres. */
export function decodeShoreDistance(r) {
  if (r <= SHORE_ENC_KNEE) return SHORE_SD_MIN + (r / SHORE_ENC_KNEE) * (SHORE_SD_KNEE - SHORE_SD_MIN)
  return SHORE_SD_KNEE + ((r - SHORE_ENC_KNEE) / (1 - SHORE_ENC_KNEE)) * (SHORE_SD_MAX - SHORE_SD_KNEE)
}

export function encodeDepth(depth) {
  const d = Math.max(0, Math.min(SHORE_DEPTH_MAX, depth))
  return Math.round(Math.sqrt(d / SHORE_DEPTH_MAX) * 255)
}

export function decodeDepth(g) {
  return g * g * SHORE_DEPTH_MAX
}

function encodeFlow(v) {
  const c = Math.max(-SHORE_FLOW_MAX, Math.min(SHORE_FLOW_MAX, v))
  return Math.max(0, Math.min(255, Math.round((0.5 + c / (2 * SHORE_FLOW_MAX)) * 255)))
}

/** Shelving bank profile used by the shader: depth from bank distance & body depth. */
export function bankDepth(sd, maxDepth) {
  const shelf = 1 + 3.5 * maxDepth
  return maxDepth * (1 - Math.exp(-Math.max(0, sd) / shelf))
}

/** Signed polygon area (tile metres²) and perimeter of a flat [u0, v0, u1, v1, ...] ring. */
function ringMetrics(ring, scale) {
  let area = 0
  let perim = 0
  const n = ring.length / 2
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[2 * i] * scale
    const yi = ring[2 * i + 1] * scale
    const xj = ring[2 * j] * scale
    const yj = ring[2 * j + 1] * scale
    area += xj * yi - xi * yj
    perim += Math.hypot(xi - xj, yi - yj)
  }
  return { area: area * 0.5, perim }
}

/**
 * Estimate per-body hydraulic properties: representative width & depth, principal channel axis
 * and downstream sign (from optional elevations at the two axis ends).
 */
export function describeWaterBody(poly, tileMeters, elevAtUV = null) {
  const outer = poly.rings[0]
  let area = 0
  let perim = 0
  for (let r = 0; r < poly.rings.length; r++) {
    const m = ringMetrics(poly.rings[r], tileMeters)
    area += r === 0 ? Math.abs(m.area) : -Math.abs(m.area)
    perim += m.perim
  }
  area = Math.max(1, area)
  const width = Math.max(2, (2 * area) / Math.max(1, perim))

  // Principal axis of the outer ring (tile uv space, isotropic metres).
  const n = outer.length / 2
  let mx = 0
  let my = 0
  for (let i = 0; i < n; i++) {
    mx += outer[2 * i]
    my += outer[2 * i + 1]
  }
  mx /= n
  my /= n
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (let i = 0; i < n; i++) {
    const dx = outer[2 * i] - mx
    const dy = outer[2 * i + 1] - my
    sxx += dx * dx
    syy += dy * dy
    sxy += dx * dy
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  let ax = Math.cos(angle)
  let ay = Math.sin(angle)
  const tr = sxx + syy
  const det = sxx * syy - sxy * sxy
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det))
  const l1 = tr / 2 + disc
  const l2 = Math.max(1e-12, tr / 2 - disc)
  const elongation = Math.sqrt(l1 / l2)

  let confident = false
  if (poly.kind === WATER_KIND_RIVER && typeof elevAtUV === 'function') {
    let lo = Infinity
    let hi = -Infinity
    let loIdx = 0
    let hiIdx = 0
    for (let i = 0; i < n; i++) {
      const pr = (outer[2 * i] - mx) * ax + (outer[2 * i + 1] - my) * ay
      if (pr < lo) {
        lo = pr
        loIdx = i
      }
      if (pr > hi) {
        hi = pr
        hiIdx = i
      }
    }
    const eLo = elevAtUV(outer[2 * loIdx], outer[2 * loIdx + 1])
    const eHi = elevAtUV(outer[2 * hiIdx], outer[2 * hiIdx + 1])
    if (Number.isFinite(eLo) && Number.isFinite(eHi) && Math.abs(eHi - eLo) >= 0.5) {
      confident = true
      // Flow runs downhill: from the higher end towards the lower end.
      if (eHi > eLo) {
        ax = -ax
        ay = -ay
      }
    }
  }
  if (!confident && ax * 1 + ay * 0.37 < 0) {
    // Flat or unknown gradient: a fixed global preference keeps adjacent tiles consistent.
    ax = -ax
    ay = -ay
  }

  let maxDepth
  let speed = 0
  switch (poly.kind) {
    case WATER_KIND_RIVER:
      maxDepth = Math.max(1, Math.min(14, 0.8 + 0.045 * width))
      speed = 0.6 * Math.max(0.6, Math.min(1.5, width / 40)) * (confident ? 1 : 0.5) * (elongation > 2.5 ? 1 : 0.4)
      break
    case WATER_KIND_LAKE:
      maxDepth = Math.max(2.5, Math.min(30, 1.5 + 0.012 * Math.sqrt(area)))
      break
    case WATER_KIND_POND:
      maxDepth = Math.max(1, Math.min(3, 0.8 + 0.01 * Math.sqrt(area)))
      break
    case WATER_KIND_POOL:
      maxDepth = 1.6
      break
    default:
      maxDepth = Math.max(1.5, Math.min(8, 0.06 * width + 1))
  }
  return { area, width, maxDepth, speed, axis: [ax, ay], elongation, confident }
}

/**
 * Rasterize water polygons into the RGBA8 Sierra shore field.
 * @param {{ rings: Float32Array[], kind: number }[]} polys  rings as flat tile-uv [u0, v0, ...]
 * @param {{ size?: number, tileMeters: number, elevAtUV?: (u: number, v: number) => number }} opts
 */
export function buildSierraShoreField(polys, { size = SHORE_FIELD_SIZE, tileMeters, elevAtUV = null } = {}) {
  const W = size
  const N = W * W
  const mpp = (tileMeters || 1) / W
  const data = new Uint8Array(N * 4)
  const inside = new Int16Array(N).fill(-1)
  const dist = new Float32Array(N).fill(Infinity)
  const src = new Int16Array(N).fill(-1)
  const bodies = []

  // 1. Even-odd scanline fill at texel centres, per polygon (holes respected).
  const rowX = Array.from({ length: W }, () => [])
  for (let p = 0; p < polys.length && p < 32000; p++) {
    const poly = polys[p]
    bodies.push(describeWaterBody(poly, tileMeters, elevAtUV))
    let rMin = W
    let rMax = -1
    for (const ring of poly.rings) {
      const n = ring.length / 2
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const x0 = ring[2 * j] * W
        const y0 = ring[2 * j + 1] * W
        const x1 = ring[2 * i] * W
        const y1 = ring[2 * i + 1] * W
        if (y0 === y1) continue
        const yLo = Math.min(y0, y1)
        const yHi = Math.max(y0, y1)
        const jStart = Math.max(0, Math.ceil(yLo - 0.5))
        const jEnd = Math.min(W - 1, Math.ceil(yHi - 0.5) - 1)
        for (let r = jStart; r <= jEnd; r++) {
          const yc = r + 0.5
          rowX[r].push(x0 + ((yc - y0) * (x1 - x0)) / (y1 - y0))
        }
        if (jStart < rMin) rMin = jStart
        if (jEnd > rMax) rMax = jEnd
      }
    }
    for (let r = Math.max(0, rMin); r <= Math.min(W - 1, rMax); r++) {
      const xs = rowX[r]
      if (xs.length < 2) {
        xs.length = 0
        continue
      }
      xs.sort((a, b) => a - b)
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil(xs[k] - 0.5))
        const c1 = Math.min(W - 1, Math.ceil(xs[k + 1] - 0.5) - 1)
        for (let c = c0; c <= c1; c++) inside[r * W + c] = p
      }
      xs.length = 0
    }
  }

  // 2. Exact Euclidean distance to the banks for texels within ~2.5 texels of an edge.
  const CELL = 8
  const G = Math.ceil(W / CELL)
  const buckets = Array.from({ length: G * G }, () => [])
  const segs = []
  const segPoly = []
  for (let p = 0; p < polys.length && p < 32000; p++) {
    for (const ring of polys[p].rings) {
      const n = ring.length / 2
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const u0 = ring[2 * j]
        const v0 = ring[2 * j + 1]
        const u1 = ring[2 * i]
        const v1 = ring[2 * i + 1]
        // MVT clips polygons on the buffered tile rectangle: those edges are not banks.
        if (
          (u0 <= 0.001 && u1 <= 0.001) ||
          (u0 >= 0.999 && u1 >= 0.999) ||
          (v0 <= 0.001 && v1 <= 0.001) ||
          (v0 >= 0.999 && v1 >= 0.999)
        ) {
          continue
        }
        const x0 = u0 * W
        const y0 = v0 * W
        const x1 = u1 * W
        const y1 = v1 * W
        const s = segs.length / 4
        segs.push(x0, y0, x1, y1)
        segPoly.push(p)
        const pad = 2.5
        const gx0 = Math.max(0, Math.floor((Math.min(x0, x1) - pad) / CELL))
        const gx1 = Math.min(G - 1, Math.floor((Math.max(x0, x1) + pad) / CELL))
        const gy0 = Math.max(0, Math.floor((Math.min(y0, y1) - pad) / CELL))
        const gy1 = Math.min(G - 1, Math.floor((Math.max(y0, y1) + pad) / CELL))
        for (let gy = gy0; gy <= gy1; gy++) {
          for (let gx = gx0; gx <= gx1; gx++) buckets[gy * G + gx].push(s)
        }
      }
    }
  }
  for (let gy = 0; gy < G; gy++) {
    for (let gx = 0; gx < G; gx++) {
      const list = buckets[gy * G + gx]
      if (list.length === 0) continue
      const yEnd = Math.min(W, (gy + 1) * CELL)
      const xEnd = Math.min(W, (gx + 1) * CELL)
      for (let r = gy * CELL; r < yEnd; r++) {
        const py = r + 0.5
        for (let c = gx * CELL; c < xEnd; c++) {
          const px = c + 0.5
          let best = Infinity
          let bestPoly = -1
          for (let k = 0; k < list.length; k++) {
            const o = list[k] * 4
            const ax = segs[o]
            const ay = segs[o + 1]
            const bx = segs[o + 2] - ax
            const by = segs[o + 3] - ay
            const len2 = bx * bx + by * by
            let t = len2 > 0 ? ((px - ax) * bx + (py - ay) * by) / len2 : 0
            t = t < 0 ? 0 : t > 1 ? 1 : t
            const dx = px - (ax + bx * t)
            const dy = py - (ay + by * t)
            const d2 = dx * dx + dy * dy
            if (d2 < best) {
              best = d2
              bestPoly = segPoly[list[k]]
            }
          }
          if (best <= 6.25) {
            const i = r * W + c
            dist[i] = Math.sqrt(best)
            src[i] = bestPoly
          }
        }
      }
    }
  }

  // 3. Two-pass 8-neighbour chamfer from the exact seeds (texel units), carrying the source body.
  const D1 = 1
  const D2 = Math.SQRT2
  for (let r = 0; r < W; r++) {
    for (let c = 0; c < W; c++) {
      const i = r * W + c
      let d = dist[i]
      let s = src[i]
      if (c > 0 && dist[i - 1] + D1 < d) {
        d = dist[i - 1] + D1
        s = src[i - 1]
      }
      if (r > 0) {
        if (dist[i - W] + D1 < d) {
          d = dist[i - W] + D1
          s = src[i - W]
        }
        if (c > 0 && dist[i - W - 1] + D2 < d) {
          d = dist[i - W - 1] + D2
          s = src[i - W - 1]
        }
        if (c < W - 1 && dist[i - W + 1] + D2 < d) {
          d = dist[i - W + 1] + D2
          s = src[i - W + 1]
        }
      }
      dist[i] = d
      src[i] = s
    }
  }
  for (let r = W - 1; r >= 0; r--) {
    for (let c = W - 1; c >= 0; c--) {
      const i = r * W + c
      let d = dist[i]
      let s = src[i]
      if (c < W - 1 && dist[i + 1] + D1 < d) {
        d = dist[i + 1] + D1
        s = src[i + 1]
      }
      if (r < W - 1) {
        if (dist[i + W] + D1 < d) {
          d = dist[i + W] + D1
          s = src[i + W]
        }
        if (c < W - 1 && dist[i + W + 1] + D2 < d) {
          d = dist[i + W + 1] + D2
          s = src[i + W + 1]
        }
        if (c > 0 && dist[i + W - 1] + D2 < d) {
          d = dist[i + W - 1] + D2
          s = src[i + W - 1]
        }
      }
      dist[i] = d
      src[i] = s
    }
  }

  // 4. Signed distance (metres) and per-texel body.
  const sdM = new Float32Array(N)
  const body = new Int16Array(N)
  for (let i = 0; i < N; i++) {
    const inBody = inside[i]
    const d = Number.isFinite(dist[i]) ? dist[i] * mpp : SHORE_SD_MAX
    sdM[i] = inBody >= 0 ? d : -d
    body[i] = inBody >= 0 ? inBody : src[i]
  }

  // 5. Bank-parallel current: perpendicular to the distance gradient, aligned downstream.
  const flowU = new Float32Array(N)
  const flowV = new Float32Array(N)
  for (let r = 0; r < W; r++) {
    for (let c = 0; c < W; c++) {
      const i = r * W + c
      const b = body[i]
      if (b < 0 || inside[i] < 0) continue
      const info = bodies[b]
      if (!info || info.speed <= 0) continue
      const gx = sdM[r * W + Math.min(W - 1, c + 1)] - sdM[r * W + Math.max(0, c - 1)]
      const gy = sdM[Math.min(W - 1, r + 1) * W + c] - sdM[Math.max(0, r - 1) * W + c]
      let tx = -gy
      let ty = gx
      const tl = Math.hypot(tx, ty)
      if (tl < 1e-6) {
        tx = info.axis[0]
        ty = info.axis[1]
      } else {
        tx /= tl
        ty /= tl
        if (tx * info.axis[0] + ty * info.axis[1] < 0) {
          tx = -tx
          ty = -ty
        }
      }
      // Faster mid-channel, slack water at the banks.
      const half = Math.max(1, info.width * 0.5)
      const profile = Math.sqrt(Math.min(1, Math.max(0, sdM[i]) / half))
      flowU[i] = tx * info.speed * profile
      flowV[i] = ty * info.speed * profile
    }
  }
  // Light 3x3 smoothing removes sign noise at bend apexes (cancelling to slack water).
  const smoothU = new Float32Array(N)
  const smoothV = new Float32Array(N)
  for (let r = 0; r < W; r++) {
    for (let c = 0; c < W; c++) {
      let su = 0
      let sv = 0
      let cnt = 0
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr
        if (rr < 0 || rr >= W) continue
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc
          if (cc < 0 || cc >= W) continue
          const j = rr * W + cc
          su += flowU[j]
          sv += flowV[j]
          cnt++
        }
      }
      smoothU[r * W + c] = su / cnt
      smoothV[r * W + c] = sv / cnt
    }
  }

  let waterTexels = 0
  for (let i = 0; i < N; i++) {
    const b = body[i]
    const info = b >= 0 ? bodies[b] : null
    const o = i * 4
    data[o] = encodeShoreDistance(sdM[i])
    data[o + 1] = encodeDepth(info ? info.maxDepth : 3)
    data[o + 2] = encodeFlow(smoothU[i])
    data[o + 3] = encodeFlow(smoothV[i])
    if (inside[i] >= 0) waterTexels++
  }
  return { data, size: W, metersPerTexel: mpp, waterTexels, bodies }
}
