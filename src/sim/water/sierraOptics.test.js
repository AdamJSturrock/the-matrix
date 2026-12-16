import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SIERRA_ABSORPTION,
  SIERRA_BEAM_LOSS,
  SIERRA_DIFFUSE_LOSS,
  SIERRA_K0,
  SIERRA_LAKE_MODES,
  SIERRA_RETURN_FIT,
  SIERRA_WRAP_METERS,
  WATER_IOR,
  bedReturnGain,
  createSierraWaveState,
  deepWaterReflectance,
  fixedFrequency,
  headingDelta,
  lakeOpticalDepth,
  quantizeWaveVector,
  refractedSun,
  sampleLakeModes,
  shoalFactors,
  shoalGainFromRatio,
  shoalRatioApprox,
  sierraWaterLeaving,
  windWaveResponse,
} from './sierraOptics.js'

const TAU = Math.PI * 2

test('Sierra optical constants match the original lake-optics model', () => {
  assert.deepEqual([...SIERRA_ABSORPTION], [0.298, 0.058, 0.044])
  assert.equal(SIERRA_BEAM_LOSS, 0.22)
  assert.equal(SIERRA_DIFFUSE_LOSS, 0.03)
  assert.deepEqual([...SIERRA_RETURN_FIT], [0.47459, 5.8254, 2.6168, 29.6214])
  assert.equal(WATER_IOR, 1.333)
})

test('refractedSun obeys Snell and keeps the illuminated-area cosine ratio', () => {
  const zenith = refractedSun({ x: 0, y: 1, z: 0 })
  assert.ok(Math.abs(zenith.y - 1) < 1e-12)
  assert.ok(Math.abs(zenith.w - 1) < 1e-12)

  const elev = (30 * Math.PI) / 180
  const light = { x: Math.cos(elev), y: Math.sin(elev), z: 0 }
  const r = refractedSun(light)
  // Horizontal component shrinks by n (sin θt = sin θi / n), unit length is preserved.
  assert.ok(Math.abs(r.x - light.x / WATER_IOR) < 1e-12)
  assert.ok(Math.abs(Math.hypot(r.x, r.y, r.z) - 1) < 1e-9)
  assert.ok(Math.abs(r.w - light.y / r.y) < 1e-12)
})

test('lakeOpticalDepth follows the Sierra path formula and turbidity scales every path', () => {
  const [r, g, b] = lakeOpticalDepth(2, 3, 1.5)
  assert.ok(Math.abs(r - (0.298 * 5 + 0.22 * 2 + 0.03 * 1.5)) < 1e-12)
  assert.ok(Math.abs(g - (0.058 * 5 + 0.22 * 2 + 0.03 * 1.5)) < 1e-12)
  assert.ok(Math.abs(b - (0.044 * 5 + 0.22 * 2 + 0.03 * 1.5)) < 1e-12)
  const murky = lakeOpticalDepth(2, 3, 1.5, 2)
  assert.ok(Math.abs(murky[0] - 2 * r) < 1e-12)
})

test('red light is lost first, so shallow water turns turquoise then deep blue', () => {
  const tau = lakeOpticalDepth(3, 3, 3)
  const trans = tau.map((t) => Math.exp(-t))
  assert.ok(trans[0] < trans[1] && trans[1] < trans[2])

  const bed = [0.5, 0.45, 0.35]
  const shallow = sierraWaterLeaving(0.05, bed, 1, 1)
  const mid = sierraWaterLeaving(4, bed, 1, 1)
  const deep = sierraWaterLeaving(60, bed, 1, 1)
  const inf = deepWaterReflectance(1)
  // Very shallow water shows the (brightened) bed itself.
  assert.ok(shallow[0] > 0.4)
  // At 4 m red has collapsed relative to green & blue.
  assert.ok(mid[0] < 0.25 * mid[1] && mid[0] < 0.25 * mid[2])
  // Deep water converges to the optically deep reflectance.
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(deep[c] - inf[c]) < 1e-6)
})

