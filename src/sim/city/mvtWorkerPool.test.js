import test from 'node:test'
import assert from 'node:assert/strict'
import { PbfWriter } from 'pbf'
import { MvtWorkerPool } from './mvtWorkerPool.js'
import { parseMvtTile } from './mvtWorker.js'

function zigzag(v) {
  return ((v << 1) ^ (v >> 31)) >>> 0
}

function cmd(id, count) {
  return ((id & 0x7) | (count << 3)) >>> 0
}

/** Encode MVT v2 polygon rings `[[[x,y], ...], ...]` into packed geometry commands. */
function encodePolygonGeometry(rings) {
  const out = []
  let cx = 0
  let cy = 0
  for (const ring of rings) {
    out.push(cmd(1, 1)) // MoveTo(1)
    out.push(zigzag(ring[0][0] - cx), zigzag(ring[0][1] - cy))
    cx = ring[0][0]
    cy = ring[0][1]

    out.push(cmd(2, ring.length - 1)) // LineTo(n - 1)
    for (let i = 1; i < ring.length; i++) {
      out.push(zigzag(ring[i][0] - cx), zigzag(ring[i][1] - cy))
      cx = ring[i][0]
      cy = ring[i][1]
    }
    out.push(cmd(7, 1)) // ClosePath
  }
  return out
}

/** Encode MVT v2 linestrings `[[[x,y], ...], ...]` into packed geometry commands. */
function encodeLineGeometry(lines) {
  const out = []
  let cx = 0
  let cy = 0
  for (const line of lines) {
    out.push(cmd(1, 1))
    out.push(zigzag(line[0][0] - cx), zigzag(line[0][1] - cy))
    cx = line[0][0]
    cy = line[0][1]

    out.push(cmd(2, line.length - 1))
    for (let i = 1; i < line.length; i++) {
      out.push(zigzag(line[i][0] - cx), zigzag(line[i][1] - cy))
      cx = line[i][0]
      cy = line[i][1]
    }
  }
  return out
}

/** Build a spec-compliant Mapbox Vector Tile v2 `.pbf` binary using `PbfWriter`. */
function buildTestMvtBuffer(layerSpecs) {
  const tilePbf = new PbfWriter()

  for (const spec of layerSpecs) {
    const keys = []
    const keyIndex = new Map()
    const values = []
    const valIndex = new Map()

    const internKey = (k) => {
      if (!keyIndex.has(k)) {
        keyIndex.set(k, keys.length)
        keys.push(k)
      }
      return keyIndex.get(k)
    }

    const internVal = (v) => {
      const sig = `${typeof v}:${v}`
      if (!valIndex.has(sig)) {
        valIndex.set(sig, values.length)
        values.push(v)
      }
      return valIndex.get(sig)
    }

    const encodedFeatures = spec.features.map((feat, idx) => {
      const tags = []
      for (const [k, v] of Object.entries(feat.props || {})) {
        tags.push(internKey(k), internVal(v))
      }
      return {
        id: feat.id ?? idx + 1,
        type: feat.type,
        tags,
        geometry: feat.geometry,
      }
    })

    tilePbf.writeMessage(3, (layer, pbf) => {
      pbf.writeVarintField(15, 2) // MVT version 2
      pbf.writeStringField(1, layer.name)
      pbf.writeVarintField(5, layer.extent ?? 4096)

      for (const f of layer.features) {
        pbf.writeMessage(2, (feat, fp) => {
          fp.writeVarintField(1, feat.id)
          if (feat.tags.length) fp.writePackedVarint(2, feat.tags)
          fp.writeVarintField(3, feat.type)
          if (feat.geometry.length) fp.writePackedVarint(4, feat.geometry)
        }, f)
      }

      for (const k of layer.keys) {
        pbf.writeStringField(3, k)
      }

      for (const v of layer.values) {
        pbf.writeMessage(4, (val, vp) => {
          if (typeof val === 'string') vp.writeStringField(1, val)
          else if (typeof val === 'boolean') vp.writeBooleanField(7, val)
          else if (typeof val === 'number') {
            if (Number.isInteger(val) && val >= 0) vp.writeVarintField(5, val)
            else vp.writeDoubleField(3, val)
          }
        }, v)
      }
    }, {
      name: spec.name,
      extent: spec.extent ?? 4096,
      features: encodedFeatures,
      keys,
      values,
    })
  }

  return tilePbf.finish()
}

