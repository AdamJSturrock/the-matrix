/**
 * Sierra lake optics & wave kinematics (pure JavaScript, unit-testable, zero GPU state).
 *
 * Adapted from "Sierra Water" by Rehan — https://patch.gg/rehan/sierra-water (MIT License).
 * Sources: `src/lake-optics.js` (spectral RGB extinction, refracted sun, bed return fit),
 * `src/shoal.js` (fixed-frequency finite-depth dispersion & shoaling gain) and
 * `src/lake-swell.js` (four incommensurate crossing gravity waves, bounded GPU phases,
 * normalized two-direction blend). See `SIERRA_WATER_NOTICE.md` for the licence text and
 * the full list of modifications made for The Matrix.
 */

// Measured spectral absorption reduced to linear RGB along 1–6 m paths (per metre).
// The angular scattering split (beam vs diffuse loss) is an estimate in the original model.
export const SIERRA_ABSORPTION = Object.freeze([0.298, 0.058, 0.044])
export const SIERRA_BEAM_LOSS = 0.22
export const SIERRA_DIFFUSE_LOSS = 0.03
// Fraction of diffuse upwelling flux returned through the column by the water-air
// interface, summed over successive reflections: [r, a, b, c].
export const SIERRA_RETURN_FIT = Object.freeze([0.47459, 5.8254, 2.6168, 29.6214])
export const WATER_IOR = 1.333
export const GRAVITY = 9.81
// Surface tension / density of water (m^3/s^2) for the gravity-capillary dispersion relation.
export const CAPILLARY_SIGMA = 7.28e-5
// Peak wavelength of the long wind band referenced by the original shoaling solver.
export const SIERRA_PEAK_WAVELENGTH = 4.6
export const SIERRA_K0 = (2 * Math.PI) / SIERRA_PEAK_WAVELENGTH

// Water-leaving reflectance scale for an optically deep column (Gordon-style 0.33 * bb / (a + bb)),
// scaled so Sierra's clear-lake deep colour sits in the same exposure band as the classic ocean.
export const SIERRA_BODY_GAIN = 0.33 * 0.6

// Planar world-locked shading coordinates wrap every 256 m (camera offset mod 256). Every
// periodic pattern must repeat on that lattice so the wrap is invisible.
export const SIERRA_WRAP_METERS = 256

const TAU = Math.PI * 2

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smooth(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/**
 * A collimated ray changes direction at the lake surface. Before Fresnel loss it still
 * illuminates the same horizontal area. Keep the cosine ratio in `w` so sloping beds can use
 * their own normals for shading. `light` is a unit vector towards the sun (`y` = up).
 */
export function refractedSun(light, out = { x: 0, y: 0, z: 0, w: 1 }) {
  const n = WATER_IOR
  const ly = Math.max(0, Math.min(1, light.y))
  const y = Math.sqrt(1 - (1 - ly * ly) / (n * n))
  out.x = light.x / n
  out.y = y
  out.z = light.z / n
  out.w = ly / y
  return out
}

/** Cosine of a ray refracted into water given the cosine of the incident ray in air. */
export function refractedCosine(cosAir) {
  const c = Math.max(0, Math.min(1, cosAir))
  return Math.sqrt(1 - (1 - c * c) / (WATER_IOR * WATER_IOR))
}

/**
 * Sierra optical depth per RGB channel. Loss on the trip from the sky depends on the underwater
 * ray length and downward irradiance; only the trip to the viewer adds the beam veil.
 * `turbidity` (1 / clarity) scales every path, matching how the original scales the bed term.
 */
export function lakeOpticalDepth(path, incoming, drop, turbidity = 1) {
  const out = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    out[c] =
      (SIERRA_ABSORPTION[c] * (path + incoming) + SIERRA_BEAM_LOSS * path + SIERRA_DIFFUSE_LOSS * drop) *
      turbidity
  }
  return out
}

/**
 * Multiple-reflection bed return (`bedReturnGLSL` in the original): the diffuse upwelling flux
 * that the interface reflects back onto the bed brightens shallow light beds.
 */