test('bed return brightens shallow light beds and vanishes in deep water', () => {
  const bed = [0.8, 0.7, 0.6]
  const shallow = bedReturnGain(0.05, bed, 1, 1)
  const deep = bedReturnGain(80, bed, 1, 1)
  const maxGain = 1 / (1 - SIERRA_RETURN_FIT[0] * 0.81)
  for (let c = 0; c < 3; c++) {
    assert.ok(shallow[c] > bed[c])
    assert.ok(shallow[c] / bed[c] <= maxGain + 1e-9)
    assert.ok(Math.abs(deep[c] - bed[c]) < 1e-3)
    assert.ok(Number.isFinite(shallow[c]))
  }
  // Zero weight leaves the bed untouched.
  assert.deepEqual(bedReturnGain(0.05, bed, 1, 0), bed)
})

test('deep colour is blue-dominant and turns milkier with lower clarity', () => {
  const clear = deepWaterReflectance(1 / 1.6)
  const normal = deepWaterReflectance(1)
  const murky = deepWaterReflectance(1 / 0.4)
  assert.ok(normal[2] >= normal[1] && normal[1] > normal[0])
  for (let c = 0; c < 3; c++) {
    assert.ok(clear[c] < normal[c] && normal[c] < murky[c])
  }
})

test('fixedFrequency solves k tanh(kh) = k0 and returns the deep-water limit past 16 m', () => {
  assert.deepEqual(fixedFrequency(20), { k: SIERRA_K0, gain: 1 })
  for (const h of [0.18, 0.5, 1, 3, 8, 15]) {
    const { k, gain } = fixedFrequency(h)
    assert.ok(Math.abs(k * Math.tanh(k * h) - SIERRA_K0) < 1e-9, `dispersion at h=${h}`)
    assert.ok(k >= SIERRA_K0)
    assert.ok(gain > 0 && Number.isFinite(gain))
  }
  assert.throws(() => fixedFrequency(0), RangeError)
})

test('closed-form GPU shoaling stays within 2% of the Newton solve (0.18..16 m)', () => {
  let worst = 0
  for (let h = 0.18; h <= 16; h += 0.01) {
    const exact = fixedFrequency(h)
    const ratio = shoalRatioApprox(h)
    const gain = shoalGainFromRatio(h, ratio)
    worst = Math.max(worst, Math.abs(ratio - exact.k / SIERRA_K0) / (exact.k / SIERRA_K0))
    worst = Math.max(worst, Math.abs(gain - exact.gain) / exact.gain)
  }
  assert.ok(worst < 0.02, `worst relative error ${worst}`)
})

test('shoalFactors caps steepening at 1.48x and damps waves at the waterline', () => {
  const beach = shoalFactors(0.25)
  const deep = shoalFactors(30)
  assert.ok(beach.ratio <= 1.48 + 1e-12 && beach.ratio > 1)
  assert.equal(deep.ratio, 1)
  assert.equal(deep.gain, 1)
  const dry = shoalFactors(0)
  assert.equal(dry.ratio, 1)
  assert.ok(dry.gain < shoalFactors(0.5).gain)
  const approx = shoalFactors(2)
  const exact = shoalFactors(2, SIERRA_K0, true)
  assert.ok(Math.abs(approx.gain - exact.gain) / exact.gain < 0.02)
})

test('wave vectors snap to the 256 m wrap lattice', () => {
  const step = TAU / SIERRA_WRAP_METERS
  const [kx, kz] = quantizeWaveVector(1.15, -0.09)
  assert.ok(Math.abs(kx / step - Math.round(kx / step)) < 1e-9)
  assert.ok(Math.abs(kz / step - Math.round(kz / step)) < 1e-9)
  assert.ok(Math.abs(kx - 1.15) <= step / 2 + 1e-12)
  assert.ok(Math.abs(kz + 0.09) <= step / 2 + 1e-12)
})