function createSampleCityMvt() {
  // CW outer ring in MVT Y-down coords (positive signed area), CCW hole (negative signed area)
  const shortBldgRing = [
    [512, 512],
    [1024, 512],
    [1024, 1024],
    [512, 1024],
  ]
  const towerOuterRing = [
    [1536, 1536],
    [2560, 1536],
    [2560, 2560],
    [1536, 2560],
  ]
  const towerHoleRing = [
    [1800, 1800],
    [1800, 2200],
    [2200, 2200],
    [2200, 1800],
  ]
  const riverRing = [
    [0, 3000],
    [4096, 3000],
    [4096, 3500],
    [0, 3500],
  ]
  const oceanRing = [
    [0, 3600],
    [4096, 3600],
    [4096, 4096],
    [0, 4096],
  ]
  const parkRing = [
    [2800, 400],
    [3600, 400],
    [3600, 1200],
    [2800, 1200],
  ]

  return buildTestMvtBuffer([
    {
      name: 'building',
      features: [
        {
          type: 3,
          props: { render_height: 15, colour: '#c0a080' },
          geometry: encodePolygonGeometry([shortBldgRing]),
        },
        {
          type: 3,
          props: { render_height: 120, render_min_height: 4 },
          geometry: encodePolygonGeometry([towerOuterRing, towerHoleRing]),
        },
        {
          type: 3,
          props: { render_height: 80, hide_3d: true },
          geometry: encodePolygonGeometry([shortBldgRing]),
        },
      ],
    },
    {
      name: 'transportation',
      features: [
        {
          type: 2,
          props: { class: 'primary' },
          geometry: encodeLineGeometry([
            [
              [100, 100],
              [2000, 2000],
            ],
          ]),
        },
        {
          type: 2,
          props: { class: 'secondary', brunnel: 'bridge' },
          geometry: encodeLineGeometry([
            [
              [200, 3000],
              [200, 3600],
            ],
          ]),
        },
        {
          type: 2,
          props: { class: 'motorway', brunnel: 'tunnel' },
          geometry: encodeLineGeometry([
            [
              [0, 2048],
              [4096, 2048],
            ],
          ]),
        },
      ],
    },
    {
      name: 'water',
      features: [
        {
          type: 3,
          props: { class: 'river' },
          geometry: encodePolygonGeometry([riverRing]),
        },
        {
          type: 3,
          props: { class: 'ocean' },
          geometry: encodePolygonGeometry([oceanRing]),
        },
      ],
    },
    {
      name: 'park',
      features: [
        {
          type: 3,
          props: { class: 'park' },
          geometry: encodePolygonGeometry([parkRing]),
        },
      ],
    },
  ])
}

test('MvtWorkerPool: empty buffer gracefully returns empty layers in synchronous Node fallback', async () => {
  const pool = new MvtWorkerPool({ size: 2 })
  assert.equal(pool.isWorkerMode, false, 'Node environment should use synchronous fallback')
  assert.equal(pool.size, 2)

  const resA = await pool.parseTile(new ArrayBuffer(0), 4824, 6156)
  assert.deepEqual(resA, {
    tx: 4824,
    ty: 6156,
    buildings: [],
    roads: [],
    waters: [],
    floraPolys: [],
  })

  const resB = await pool.parseTile(new Uint8Array(0), 10, 20)
  assert.equal(resB.tx, 10)
  assert.equal(resB.ty, 20)
  assert.equal(resB.buildings.length, 0)
  assert.equal(resB.roads.length, 0)
  assert.equal(resB.waters.length, 0)
  assert.equal(resB.floraPolys.length, 0)

  pool.dispose()
  assert.equal(pool.isDisposed, true)
})

test('MvtWorkerPool: parses valid MVT buffer with tall-first buildings, holes, Earcut Uint32Array indices, roads, waters & floraPolys', async () => {
  const mvtBytes = createSampleCityMvt()
  const pool = new MvtWorkerPool({ size: 2 })

  const parsed = await pool.parseTile(mvtBytes, 4825, 6157)
  assert.equal(parsed.tx, 4825)
  assert.equal(parsed.ty, 6157)

  // Buildings: hide_3d skipped, sorted tallest-first (120 m before 15 m)
  assert.equal(parsed.buildings.length, 2)
  assert.equal(parsed.buildings[0].height, 120)
  assert.equal(parsed.buildings[0].baseH, 4)
  assert.equal(parsed.buildings[1].height, 15)
  assert.equal(parsed.buildings[1].colour, '#c0a080')

  // Tall tower has outer ring + courtyard hole + pre-triangulated Earcut Uint32Array + crownIndices
  const towerPoly = parsed.buildings[0].polygons[0]
  assert.ok(towerPoly.uvs instanceof Float32Array)
  assert.equal(towerPoly.ringLengths.length, 2, 'outer ring + 1 hole ring')
  assert.equal(towerPoly.ringLengths[0], 4)
  assert.equal(towerPoly.ringLengths[1], 4)
  assert.equal(towerPoly.holeIndices.length, 1)
  assert.equal(towerPoly.holeIndices[0], 4)
  assert.ok(towerPoly.indices instanceof Uint32Array)
  assert.ok(towerPoly.indices.length >= 24, 'holed quad should triangulate into >= 8 triangles')
  assert.equal(towerPoly.indices.length % 3, 0)
  assert.ok(towerPoly.crownIndices instanceof Uint32Array)
  assert.equal(towerPoly.crownIndices.length, 6, 'tower > 40m pre-computes crown Earcut indices')

  // Short building has 2 triangles (6 indices) and no tower crown
  const shortPoly = parsed.buildings[1].polygons[0]
  assert.ok(shortPoly.indices instanceof Uint32Array)
  assert.equal(shortPoly.indices.length, 6)
  assert.equal(shortPoly.crownIndices, null)

  // Roads: primary + secondary bridge kept, tunnel skipped
  assert.equal(parsed.roads.length, 2)
  assert.equal(parsed.roads[0].class, 'primary')
  assert.equal(parsed.roads[0].width, 11)
  assert.equal(parsed.roads[0].isBridge, 0)
  assert.ok(parsed.roads[0].lines[0] instanceof Float32Array)
  assert.equal(parsed.roads[0].lines[0].length, 4)
  assert.equal(parsed.roads[1].class, 'secondary')
  assert.equal(parsed.roads[1].isBridge, 1)

  // Waters: river (non-ocean) + ocean both parsed with pre-computed Uint32Array triangles
  assert.equal(parsed.waters.length, 2)
  assert.equal(parsed.waters[0].class, 'river')
  assert.equal(parsed.waters[0].isOcean, false)
  assert.ok(parsed.waters[0].indices instanceof Uint32Array)
  assert.equal(parsed.waters[0].indices.length, 6)
  assert.equal(parsed.waters[1].class, 'ocean')
  assert.equal(parsed.waters[1].isOcean, true)

  // Flora polygons: park extracted with density & pre-computed Earcut triangles
  assert.equal(parsed.floraPolys.length, 1)
  assert.equal(parsed.floraPolys[0].kind, 'park')
  assert.equal(parsed.floraPolys[0].density, 0.82)
  assert.ok(parsed.floraPolys[0].indices instanceof Uint32Array)
  assert.equal(parsed.floraPolys[0].indices.length, 6)

  pool.dispose()
})

