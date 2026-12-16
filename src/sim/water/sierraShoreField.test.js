import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SHORE_SD_MAX,
  SHORE_SD_MIN,
  WATER_KIND_LAKE,
  WATER_KIND_OTHER,
  WATER_KIND_POND,
  WATER_KIND_POOL,
  WATER_KIND_RIVER,
  bankDepth,
  buildSierraShoreField,
  classifyWaterKind,
  decodeDepth,
  decodeShoreDistance,
  encodeDepth,
  encodeShoreDistance,
} from './sierraShoreField.js'

function sampler(field) {
  const W = field.size
  return (u, v) => {
    const c = Math.min(W - 1, Math.floor(u * W))
    const r = Math.min(W - 1, Math.floor(v * W))
    const o = (r * W + c) * 4
    return {
      sd: decodeShoreDistance(field.data[o] / 255),
      depth: decodeDepth(field.data[o + 1] / 255),
      fu: (field.data[o + 2] / 255 - 0.5) * 4,
      fv: (field.data[o + 3] / 255 - 0.5) * 4,
    }
  }
}

test('classifyWaterKind maps OpenMapTiles water classes', () => {
  assert.equal(classifyWaterKind('river'), WATER_KIND_RIVER)
  assert.equal(classifyWaterKind('canal'), WATER_KIND_RIVER)
  assert.equal(classifyWaterKind('lake'), WATER_KIND_LAKE)
  assert.equal(classifyWaterKind('reservoir'), WATER_KIND_LAKE)
  assert.equal(classifyWaterKind('pond'), WATER_KIND_POND)
  assert.equal(classifyWaterKind('swimming_pool'), WATER_KIND_POOL)
  assert.equal(classifyWaterKind('dock'), WATER_KIND_OTHER)
  assert.equal(classifyWaterKind(undefined), WATER_KIND_OTHER)
})

test('shore distance encoding is precise across the waterline band and round-trips', () => {
  for (const sd of [-5, -1, -0.2, 0, 0.15, 0.5, 2, 9.5]) {
    const back = decodeShoreDistance(encodeShoreDistance(sd) / 255)
    assert.ok(Math.abs(back - sd) <= 0.045, `sd ${sd} -> ${back}`)
  }
  for (const sd of [15, 30]) {
    const back = decodeShoreDistance(encodeShoreDistance(sd) / 255)
    assert.ok(Math.abs(back - sd) <= 0.3, `sd ${sd} -> ${back}`)
  }
  assert.equal(decodeShoreDistance(encodeShoreDistance(1e9) / 255), SHORE_SD_MAX)
  assert.equal(decodeShoreDistance(encodeShoreDistance(-1e9) / 255), SHORE_SD_MIN)
  assert.ok(Math.abs(decodeDepth(encodeDepth(6) / 255) - 6) < 0.15)
})

test('bilinear filtering of the encoded distance keeps the waterline within 10 cm', () => {
  // Two neighbouring texels 10 m apart straddling a straight bank (true zero at 30% of the way).
  const a = encodeShoreDistance(-3) / 255
  const b = encodeShoreDistance(7) / 255
  let crossing = null
  for (let i = 0; i <= 1000; i++) {
    const t = i / 1000
    if (decodeShoreDistance(a + (b - a) * t) >= 0) {
      crossing = t
      break
    }
  }
  assert.ok(crossing !== null)
  assert.ok(Math.abs(crossing * 10 - 3) < 0.1, `waterline at ${crossing * 10} m`)
})

test('bank profile shelves from 0 m at the waterline towards the body depth', () => {
  assert.equal(bankDepth(0, 5), 0)
  assert.equal(bankDepth(-3, 5), 0)
  assert.ok(bankDepth(2, 5) < bankDepth(10, 5))
  assert.ok(bankDepth(1000, 5) <= 5 && bankDepth(1000, 5) > 4.99)
})

test('river field: downhill bank-parallel current, slack banks, no false bank at tile clip edges', () => {
  // A 200 m wide river crossing the whole 2 km tile west->east (MVT buffer beyond the edges).
  const river = {
    kind: WATER_KIND_RIVER,
    rings: [new Float32Array([-0.02, 0.45, 1.02, 0.45, 1.02, 0.55, -0.02, 0.55])],
  }
  const field = buildSierraShoreField([river], { tileMeters: 2000, elevAtUV: (u) => 12 - 6 * u })
  const at = sampler(field)
  const mid = at(0.5, 0.5)
  const bank = at(0.5, 0.452)
  const land = at(0.5, 0.35)
  const edge = at(0.002, 0.5)

  assert.equal(field.bodies[0].confident, true)
  assert.ok(mid.fu > 0.4, `flows east (downhill): ${mid.fu}`)
  assert.ok(Math.abs(mid.fv) < 0.05)
  assert.ok(bank.fu < mid.fu * 0.5, 'slack water near the bank')
  assert.ok(bank.sd > 0 && bank.sd < 3, `near-bank distance ${bank.sd}`)
  assert.ok(land.sd < 0)
  assert.ok(edge.sd > 30, 'tile clip edge is not a bank')
  assert.ok(mid.depth > 3 && mid.depth < 15)
})

test('river field: a river with no gradient picks a stable global direction at reduced speed', () => {
  const river = {
    kind: WATER_KIND_RIVER,
    rings: [new Float32Array([-0.02, 0.45, 1.02, 0.45, 1.02, 0.55, -0.02, 0.55])],
  }
  const flat = buildSierraShoreField([river], { tileMeters: 2000, elevAtUV: () => 3 })
  const sloped = buildSierraShoreField([river], { tileMeters: 2000, elevAtUV: (u) => 12 - 6 * u })
  assert.equal(flat.bodies[0].confident, false)
  assert.ok(flat.bodies[0].axis[0] > 0)
  assert.ok(flat.bodies[0].speed < sloped.bodies[0].speed)
})

test('lake field: still water, island holes become land, depth grows offshore', () => {
  const lake = {
    kind: WATER_KIND_LAKE,
    rings: [
      new Float32Array([0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.1, 0.9]),
      new Float32Array([0.45, 0.45, 0.45, 0.55, 0.55, 0.55, 0.55, 0.45]),
    ],
  }
  const field = buildSierraShoreField([lake], { tileMeters: 2000 })
  const at = sampler(field)
  const island = at(0.5, 0.5)
  const open = at(0.3, 0.3)
  assert.ok(island.sd < 0, 'island is land')
  assert.ok(open.sd > 20)
  assert.ok(Math.abs(open.fu) < 0.02 && Math.abs(open.fv) < 0.02)
  assert.ok(bankDepth(at(0.105, 0.3).sd, open.depth) < bankDepth(open.sd, open.depth))
  assert.ok(field.waterTexels > 0)
})

test('empty polygon list yields an all-land field without throwing', () => {
  const field = buildSierraShoreField([], { tileMeters: 1500, size: 32 })
  assert.equal(field.size, 32)
  assert.equal(field.waterTexels, 0)
  assert.equal(field.data.length, 32 * 32 * 4)
})
