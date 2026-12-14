import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as THREE from 'three/webgpu'
import { HorizonGrassSystem } from './HorizonGrassSystem.js'
import {
  FRUSTUM_GUARD_BAND,
  HeightCellCache,
  INNER_RING_RADIUS,
  MAX_GRASS_INSTANCES,
  OUTER_MIN_DENSITY,
  OUTER_RING_RADIUS,
  computeOuterThinningFactor,
  createHorizonState,
  extractCameraFrustumPlanes,
  extractFrustumPlanes,
  isPointHorizonOccluded,
  isSphereInFrustum,
  multiplyMat4,
  packHorizonGrassRings,
  rebuildHorizonTable,
} from './horizonGrassRings.js'

/**
 * Column-major OpenGL/WebGL perspective matrix helper for pure Node unit tests.
 */
function makePerspectiveMatrix(fovRad, aspect, near, far) {
  const f = 1 / Math.tan(fovRad * 0.5)
  const nf = 1 / (near - far)
  return new Float64Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ])
}

/**
 * Column-major view matrix for a camera at (eyeX, eyeY, eyeZ) rotated by yawRad around +Y.
 * At yawRad = 0, camera looks along -Z; at yawRad = -Math.PI / 2, camera looks along +X.
 */
function makeYawViewMatrix(eyeX, eyeY, eyeZ, yawRad) {
  const c = Math.cos(yawRad)
  const s = Math.sin(yawRad)
  return new Float64Array([
    c, 0, s, 0,
    0, 1, 0, 0,
    -s, 0, c, 0,
    -(c * eyeX - s * eyeZ), -eyeY, -(s * eyeX + c * eyeZ), 1,
  ])
}

function rollingMeadowHeight(x, z) {
  return 24 + 14 * Math.sin(x * 0.013 + 0.4) * Math.cos(z * 0.017 - 0.2)
}

