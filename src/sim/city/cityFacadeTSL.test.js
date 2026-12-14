import test from 'node:test'
import assert from 'node:assert/strict'
import { float, vec3 } from 'three/tsl'
import {
  CITY_FACADE_CONSTANTS,
  buildWallTangentFrameJS,
  buildWallTangentFrameTSL,
  evalCrownGlassNormalJS,
  evalCrownGlassNormalTSL,
  evalInteriorRoomJS,
  evalInteriorRoomTSL,
  evalMasonryWeatheringJS,
  evalMasonryWeatheringTSL,
  evalWindowPaneGridJS,
  evalWindowPaneGridTSL,
} from './cityFacadeTSL.js'

const RAD2DEG = 180 / Math.PI

function vecLen(v) {
  return Math.hypot(v.x, v.y, v.z)
}

function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function angleBetweenDeg(a, b) {
  const cosA = Math.max(-1, Math.min(1, dot3(a, b) / (vecLen(a) * vecLen(b))))
  return Math.acos(cosA) * RAD2DEG
}

test('evalInteriorRoomJS: lateral camera shift moves back-wall hitU in opposite direction (3D parallax)', () => {
  const uDir = { x: 0, y: 1, z: 0 }
  const nWall = { x: 0, y: 0, z: 1 } // South-facing wall (+Z outward, +X = wallRight)
  const windowPos = { x: 0, y: 15, z: 0 }

  const leftCam = evalInteriorRoomJS({
    paneU: 0.5,
    paneV: 0.5,
    uDir,
    nWall,
    worldPos: windowPos,
    cameraPos: { x: -3.5, y: 15, z: 12 },
    tallT: 0.85,
    roomHash: 0.42,
  })

  const centerCam = evalInteriorRoomJS({
    paneU: 0.5,
    paneV: 0.5,
    uDir,
    nWall,
    worldPos: windowPos,
    cameraPos: { x: 0, y: 15, z: 12 },
    tallT: 0.85,
    roomHash: 0.42,
  })

  const rightCam = evalInteriorRoomJS({
    paneU: 0.5,
    paneV: 0.5,
    uDir,
    nWall,
    worldPos: windowPos,
    cameraPos: { x: 3.5, y: 15, z: 12 },
    tallT: 0.85,
    roomHash: 0.42,
  })

  // Shifting camera from -X to +X shifts visible back-wall hitU in the opposite direction (+U -> -U)
  assert.ok(
    leftCam.hitU > centerCam.hitU && centerCam.hitU > rightCam.hitU,
    `Expected monotonic opposite parallax: left=${leftCam.hitU}, center=${centerCam.hitU}, right=${rightCam.hitU}`,
  )
  assert.ok(Math.abs(centerCam.hitU - 0.5) < 1e-6)
  assert.ok(Math.abs(centerCam.hitW - CITY_FACADE_CONSTANTS.ROOM_DEPTH_W) < 1e-6)
})

test('evalInteriorRoomJS: downward pitch hits room floor (-0.15) and upward pitch hits room ceiling (1.15)', () => {
  const uDir = { x: 0, y: 1, z: 0 }
  const nWall = { x: 0, y: 0, z: 1 }
  const windowPos = { x: 0, y: 20, z: 0 }

  // High camera looking steeply downward into window -> hits room floor at v = -0.15
  const lookDown = evalInteriorRoomJS({
    paneU: 0.5,
    paneV: 0.35,
    uDir,
    nWall,
    worldPos: windowPos,
    cameraPos: { x: 0, y: 34, z: 8 },
    tallT: 0.2,
    roomHash: 0.61,
  })
  assert.ok(
    Math.abs(lookDown.hitV - (-0.15)) < 1e-5,
    `Expected floor hitV ≈ -0.15, got ${lookDown.hitV}`,
  )
  assert.ok(lookDown.hitW < CITY_FACADE_CONSTANTS.ROOM_DEPTH_W)

  // Street-level camera looking steeply upward into window -> hits room ceiling at v = 1.15
  const lookUp = evalInteriorRoomJS({
    paneU: 0.5,
    paneV: 0.65,
    uDir,
    nWall,
    worldPos: windowPos,
    cameraPos: { x: 0, y: 6, z: 8 },
    tallT: 0.9,
    roomHash: 0.61,
  })
  assert.ok(
    Math.abs(lookUp.hitV - 1.15) < 1e-5,
    `Expected ceiling hitV ≈ 1.15, got ${lookUp.hitV}`,
  )
  assert.ok(lookUp.hitW < CITY_FACADE_CONSTANTS.ROOM_DEPTH_W)
})

