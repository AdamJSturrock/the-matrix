import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { float, uniform, vec3, vec4 } from 'three/tsl'
import { evaluateOceanWaterTSL, oceanWaterMaskTSL } from '../planet/oceanWaterTSL.js'
import { buildSierraSurfaceAtlasData, SIERRA_ATLAS_SIZE } from './sierraSurfaceAtlas.js'
import { decodeDepth, decodeShoreDistance } from './sierraShoreField.js'
import {
  SierraWaterRuntime,
  createFallbackShoreTexture,
  createShoreTexture,
  createSierraCityWaterMaterial,
  evaluateSierraOceanTSL,
  getSierraWaterRuntime,
} from './sierraWaterTSL.js'

function makeWorldState(overrides = {}) {
  return {
    realElapsedSec: 42.5,
    water: { style: 'sierra', clarity: 1, waves: 1 },
    weather: { windVector: { x: 5.9, z: 2.7 }, windSpeedMs: 6.5, stormIndex: 0 },
    camera: { localPos: { x: 1234.5, y: 8, z: -9876.25 } },
    ...overrides,
  }
}

const oceanArgs = () => ({
  satRgb: vec3(0.05, 0.22, 0.34),
  bathySample: vec4(0.25, 0.05, 1.0, 0.6),
  uDir: vec3(0.0, 1.0, 0.0),
  nWorld: vec3(0.0, 1.0, 0.0),
  viewDir: vec3(0.0, 0.707, 0.707),
  sunDirECEF: vec3(0.5, 0.7, 0.5),
  sunDirScene: vec3(0.5, 0.7, 0.5),
  wPos: vec3(12.3, 0.0, 45.6),
  camDist: float(450.0),
  camAlt: float(220.0),
  time: float(12.5),
  windVec: vec3(5.9, 0, 2.7).xz,
  windSpeed: float(11.0),
  tideMeters: float(0.45),
  waterVisible: float(1.0),
})

test('runtime update is idempotent per frame and keeps GPU inputs bounded', () => {
  const rt = new SierraWaterRuntime()
  const ws = makeWorldState({ realElapsedSec: 3.6e6 + 0.25 })
  assert.equal(rt.update(ws), true)
  assert.equal(rt.update(ws), false, 'second call in the same frame is a no-op')
  const u = rt.uniforms
  for (const key of ['phaseA', 'phaseB']) {
    for (const c of ['x', 'y', 'z', 'w']) assert.ok(u[key].value[c] >= 0 && u[key].value[c] < Math.PI * 2)
  }
  for (const key of ['offsets0', 'offsets1']) {
    for (const c of ['x', 'y', 'z', 'w']) assert.ok(u[key].value[c] >= 0 && u[key].value[c] < 1)
  }
  for (const c of ['x', 'y', 'z']) assert.ok(u.camOffsetMod.value[c] >= 0 && u.camOffsetMod.value[c] < 256)
  assert.ok(Math.abs(u.camOffsetMod.value.x - (1234.5 - 4 * 256)) < 1e-9)
})

test('runtime turbidity follows clarity and storms; waves slider reaches the amplitudes', () => {
  const rt = new SierraWaterRuntime()
  rt.update(makeWorldState({ realElapsedSec: 1 }))
  const base = rt.uniforms.turbidity.value
  rt.update(makeWorldState({ realElapsedSec: 2, water: { style: 'sierra', clarity: 0.5, waves: 1 } }))
  const murky = rt.uniforms.turbidity.value
  rt.update(
    makeWorldState({
      realElapsedSec: 3,
      weather: { windVector: { x: 5.9, z: 2.7 }, windSpeedMs: 6.5, stormIndex: 1 },
    }),
  )
  const storm = rt.uniforms.turbidity.value
  assert.ok(Math.abs(base - 1) < 1e-9)
  assert.ok(murky > base && storm > base)
  rt.update(makeWorldState({ realElapsedSec: 4, water: { style: 'sierra', clarity: 1, waves: 0 } }))
  assert.equal(rt.uniforms.ampA.value.x, 0)
  assert.equal(rt.uniforms.strength.value, 0)
})

test('getSierraWaterRuntime is a shared lazy singleton', () => {
  assert.equal(getSierraWaterRuntime(), getSierraWaterRuntime())
})

test('evaluateSierraOceanTSL is a drop-in for the classic ocean contract', () => {
  const classic = evaluateOceanWaterTSL(oceanArgs())
  const sierra = evaluateSierraOceanTSL({
    ...oceanArgs(),
    sampleNightRefl: (offset) => vec3(offset.x, offset.y, 0.1),
  })
  for (const key of ['waterMask', 'color', 'roughness', 'emissive']) {
    assert.equal(classic[key]?.isNode, true, `classic ${key}`)
    assert.equal(sierra[key]?.isNode, true, `sierra ${key}`)
  }
  assert.equal(oceanWaterMaskTSL({ satRgb: vec3(0.1), bathySample: vec4(0, 0, 1, 0) })?.isNode, true)
})

test('city Sierra material builds every output node and rebinds its shore field', () => {
  const fallback = createFallbackShoreTexture()
  const sw = createSierraCityWaterMaterial({
    sunDirECEF: uniform(new THREE.Vector3(0.5, 0.4, 0.7)),
    sunDirScene: uniform(new THREE.Vector3(0.5, 0.6, 0.4)),
    nightGlow: uniform(0.2),
    shoreTexture: fallback,
  })
  const m = sw.material
  assert.equal(m.isNodeMaterial, true)
  for (const key of ['colorNode', 'emissiveNode', 'normalNode', 'roughnessNode']) {
    assert.equal(m[key]?.isNode, true, key)
  }
  assert.equal(m.polygonOffset, true)
  assert.equal(sw.shoreNode.value, fallback)
  const field = createShoreTexture(new Uint8Array(4 * 4 * 4), 4)
  sw.shoreNode.value = field
  assert.equal(sw.shoreNode.value, field)
  m.dispose()
})

test('fallback shore field decodes to calm 3 m water away from any bank', () => {
  const tex = createFallbackShoreTexture()
  const [r, g, b, a] = tex.image.data
  assert.ok(Math.abs(decodeShoreDistance(r / 255) - 30) < 0.5)
  assert.ok(Math.abs(decodeDepth(g / 255) - 3) < 0.1)
  assert.ok(Math.abs(b - 128) <= 1 && Math.abs(a - 128) <= 1)
  assert.equal(tex.flipY, false)
})

test('surface atlas is deterministic, periodic and centred on flat slopes', () => {
  const a = buildSierraSurfaceAtlasData()
  const b = buildSierraSurfaceAtlasData()
  assert.equal(a.length, SIERRA_ATLAS_SIZE * SIERRA_ATLAS_SIZE * 4)
  assert.deepEqual(a.subarray(0, 64), b.subarray(0, 64))
  let sx = 0
  let sy = 0
  const n = a.length / 4
  for (let i = 0; i < n; i++) {
    sx += a[4 * i]
    sy += a[4 * i + 1]
  }
  // Slopes come from wrapped central differences, so they average to 0.5 over the tile.
  assert.ok(Math.abs(sx / n - 127.5) < 1.5)
  assert.ok(Math.abs(sy / n - 127.5) < 1.5)
  assert.throws(() => buildSierraSurfaceAtlasData(100), RangeError)
})