export function bedReturnGain(depth, color, turbidity = 1, weight = 1) {
  const [r, a, b, c] = SIERRA_RETURN_FIT
  const out = [0, 0, 0]
  for (let i = 0; i < 3; i++) {
    const tau = Math.max(0, depth) * turbidity * (SIERRA_ABSORPTION[i] + SIERRA_DIFFUSE_LOSS)
    const poly = 1 + tau * (a + tau * (b + c * tau))
    out[i] = color[i] * (poly / (poly - r * weight * Math.min(color[i], 0.81)))
  }
  return out
}

/**
 * Reflectance of an optically deep Sierra column. Suspended particles add scattering (the
 * diffuse loss) faster than absorption, so lower clarity turns the deep colour milkier/greener.
 */
export function deepWaterReflectance(turbidity = 1) {
  const bb = SIERRA_DIFFUSE_LOSS * turbidity
  return SIERRA_ABSORPTION.map((a) => (SIERRA_BODY_GAIN * bb) / (a + bb))
}

/**
 * Two-flow shallow-water reflectance: refracted bed seen through the Sierra column plus the
 * deep-water veil. `cosView` / `cosSun` are cosines in air relative to the surface normal.
 */
export function sierraWaterLeaving(depth, bed, cosView, cosSun, turbidity = 1) {
  const d = Math.max(0, depth)
  const path = d / Math.max(0.2, refractedCosine(cosView))
  const incoming = d / Math.max(0.2, refractedCosine(cosSun))
  const tau = lakeOpticalDepth(path, incoming, d, turbidity)
  const lit = bedReturnGain(d, bed, turbidity, smooth(0.04, 0.28, d))
  const deep = deepWaterReflectance(turbidity)
  return tau.map((t, i) => {
    const trans = Math.exp(-t)
    return lit[i] * trans + deep[i] * (1 - trans)
  })
}

/**
 * Airy gravity waves at fixed frequency: k tanh(kh) = k0. With constant ray width the energy
 * flux scales as amplitude² times group velocity; the exact group-velocity ratio follows from
 * differentiating the finite-depth dispersion relation. (Verbatim maths from `shoal.js`.)
 */
export function fixedFrequency(h, reference = SIERRA_K0) {
  if (!(h > 0)) throw new RangeError('Depth must be positive')
  if (h > 16) return { k: reference, gain: 1 }
  let k = Math.sqrt(reference * reference + reference / h)
  for (let i = 0; i < 5; i++) {
    const t = Math.tanh(k * h)
    k -= (k * t - reference) / (t + k * h * (1 - t * t))
  }
  const t = Math.tanh(k * h)
  return { k, gain: 1 / Math.sqrt(t + k * h * (1 - t * t)) }
}

/**
 * Closed-form wavenumber ratio k/k0 (Fenton & McKee 1990) used on the GPU in place of the
 * Newton solve: kh = k0h / tanh((k0h)^(3/4))^(2/3).
 */
export function shoalRatioApprox(h, reference = SIERRA_K0) {
  const x = Math.max(1e-6, reference * h)
  return 1 / Math.pow(Math.tanh(Math.pow(x, 0.75)), 2 / 3)
}

/** Shoaling gain from a wavenumber ratio, identical to the gain term in `fixedFrequency`. */
export function shoalGainFromRatio(h, ratio, reference = SIERRA_K0) {
  const kh = ratio * reference * h
  const t = Math.tanh(kh)
  return 1 / Math.sqrt(t + kh * (1 - t * t))
}

/**
 * Depth response used by the shaders, mirroring the original chart build: depth clamped to
 * 0.18 m, wavenumber growth capped at 1.48x and the gain damped at the moving waterline.
 */
export function shoalFactors(depth, reference = SIERRA_K0, exact = false) {
  const h = Math.max(0.18, depth)
  let ratio
  let gain
  if (exact) {
    const res = fixedFrequency(h, reference)
    ratio = res.k / reference
    gain = res.gain
  } else if (h > 16) {
    ratio = 1
    gain = 1
  } else {
    ratio = shoalRatioApprox(h, reference)
    gain = shoalGainFromRatio(h, ratio, reference)
  }
  const index = 1 + smooth(0.01, 0.36, depth) * (Math.min(1.48, ratio) - 1)
  const damped = gain * (0.34 + 0.66 * smooth(0.05, 0.35, depth))
  return { ratio: index, gain: damped }
}

/** Deep-water gravity-capillary dispersion ω(k). */
export function dispersion(k) {
  return Math.sqrt(GRAVITY * k + CAPILLARY_SIGMA * k * k * k)
}