test('evalInteriorRoomJS: tHit and room colors stay strictly positive and finite at all grazing and degenerate angles', () => {
  const uDir = { x: 0, y: 1, z: 0 }
  const nWall = { x: 0, y: 0, z: 1 }

  // Sweep azimuths from -95 deg to +95 deg (including 89.999 deg grazing & back-facing) and pitches
  for (let azDeg = -95; azDeg <= 95; azDeg += 5) {
    for (let elDeg = -85; elDeg <= 85; elDeg += 17) {
      const az = (azDeg * Math.PI) / 180
      const el = (elDeg * Math.PI) / 180
      const viewRay = {
        x: Math.cos(el) * Math.sin(az),
        y: Math.sin(el),
        z: -Math.cos(el) * Math.cos(az),
      }

      const res = evalInteriorRoomJS({
        paneU: 0.5,
        paneV: 0.5,
        uDir,
        nWall,
        viewRay,
        tallT: 0.6,
        roomHash: 0.33,
        camDistM: 45,
      })

      assert.ok(Number.isFinite(res.tHit) && res.tHit > 0, `Invalid tHit=${res.tHit} at az=${azDeg}, el=${elDeg}`)
      assert.ok(Number.isFinite(res.hitU) && res.hitU >= -0.25 && res.hitU <= 1.25)
      assert.ok(Number.isFinite(res.hitV) && res.hitV >= -0.15 && res.hitV <= 1.15)
      assert.ok(Number.isFinite(res.hitW) && res.hitW >= 0 && res.hitW <= 0.85)
      for (const c of [res.dayColor, res.nightColor]) {
        assert.ok(Number.isFinite(c.r) && c.r >= 0)
        assert.ok(Number.isFinite(c.g) && c.g >= 0)
        assert.ok(Number.isFinite(c.b) && c.b >= 0)
      }
    }
  }

  // Also test roof degenerate case where nWall == uDir and distance > 1,100 m
  const roofRes = evalInteriorRoomJS({
    uDir: { x: 0, y: 1, z: 0 },
    nWall: { x: 0, y: 1, z: 0 },
    viewRay: { x: 0, y: -1, z: 0 },
    isRoof: 1.0,
    camDistM: 1250,
  })
  assert.ok(Number.isFinite(roofRes.tHit) && roofRes.tHit > 0)
  assert.equal(roofRes.lodFade, 0)
})