test('MvtWorkerPool: resolves concurrent queued jobs and cleans up properly on dispose()', async () => {
  const mvtBytes = createSampleCityMvt()
  const pool = new MvtWorkerPool({ size: 3 })

  const results = await Promise.all([
    pool.parseTile(mvtBytes, 100, 200),
    pool.parseTile(new ArrayBuffer(0), 101, 201),
    pool.parseTile(mvtBytes, 102, 202),
    pool.parseTile(new Uint8Array(0), 103, 203),
  ])

  assert.deepEqual(
    results.map((r) => [r.tx, r.ty, r.buildings.length]),
    [
      [100, 200, 2],
      [101, 201, 0],
      [102, 202, 2],
      [103, 203, 0],
    ],
  )
  assert.equal(pool.pendingCount, 0)

  // In-flight queued promise rejects when dispose() is called immediately
  const pendingPromise = pool.parseTile(mvtBytes, 104, 204)
  pool.dispose()
  await assert.rejects(pendingPromise, /disposed/i)

  // Subsequent calls after dispose() reject cleanly
  await assert.rejects(pool.parseTile(mvtBytes, 105, 205), /disposed/i)

  // Calling dispose() again is idempotent
  assert.doesNotThrow(() => pool.dispose())
})

test('MvtWorkerPool: browser Worker mode dispatches round-robin with zero-copy ArrayBuffer transfer and terminates on dispose()', async () => {
  const prevWorker = globalThis.Worker
  const instances = []

  class MockWorker {
    constructor(url, opts) {
      this.url = url
      this.opts = opts
      this.messages = []
      this.terminated = false
      this.onmessage = null
      this.onerror = null
      instances.push(this)
    }

    postMessage(msg, transfer) {
      this.messages.push({ msg, transfer })
      queueMicrotask(() => {
        if (this.terminated) return
        const result = parseMvtTile(msg.buffer, msg.tx, msg.ty)
        this.onmessage?.({ data: { id: msg.id, ok: true, result } })
      })
    }

    terminate() {
      this.terminated = true
    }
  }

  globalThis.Worker = MockWorker
  try {
    const pool = new MvtWorkerPool({ size: 2 })
    assert.equal(pool.isWorkerMode, true)
    assert.equal(instances.length, 2)
    assert.equal(instances[0].opts?.type, 'module')

    const bytesA = createSampleCityMvt()
    const bytesB = createSampleCityMvt()
    const [resA, resB] = await Promise.all([
      pool.parseTile(bytesA, 1, 2),
      pool.parseTile(bytesB, 3, 4),
    ])

    assert.equal(resA.tx, 1)
    assert.equal(resA.buildings.length, 2)
    assert.equal(resB.tx, 3)
    assert.equal(resB.buildings.length, 2)

    // Verify round-robin distribution across both workers & zero-copy ArrayBuffer transfer list
    assert.equal(instances[0].messages.length, 1)
    assert.equal(instances[1].messages.length, 1)
    assert.equal(instances[0].messages[0].transfer.length, 1)
    assert.ok(instances[0].messages[0].transfer[0] instanceof ArrayBuffer)
    assert.equal(instances[1].messages[0].transfer.length, 1)
    assert.ok(instances[1].messages[0].transfer[0] instanceof ArrayBuffer)

    pool.dispose()
    assert.equal(instances[0].terminated, true)
    assert.equal(instances[1].terminated, true)
  } finally {
    if (prevWorker === undefined) delete globalThis.Worker
    else globalThis.Worker = prevWorker
  }
})