// Four incommensurate gravity waves across the main fetch (`lake-swell.js`). Wave numbers are
// radians/metre in a downwind frame (+x downwind, +z crosswind), amplitudes in metres, phases in
// radians. The opposite set uses a fresh phase so a heading change never runs time backwards.
export const SIERRA_LAKE_MODES = Object.freeze(
  [
    [0.96, -0.36, 0.01904, 0.35, 3.4],
    [1.15, -0.09, 0.0168, 2.48, 1.3],
    [0.81, 0.31, 0.0224, 3.11, 4.7],
    [1.27, 0.55, 0.01344, 5.8, 0.9],
  ].map(([x, z, a, f, r]) => Object.freeze({ x, z, a, f, r, omega: dispersion(Math.hypot(x, z)) })),
)

/** Snap a plane wave vector onto the 256 m wrap lattice so the camera-offset wrap stays seamless. */
export function quantizeWaveVector(kx, kz, period = SIERRA_WRAP_METERS) {
  const step = TAU / period
  return [Math.round(kx / step) * step, Math.round(kz / step) * step]
}

/** Smallest absolute angle between two headings (radians). */
export function headingDelta(a, b) {
  let d = (a - b) % TAU
  if (d > Math.PI) d -= TAU
  if (d < -Math.PI) d += TAU
  return Math.abs(d)
}

/** Wind speed (m/s) -> dimensionless wave energy factor, 1.0 at the 6.5 m/s default breeze. */
export function windWaveResponse(windSpeedMs) {
  const u = Number.isFinite(windSpeedMs) ? Math.max(0, windSpeedMs) : 6.5
  return Math.max(0.12, Math.min(2.2, (u + 0.6) / 7.1))
}

const HEADING_THRESHOLD = (12 * Math.PI) / 180
const BLEND_SECONDS = 4
const FLOW_PERIOD = 1.6

/** Fractional part kept in [0, 1) for Float64 inputs (bounded GPU UV offsets / phases). */
export function fract01(v) {
  const f = v - Math.floor(v)
  return f >= 1 ? 0 : f
}

/**
 * CPU wave state feeding the GPU: two heading sets (A = settled, B = incoming) of the four lake
 * modes, energy-preserving blend weights, phases bounded to [0, 2π) and atlas scroll offsets
 * bounded to [0, 1). All outputs are plain Float32Arrays so the TSL layer can copy them into
 * uniforms without allocation.
 *
 * Plane frame: `(x, y) = (south, east)` metres, matching `(dot(p, T), dot(p, B))` near the anchor.
 */