describe('horizonGrassRings', () => {
  it('preserves bit-identical (x, y, z, scale, rotY, color) and TRS matrices under camera shift (+13.7 m, -28.4 m)', () => {
    const cap = 25000
    const matA = new Float32Array(cap * 16)
    const colA = new Float32Array(cap * 3)
    const recA = []

    const matB = new Float32Array(cap * 16)
    const colB = new Float32Array(cap * 3)
    const recB = []

    const cacheA = new HeightCellCache(14)
    const cacheB = new HeightCellCache(14)

    // Test across arbitrary world coordinates (including negative quadrants when shifted)
    const camAX = -18.5
    const camAZ = 12.2
    const camBX = camAX + 13.7
    const camBZ = camAZ - 28.4

    packHorizonGrassRings({
      camX: camAX,
      camZ: camAZ,
      sampleH: rollingMeadowHeight,
      matrixArray: matA,
      colorArray: colA,
      maxInstances: cap,
      cullingEnabled: false,
      heightCache: cacheA,
      outRecords: recA,
    })

    packHorizonGrassRings({
      camX: camBX,
      camZ: camBZ,
      sampleH: rollingMeadowHeight,
      matrixArray: matB,
      colorArray: colB,
      maxInstances: cap,
      cullingEnabled: false,
      heightCache: cacheB,
      outRecords: recB,
    })

    const mapA = new Map(recA.map((r) => [r.key, r]))
    let overlapInner = 0
    let overlapOuter = 0

    for (const rb of recB) {
      const ra = mapA.get(rb.key)
      if (!ra) continue

      if (rb.ringId === 0) overlapInner++
      else overlapOuter++

      assert.ok(Object.is(ra.x, rb.x), `x mismatch at ${rb.key}`)
      assert.ok(Object.is(ra.y, rb.y), `y mismatch at ${rb.key}`)
      assert.ok(Object.is(ra.z, rb.z), `z mismatch at ${rb.key}`)
      assert.ok(Object.is(ra.scale, rb.scale), `scale mismatch at ${rb.key}`)
      assert.ok(Object.is(ra.rotY, rb.rotY), `rotY mismatch at ${rb.key}`)
      assert.ok(Object.is(ra.r, rb.r), `color.r mismatch at ${rb.key}`)
      assert.ok(Object.is(ra.g, rb.g), `color.g mismatch at ${rb.key}`)
      assert.ok(Object.is(ra.b, rb.b), `color.b mismatch at ${rb.key}`)

      // Bit-identical Float32 TRS matrix & instance color entries
      const mOffA = ra.index * 16
      const mOffB = rb.index * 16
      for (let k = 0; k < 16; k++) {
        assert.ok(
          Object.is(matA[mOffA + k], matB[mOffB + k]),
          `TRS matrix element [${k}] mismatch at ${rb.key}`,
        )
      }
      const cOffA = ra.index * 3
      const cOffB = rb.index * 3
      for (let k = 0; k < 3; k++) {
        assert.ok(
          Object.is(colA[cOffA + k], colB[cOffB + k]),
          `Color buffer element [${k}] mismatch at ${rb.key}`,
        )
      }
    }

    assert.ok(overlapInner > 2000, `Expected substantial inner-ring overlap, got ${overlapInner}`)
    assert.ok(overlapOuter > 3000, `Expected substantial outer-ring overlap, got ${overlapOuter}`)
  })

  it('produces zero yaw boiling and bit-identical tufts under camera yaw rotation (with cached heights)', () => {
    const eye = { x: 42.3, y: 34.0, z: -64.8 }
    const proj = makePerspectiveMatrix((70 * Math.PI) / 180, 16 / 9, 0.5, 1800)

    const planesYaw0 = extractFrustumPlanes(proj, makeYawViewMatrix(eye.x, eye.y, eye.z, 0.15))
    const planesYaw1 = extractFrustumPlanes(proj, makeYawViewMatrix(eye.x, eye.y, eye.z, 0.55))

    const sharedCache = new HeightCellCache()

    // Reference full 360° unculled field at the same camera position
    const refCap = 25000
    const refMat = new Float32Array(refCap * 16)
    const refCol = new Float32Array(refCap * 3)
    const refRec = []
    packHorizonGrassRings({
      camX: eye.x,
      camZ: eye.z,
      sampleH: rollingMeadowHeight,
      matrixArray: refMat,
      colorArray: refCol,
      maxInstances: refCap,
      frustumPlanes: null,
      cullingEnabled: false,
      heightCache: sharedCache,
      outRecords: refRec,
    })
    const refMap = new Map(refRec.map((r) => [r.key, r]))

    // Now rotate camera between two overlapping frustum yaws: >98% height cache hits expected!
    const hitsBefore = sharedCache.hits
    const missesBefore = sharedCache.misses
    const mat0 = new Float32Array(MAX_GRASS_INSTANCES * 16)
    const col0 = new Float32Array(MAX_GRASS_INSTANCES * 3)
    const rec0 = []
    const res0 = packHorizonGrassRings({
      camX: eye.x,
      camZ: eye.z,
      sampleH: rollingMeadowHeight,
      matrixArray: mat0,
      colorArray: col0,
      maxInstances: MAX_GRASS_INSTANCES,
      frustumPlanes: planesYaw0,
      cullingEnabled: false,
      heightCache: sharedCache,
      outRecords: rec0,
    })

    const mat1 = new Float32Array(MAX_GRASS_INSTANCES * 16)
    const col1 = new Float32Array(MAX_GRASS_INSTANCES * 3)
    const rec1 = []
    const res1 = packHorizonGrassRings({
      camX: eye.x,
      camZ: eye.z,
      sampleH: rollingMeadowHeight,
      matrixArray: mat1,
      colorArray: col1,
      maxInstances: MAX_GRASS_INSTANCES,
      frustumPlanes: planesYaw1,
      cullingEnabled: false,
      heightCache: sharedCache,
      outRecords: rec1,
    })

    const yawHits = sharedCache.hits - hitsBefore
    const yawMisses = sharedCache.misses - missesBefore
    assert.equal(yawMisses, 0, `Expected 0 cache misses across yaw pan, got ${yawMisses}`)
    assert.ok(yawHits > 10000, `Expected >10000 cache hits across yaw pan, got ${yawHits}`)

    // Re-evaluating the active frustum achieves 0 redundant sampleH calls (100% cache hit)
    const missesBeforeRepeat = sharedCache.misses
    packHorizonGrassRings({
      camX: eye.x,
      camZ: eye.z,
      sampleH: rollingMeadowHeight,
      matrixArray: mat1,
      colorArray: col1,
      maxInstances: MAX_GRASS_INSTANCES,
      frustumPlanes: planesYaw1,
      cullingEnabled: false,
      heightCache: sharedCache,
    })
    assert.equal(sharedCache.misses, missesBeforeRepeat, 'Expected 0 cache misses on repeated frustum')

    // Frustum culling must significantly reduce candidate count compared to 360°
    assert.ok(res0.visibleCount > 800 && res0.visibleCount < refRec.length * 0.65)
    assert.ok(res1.visibleCount > 800 && res1.visibleCount < refRec.length * 0.65)

    const map0 = new Map(rec0.map((r) => [r.key, r]))
    const map1 = new Map(rec1.map((r) => [r.key, r]))

    // Every tuft in the intersection of both frustums MUST appear in both (zero popping/boiling)
    let sharedCount = 0
    for (const ref of refRec) {
      const guard = FRUSTUM_GUARD_BAND + ref.scale * 0.5
      const in0 = isSphereInFrustum(planesYaw0, ref.x, ref.y + ref.scale * 0.5, ref.z, guard)
      const in1 = isSphereInFrustum(planesYaw1, ref.x, ref.y + ref.scale * 0.5, ref.z, guard)
      if (in0 && in1) {
        const r0 = map0.get(ref.key)
        const r1 = map1.get(ref.key)
        assert.ok(r0 && r1, `Tuft ${ref.key} boiled/popped during yaw rotation`)
        sharedCount++

        assert.ok(Object.is(r0.x, r1.x))
        assert.ok(Object.is(r0.y, r1.y))
        assert.ok(Object.is(r0.z, r1.z))
        assert.ok(Object.is(r0.scale, r1.scale))
        assert.ok(Object.is(r0.rotY, r1.rotY))
        assert.ok(Object.is(r0.r, r1.r))
        assert.ok(Object.is(r0.g, r1.g))
        assert.ok(Object.is(r0.b, r1.b))

        for (let k = 0; k < 16; k++) {
          assert.ok(Object.is(mat0[r0.index * 16 + k], mat1[r1.index * 16 + k]))
        }
      }
    }

    assert.ok(sharedCount > 500, `Expected >500 shared frustum tufts, got ${sharedCount}`)

    // Also verify every frustum-packed tuft matches the 360° reference bit-for-bit
    for (const r0 of rec0) {
      const ref = refMap.get(r0.key)
      assert.ok(ref)
      assert.ok(Object.is(r0.x, ref.x))
      assert.ok(Object.is(r0.y, ref.y))
      assert.ok(Object.is(r0.z, ref.z))
      assert.ok(Object.is(r0.scale, ref.scale))
    }
  })

  it('culls valley grass behind a ridge, preserves hilltop grass, tightly compacts visibleCount < candidateTotal, and writes valid column-major 4x4 TRS matrices', () => {
    // Ridge fixture: meadow floor at y = 10 m, steep north-south ridge along x = 72 m peaking at y = 68 m,
    // and low hidden valley at y = 10 m for x > 115 m.
    const ridgeHeight = (x, _z) => {
      const d = (x - 72) / 18
      return 10 + 58 * Math.exp(-d * d)
    }

    const camLocal = { x: 0, y: 12.2, z: 0 }
    const horizonState = createHorizonState()
    horizonState.active = true
    rebuildHorizonTable(horizonState, camLocal, ridgeHeight)

    // Camera looks east (+X, yaw = -PI/2) directly toward the ridge and hidden valley behind it
    const proj = makePerspectiveMatrix((75 * Math.PI) / 180, 16 / 9, 0.5, 1800)
    const view = makeYawViewMatrix(camLocal.x, camLocal.y, camLocal.z, -Math.PI * 0.5)
    const planes = extractFrustumPlanes(proj, view)

    // First verify unculled baseline has plenty of tufts in the valley behind the ridge
    const unculledMat = new Float32Array(MAX_GRASS_INSTANCES * 16)
    const unculledRec = []
    const unculledRes = packHorizonGrassRings({
      camX: camLocal.x,
      camZ: camLocal.z,
      sampleH: ridgeHeight,
      matrixArray: unculledMat,
      maxInstances: MAX_GRASS_INSTANCES,
      frustumPlanes: planes,
      cullingEnabled: false,
      outRecords: unculledRec,
    })
    const unculledBehindRidge = unculledRec.filter((r) => r.x > 135 && r.x < 340 && Math.abs(r.z) < 70)
    assert.ok(
      unculledBehindRidge.length > 150,
      `Expected valley behind ridge to contain >150 unculled tufts, got ${unculledBehindRidge.length}`,
    )

    // Now run with radial 180 x 48 horizon culling enabled
    const culledMat = new Float32Array(MAX_GRASS_INSTANCES * 16)
    const culledCol = new Float32Array(MAX_GRASS_INSTANCES * 3)
    const culledRec = []
    const res = packHorizonGrassRings({
      camX: camLocal.x,
      camZ: camLocal.z,
      sampleH: ridgeHeight,
      matrixArray: culledMat,
      colorArray: culledCol,
      maxInstances: MAX_GRASS_INSTANCES,
      frustumPlanes: planes,
      cullingEnabled: true,
      isHorizonOccluded: (x, z, topY) => isPointHorizonOccluded(horizonState, x, z, topY),
      outRecords: culledRec,
    })

    assert.equal(res.candidateTotal, unculledRes.candidateTotal)
    assert.ok(res.visibleCount > 0, 'Expected visible foreground and hilltop grass')
    assert.ok(
      res.visibleCount < res.candidateTotal,
      `Expected visibleCount (${res.visibleCount}) < candidateTotal (${res.candidateTotal})`,
    )
    assert.equal(res.culledCount, res.candidateTotal - res.visibleCount)
    assert.ok(res.culledCount >= unculledBehindRidge.length)

    // Valley floor behind the ridge must be completely rejected
    const visibleBehindRidge = culledRec.filter((r) => r.x > 135 && r.x < 340 && Math.abs(r.z) < 70)
    assert.equal(
      visibleBehindRidge.length,
      0,
      `Expected 0 visible tufts in hidden valley behind ridge, got ${visibleBehindRidge.length}`,
    )

    // Hilltop / upper front crest tufts near x in [58, 75] must remain visible
    const hilltopVisible = culledRec.filter((r) => r.x >= 58 && r.x <= 75 && r.y > 46)
    assert.ok(
      hilltopVisible.length > 25,
      `Expected hilltop tufts to remain visible, got ${hilltopVisible.length}`,
    )

    // Verify tight compaction into 0 .. visibleCount - 1 and valid column-major 4x4 TRS matrices
    assert.equal(culledRec.length, res.visibleCount)
    for (let i = 0; i < res.visibleCount; i++) {
      const rec = culledRec[i]
      const base = i * 16

      const m00 = culledMat[base]
      const m10 = culledMat[base + 1]
      const m20 = culledMat[base + 2]
      const m30 = culledMat[base + 3]

      const m01 = culledMat[base + 4]
      const m11 = culledMat[base + 5]
      const m21 = culledMat[base + 6]
      const m31 = culledMat[base + 7]

      const m02 = culledMat[base + 8]
      const m12 = culledMat[base + 9]
      const m22 = culledMat[base + 10]
      const m32 = culledMat[base + 11]

      const tx = culledMat[base + 12]
      const ty = culledMat[base + 13]
      const tz = culledMat[base + 14]
      const tw = culledMat[base + 15]

      // Homogeneous bottom row & pure Y-axis rotation structure
      assert.equal(m30, 0)
      assert.equal(m31, 0)
      assert.equal(m32, 0)
      assert.equal(tw, 1)
      assert.equal(m10, 0)
      assert.equal(m01, 0)
      assert.equal(m21, 0)
      assert.equal(m12, 0)

      // Positive non-zero uniform scale (no degenerate 0-scaled occluded instances!)
      assert.ok(m11 > 0.5, `Expected positive Y scale at compacted slot ${i}, got ${m11}`)
      assert.ok(Math.abs(m11 - Math.fround(rec.scale)) === 0)
      assert.ok(Math.abs(Math.hypot(m00, m20) - m11) < 1e-5)
      assert.ok(Math.abs(Math.hypot(m02, m22) - m11) < 1e-5)
      // Right-handed Y rotation: m20 = -sin*s, m02 = +sin*s, det2x2 = s^2
      assert.ok(Math.abs(m20 + m02) < 1e-6)
      assert.ok(Math.abs(m00 * m22 - m20 * m02 - m11 * m11) < 1e-4)

      // Translation column matches world position
      assert.equal(tx, Math.fround(rec.x))
      assert.equal(ty, Math.fround(rec.y))
      assert.equal(tz, Math.fround(rec.z))
    }
  })

  it('reduces outer-ring density smoothly and monotonically with distance while remaining 100% deterministic', () => {
    assert.equal(computeOuterThinningFactor(INNER_RING_RADIUS), 1.0)
    assert.equal(computeOuterThinningFactor(OUTER_RING_RADIUS), OUTER_MIN_DENSITY)

    let prevFactor = computeOuterThinningFactor(INNER_RING_RADIUS)
    for (let s = 1; s <= 1000; s++) {
      const d =
        INNER_RING_RADIUS + ((OUTER_RING_RADIUS - INNER_RING_RADIUS) * s) / 1000
      const f = computeOuterThinningFactor(d)
      assert.ok(f < prevFactor, `Thinning factor not strictly decreasing at d=${d}`)
      prevFactor = f
    }

    const flatMeadow = () => 18.0
    const cap = 25000
    const mat1 = new Float32Array(cap * 16)
    const col1 = new Float32Array(cap * 3)
    const rec1 = []

    const res1 = packHorizonGrassRings({
      camX: 120.0,
      camZ: -85.0,
      sampleH: flatMeadow,
      matrixArray: mat1,
      colorArray: col1,
      maxInstances: cap,
      cullingEnabled: false,
      outRecords: rec1,
    })

    // Measure empirical areal density (tufts per m^2) across inner ring + 4 outer radial bands
    const bands = [
      { label: 'inner [10..90m]', r0: 10, r1: 90, count: 0 },
      { label: 'outer0 [100..175m]', r0: 100, r1: 175, count: 0 },
      { label: 'outer1 [175..250m]', r0: 175, r1: 250, count: 0 },
      { label: 'outer2 [250..325m]', r0: 250, r1: 325, count: 0 },
      { label: 'outer3 [325..410m]', r0: 325, r1: 410, count: 0 },
    ]

    for (const r of rec1) {
      const dist = Math.hypot(r.x - 120.0, r.z - -85.0)
      for (const b of bands) {
        if (dist >= b.r0 && dist < b.r1) {
          b.count++
          break
        }
      }
    }

    const densities = bands.map(
      (b) => b.count / (Math.PI * (b.r1 * b.r1 - b.r0 * b.r0)),
    )

    for (let i = 1; i < densities.length; i++) {
      assert.ok(
        densities[i] < densities[i - 1],
        `Expected ${bands[i].label} density (${densities[i].toFixed(4)}) < ${bands[i - 1].label} density (${densities[i - 1].toFixed(4)})`,
      )
    }
    assert.ok(densities[densities.length - 1] > 0, 'Furthest outer band must retain grass tufts')

    // Determinism check: second independent run must produce bit-identical buffers
    const mat2 = new Float32Array(cap * 16)
    const col2 = new Float32Array(cap * 3)
    const res2 = packHorizonGrassRings({
      camX: 120.0,
      camZ: -85.0,
      sampleH: flatMeadow,
      matrixArray: mat2,
      colorArray: col2,
      maxInstances: cap,
      cullingEnabled: false,
    })

    assert.equal(res2.visibleCount, res1.visibleCount)
    for (let i = 0; i < res1.visibleCount * 16; i++) {
      assert.ok(Object.is(mat1[i], mat2[i]))
    }
    for (let i = 0; i < res1.visibleCount * 3; i++) {
      assert.ok(Object.is(col1[i], col2[i]))
    }
  })

  it('gracefully handles null/mocked cameras, 6 m screen-edge guard band, and planet localRoot transforms', () => {
    assert.equal(extractCameraFrustumPlanes(null), null)
    assert.equal(extractCameraFrustumPlanes({}), null)

    const proj = makePerspectiveMatrix(Math.PI * 0.5, 1.0, 1.0, 1000.0) // 90° symmetric FOV -> x = +-z edges
    const localEye = { x: 10, y: 15, z: 20 }
    const localView = makeYawViewMatrix(localEye.x, localEye.y, localEye.z, 0) // looks along -Z

    // Simulate planet ECEF localRoot offset (+6,371,000 m Y translation)
    const localToWorld = new Float64Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      -42000, 6371000, 19500, 1,
    ])
    const worldToLocal = new Float64Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      42000, -6371000, -19500, 1,
    ])
    const worldView = multiplyMat4(new Float64Array(16), localView, worldToLocal)

    const mockCamera = {
      projectionMatrix: { elements: proj },
      matrixWorldInverse: { elements: worldView },
    }
    const planes = extractCameraFrustumPlanes(mockCamera, { elements: localToWorld }, localEye)
    assert.ok(planes, 'Expected valid local-space frustum planes from planet-offset camera')

    // At 50 m ahead (z = 20 - 50 = -30), 90° FOV right frustum edge is at x = 10 + 50 = 60.
    // A point 4 m outside the geometric right edge (x = 64 -> perpendicular distance 4/sqrt(2) = 2.83 m < 6 m)
    // MUST stay inside the 6 m guard band, while a point 20 m outside (x = 80 -> 14.1 m > 6 m) MUST be culled!
    assert.equal(isSphereInFrustum(planes, 64, 15, -30, FRUSTUM_GUARD_BAND), true)
    assert.equal(isSphereInFrustum(planes, 80, 15, -30, FRUSTUM_GUARD_BAND), false)
  })

  it('integrates cleanly with HorizonGrassSystem API, blackboard, altitude fade, and far-from-anchor flight', async () => {
    const sys = new HorizonGrassSystem()
    const localRoot = new THREE.Group()
    const ridgeHeight = (x, _z) => {
      const d = (x - 5500) / 18
      return 12 + 56 * Math.exp(-d * d)
    }

    const worldState = {
      realElapsedSec: 12.5,
      planet: { sampleLocalHeight: ridgeHeight },
      weather: { windVector: { x: 5.2, z: -2.1 } },
      toggles: { horizonCulling: true, horizonDebug: true },
      camera: {
        altitude: 14.5,
        // Fly 6.6 km away from origin (well past old 2,200 m cutoff!)
        localPos: { x: 5425, y: 26.5, z: -3800 },
      },
      flora: {
        culling: {},
      },
    }

    await sys.init({ roots: { localRoot }, worldState })
    sys.registerHabitatZone({ id: 'test-zone' })
    assert.equal(worldState.flora.habitatZones, 1)

    const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.5, 2500)
    cam.position.set(5425, 26.5, -3800)
    cam.lookAt(5600, 20, -3800)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()

    sys.render(null, null, cam, worldState)

    assert.equal(sys._grassMesh.visible, true)
    assert.ok(sys._grassMesh.count > 0, 'Expected visible compacted grass far from origin')
    assert.equal(sys._grassMesh.count, worldState.flora.culling.grass.visible)
    assert.ok(worldState.flora.culling.grass.culled > 50, 'Expected horizon-culled grass behind ridge')
    assert.equal(
      worldState.flora.culling.grass.total,
      worldState.flora.culling.grass.visible + worldState.flora.culling.grass.culled,
    )
    assert.equal(sys._uAltFade.value, 1.0)
    assert.equal(sys._debugGroup.visible, true)

    // Verify altitude tip fade at 1,600 m (midpoint of 1,400..1,800 m) and cutoff at 1,850 m
    worldState.camera.altitude = 1600
    sys.render(null, null, cam, worldState)
    assert.equal(sys._grassMesh.visible, true)
    assert.ok(Math.abs(sys._uAltFade.value - 0.5) < 1e-6)

    worldState.camera.altitude = 1850
    sys.render(null, null, cam, worldState)
    assert.equal(sys._grassMesh.visible, false)
    assert.equal(sys._uAltFade.value, 0.0)
    assert.equal(worldState.flora.culling.grass.visible, 0)

    const telemetry = sys.getTelemetry()
    assert.ok('Horizon Cull' in telemetry)
    assert.ok('Horizon Grid' in telemetry)
    assert.ok('Grass Tufts' in telemetry)
    assert.ok('Culled Breakdown' in telemetry)

    sys.dispose()
  })
})
