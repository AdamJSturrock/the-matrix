import * as THREE from 'three/webgpu'
import { HALO_START_M, HALO_FULL_M } from './streetlightLod.js'
import {
  Fn,
  attribute,
  cameraPosition,
  clamp,
  float,
  mix,
  positionWorld,
  smoothstep,
  uniform,
  varying,
  vec3,
} from 'three/tsl'
import { DEG2RAD, R_EARTH, TAU, latLonAltToECEF } from '../../core/constants.js'

export const LAMP_POLE_HEIGHT_M = 6.2
export const LAMP_SPACING_METERS = 42.0
export const LAMP_SHOULDER_EXTRA_OFFSET_M = 1.4
export const LAMP_MIN_SEPARATION_M = 18.0
export const LAMP_DEFAULT_ZOOM = 14

export const LAMP_ROAD_HALF_WIDTHS = Object.freeze({
  primary: 5.5,
  secondary: 4.0,
  tertiary: 3.0,
  residential: 2.75,
  minor: 2.75,
  living_street: 2.5,
})

const LAMP_ROAD_PRIORITY = Object.freeze({
  primary: 0,
  secondary: 1,
  tertiary: 2,
  residential: 3,
  minor: 4,
  living_street: 5,
})

function tileUVToLatLon(z, tx, ty, u, v) {
  const n = 1 << z
  const lonDeg = ((tx + u) / n) * 360 - 180
  const mercY = Math.PI * (1 - (2 * (ty + v)) / n)
  const latDeg = (Math.atan(Math.sinh(mercY)) * 180) / Math.PI
  return { latDeg, lonDeg }
}

function hashSeed(a, b) {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453
  return s - Math.floor(s)
}

/**
 * Push a 4-sided tapered vertical prism segment (8 tris) with clean outward flat normals.
 */