export function createSierraWaveState({ period = SIERRA_WRAP_METERS } = {}) {
  const out = {
    kxA: new Float32Array(4),
    kzA: new Float32Array(4),
    ampA: new Float32Array(4),
    phaseA: new Float32Array(4),
    kxB: new Float32Array(4),
    kzB: new Float32Array(4),
    ampB: new Float32Array(4),
    phaseB: new Float32Array(4),
    weights: new Float32Array(2),
    windDir: new Float32Array(2),
    offsets0: new Float32Array(4),
    offsets1: new Float32Array(4),
    strength: 1,
  }
  const kA = new Float64Array(8)
  const kB = new Float64Array(8)
  let headingA = 0
  let headingB = 0
  let blend = 0
  let blending = false
  let initialized = false
  let lastTime = null
  const off = new Float64Array(6)

  function buildModes(heading, k) {
    const dx = Math.cos(heading)
    const dy = Math.sin(heading)
    for (let i = 0; i < 4; i++) {
      const m = SIERRA_LAKE_MODES[i]
      const kx = m.x * dx - m.z * dy
      const ky = m.x * dy + m.z * dx
      const q = quantizeWaveVector(kx, ky, period)
      k[i] = q[0]
      k[i + 4] = q[1]
    }
  }

  function update({ time = 0, windX = 5.9, windZ = 2.7, windSpeedMs = 6.5, waves = 1 } = {}) {
    const t = Number.isFinite(time) ? Math.max(0, time) : 0
    const dt = lastTime === null ? 0 : Math.max(0, Math.min(0.5, t - lastTime))
    lastTime = t

    // Downwind heading in the (south, east) plane frame. Calm air keeps the last heading.
    const wx = Number.isFinite(windX) ? windX : 0
    const wz = Number.isFinite(windZ) ? windZ : 0
    const wLen = Math.hypot(wx, wz)
    const target = wLen > 0.2 ? Math.atan2(wx, wz) : initialized ? headingA : Math.atan2(5.9, 2.7)

    if (!initialized) {
      headingA = target
      buildModes(headingA, kA)
      initialized = true
    }
    if (!blending && headingDelta(target, headingA) > HEADING_THRESHOLD) {
      blending = true
      blend = 0
      headingB = target
      buildModes(headingB, kB)
    }
    if (blending) {
      blend += dt / BLEND_SECONDS
      if (blend >= 1) {
        headingA = headingB
        kA.set(kB)
        blend = 0
        blending = false
      }
    }
    const wB = blending ? blend : 0
    const wA = 1 - wB
    const norm = 1 / Math.hypot(wA, wB)
    out.weights[0] = wA * norm
    out.weights[1] = wB * norm

    const strength = Math.max(0, Math.min(1.5, Number.isFinite(waves) ? waves : 1)) * windWaveResponse(windSpeedMs)
    out.strength = strength
    for (let i = 0; i < 4; i++) {
      const m = SIERRA_LAKE_MODES[i]
      const wt = (m.omega * t) % TAU
      out.kxA[i] = kA[i]
      out.kzA[i] = kA[i + 4]
      out.ampA[i] = m.a * strength * out.weights[0]
      out.phaseA[i] = (((m.f - wt) % TAU) + TAU) % TAU
      out.kxB[i] = blending ? kB[i] : kA[i]
      out.kzB[i] = blending ? kB[i + 4] : kA[i + 4]
      out.ampB[i] = m.a * strength * out.weights[1]
      out.phaseB[i] = (((m.r - wt) % TAU) + TAU) % TAU
    }

    const dirX = Math.cos(headingA)
    const dirY = Math.sin(headingA)
    out.windDir[0] = dirX
    out.windDir[1] = dirY

    // Atlas scroll offsets (UV units) integrated with dt so wind turns never jump the pattern.
    const breeze = 0.6 + 0.4 * Math.min(2, windWaveResponse(windSpeedMs))
    off[0] = fract01(off[0] - dirX * 0.045 * dt)
    off[1] = fract01(off[1] - dirY * 0.045 * dt)
    off[2] = fract01(off[2] - dirX * 0.25 * breeze * dt)
    off[3] = fract01(off[3] - dirY * 0.25 * breeze * dt)
    // Fine flecks sample the swapped (east, south) axes with a crosswind drift.
    off[4] = fract01(off[4] - (dirY - 0.4 * dirX) * 0.3 * breeze * dt)
    off[5] = fract01(off[5] - (dirX + 0.4 * dirY) * 0.3 * breeze * dt)
    out.offsets0[0] = off[0]
    out.offsets0[1] = off[1]
    out.offsets0[2] = off[2]
    out.offsets0[3] = off[3]
    out.offsets1[0] = off[4]
    out.offsets1[1] = off[5]
    const flowPhase = fract01(t / FLOW_PERIOD)
    out.offsets1[2] = flowPhase
    out.offsets1[3] = fract01(flowPhase + 0.5)
    return out
  }

  return {
    out,
    update,
    get blending() {
      return blending
    },
    get headingA() {
      return headingA
    },
  }
}

export const SIERRA_FLOW_PERIOD = FLOW_PERIOD

/** Evaluate the summed lake-mode height & slope at a plane point (CPU mirror of the shader). */
export function sampleLakeModes(state, px, py) {
  let h = 0
  let sx = 0
  let sy = 0
  for (let i = 0; i < 4; i++) {
    const pa = state.kxA[i] * px + state.kzA[i] * py + state.phaseA[i]
    const pb = state.kxB[i] * px + state.kzB[i] * py + state.phaseB[i]
    h += state.ampA[i] * Math.cos(pa) + state.ampB[i] * Math.cos(pb)
    sx -= state.ampA[i] * state.kxA[i] * Math.sin(pa) + state.ampB[i] * state.kxB[i] * Math.sin(pb)
    sy -= state.ampA[i] * state.kzA[i] * Math.sin(pa) + state.ampB[i] * state.kzB[i] * Math.sin(pb)
  }
  return { height: h, slopeX: sx, slopeY: sy }
}