test('evalCrownGlassNormalJS: unit-length within 2.5 deg of wall normal, varies across panes, and decays to exact wall normal > 900 m', () => {
  // Test curved-Earth non-axis-aligned radial up and wall normal
  const frame = buildWallTangentFrameJS({ x: 0.28, y: 0.91, z: -0.30 }, { x: 0.82, y: -0.11, z: 0.56 })
  const baseNormal = frame.nNorm
  const uDir = { x: 0.28, y: 0.91, z: -0.30 }

  const seenPaneNormals = new Set()

  for (let floorIdx = 0; floorIdx < 12; floorIdx++) {
    for (let colIdx = 0; colIdx < 12; colIdx++) {
      for (const [paneU, paneV] of [
        [0.05, 0.05],
        [0.5, 0.5],
        [0.95, 0.95],
        [0.15, 0.85],
      ]) {
        const n = evalCrownGlassNormalJS({
          nWall: baseNormal,
          uDir,
          paneU,
          paneV,
          floorIdx,
          colIdx,
          seed: 0.37,
          inPane: 1.0,
          isRoof: 0.0,
          tallT: 1.0,
          camDistM: 60.0,
        })

        const len = vecLen(n)
        assert.ok(Math.abs(len - 1.0) < 1e-6, `Expected unit normal, got length=${len}`)

        const deg = angleBetweenDeg(n, baseNormal)
        assert.ok(deg <= 2.5, `Expected deflection <= 2.5 deg, got ${deg.toFixed(3)} deg`)

        if (paneU === 0.5 && paneV === 0.5 && floorIdx < 4 && colIdx < 4) {
          seenPaneNormals.add(`${n.x.toFixed(5)},${n.y.toFixed(5)},${n.z.toFixed(5)}`)
        }
      }
    }
  }

  // Deterministic variation across adjacent (floorIdx, colIdx) panes
  assert.ok(
    seenPaneNormals.size >= 12,
    `Expected distinct normals across 16 adjacent panes, got ${seenPaneNormals.size}`,
  )

  // Deterministic repeatability on identical inputs
  const nA = evalCrownGlassNormalJS({ nWall: baseNormal, uDir, paneU: 0.25, paneV: 0.75, floorIdx: 5, colIdx: 9, seed: 0.42, camDistM: 80 })
  const nB = evalCrownGlassNormalJS({ nWall: baseNormal, uDir, paneU: 0.25, paneV: 0.75, floorIdx: 5, colIdx: 9, seed: 0.42, camDistM: 80 })
  assert.deepEqual(nA, nB)

  // Exact decay to unperturbed wall normal beyond 900 m
  for (const farDist of [900.1, 1200, 5000]) {
    const nFar = evalCrownGlassNormalJS({
      nWall: baseNormal,
      uDir,
      paneU: 0.1,
      paneV: 0.9,
      floorIdx: 7,
      colIdx: 3,
      seed: 0.71,
      inPane: 1.0,
      isRoof: 0.0,
      tallT: 1.0,
      camDistM: farDist,
    })
    assert.ok(Math.abs(nFar.x - baseNormal.x) < 1e-12)
    assert.ok(Math.abs(nFar.y - baseNormal.y) < 1e-12)
    assert.ok(Math.abs(nFar.z - baseNormal.z) < 1e-12)
  }
})

test('evalMasonryWeatheringJS: darkens under roof eaves and near street splash relative to mid-wall, bounded in [0, 1.5]', () => {
  const hM = 28.0
  // Average across multiple horizontal columns & mortar/stone offsets so test is independent of single mortar line
  let eaveSum = 0
  let midSum = 0
  let splashSum = 0
  const samples = 24

  for (let i = 0; i < samples; i++) {
    const colCoord = 1.3 + i * 0.79
    const eave = evalMasonryWeatheringJS({
      hM,
      yLocal: hM - 0.5,
      colCoord,
      tallT: 0.0,
      seed: 0.44,
      camDistM: 45,
    })
    const mid = evalMasonryWeatheringJS({
      hM,
      yLocal: hM * 0.5,
      colCoord,
      tallT: 0.0,
      seed: 0.44,
      camDistM: 45,
    })
    const splash = evalMasonryWeatheringJS({
      hM,
      yLocal: 0.9,
      colCoord,
      tallT: 0.0,
      seed: 0.44,
      camDistM: 45,
    })

    eaveSum += eave.shade
    midSum += mid.shade
    splashSum += splash.shade

    // Even point-by-point at matching course phase, eave & splash grime exceed mid-wall grime
    assert.ok(eave.eaveStain > 0.18 && mid.eaveStain === 0)
    assert.ok(splash.splashStain > 0.12 && mid.splashStain === 0)
  }

  const eaveMean = eaveSum / samples
  const midMean = midSum / samples
  const splashMean = splashSum / samples

  assert.ok(
    eaveMean < midMean * 0.85,
    `Expected roof-eave runoff (${eaveMean.toFixed(3)}) darker than mid-wall (${midMean.toFixed(3)})`,
  )
  assert.ok(
    splashMean < midMean * 0.88,
    `Expected street splash zone (${splashMean.toFixed(3)}) darker than mid-wall (${midMean.toFixed(3)})`,
  )

  // North/shaded aspect moss patina vs sun-bleached warm limestone
  const northFace = evalMasonryWeatheringJS({ hM, yLocal: 2.0, colCoord: 5.2, tallT: 0, shadedAspect: 0.95, camDistM: 50 })
  const sunnyFace = evalMasonryWeatheringJS({ hM, yLocal: 14.0, colCoord: 5.2, tallT: 0, shadedAspect: -0.95, camDistM: 50 })
  assert.ok(northFace.g / northFace.b > sunnyFace.g / sunnyFace.b || northFace.g > northFace.r)
  assert.ok(sunnyFace.r > sunnyFace.b)

  // Bounded in [0, 1.5] across extreme inputs and decays cleanly to 1.0 past 1,200 m
  for (const yLocal of [-4.0, 0.0, 0.5, 14.0, 27.7, 30.0]) {
    for (const camDistM of [0, 35, 300, 950, 1300, 15000]) {
      for (const shadedAspect of [-1, 0, 1]) {
        const w = evalMasonryWeatheringJS({
          hM,
          yLocal,
          colCoord: 123.45,
          tallT: 0.0,
          seed: 0.83,
          shadedAspect,
          camDistM,
        })
        for (const val of [w.shade, w.r, w.g, w.b, w.roughnessDelta]) {
          assert.ok(Number.isFinite(val) && val >= 0 && val <= 1.5, `Out-of-bounds value: ${val}`)
        }
        if (camDistM >= 1200) {
          assert.equal(w.shade, 1.0)
          assert.equal(w.r, 1.0)
          assert.equal(w.g, 1.0)
          assert.equal(w.b, 1.0)
          assert.equal(w.roughnessDelta, 0.0)
        }
      }
    }
  }
})

