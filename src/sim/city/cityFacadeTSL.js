import {
  abs,
  clamp,
  cross,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  normalize,
  sin,
  smoothstep,
  sqrt,
  vec3,
} from 'three/tsl'

/**
 * Shared architectural constants for procedural 3D city facades.
 * Zero textures, zero extra geometry, 100% distance-LOD'd out past 1,200 m.
 */
export const CITY_FACADE_CONSTANTS = Object.freeze({
  FLOOR_HEIGHT_M: 3.6,
  COL_WIDTH_M: 3.8,
  ROOM_MIN_U: -0.25,
  ROOM_MAX_U: 1.25,
  ROOM_MIN_V: -0.15,
  ROOM_MAX_V: 1.15,
  ROOM_DEPTH_W: 0.85,
  INTERIOR_FADE_START_M: 750.0,
  INTERIOR_FADE_END_M: 1100.0,
  CROWN_FADE_START_M: 420.0,
  CROWN_FADE_END_M: 820.0,
  COURSE_FADE_START_M: 85.0,
  COURSE_FADE_END_M: 250.0,
  WEATHER_FADE_START_M: 820.0,
  WEATHER_FADE_END_M: 1160.0,
  MAX_DETAIL_DIST_M: 1200.0,
})

/* ============================================================================
 * Pure JavaScript Math Helpers (CPU Twins for Deterministic Verification)
 * ========================================================================== */

function clampJS(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

function fractJS(v) {
  return v - Math.floor(v)
}

function mixJS(a, b, t) {
  return a + (b - a) * t
}

function mixVec3JS(a, b, t) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  }
}

function smoothstepJS(edge0, edge1, x) {
  const denom = edge1 - edge0
  if (Math.abs(denom) < 1e-12) return x >= edge1 ? 1 : 0
  const t = clampJS((x - edge0) / denom, 0, 1)
  return t * t * (3 - 2 * t)
}