function pushVerticalPrism(out, y0, y1, r0, r1, color) {
  const { pos, nrm, col, idx } = out
  const corners = [
    [1, 0],
    [0, -1],
    [-1, 0],
    [0, 1],
  ]
  const [cr, cg, cb] = color

  for (let side = 0; side < 4; side++) {
    const [ax, az] = corners[side]
    const [bx, bz] = corners[(side + 1) & 3]

    const p0x = ax * r0
    const p0z = az * r0
    const p1x = bx * r0
    const p1z = bz * r0
    const p2x = bx * r1
    const p2z = bz * r1
    const p3x = ax * r1
    const p3z = az * r1

    // Outward normal: (p1 - p0) x (p3 - p0)
    const e1x = p1x - p0x
    const e1y = 0
    const e1z = p1z - p0z
    const e2x = p3x - p0x
    const e2y = y1 - y0
    const e2z = p3z - p0z
    let nx = e1y * e2z - e1z * e2y
    let ny = e1z * e2x - e1x * e2z
    let nz = e1x * e2y - e1y * e2x
    const nLen = Math.hypot(nx, ny, nz) || 1
    nx /= nLen
    ny /= nLen
    nz /= nLen

    const base = pos.length / 3
    pos.push(p0x, y0, p0z, p1x, y0, p1z, p2x, y1, p2z, p3x, y1, p3z)
    for (let k = 0; k < 4; k++) {
      nrm.push(nx, ny, nz)
      col.push(cr, cg, cb)
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
}

/**
 * Push an oriented box / swept beam between two cross-sections along +X (8 side tris + optional end caps).
 */
function pushSweptBoxX(out, x0, y0, hw0, hh0, x1, y1, hw1, hh1, color, capStart, capEnd) {
  const { pos, nrm, col, idx } = out
  const [cr, cg, cb] = color

  // Cross-section vertices in CCW order when looking from +X toward -X:
  // 0: (-hw, -hh), 1: (+hw, -hh), 2: (+hw, +hh), 3: (-hw, +hh) in (z, y)
  const ring0 = [
    [x0, y0 - hh0, -hw0],
    [x0, y0 - hh0, hw0],
    [x0, y0 + hh0, hw0],
    [x0, y0 + hh0, -hw0],
  ]
  const ring1 = [
    [x1, y1 - hh1, -hw1],
    [x1, y1 - hh1, hw1],
    [x1, y1 + hh1, hw1],
    [x1, y1 + hh1, -hw1],
  ]

  const pushQuad = (a, b, c, d) => {
    const e1x = b[0] - a[0]
    const e1y = b[1] - a[1]
    const e1z = b[2] - a[2]
    const e2x = d[0] - a[0]
    const e2y = d[1] - a[1]
    const e2z = d[2] - a[2]
    let nx = e1y * e2z - e1z * e2y
    let ny = e1z * e2x - e1x * e2z
    let nz = e1x * e2y - e1y * e2x
    const nLen = Math.hypot(nx, ny, nz) || 1
    nx /= nLen
    ny /= nLen
    nz /= nLen

    const base = pos.length / 3
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2])
    for (let k = 0; k < 4; k++) {
      nrm.push(nx, ny, nz)
      col.push(cr, cg, cb)
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  // Side faces (outward CCW):
  // Bottom (0->1 along +z, extruded along +x): (r0[0], r1[0], r1[1], r0[1]) -> normal -Y
  pushQuad(ring0[0], ring1[0], ring1[1], ring0[1])
  // +Z side: (r0[1], r1[1], r1[2], r0[2]) -> normal +Z
  pushQuad(ring0[1], ring1[1], ring1[2], ring0[2])
  // Top: (r0[2], r1[2], r1[3], r0[3]) -> normal +Y
  pushQuad(ring0[2], ring1[2], ring1[3], ring0[3])
  // -Z side: (r0[3], r1[3], r1[0], r0[0]) -> normal -Z
  pushQuad(ring0[3], ring1[3], ring1[0], ring0[0])

  if (capStart) {
    // Facing -X: (+Z) x (+Y) = -X
    pushQuad(ring0[0], ring0[1], ring0[2], ring0[3])
  }
  if (capEnd) {
    // Facing +X: (-Z) x (+Y) = +X
    pushQuad(ring1[1], ring1[0], ring1[3], ring1[2])
  }
}

/**
 * Clean low-poly realistic 6.2 m dark charcoal-steel streetlight post + cantilevered arm
 * + cobra-head luminaire hood (~40 tris, grounded strictly at y = 0, cantilevered along +X).
 */
export function buildStreetlightPoleGeometry() {
  const out = { pos: [], nrm: [], col: [], idx: [] }

  // 1) Cast-iron base plinth (y = 0.0 -> 0.58 m) — 8 tris
  pushVerticalPrism(out, 0.0, 0.58, 0.135, 0.095, [0.055, 0.06, 0.068])

  // 2) Tapered dark charcoal-steel shaft (y = 0.58 -> 5.96 m) — 8 tris
  pushVerticalPrism(out, 0.58, 5.96, 0.095, 0.055, [0.078, 0.084, 0.095])

  // 3) Swept cantilevered bracket arm reaching out along +X over the carriageway — 10 tris
  pushSweptBoxX(out, 0.0, 5.82, 0.042, 0.045, 1.32, 6.10, 0.035, 0.036, [0.085, 0.092, 0.104], false, true)

  // 4) Sleek architectural luminaire hood (cobra-head housing, top at y = 6.20 m) — 12 tris
  pushSweptBoxX(out, 1.22, 6.11, 0.12, 0.065, 1.88, 6.13, 0.17, 0.07, [0.105, 0.112, 0.125], true, true)

  // Cap top of vertical shaft (y = 5.96) — 2 tris (total = 40 tris)
  const capBase = out.pos.length / 3
  const rTop = 0.055
  out.pos.push(rTop, 5.96, 0, 0, 5.96, -rTop, -rTop, 5.96, 0, 0, 5.96, rTop)
  for (let k = 0; k < 4; k++) {
    out.nrm.push(0, 1, 0)
    out.col.push(0.085, 0.092, 0.104)
  }
  out.idx.push(capBase, capBase + 1, capBase + 2, capBase, capBase + 2, capBase + 3)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.nrm, 3))
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(out.col, 3))
  geo.setIndex(new THREE.Uint16BufferAttribute(out.idx, 1))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

/**
 * Compact glowing luminaire bulb + downward warm light-pool cone + subtle ground pool
 * (~36 tris, grounded at y >= 0.05, luminaire bulb top at y = 6.14 m).
 */
