import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three/webgpu'
import { uniform } from 'three/tsl'
import { createAnchorFrame } from '../../core/constants.js'
import { StreetlightLod } from './streetlightLod.js'

const frame = createAnchorFrame(37.78, -122.42)
function fixture() {
  const lampSites = []
  for (let i = 0; i < 12; i++) {
    lampSites.push({
      latDeg: frame.latDeg,
      lonDeg: frame.lonDeg,
      ecef: frame.localMetersToECEF((i - 5.5) * 42, 0, 0),
    })
  }
  const lod = new StreetlightLod(12, uniform(1))
  lod.sync([{ lampSites }], '1')
  return { lod, lampSites }
}

function sample(lod, altitude, camera) {
  lod.update(frame, frame.localMetersToECEF(0, altitude, 0), altitude, camera)
  const count = lod.mesh.geometry.instanceCount
  assert.ok(count <= lod.lights.count)
  const data = lod.lights.array.slice(0, count * 4)
  let power = 0, x = 0
  for (let i = 0; i < data.length; i += 4) {
    assert.ok(data[i + 3] > 0)
    power += data[i + 3]
    x += data[i] * data[i + 3]
  }
  return { data, count, power, x: x / power }
}

test('camera motion conserves source weight and weighted centre through both splits', () => {
  const { lod } = fixture()
  assert.equal(sample(lod, 50).count, 0)
  const singles = sample(lod, 700)
  const blocks = sample(lod, 1200)
  const districts = sample(lod, 2000)
  assert.equal(singles.count, 12)
  assert.ok(districts.count < blocks.count && blocks.count < singles.count)
  for (let altitude = 700; altitude <= 2100; altitude += 3) {
    const result = sample(lod, altitude)
    assert.ok(Math.abs(result.power - 12) < 1e-5, String(altitude))
    assert.ok(Math.abs(result.x - 1.56) < 1e-4)
  }
  assert.deepEqual(sample(lod, 1200), blocks)
  assert.deepEqual(sample(lod, 700), singles)
  lod.dispose()
})

test('zoom resolves the same sites, orbital handoff fades to zero, tile removal releases them', () => {
  const { lod, lampSites } = fixture()
  const broad = sample(lod, 1270, new PerspectiveCamera(65))
  const tight = sample(lod, 1270, new PerspectiveCamera(30))
  assert.ok(tight.count > broad.count)
  assert.equal(tight.power, broad.power)
  assert.equal(lod.sources.length, 12)
  assert.ok(sample(lod, 2500).power < broad.power)
  assert.equal(sample(lod, 3000).power, 0)
  assert.equal(lod.mesh.visible, false)
  lod.sync([{ lampSites: lampSites.slice(0, 3) }], '2')
  assert.equal(sample(lod, 1270).power, 3)
  lod.sync([], '')
  assert.equal(sample(lod, 1270).power, 0)
  lod.dispose()
})