test('TSL node twins construct valid WebGPU TSL Node graphs without error', () => {
  const gridJS = evalWindowPaneGridJS({ yLocal: 12.4, colCoord: 9.2, hM: 80, tallT: 0.8, seed: 0.5 })
  assert.ok(gridJS.paneU >= 0 && gridJS.paneU <= 1 && gridJS.paneV >= 0 && gridJS.paneV <= 1)

  const frameTSL = buildWallTangentFrameTSL(vec3(0, 1, 0), vec3(0, 0, 1))
  assert.ok(frameTSL.wallRight.isNode && frameTSL.wallUp.isNode && frameTSL.wallInward.isNode)

  const gridTSL = evalWindowPaneGridTSL({
    yLocal: float(12.4),
    colCoord: float(9.2),
    hM: float(80),
    tallT: float(0.8),
    seed: float(0.5),
  })
  assert.ok(gridTSL.inPane.isNode && gridTSL.roomHash.isNode)

  const roomTSL = evalInteriorRoomTSL({
    paneU: gridTSL.paneU,
    paneV: gridTSL.paneV,
    uDir: vec3(0, 1, 0),
    nWall: vec3(0, 0, 1),
    viewRay: vec3(0.1, -0.2, -0.97),
    tallT: float(0.8),
    roomHash: gridTSL.roomHash,
    inPane: gridTSL.inPane,
    isRoof: float(0),
    camDistM: float(65),
  })
  assert.ok(roomTSL.dayColor.isNode && roomTSL.nightColor.isNode && roomTSL.lodFade.isNode)

  const crownTSL = evalCrownGlassNormalTSL({
    nWall: vec3(0, 0, 1),
    uDir: vec3(0, 1, 0),
    paneU: gridTSL.paneU,
    paneV: gridTSL.paneV,
    floorIdx: gridTSL.floorIdx,
    colIdx: gridTSL.colIdx,
    seed: float(0.5),
    inPane: gridTSL.inPane,
    isRoof: float(0),
    tallT: float(0.9),
    camDistM: float(65),
  })
  assert.ok(crownTSL.isNode)

  const weatherTSL = evalMasonryWeatheringTSL({
    hM: float(28),
    yLocal: float(27.5),
    colCoord: float(8.4),
    tallT: float(0.05),
    seed: float(0.3),
    shadedAspect: float(0.7),
    camDistM: float(55),
    isRoof: float(0),
  })
  assert.ok(weatherTSL.tint.isNode && weatherTSL.shade.isNode && weatherTSL.roughnessDelta.isNode)
})