test('lake modes keep the four Sierra wave groups with deep-water dispersion', () => {
  assert.equal(SIERRA_LAKE_MODES.length, 4)
  for (const m of SIERRA_LAKE_MODES) {
    const k = Math.hypot(m.x, m.z)
    assert.ok(Math.abs(m.omega - Math.sqrt(9.81 * k + 7.28e-5 * k ** 3)) < 1e-12)
  }
})

test('wave state: bounded phases & offsets, seamless 256 m wrap, downwind travel', () => {
  const state = createSierraWaveState()
  const out = state.update({ time: 1e7 + 0.123, windX: 5.9, windZ: 2.7, windSpeedMs: 6.5, waves: 1 })
  for (const arr of [out.phaseA, out.phaseB]) for (const v of arr) assert.ok(v >= 0 && v < TAU)
  for (const arr of [out.offsets0, out.offsets1]) for (const v of arr) assert.ok(v >= 0 && v < 1)
  assert.ok(Math.abs(out.weights[0] - 1) < 1e-12 && out.weights[1] === 0)

  const a = sampleLakeModes(out, 37.25, -12.5)
  const b = sampleLakeModes(out, 37.25 + 256, -12.5 - 512)
  assert.ok(Math.abs(a.height - b.height) < 1e-5)
  assert.ok(Math.abs(a.slopeX - b.slopeX) < 1e-5)

  // Downwind in the (south, east) plane frame is (windZ, windX).
  const d = [2.7 / Math.hypot(5.9, 2.7), 5.9 / Math.hypot(5.9, 2.7)]
  for (let i = 0; i < 4; i++) {
    assert.ok(out.kxA[i] * d[0] + out.kzA[i] * d[1] > 0, `mode ${i} travels downwind`)
  }
})

test('wave state: heading changes blend over ~4 s with energy-preserving weights', () => {
  const state = createSierraWaveState()
  state.update({ time: 0, windX: 0, windZ: 6 })
  const h0 = state.headingA
  state.update({ time: 0.1, windX: 6, windZ: 0 })
  assert.equal(state.blending, true)
  let t = 0.1
  let sawMid = false
  while (state.blending && t < 10) {
    t += 0.1
    const out = state.update({ time: t, windX: 6, windZ: 0 })
    const norm = out.weights[0] ** 2 + out.weights[1] ** 2
    assert.ok(Math.abs(norm - 1) < 1e-6)
    if (out.weights[1] > 0.4 && out.weights[0] > 0.4) sawMid = true
  }
  assert.equal(state.blending, false)
  assert.ok(sawMid)
  assert.ok(t > 3.5 && t < 5)
  assert.ok(headingDelta(state.headingA, h0) > 1)
  // Small sway below the 12° threshold does not retrigger a blend.
  state.update({ time: t + 0.1, windX: 6, windZ: 0.6 })
  assert.equal(state.blending, false)
})

test('wave state: calm air keeps the heading; amplitudes follow wind and the waves slider', () => {
  const state = createSierraWaveState()
  state.update({ time: 0, windX: 3, windZ: 3 })
  const heading = state.headingA
  // `update` reuses one output object (zero per-frame allocation): copy values out.
  const calmStrength = state.update({ time: 1, windX: 0, windZ: 0, windSpeedMs: 0 }).strength
  assert.equal(state.headingA, heading)
  const breeze = state.update({ time: 2, windX: 3, windZ: 3, windSpeedMs: 6.5, waves: 1 })
  const ampBreeze = breeze.ampA[0]
  const gale = state.update({ time: 3, windX: 3, windZ: 3, windSpeedMs: 15, waves: 1 })
  assert.ok(gale.ampA[0] > ampBreeze)
  const flat = state.update({ time: 4, windX: 3, windZ: 3, windSpeedMs: 15, waves: 0 })
  assert.equal(flat.ampA[0], 0)
  assert.ok(calmStrength > 0)
  assert.ok(Math.abs(windWaveResponse(6.5) - 1) < 1e-9)
})