export function buildStreetlightGlowGeometry() {
  const pos = []
  const nrm = []
  const glowRole = [] // 1.0 = hot incandescent luminaire core, 0.0 = soft warm light cone/pool
  const glowAlpha = []
  const idx = []

  const cx = 1.56
  const cz = 0.0

  // 1) Compact glowing luminaire optical bulb under the hood (y = 5.94 .. 6.14 m, 12 tris)
  const bulbSides = 6
  const bulbTopIdx = pos.length / 3
  pos.push(cx, 6.14, cz)
  nrm.push(0, 1, 0)
  glowRole.push(1.0)
  glowAlpha.push(0.95)

  const bulbBotIdx = pos.length / 3
  pos.push(cx, 5.92, cz)
  nrm.push(0, -1, 0)
  glowRole.push(1.0)
  glowAlpha.push(1.0)

  const bulbRingStart = pos.length / 3
  const rxBulb = 0.25
  const rzBulb = 0.14
  for (let k = 0; k < bulbSides; k++) {
    const ang = (k / bulbSides) * TAU
    const ca = Math.cos(ang)
    const sa = Math.sin(ang)
    pos.push(cx + ca * rxBulb, 6.03, cz + sa * rzBulb)
    nrm.push(ca, 0, sa)
    glowRole.push(1.0)
    glowAlpha.push(0.92)
  }
  for (let k = 0; k < bulbSides; k++) {
    const kn = (k + 1) % bulbSides
    idx.push(bulbTopIdx, bulbRingStart + kn, bulbRingStart + k)
    idx.push(bulbBotIdx, bulbRingStart + k, bulbRingStart + kn)
  }

  // 2) Downward warm volumetric light-pool cone (y = 5.98 m -> y = 0.06 m, 8-sided open frustum = 16 tris)
  const coneSides = 8
  const rTopCone = 0.24
  const rBotCone = 3.35
  const yTopCone = 5.98
  const yBotCone = 0.06
  const coneStart = pos.length / 3

  for (let k = 0; k < coneSides; k++) {
    const ang = (k / coneSides) * TAU
    const ca = Math.cos(ang)
    const sa = Math.sin(ang)

    // Top ring vertex
    pos.push(cx + ca * rTopCone, yTopCone, cz + sa * rTopCone)
    nrm.push(ca, 0.35, sa)
    glowRole.push(0.18)
    glowAlpha.push(0.26)

    // Bottom skirt vertex (fades cleanly to 0 alpha near ground)
    pos.push(cx + ca * rBotCone, yBotCone, cz + sa * rBotCone)
    nrm.push(ca, 0.35, sa)
    glowRole.push(0.0)
    glowAlpha.push(0.0)
  }
  for (let k = 0; k < coneSides; k++) {
    const kn = (k + 1) % coneSides
    const t0 = coneStart + k * 2
    const b0 = t0 + 1
    const t1 = coneStart + kn * 2
    const b1 = t1 + 1
    idx.push(t0, b0, b1, t0, b1, t1)
  }

  // 3) Soft warm pavement light-pool disc at y = 0.08 m (8 tris)
  const poolCenterIdx = pos.length / 3
  pos.push(cx, 0.08, cz)
  nrm.push(0, 1, 0)
  glowRole.push(0.0)
  glowAlpha.push(0.28)

  const poolRingStart = pos.length / 3
  const poolRadius = 3.55
  for (let k = 0; k < coneSides; k++) {
    const ang = (k / coneSides) * TAU
    pos.push(cx + Math.cos(ang) * poolRadius, 0.08, cz + Math.sin(ang) * poolRadius)
    nrm.push(0, 1, 0)
    glowRole.push(0.0)
    glowAlpha.push(0.0)
  }
  for (let k = 0; k < coneSides; k++) {
    const kn = (k + 1) % coneSides
    idx.push(poolCenterIdx, poolRingStart + kn, poolRingStart + k)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  geo.setAttribute('aGlowRole', new THREE.Float32BufferAttribute(glowRole, 1))
  geo.setAttribute('aGlowAlpha', new THREE.Float32BufferAttribute(glowAlpha, 1))
  geo.setIndex(new THREE.Uint16BufferAttribute(idx, 1))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

/**
 * Shared dark charcoal-steel PBR material for instanced streetlight poles.
 */
export function createStreetlightPoleMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.44,
    metalness: 0.72,
  })
  const vColor = varying(attribute('aColor', 'vec3'))
  mat.colorNode = vColor
  return mat
}