test('RealCitySystem, ProcForest, and WeedsHabitats construct TSL materials and travelling gust sync cleanly', async () => {
  const [{ RealCitySystem }, { ProcForest }, { WeedsHabitats }] = await Promise.all([
    import('./RealCitySystem.js'),
    import('../flora/ProcForest.js'),
    import('../flora/WeedsHabitats.js'),
  ])

  const city = new RealCitySystem()
  const bldgMat = city._createSharedBuildingMaterial()
  assert.ok(bldgMat.normalNode?.isNode, 'Expected Crown Glass normalNode on shared building material')
  assert.ok(bldgMat.colorNode?.isNode, 'Expected colorNode on shared building material')
  assert.ok(bldgMat.roughnessNode?.isNode, 'Expected roughnessNode on shared building material')
  assert.ok(bldgMat.metalnessNode?.isNode, 'Expected metalnessNode on shared building material')
  assert.ok(bldgMat.emissiveNode?.isNode, 'Expected emissiveNode on shared building material')

  // Verify ProcForest travelling wind-gust modulation stays bounded and coherent across batches
  const forest = new ProcForest()
  const recordedWind = []
  forest._batches.push(
    {
      species: 'English Oak',
      centroidX: -120,
      centroidZ: 40,
      instances: [],
      meshes: [],
      parts: [],
      tree: {
        updateWind(sec, amount, opts) {
          recordedWind.push({ species: 'English Oak', sec, amount, opts })
        },
        dispose() {},
      },
    },
    {
      species: 'Scots Pine',
      centroidX: 220,
      centroidZ: -160,
      instances: [],
      meshes: [],
      parts: [],
      tree: {
        updateWind(sec, amount, opts) {
          recordedWind.push({ species: 'Scots Pine', sec, amount, opts })
        },
        dispose() {},
      },
    },
  )

  const mockWorldState = {
    realElapsedSec: 14.2,
    camera: { altitude: 120, localPos: { x: 10, y: 120, z: 20 } },
    toggles: { horizonCulling: false },
    weather: {
      windSpeedMs: 9.5,
      windDirDeg: 245,
      windVector: { x: 8.6, z: 4.0 },
      stormIndex: 0.45,
    },
    flora: {
      horizonVersion: -1,
      isHorizonOccluded: () => false,
      culling: { trees: {}, crops: {} },
    },
  }

  forest.render(null, null, null, mockWorldState)
  assert.equal(recordedWind.length, 2)
  assert.notEqual(
    recordedWind[0].amount,
    recordedWind[1].amount,
    'Downwind travelling gust front should modulate distinct spatial groves differently at a given instant',
  )
  for (const rw of recordedWind) {
    assert.ok(rw.amount >= 0.05 && rw.amount <= 2.0)
    assert.ok(rw.opts.flutter >= 0.5 && rw.opts.flutter <= 2.0)
  }

  const weeds = new WeedsHabitats()
  const THREE = await import('three/webgpu')
  weeds._group = new THREE.Group()
  weeds._addSpeciesBatch({
    species: 'wheat',
    lod: 'far',
    variant: 0,
    instances: [{ x: 10, y: 18, z: -15, scale: 1.05, rotY: 0.4, tint: 0.5 }],
  })
  assert.equal(weeds._batches.length, 1)
  assert.ok(weeds._batches[0].mesh.material.positionNode?.isNode, 'Expected travelling gust positionNode on WeedsHabitats material')
  weeds.render(null, null, null, mockWorldState)
  assert.equal(weeds._uTime.value, 14.2)
  assert.equal(weeds._uWind.value.x, 8.6)
  assert.equal(weeds._uWind.value.y, 4.0)
  assert.ok(weeds._uGustStrength.value > 0.5 && weeds._uGustStrength.value <= 1.0)
  weeds.dispose()
})