function dot3JS(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function cross3JS(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

function safeNormalize3JS(v, fallback = { x: 0, y: 0, z: 1 }) {
  const x = Number.isFinite(v?.x) ? v.x : fallback.x
  const y = Number.isFinite(v?.y) ? v.y : fallback.y
  const z = Number.isFinite(v?.z) ? v.z : fallback.z
  const len = Math.hypot(x, y, z)
  if (len > 1e-7) {
    return { x: x / len, y: y / len, z: z / len }
  }
  const fLen = Math.hypot(fallback.x, fallback.y, fallback.z) || 1
  return { x: fallback.x / fLen, y: fallback.y / fLen, z: fallback.z / fLen }
}

function wrapModJS(v, period) {
  return v - Math.floor(v / period) * period
}

/**
 * Build a NaN-safe orthonormal wall-tangent frame `(wallRight, wallUp, wallInward)`
 * from planet radial up `uDir` and outward wall normal `nWall`.
 * Safely handles roof triangles where `nWall` is parallel to `uDir`.
 */
export function buildWallTangentFrameJS(uDir, nWall) {
  const uNorm = safeNormalize3JS(uDir, { x: 0, y: 1, z: 0 })
  const nNorm = safeNormalize3JS(nWall, { x: 0, y: 0, z: 1 })

  let rawRight = cross3JS(uNorm, nNorm)
  const rightLen2 = dot3JS(rawRight, rawRight)
  if (rightLen2 <= 1e-6) {
    const fallbackAxis = Math.abs(nNorm.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }
    rawRight = cross3JS(fallbackAxis, nNorm)
  }

  const wallRight = safeNormalize3JS(rawRight, { x: 1, y: 0, z: 0 })
  const wallUp = safeNormalize3JS(cross3JS(nNorm, wallRight), { x: 0, y: 1, z: 0 })
  const wallInward = { x: -nNorm.x, y: -nNorm.y, z: -nNorm.z }

  return { nNorm, wallRight, wallUp, wallInward }
}

/**
 * Evaluate architectural window cell indices `(floorIdx, colIdx)`, local normalized
 * window pane coordinates `(paneU, paneV) in [0, 1]^2`, soft window opening mask `inPane`,
 * and deterministic per-room seed `roomHash` in pure JS.
 */
export function evalWindowPaneGridJS({
  yLocal = 10.0,
  colCoord = 6.0,
  hM = 40.0,
  tallT = 0.5,
  seed = 0.5,
} = {}) {
  const { FLOOR_HEIGHT_M, COL_WIDTH_M } = CITY_FACADE_CONSTANTS
  const tTall = clampJS(tallT, 0, 1)

  const floorCoord = yLocal / FLOOR_HEIGHT_M
  const colCellCoord = colCoord / COL_WIDTH_M
  const floorIdx = Math.floor(floorCoord)
  const colIdx = Math.floor(colCellCoord)
  const winU = fractJS(colCellCoord)
  const winV = fractJS(floorCoord)

  const uMin = mixJS(0.18, 0.10, tTall)
  const uMax = mixJS(0.82, 0.90, tTall)
  const vMin = mixJS(0.24, 0.15, tTall)
  const vMax = mixJS(0.78, 0.87, tTall)

  const paneU = clampJS((winU - uMin) / Math.max(0.05, uMax - uMin), 0, 1)
  const paneV = clampJS((winV - vMin) / Math.max(0.05, vMax - vMin), 0, 1)

  const baseGuard = smoothstepJS(0.9, 1.8, yLocal)
  const parapetGuard = smoothstepJS(0.35, 1.1, Math.max(0, hM - yLocal))

  const inPane =
    smoothstepJS(uMin, uMin + 0.045, winU) *
    smoothstepJS(uMax, uMax - 0.045, winU) *
    smoothstepJS(vMin, vMin + 0.05, winV) *
    smoothstepJS(vMax, vMax - 0.05, winV) *
    baseGuard *
    parapetGuard

  const fWrap = wrapModJS(floorIdx, 257.0)
  const cWrap = wrapModJS(colIdx, 257.0)
  const roomHash = fractJS(Math.sin(fWrap * 17.3 + cWrap * 31.7 + seed * 91.1) * 43758.5453)

  return { floorIdx, colIdx, winU, winV, paneU, paneV, inPane, roomHash }
}

/**
 * 1. 3D Parallax Interior Mapping — Pure JS Twin (`evalInteriorRoomJS`)
 *
 * Intersects the camera-to-window view ray against a virtual 3D architectural room box
 * (`u in [-0.25, 1.25]`, `v in [-0.15, 1.15]`, `w in [0, 0.85]`) in the building wall's
 * local orthonormal tangent basis `(wallRight, wallUp, wallInward)`.
 */
export function evalInteriorRoomJS({
  paneU = 0.5,
  paneV = 0.5,
  uDir = { x: 0, y: 1, z: 0 },
  nWall = { x: 0, y: 0, z: 1 },
  viewRay = null,
  worldPos = null,
  cameraPos = null,
  tallT = 0.5,
  roomHash = 0.5,
  inPane = 1.0,
  isRoof = 0.0,
  camDistM = null,
  roomDepth = CITY_FACADE_CONSTANTS.ROOM_DEPTH_W,
} = {}) {
  const {
    ROOM_MIN_U,
    ROOM_MAX_U,
    ROOM_MIN_V,
    ROOM_MAX_V,
    INTERIOR_FADE_START_M,
    INTERIOR_FADE_END_M,
  } = CITY_FACADE_CONSTANTS

  const { wallRight, wallUp, wallInward } = buildWallTangentFrameJS(uDir, nWall)

  let resolvedDistM = Number.isFinite(camDistM) ? Math.max(0, camDistM) : 60.0
  let rayVec = viewRay
  if (!rayVec && worldPos && cameraPos) {
    const dx = worldPos.x - cameraPos.x
    const dy = worldPos.y - cameraPos.y
    const dz = worldPos.z - cameraPos.z
    if (!Number.isFinite(camDistM)) {
      resolvedDistM = Math.hypot(dx, dy, dz)
    }
    rayVec = { x: dx, y: dy, z: dz }
  }
  const ray = safeNormalize3JS(rayVec || wallInward, wallInward)

  const pU = clampJS(paneU, 0, 1)
  const pV = clampJS(paneV, 0, 1)
  const depth = Math.max(0.1, Number.isFinite(roomDepth) ? roomDepth : 0.85)
  const tTall = clampJS(tallT, 0, 1)
  const rHash = fractJS(Number.isFinite(roomHash) ? Math.abs(roomHash) : 0.5)

  const du = dot3JS(ray, wallRight)
  const dv = dot3JS(ray, wallUp)
  const dw = Math.max(0.001, dot3JS(ray, wallInward))

  // Analytical ray-box exit slabs (strictly positive & finite for all grazing angles)
  const tBack = depth / dw
  const tFloorOrCeil =
    dv < 0 ? (ROOM_MIN_V - pV) / Math.min(dv, -1e-5) : (ROOM_MAX_V - pV) / Math.max(dv, 1e-5)
  const tWallX =
    du < 0 ? (ROOM_MIN_U - pU) / Math.min(du, -1e-5) : (ROOM_MAX_U - pU) / Math.max(du, 1e-5)

  const tHit = Math.min(tBack, Math.min(tFloorOrCeil, tWallX))
  const hitU = clampJS(pU + tHit * du, ROOM_MIN_U, ROOM_MAX_U)
  const hitV = clampJS(pV + tHit * dv, ROOM_MIN_V, ROOM_MAX_V)
  const hitW = clampJS(tHit * dw, 0, depth)

  // Smooth interior surface classification
  const isCeiling = smoothstepJS(1.05, 1.145, hitV)
  const isFloor = smoothstepJS(-0.05, -0.145, hitV)
  const isBackWall = smoothstepJS(depth * 0.88, depth * 0.995, hitW)
  const isSideWall = clampJS(1.0 - isCeiling - isFloor - isBackWall, 0, 1)

  // Depth darkening + room corner ambient occlusion
  const depthFactor = 1.0 - 0.45 * (hitW / depth)
  const uEdge = Math.min(hitU - ROOM_MIN_U, ROOM_MAX_U - hitU)
  const vEdge = Math.min(hitV - ROOM_MIN_V, ROOM_MAX_V - hitV)
  const cornerAO = 0.78 + 0.22 * smoothstepJS(0.0, 0.16, Math.min(uEdge, vEdge))

  // Glass tower modern open-plan office: ceiling LED troffer strips + desk dividers
  const stripU = smoothstepJS(0.11, 0.035, Math.abs(fractJS(hitU * 1.85 + 0.18) - 0.5))
  const stripW = smoothstepJS(0.08, 0.18, hitW) * smoothstepJS(depth * 0.94, depth * 0.76, hitW)
  const officeCeilStrip = isCeiling * stripU * stripW
  const officeWallWash = (isBackWall * 0.85 + isSideWall * 0.55) * smoothstepJS(0.32, 1.06, hitV)
  const deskBay = smoothstepJS(0.12, 0.22, fractJS(hitU * 2.4 + rHash * 3.1))
  const deskDivider = isBackWall * (1.0 - smoothstepJS(0.24, 0.34, hitV)) * (0.55 + 0.45 * deskBay)
  const monitorPos = 0.25 + 0.5 * fractJS(rHash * 11.3)
  const monitorAccent =
    isBackWall *
    smoothstepJS(0.14, 0.03, Math.abs(hitV - 0.42)) *
    smoothstepJS(0.16, 0.05, Math.abs(hitU - monitorPos)) *
    0.45

  const officeTint = mixVec3JS(
    { r: 0.76, g: 0.87, b: 1.0 },
    { r: 0.95, g: 0.96, b: 0.98 },
    fractJS(rHash * 7.7),
  )
  const officeSurfGain = (0.26 + 0.52 * officeWallWash + 0.18 * isFloor) * (1.0 - 0.42 * deskDivider)
  const officeSurfaceBase = {
    r: officeTint.r * officeSurfGain,
    g: officeTint.g * officeSurfGain,
    b: officeTint.b * officeSurfGain,
  }
  const officeGlowGain = officeCeilStrip * 1.55 + monitorAccent * 0.75
  const officeLightGlow = {
    r: officeTint.r * officeGlowGain,
    g: officeTint.g * officeGlowGain,
    b: officeTint.b * officeGlowGain,
  }

  // Mid-rise masonry residential/classic interior: warm amber pendant + wall lamp + Venetian blinds
  const lampU = 0.32 + 0.36 * fractJS(rHash * 5.7)
  const pendantR = Math.sqrt((hitU - 0.5) * (hitU - 0.5) + (hitW / depth - 0.46) ** 2 + 1e-4)
  const pendantGlow = isCeiling * smoothstepJS(0.34, 0.05, pendantR)
  const wallLampR = Math.sqrt((hitU - lampU) ** 2 + (hitV - 0.62) ** 2 * 0.85 + 1e-4)
  const warmWallPool = (isBackWall * 0.95 + isSideWall * 0.55) * smoothstepJS(0.78, 0.08, wallLampR)

  const warmTint = mixVec3JS(
    { r: 1.0, g: 0.73, b: 0.38 },
    { r: 1.0, g: 0.84, b: 0.56 },
    fractJS(rHash * 4.3),
  )
  const floorPlank = isFloor * (0.85 + 0.15 * Math.sin(hitU * 26.0))
  const resWallGain = 0.20 + 0.68 * warmWallPool
  const resSurfaceBase = {
    r: warmTint.r * resWallGain + 0.46 * floorPlank,
    g: warmTint.g * resWallGain + 0.30 * floorPlank,
    b: warmTint.b * resWallGain + 0.18 * floorPlank,
  }
  const resGlowGain = pendantGlow * 1.5 + warmWallPool * 0.38
  const resLightGlow = {
    r: warmTint.r * resGlowGain,
    g: warmTint.g * resGlowGain,
    b: warmTint.b * resGlowGain,
  }

  // Venetian blind slats on partial residential/mid-rise windows
  const hasBlinds = smoothstepJS(0.58, 0.68, fractJS(rHash * 3.7))
  const blindTop = 0.52 + 0.36 * fractJS(rHash * 9.3)
  const inBlinds = hasBlinds * smoothstepJS(blindTop - 0.03, blindTop + 0.03, pV)
  const slatWave = 0.55 + 0.45 * Math.sin(pV * 72.0)
  const blindTrans = mixJS(1.0 - inBlinds * (1.0 - 0.38 * slatWave), 1.0, tTall * 0.65)

  const ambRaw = mixVec3JS(resSurfaceBase, officeSurfaceBase, tTall)
  const depthAO = depthFactor * cornerAO
  const ambientRoom = {
    r: ambRaw.r * depthAO,
    g: ambRaw.g * depthAO,
    b: ambRaw.b * depthAO,
  }
  const glowRaw = mixVec3JS(resLightGlow, officeLightGlow, tTall)
  const glowAtten = 0.75 + 0.25 * depthFactor

  const nightColor = {
    r: (ambientRoom.r + glowRaw.r * glowAtten) * blindTrans,
    g: (ambientRoom.g + glowRaw.g * glowAtten) * blindTrans,
    b: (ambientRoom.b + glowRaw.b * glowAtten) * blindTrans,
  }

  const dayCeilBoost = officeCeilStrip * tTall * 0.35
  const dayColor = {
    r: (ambientRoom.r * 0.54 + 0.42 * dayCeilBoost) * blindTrans,
    g: (ambientRoom.g * 0.54 + 0.48 * dayCeilBoost) * blindTrans,
    b: (ambientRoom.b * 0.54 + 0.55 * dayCeilBoost) * blindTrans,
  }

  const wallMask = isRoof < 0.5 ? 1.0 - clampJS(isRoof, 0, 1) : 0.0
  const paneGate = smoothstepJS(0.01, 0.06, clampJS(inPane, 0, 1))
  const distFade = 1.0 - smoothstepJS(INTERIOR_FADE_START_M, INTERIOR_FADE_END_M, resolvedDistM)
  const lodFade = distFade * paneGate * wallMask

  return {
    tHit,
    hitU,
    hitV,
    hitW,
    du,
    dv,
    dw,
    depthFactor,
    lodFade,
    dayColor,
    nightColor,
  }
}

/**
 * 2. Per-Pane "Crown Glass" Normal Bowing — Pure JS Twin (`evalCrownGlassNormalJS`)
 *
 * Perturbs each window cell `(floorIdx, colIdx, seed)` with deterministic spherical
 * double-glazing pillow bow + subtle mounting tilt (`<= 1.9°`, strictly `< 2.5°`),
 * decaying cleanly to the exact unperturbed unit wall normal beyond `820 m`.
 */
export function evalCrownGlassNormalJS({
  nWall = { x: 0, y: 0, z: 1 },
  uDir = { x: 0, y: 1, z: 0 },
  paneU = 0.5,
  paneV = 0.5,
  floorIdx = 0,
  colIdx = 0,
  seed = 0.5,
  inPane = 1.0,
  isRoof = 0.0,
  tallT = 1.0,
  camDistM = 50.0,
} = {}) {
  const { CROWN_FADE_START_M, CROWN_FADE_END_M } = CITY_FACADE_CONSTANTS
  const { nNorm, wallRight, wallUp } = buildWallTangentFrameJS(uDir, nWall)

  const distM = Number.isFinite(camDistM) ? Math.max(0, camDistM) : 50.0
  const distFade = 1.0 - smoothstepJS(CROWN_FADE_START_M, CROWN_FADE_END_M, distM)
  const wallMask = isRoof < 0.5 ? clampJS(1.0 - isRoof, 0, 1) : 0.0
  const glassGain = 0.68 + 0.32 * clampJS(tallT, 0, 1)
  const mask = clampJS(inPane, 0, 1) * wallMask * distFade * glassGain

  if (mask <= 0) {
    return { x: nNorm.x, y: nNorm.y, z: nNorm.z }
  }

  const fM = wrapModJS(Math.floor(floorIdx), 257.0)
  const cM = wrapModJS(Math.floor(colIdx), 257.0)
  const h1 = fractJS(Math.sin(fM * 19.13 + cM * 47.37 + seed * 113.7) * 43758.5453) * 2.0 - 1.0
  const h2 = fractJS(Math.sin(fM * 73.91 + cM * 13.79 + seed * 67.31) * 43758.5453) * 2.0 - 1.0
  const h3 = fractJS(Math.sin(fM * 37.57 + cM * 89.23 + seed * 151.9) * 43758.5453) * 2.0 - 1.0

  const cu = clampJS(paneU, 0, 1) - 0.5
  const cv = clampJS(paneV, 0, 1) - 0.5

  // Spherical crown bow (±0.024 rad across pane) + slight mounting tilt (±0.011 rad)
  const bowSlope = 0.008 + 0.016 * h1
  const tiltU = h2 * 0.011
  const tiltV = h3 * 0.011

  const deflU = (cu * bowSlope + tiltU) * mask
  const deflV = (cv * bowSlope + tiltV) * mask

  return safeNormalize3JS(
    {
      x: nNorm.x + wallRight.x * deflU + wallUp.x * deflV,
      y: nNorm.y + wallRight.y * deflU + wallUp.y * deflV,
      z: nNorm.z + wallRight.z * deflU + wallUp.z * deflV,
    },
    nNorm,
  )
}

/**
 * 3. Procedural Rain-Runoff Streaks, Cornice Grime & Aspect Patina — Pure JS Twin (`evalMasonryWeatheringJS`)
 *
 * Evaluates masonry ashlar courses & mortar joints (Toksvig-faded beyond 250 m),
 * parapet/eave rain-runoff streaks (top 4.5 m), window-sill drips, street splashback
 * darkening (bottom 3.5 m), and North/shaded moss patina vs sun-bleached stone.
 */
export function evalMasonryWeatheringJS({
  hM = 28.0,
  yLocal = 14.0,
  colCoord = 10.0,
  tallT = 0.0,
  seed = 0.5,
  shadedAspect = 0.0,
  camDistM = 60.0,
  isRoof = 0.0,
} = {}) {
  const {
    FLOOR_HEIGHT_M,
    COL_WIDTH_M,
    COURSE_FADE_START_M,
    COURSE_FADE_END_M,
    WEATHER_FADE_START_M,
    WEATHER_FADE_END_M,
  } = CITY_FACADE_CONSTANTS

  const distM = Number.isFinite(camDistM) ? Math.max(0, camDistM) : 60.0
  const heightM = Number.isFinite(hM) ? Math.max(1.0, hM) : 28.0
  const yRaw = Number.isFinite(yLocal) ? yLocal : 0.0
  const yPos = Math.max(0.0, yRaw)
  const col = Number.isFinite(colCoord) ? colCoord : 0.0
  const s = Number.isFinite(seed) ? seed : 0.5

  const masonryWeight = clampJS(1.0 - tallT, 0, 1) * clampJS(1.0 - isRoof, 0, 1)
  const lodFade = 1.0 - smoothstepJS(WEATHER_FADE_START_M, WEATHER_FADE_END_M, distM)

  // 1. Ashlar / brick horizontal courses & staggered mortar joints (Toksvig-faded beyond 250 m)
  const courseFade = (1.0 - smoothstepJS(COURSE_FADE_START_M, COURSE_FADE_END_M, distM)) * masonryWeight * lodFade
  const courseH = 0.45
  const courseCoord = yPos / courseH
  const courseIdx = Math.floor(courseCoord)
  const courseV = fractJS(courseCoord)
  const stagger = fractJS(courseIdx * 0.5)
  const blockCoord = col / 0.95 + stagger
  const blockIdx = Math.floor(blockCoord)
  const blockU = fractJS(blockCoord)

  const hJoint = 1.0 - smoothstepJS(0.04, 0.14, Math.min(courseV, 1.0 - courseV))
  const vJoint = 1.0 - smoothstepJS(0.03, 0.11, Math.min(blockU, 1.0 - blockU))
  const jointMask = Math.max(hJoint, vJoint * 0.72)

  const cWrap = wrapModJS(courseIdx, 257.0)
  const bWrap = wrapModJS(blockIdx, 257.0)
  const blockHash = fractJS(Math.sin(cWrap * 23.17 + bWrap * 59.41 + s * 97.3) * 43758.5453)
  const courseFactor = 1.0 - jointMask * 0.13 * courseFade + (blockHash - 0.5) * 0.05 * courseFade

  // 2. Multi-frequency vertical rain-runoff streaks below roof eaves (top 4.5 m) & sills + street splash (bottom 3.5 m)
  const colWrap = wrapModJS(col, 512.0)
  const s1 = 0.5 + 0.5 * Math.sin(colWrap * 1.73 + s * 19.3)
  const s2 = 0.5 + 0.5 * Math.sin(colWrap * 4.37 - s * 31.7)
  const s3 = 0.5 + 0.5 * Math.sin(colWrap * 9.19 + s * 47.1)
  const streak = 0.42 + 0.58 * (0.45 * s1 + 0.35 * s2 + 0.20 * s3)

  const yBelowRoof = Math.max(0.0, heightM - yRaw)
  const dripScale = 0.58 + 0.42 * streak
  const eaveStain = (1.0 - smoothstepJS(0.0, 4.5, yBelowRoof / dripScale)) * (0.18 + 0.18 * streak)

  const winU = fractJS(col / COL_WIDTH_M)
  const winV = fractJS(yPos / FLOOR_HEIGHT_M)
  const underSillMask = smoothstepJS(0.06, 0.23, winV) * (1.0 - smoothstepJS(0.22, 0.25, winV))
  const sillHoriz = smoothstepJS(0.14, 0.20, winU) * smoothstepJS(0.86, 0.80, winU)
  const sillStain =
    underSillMask * sillHoriz * (0.05 + 0.07 * streak) * (1.0 - smoothstepJS(180.0, 460.0, distM))

  const splashStain = (1.0 - smoothstepJS(0.0, 3.5, yPos)) * (0.17 + 0.11 * streak)

  const grime = clampJS(eaveStain + sillStain + splashStain, 0.0, 0.52) * masonryWeight * lodFade
  const shade = clampJS(courseFactor * (1.0 - grime), 0.38, 1.15)

  // 3. North/shaded-aspect moss patina vs sun-bleached warm stone face
  const aspect = clampJS(Number.isFinite(shadedAspect) ? shadedAspect : 0.0, -1.0, 1.0)
  const northMask = smoothstepJS(-0.05, 0.80, aspect) * masonryWeight * lodFade
  const sunBleachMask = smoothstepJS(0.05, 0.85, -aspect) * masonryWeight * lodFade
  const dampBoost = 0.45 + 0.55 * clampJS((eaveStain + splashStain) * 2.4, 0.0, 1.0)
  const patinaAmt = northMask * dampBoost
  const bleachAmt = sunBleachMask * (1.0 - grime)

  const r = clampJS(shade * (1.0 - patinaAmt * 0.11 + bleachAmt * 0.045), 0.32, 1.25)
  const g = clampJS(shade * (1.0 - patinaAmt * 0.03 + bleachAmt * 0.022), 0.32, 1.25)
  const b = clampJS(shade * (1.0 - patinaAmt * 0.13 - bleachAmt * 0.030), 0.32, 1.25)

  const roughnessDelta = clampJS(
    grime * 0.22 + jointMask * 0.08 * courseFade + patinaAmt * 0.08,
    0.0,
    0.18,
  )

  return {
    shade,
    r,
    g,
    b,
    tint: { r, g, b },
    grime,
    eaveStain,
    splashStain,
    roughnessDelta,
  }
}

/* ============================================================================
 * WebGPU TSL Shader Node Builders (1:1 GPU Twins)
 * ========================================================================== */

function wrapModTSL(node, period) {
  const p = float(period)
  return node.sub(floor(node.div(p)).mul(p))
}

/**
 * NaN-safe orthonormal wall-tangent frame `(wallRight, wallUp, wallInward)` in TSL.
 * Safely handles roof triangles (`nWall || uDir`) without zero-vector normalization NaNs.
 */
export function buildWallTangentFrameTSL(uDir, nWall) {
  const uNorm = normalize(uDir)
  const nNorm = normalize(nWall)

  const rawRight = cross(uNorm, nNorm)
  const rightLen2 = dot(rawRight, rawRight)
  const fallbackAxis = abs(nNorm.y)
    .lessThan(0.9)
    .select(vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0))
  const safeRightRaw = rightLen2.greaterThan(1e-6).select(rawRight, cross(fallbackAxis, nNorm))
  const wallRight = safeRightRaw.div(max(float(1e-5), length(safeRightRaw)))
  const rawUp = cross(nNorm, wallRight)
  const wallUp = rawUp.div(max(float(1e-5), length(rawUp)))
  const wallInward = nNorm.negate()

  return { nNorm, wallRight, wallUp, wallInward }
}

/**
 * Shared window cell grid & normalized local pane UV `(paneU, paneV)` in TSL.
 */
export function evalWindowPaneGridTSL({ yLocal, colCoord, hM, tallT, seed }) {
  const { FLOOR_HEIGHT_M, COL_WIDTH_M } = CITY_FACADE_CONSTANTS
  const tTall = clamp(tallT, 0.0, 1.0)

  const floorCoord = yLocal.div(FLOOR_HEIGHT_M)
  const colCellCoord = colCoord.div(COL_WIDTH_M)
  const floorIdx = floor(floorCoord)
  const colIdx = floor(colCellCoord)
  const winU = fract(colCellCoord)
  const winV = fract(floorCoord)

  const uMin = mix(float(0.18), float(0.10), tTall)
  const uMax = mix(float(0.82), float(0.90), tTall)
  const vMin = mix(float(0.24), float(0.15), tTall)
  const vMax = mix(float(0.78), float(0.87), tTall)

  const paneU = clamp(winU.sub(uMin).div(max(float(0.05), uMax.sub(uMin))), 0.0, 1.0)
  const paneV = clamp(winV.sub(vMin).div(max(float(0.05), vMax.sub(vMin))), 0.0, 1.0)

  const baseGuard = smoothstep(0.9, 1.8, yLocal)
  const parapetGuard = smoothstep(0.35, 1.1, max(float(0.0), hM.sub(yLocal)))

  const inPane = smoothstep(uMin, uMin.add(0.045), winU)
    .mul(smoothstep(uMax, uMax.sub(0.045), winU))
    .mul(smoothstep(vMin, vMin.add(0.05), winV))
    .mul(smoothstep(vMax, vMax.sub(0.05), winV))
    .mul(baseGuard)
    .mul(parapetGuard)

  const fWrap = wrapModTSL(floorIdx, 257.0)
  const cWrap = wrapModTSL(colIdx, 257.0)
  const roomHash = fract(
    sin(fWrap.mul(17.3).add(cWrap.mul(31.7)).add(seed.mul(91.1))).mul(43758.5453),
  )

  return { floorIdx, colIdx, winU, winV, paneU, paneV, inPane, roomHash }
}

/**
 * 1. 3D Parallax Interior Mapping — WebGPU TSL Node Builder (`evalInteriorRoomTSL`)
 */
export function evalInteriorRoomTSL({
  paneU,
  paneV,
  uDir,
  nWall,
  viewRay,
  tallT,
  roomHash,
  inPane,
  isRoof,
  camDistM,
  roomDepth = CITY_FACADE_CONSTANTS.ROOM_DEPTH_W,
}) {
  const {
    ROOM_MIN_U,
    ROOM_MAX_U,
    ROOM_MIN_V,
    ROOM_MAX_V,
    INTERIOR_FADE_START_M,
    INTERIOR_FADE_END_M,
  } = CITY_FACADE_CONSTANTS

  const { wallRight, wallUp, wallInward } = buildWallTangentFrameTSL(uDir, nWall)
  const ray = normalize(viewRay)

  const pU = clamp(paneU, 0.0, 1.0)
  const pV = clamp(paneV, 0.0, 1.0)
  const depth = float(roomDepth)
  const tTall = clamp(tallT, 0.0, 1.0)

  const du = dot(ray, wallRight)
  const dv = dot(ray, wallUp)
  const dw = max(float(0.001), dot(ray, wallInward))

  const tBack = depth.div(dw)
  const tFloorOrCeil = dv
    .lessThan(0.0)
    .select(
      float(ROOM_MIN_V).sub(pV).div(min(dv, float(-1e-5))),
      float(ROOM_MAX_V).sub(pV).div(max(dv, float(1e-5))),
    )
  const tWallX = du
    .lessThan(0.0)
    .select(
      float(ROOM_MIN_U).sub(pU).div(min(du, float(-1e-5))),
      float(ROOM_MAX_U).sub(pU).div(max(du, float(1e-5))),
    )

  const tHit = min(tBack, min(tFloorOrCeil, tWallX))
  const hitU = clamp(pU.add(tHit.mul(du)), ROOM_MIN_U, ROOM_MAX_U)
  const hitV = clamp(pV.add(tHit.mul(dv)), ROOM_MIN_V, ROOM_MAX_V)
  const hitW = clamp(tHit.mul(dw), 0.0, depth)

  const isCeiling = smoothstep(1.05, 1.145, hitV)
  const isFloor = smoothstep(-0.05, -0.145, hitV)
  const isBackWall = smoothstep(depth.mul(0.88), depth.mul(0.995), hitW)
  const isSideWall = clamp(float(1.0).sub(isCeiling).sub(isFloor).sub(isBackWall), 0.0, 1.0)

  const depthFactor = float(1.0).sub(hitW.div(depth).mul(0.45))
  const uEdge = min(hitU.sub(ROOM_MIN_U), float(ROOM_MAX_U).sub(hitU))
  const vEdge = min(hitV.sub(ROOM_MIN_V), float(ROOM_MAX_V).sub(hitV))
  const cornerAO = float(0.78).add(smoothstep(0.0, 0.16, min(uEdge, vEdge)).mul(0.22))

  // Glass tower modern open-plan office lighting & desk dividers
  const stripU = smoothstep(0.11, 0.035, abs(fract(hitU.mul(1.85).add(0.18)).sub(0.5)))
  const stripW = smoothstep(0.08, 0.18, hitW).mul(smoothstep(depth.mul(0.94), depth.mul(0.76), hitW))
  const officeCeilStrip = isCeiling.mul(stripU).mul(stripW)
  const officeWallWash = isBackWall
    .mul(0.85)
    .add(isSideWall.mul(0.55))
    .mul(smoothstep(0.32, 1.06, hitV))
  const deskBay = smoothstep(0.12, 0.22, fract(hitU.mul(2.4).add(roomHash.mul(3.1))))
  const deskDivider = isBackWall
    .mul(float(1.0).sub(smoothstep(0.24, 0.34, hitV)))
    .mul(float(0.55).add(deskBay.mul(0.45)))
  const monitorPos = float(0.25).add(fract(roomHash.mul(11.3)).mul(0.5))
  const monitorAccent = isBackWall
    .mul(smoothstep(0.14, 0.03, abs(hitV.sub(0.42))))
    .mul(smoothstep(0.16, 0.05, abs(hitU.sub(monitorPos))))
    .mul(0.45)

  const officeTint = mix(vec3(0.76, 0.87, 1.0), vec3(0.95, 0.96, 0.98), fract(roomHash.mul(7.7)))
  const officeSurfGain = float(0.26)
    .add(officeWallWash.mul(0.52))
    .add(isFloor.mul(0.18))
    .mul(float(1.0).sub(deskDivider.mul(0.42)))
  const officeSurfaceBase = officeTint.mul(officeSurfGain)
  const officeLightGlow = officeTint.mul(officeCeilStrip.mul(1.55).add(monitorAccent.mul(0.75)))

  // Mid-rise warm masonry residential pendant glow & Venetian blinds
  const lampU = float(0.32).add(fract(roomHash.mul(5.7)).mul(0.36))
  const pDu = hitU.sub(0.5)
  const pDw = hitW.div(depth).sub(0.46)
  const pendantR = sqrt(pDu.mul(pDu).add(pDw.mul(pDw)).add(1e-4))
  const pendantGlow = isCeiling.mul(smoothstep(0.34, 0.05, pendantR))

  const wDu = hitU.sub(lampU)
  const wDv = hitV.sub(0.62)
  const wallLampR = sqrt(wDu.mul(wDu).add(wDv.mul(wDv).mul(0.85)).add(1e-4))
  const warmWallPool = isBackWall
    .mul(0.95)
    .add(isSideWall.mul(0.55))
    .mul(smoothstep(0.78, 0.08, wallLampR))

  const warmTint = mix(vec3(1.0, 0.73, 0.38), vec3(1.0, 0.84, 0.56), fract(roomHash.mul(4.3)))
  const floorPlank = isFloor.mul(float(0.85).add(sin(hitU.mul(26.0)).mul(0.15)))
  const resSurfaceBase = warmTint
    .mul(float(0.20).add(warmWallPool.mul(0.68)))
    .add(vec3(0.46, 0.30, 0.18).mul(floorPlank))
  const resLightGlow = warmTint.mul(pendantGlow.mul(1.5).add(warmWallPool.mul(0.38)))

  const hasBlinds = smoothstep(0.58, 0.68, fract(roomHash.mul(3.7)))
  const blindTop = float(0.52).add(fract(roomHash.mul(9.3)).mul(0.36))
  const inBlinds = hasBlinds.mul(smoothstep(blindTop.sub(0.03), blindTop.add(0.03), pV))
  const slatWave = float(0.55).add(sin(pV.mul(72.0)).mul(0.45))
  const blindTrans = mix(
    float(1.0).sub(inBlinds.mul(float(1.0).sub(slatWave.mul(0.38)))),
    float(1.0),
    tTall.mul(0.65),
  )

  const ambientRoom = mix(resSurfaceBase, officeSurfaceBase, tTall).mul(depthFactor).mul(cornerAO)
  const glowRaw = mix(resLightGlow, officeLightGlow, tTall).mul(float(0.75).add(depthFactor.mul(0.25)))

  const nightColor = ambientRoom.add(glowRaw).mul(blindTrans)
  const dayColor = ambientRoom
    .mul(0.54)
    .add(vec3(0.42, 0.48, 0.55).mul(officeCeilStrip.mul(tTall).mul(0.35)))
    .mul(blindTrans)

  const wallMask = clamp(float(1.0).sub(isRoof), 0.0, 1.0)
  const paneGate = smoothstep(0.01, 0.06, clamp(inPane, 0.0, 1.0))
  const distFade = float(1.0).sub(smoothstep(INTERIOR_FADE_START_M, INTERIOR_FADE_END_M, camDistM))
  const lodFade = distFade.mul(paneGate).mul(wallMask)

  return {
    tHit,
    hitU,
    hitV,
    hitW,
    depthFactor,
    lodFade,
    dayColor,
    nightColor,
  }
}

/**
 * 2. Per-Pane "Crown Glass" Normal Bowing — WebGPU TSL Node Builder (`evalCrownGlassNormalTSL`)
 */
export function evalCrownGlassNormalTSL({
  nWall,
  uDir,
  paneU,
  paneV,
  floorIdx,
  colIdx,
  seed,
  inPane,
  isRoof,
  tallT,
  camDistM,
}) {
  const { CROWN_FADE_START_M, CROWN_FADE_END_M } = CITY_FACADE_CONSTANTS
  const { nNorm, wallRight, wallUp } = buildWallTangentFrameTSL(uDir, nWall)

  const distFade = float(1.0).sub(smoothstep(CROWN_FADE_START_M, CROWN_FADE_END_M, camDistM))
  const wallMask = clamp(float(1.0).sub(isRoof), 0.0, 1.0)
  const glassGain = float(0.68).add(clamp(tallT, 0.0, 1.0).mul(0.32))
  const mask = clamp(inPane, 0.0, 1.0).mul(wallMask).mul(distFade).mul(glassGain)

  const fM = wrapModTSL(floorIdx, 257.0)
  const cM = wrapModTSL(colIdx, 257.0)
  const h1 = fract(sin(fM.mul(19.13).add(cM.mul(47.37)).add(seed.mul(113.7))).mul(43758.5453))
    .mul(2.0)
    .sub(1.0)
  const h2 = fract(sin(fM.mul(73.91).add(cM.mul(13.79)).add(seed.mul(67.31))).mul(43758.5453))
    .mul(2.0)
    .sub(1.0)
  const h3 = fract(sin(fM.mul(37.57).add(cM.mul(89.23)).add(seed.mul(151.9))).mul(43758.5453))
    .mul(2.0)
    .sub(1.0)

  const cu = clamp(paneU, 0.0, 1.0).sub(0.5)
  const cv = clamp(paneV, 0.0, 1.0).sub(0.5)

  const bowSlope = float(0.008).add(h1.mul(0.016))
  const tiltU = h2.mul(0.011)
  const tiltV = h3.mul(0.011)

  const deflU = cu.mul(bowSlope).add(tiltU).mul(mask)
  const deflV = cv.mul(bowSlope).add(tiltV).mul(mask)

  return normalize(nNorm.add(wallRight.mul(deflU)).add(wallUp.mul(deflV)))
}

/**
 * 3. Procedural Rain-Runoff Streaks, Cornice Grime & Aspect Patina — WebGPU TSL Node Builder (`evalMasonryWeatheringTSL`)
 */
export function evalMasonryWeatheringTSL({
  hM,
  yLocal,
  colCoord,
  tallT,
  seed,
  shadedAspect,
  camDistM,
  isRoof,
}) {
  const {
    FLOOR_HEIGHT_M,
    COL_WIDTH_M,
    COURSE_FADE_START_M,
    COURSE_FADE_END_M,
    WEATHER_FADE_START_M,
    WEATHER_FADE_END_M,
  } = CITY_FACADE_CONSTANTS

  const yPos = max(float(0.0), yLocal)
  const masonryWeight = clamp(float(1.0).sub(tallT), 0.0, 1.0).mul(
    clamp(float(1.0).sub(isRoof), 0.0, 1.0),
  )
  const lodFade = float(1.0).sub(smoothstep(WEATHER_FADE_START_M, WEATHER_FADE_END_M, camDistM))

  // 1. Ashlar / brick courses & mortar joints (Toksvig-faded beyond 250 m)
  const courseFade = float(1.0)
    .sub(smoothstep(COURSE_FADE_START_M, COURSE_FADE_END_M, camDistM))
    .mul(masonryWeight)
    .mul(lodFade)
  const courseCoord = yPos.div(0.45)
  const courseIdx = floor(courseCoord)
  const courseV = fract(courseCoord)
  const stagger = fract(courseIdx.mul(0.5))
  const blockCoord = colCoord.div(0.95).add(stagger)
  const blockIdx = floor(blockCoord)
  const blockU = fract(blockCoord)

  const hJoint = float(1.0).sub(smoothstep(0.04, 0.14, min(courseV, float(1.0).sub(courseV))))
  const vJoint = float(1.0).sub(smoothstep(0.03, 0.11, min(blockU, float(1.0).sub(blockU))))
  const jointMask = max(hJoint, vJoint.mul(0.72))

  const cWrap = wrapModTSL(courseIdx, 257.0)
  const bWrap = wrapModTSL(blockIdx, 257.0)
  const blockHash = fract(
    sin(cWrap.mul(23.17).add(bWrap.mul(59.41)).add(seed.mul(97.3))).mul(43758.5453),
  )
  const courseFactor = float(1.0)
    .sub(jointMask.mul(0.13).mul(courseFade))
    .add(blockHash.sub(0.5).mul(0.05).mul(courseFade))

  // 2. Multi-frequency rain-runoff vertical streaks below parapet (top 4.5 m) & sills + street splash (bottom 3.5 m)
  const colWrap = wrapModTSL(colCoord, 512.0)
  const s1 = float(0.5).add(sin(colWrap.mul(1.73).add(seed.mul(19.3))).mul(0.5))
  const s2 = float(0.5).add(sin(colWrap.mul(4.37).sub(seed.mul(31.7))).mul(0.5))
  const s3 = float(0.5).add(sin(colWrap.mul(9.19).add(seed.mul(47.1))).mul(0.5))
  const streak = float(0.42).add(s1.mul(0.45).add(s2.mul(0.35)).add(s3.mul(0.20)).mul(0.58))

  const yBelowRoof = max(float(0.0), hM.sub(yLocal))
  const dripScale = float(0.58).add(streak.mul(0.42))
  const eaveStain = float(1.0)
    .sub(smoothstep(0.0, 4.5, yBelowRoof.div(dripScale)))
    .mul(float(0.18).add(streak.mul(0.18)))

  const winU = fract(colCoord.div(COL_WIDTH_M))
  const winV = fract(yPos.div(FLOOR_HEIGHT_M))
  const underSillMask = smoothstep(0.06, 0.23, winV).mul(float(1.0).sub(smoothstep(0.22, 0.25, winV)))
  const sillHoriz = smoothstep(0.14, 0.20, winU).mul(smoothstep(0.86, 0.80, winU))
  const sillStain = underSillMask
    .mul(sillHoriz)
    .mul(float(0.05).add(streak.mul(0.07)))
    .mul(float(1.0).sub(smoothstep(180.0, 460.0, camDistM)))

  const splashStain = float(1.0)
    .sub(smoothstep(0.0, 3.5, yPos))
    .mul(float(0.17).add(streak.mul(0.11)))

  const grime = clamp(eaveStain.add(sillStain).add(splashStain), 0.0, 0.52)
    .mul(masonryWeight)
    .mul(lodFade)
  const shade = clamp(courseFactor.mul(float(1.0).sub(grime)), 0.38, 1.15)

  // 3. North/shaded-aspect moss patina vs sun-bleached warm limestone
  const aspect = clamp(shadedAspect, -1.0, 1.0)
  const northMask = smoothstep(-0.05, 0.80, aspect).mul(masonryWeight).mul(lodFade)
  const sunBleachMask = smoothstep(0.05, 0.85, aspect.negate()).mul(masonryWeight).mul(lodFade)
  const dampBoost = float(0.45).add(clamp(eaveStain.add(splashStain).mul(2.4), 0.0, 1.0).mul(0.55))
  const patinaAmt = northMask.mul(dampBoost)
  const bleachAmt = sunBleachMask.mul(float(1.0).sub(grime))

  const r = clamp(shade.mul(float(1.0).sub(patinaAmt.mul(0.11)).add(bleachAmt.mul(0.045))), 0.32, 1.25)
  const g = clamp(shade.mul(float(1.0).sub(patinaAmt.mul(0.03)).add(bleachAmt.mul(0.022))), 0.32, 1.25)
  const b = clamp(shade.mul(float(1.0).sub(patinaAmt.mul(0.13)).sub(bleachAmt.mul(0.030))), 0.32, 1.25)

  const roughnessDelta = clamp(
    grime.mul(0.22).add(jointMask.mul(0.08).mul(courseFade)).add(patinaAmt.mul(0.08)),
    0.0,
    0.18,
  )

  return {
    shade,
    tint: vec3(r, g, b),
    roughnessDelta,
  }
}