/**
 * Shared additive warm amber-gold luminaire glow & light-cone material driven by uNightGlow (0..1).
 */
export function createStreetlightGlowMaterial(uNightGlow = uniform(0)) {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

  const vGlowRole = varying(attribute('aGlowRole', 'float'))
  const vGlowAlpha = varying(attribute('aGlowAlpha', 'float'))

  mat.colorNode = Fn(() => {
    const amberCone = vec3(1.0, 0.66, 0.26)
    const warmCore = vec3(1.0, 0.93, 0.74)
    const baseCol = mix(amberCone, warmCore, vGlowRole)
    const intensity = mix(float(0.85), float(2.15), vGlowRole)
    return baseCol.mul(intensity).mul(uNightGlow)
  })()

  mat.opacityNode = Fn(() => {
    const dist = cameraPosition.sub(positionWorld).length()
    const distFade = float(1.0).sub(smoothstep(HALO_START_M, HALO_FULL_M, dist))
    return clamp(vGlowAlpha.mul(uNightGlow).mul(distFade), 0.0, 1.0)
  })()

  return mat
}

/**
 * Deterministically extract streetlight sites every ~42 m along primary/secondary/tertiary/residential
 * road shoulders (`offset = halfWidth + 1.4 m`).
 *
 * @param {object|null} transportLayer - MVT `transportation` layer (or null/undefined)
 * @param {object} tileCtx - `{ tx, ty, zoom=14, tileMeters?, sampleElev?, midGround=0, tideM=0 }`
 * @param {number} [maxPerTile=44]
 * @returns {Array<{ latDeg: number, lonDeg: number, groundElev: number, rotY: number, ecef: {x:number,y:number,z:number} }>}
 */
export function extractStreetlightSites(transportLayer, tileCtx, maxPerTile = 44) {
  if (!transportLayer || !transportLayer.length || !tileCtx || maxPerTile <= 0) {
    return []
  }

  const tx = tileCtx.tx | 0
  const ty = tileCtx.ty | 0
  const zoom = Number.isFinite(tileCtx.zoom) ? tileCtx.zoom : LAMP_DEFAULT_ZOOM
  const sampleElev = typeof tileCtx.sampleElev === 'function' ? tileCtx.sampleElev : null
  const midGround = Number.isFinite(tileCtx.midGround) ? tileCtx.midGround : 0
  const tideM = Number.isFinite(tileCtx.tideM) ? tileCtx.tideM : 0

  const midLL = tileUVToLatLon(zoom, tx, ty, 0.5, 0.5)
  const n = 1 << zoom
  const tileMeters =
    Number.isFinite(tileCtx.tileMeters) && tileCtx.tileMeters > 1
      ? tileCtx.tileMeters
      : ((2 * Math.PI * R_EARTH) / n) * Math.max(0.22, Math.cos(midLL.latDeg * DEG2RAD))
  const invTileMeters = 1 / tileMeters

  // Collect & prioritize arterial/boulevard roads first so main avenues always get streetlamps
  const candidates = []
  for (let i = 0; i < transportLayer.length; i++) {
    const f = transportLayer.feature(i)
    if (!f || f.type !== 2) continue
    const props = f.properties || {}
    if (props.brunnel === 'tunnel') continue
    const cls = props.class
    const halfWidth = LAMP_ROAD_HALF_WIDTHS[cls]
    if (!halfWidth) continue
    candidates.push({
      f,
      cls,
      halfWidth,
      isBridge: props.brunnel === 'bridge',
      priority: LAMP_ROAD_PRIORITY[cls] ?? 9,
      origIdx: i,
    })
  }
  if (candidates.length === 0) return []
  candidates.sort((a, b) => a.priority - b.priority || a.origIdx - b.origIdx)

  const sites = []
  const placedUV = [] // [u, v] for fast spatial deduplication
  const minSepUV2 = (LAMP_MIN_SEPARATION_M * invTileMeters) ** 2

  for (let ci = 0; ci < candidates.length && sites.length < maxPerTile; ci++) {
    const { f, cls, halfWidth, isBridge, origIdx } = candidates[ci]
    const extent = f.extent || 4096
    const invExt = 1 / extent
    const offsetM = halfWidth + LAMP_SHOULDER_EXTRA_OFFSET_M
    const lines = f.loadGeometry()
    if (!lines || lines.length === 0) continue

    const isMajorBoulevard = cls === 'primary' || cls === 'secondary'

    for (let li = 0; li < lines.length && sites.length < maxPerTile; li++) {
      const line = lines[li]
      if (!line || line.length < 2) continue

      const seed = hashSeed(tx * 31.7 + origIdx * 13.1 + li * 5.3, ty * 19.3 + halfWidth * 7.7)
      // Deterministic starting offset (10..26 m) so lamps don't pile directly onto intersection vertices
      let nextDistM = 10.0 + seed * 16.0
      let accumM = 0.0
      let postOrdinal = (origIdx + li) & 1

      for (let k = 0; k < line.length - 1 && sites.length < maxPerTile; k++) {
        const u0 = line[k].x * invExt
        const v0 = line[k].y * invExt
        const u1 = line[k + 1].x * invExt
        const v1 = line[k + 1].y * invExt

        const duM = (u1 - u0) * tileMeters
        const dvM = (v1 - v0) * tileMeters
        const segLenM = Math.hypot(duM, dvM)
        if (segLenM < 0.5) continue

        const txM = duM / segLenM
        const tzM = dvM / segLenM
        // Right-hand perpendicular in (East, South) plane: tangent x Up = (-tzM, txM)
        const rxM = -tzM
        const rzM = txM

        while (accumM + segLenM >= nextDistM && sites.length < maxPerTile) {
          const alongM = nextDistM - accumM
          const frac = alongM / segLenM
          const cu = u0 + (u1 - u0) * frac
          const cv = v0 + (v1 - v0) * frac

          // Stagger opposite sides along major avenues, alternate cleanly along local streets
          const side = isMajorBoulevard
            ? postOrdinal % 2 === 0
              ? 1
              : -1
            : (postOrdinal + (seed > 0.5 ? 1 : 0)) % 2 === 0
              ? 1
              : -1
          postOrdinal++

          const lampU = cu + rxM * side * offsetM * invTileMeters
          const lampV = cv + rzM * side * offsetM * invTileMeters

          if (lampU >= 0.005 && lampU <= 0.995 && lampV >= 0.005 && lampV <= 0.995) {
            let tooClose = false
            for (let pi = 0; pi < placedUV.length; pi++) {
              const pdu = lampU - placedUV[pi][0]
              const pdv = lampV - placedUV[pi][1]
              if (pdu * pdu + pdv * pdv < minSepUV2) {
                tooClose = true
                break
              }
            }

            if (!tooClose) {
              const ll = tileUVToLatLon(zoom, tx, ty, lampU, lampV)
              const rawElev = sampleElev ? sampleElev(ll.latDeg, ll.lonDeg) : midGround
              const groundElev = isBridge ? Math.max(tideM, rawElev) + 2.15 : Math.max(0, rawElev)
              // Plant pole flush on top of raised sidewalk (+0.50 m above terrain) or bridge deck
              const lampAlt = isBridge ? groundElev : groundElev + 0.50
              const ecef = latLonAltToECEF(ll.latDeg, ll.lonDeg, lampAlt)

              // Orient cantilevered arm (+X) inward toward the road carriageway centerline:
              // Column 0 in ENU matrix is east * cos(rotY) - south * sin(rotY)
              const inwardEast = -rxM * side
              const inwardSouth = -rzM * side
              const rotY = Math.atan2(-inwardSouth, inwardEast)

              sites.push({
                latDeg: ll.latDeg,
                lonDeg: ll.lonDeg,
                groundElev,
                rotY,
                ecef,
              })
              placedUV.push([lampU, lampV])
            }
          }

          nextDistM += LAMP_SPACING_METERS
        }

        accumM += segLenM
      }
    }
  }

  return sites
}
