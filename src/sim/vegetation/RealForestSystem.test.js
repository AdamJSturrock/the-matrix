import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'
import { createAnchorFrame, latLonAltToECEF } from '../../core/constants.js'
import {
  RealForestSystem,
  SPECIES_BIRCH,
  SPECIES_BROADLEAF,
  SPECIES_CONIFER,
  buildAlpineConiferGeometry,
  buildBirchPoplarGeometry,
  buildTemperateBroadleafGeometry,
  computeLocalTreelineMeters,
  createForestWindMaterial,
  evaluateForestBiome,
  pointInAnyPolyUV,
  pointNearAnyRoadUV,
} from './RealForestSystem.js'

test('all 3 procedural multi-part 3D tree archetypes have valid indexed geometry, smooth unit normals, vertex colors & baked crown AO', () => {
  const builders = [
    ['Alpine Conifer', buildAlpineConiferGeometry, 15.0, 18.0],
    ['Temperate Broadleaf', buildTemperateBroadleafGeometry, 12.5, 16.0],
    ['Park & Riparian Birch', buildBirchPoplarGeometry, 14.0, 17.5],
  ]

  for (const [name, fn, minH, maxH] of builders) {
    const geo = fn()
    const pos = geo.getAttribute('position')
    const nrm = geo.getAttribute('normal')
    const col = geo.getAttribute('color')
    const meta = geo.getAttribute('aTreeMeta')
    const idx = geo.getIndex()

    assert.ok(pos && nrm && col && meta && idx, `${name}: expected position, normal, color, aTreeMeta & index`)
    assert.ok(pos.count >= 250, `${name}: expected multi-part vertex detail (>=250 verts), got ${pos.count}`)
    assert.ok(idx.count / 3 >= 400, `${name}: expected rich multi-part triangle count (>=400 tris), got ${idx.count / 3}`)

    let minY = Infinity
    let maxY = -Infinity
    let barkCount = 0
    let foliageCount = 0
    let minFolGreen = Infinity
    let maxFolGreen = -Infinity

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${name}: finite position`)
      if (y < minY) minY = y
      if (y > maxY) maxY = y

      const nx = nrm.getX(i)
      const ny = nrm.getY(i)
      const nz = nrm.getZ(i)
      const nLen = Math.hypot(nx, ny, nz)
      assert.ok(Math.abs(nLen - 1) < 0.02, `${name}: expected unit normal, got len=${nLen}`)

      const r = col.getX(i)
      const g = col.getY(i)
      const b = col.getZ(i)
      assert.ok(r >= 0 && g >= 0 && b >= 0 && r <= 1.5 && g <= 1.5 && b <= 1.5, `${name}: valid linear vertex color`)

      const isFol = meta.getX(i)
      const h01 = meta.getY(i)
      const rad01 = meta.getZ(i)
      assert.ok(h01 >= 0 && h01 <= 1 && rad01 >= 0 && rad01 <= 1, `${name}: bounded aTreeMeta`)

      if (isFol > 0.5) {
        foliageCount++
        if (g < minFolGreen) minFolGreen = g
        if (g > maxFolGreen) maxFolGreen = g
      } else {
        barkCount++
      }
    }

    assert.ok(minY < 0, `${name}: root should sink slightly below y=0 for sloped hillsides`)
    assert.ok(maxY >= minH && maxY <= maxH, `${name}: expected height in [${minH}, ${maxH}], got ${maxY}`)
    assert.ok(barkCount > 20 && foliageCount > 150, `${name}: expected both bark (${barkCount}) and foliage (${foliageCount})`)
    assert.ok(
      maxFolGreen > minFolGreen * 2.0,
      `${name}: expected clear baked crown AO contrast between shaded interior (${minFolGreen.toFixed(3)}) and sunlit tips (${maxFolGreen.toFixed(3)})`,
    )

    for (let i = 0; i < idx.count; i++) {
      const vi = idx.getX(i)
      assert.ok(vi >= 0 && vi < pos.count, `${name}: valid index`)
    }
    geo.dispose()
  }
})

test('createForestWindMaterial constructs valid WebGPU TSL travelling gust & canopy shader nodes', () => {
  const mat = createForestWindMaterial({
    uTime: uniform(0),
    uWindStrength: uniform(0.5),
    uWindDir: uniform(new THREE.Vector2(1, 0)),
    uLocalEast: uniform(new THREE.Vector3(1, 0, 0)),
    uLocalUp: uniform(new THREE.Vector3(0, 1, 0)),
    uLocalSouth: uniform(new THREE.Vector3(0, 0, 1)),
    uSunLit: uniform(1),
  })
  assert.equal(mat.vertexColors, true)
  assert.ok(mat.positionNode?.isNode, 'Expected GPU travelling gust wind positionNode')
  assert.ok(mat.colorNode?.isNode, 'Expected canopy dapple colorNode')
  assert.ok(mat.roughnessNode?.isNode, 'Expected bark/foliage roughnessNode')
  assert.ok(mat.emissiveNode?.isNode, 'Expected sunlit translucency emissiveNode')
  mat.dispose()
})

test('evaluateForestBiome models real Earth elevation treelines, deserts, cliffs, and species shifts', () => {
  // Strictly zero below 3 m ocean/coastal buffer
  assert.equal(evaluateForestBiome(46.0, 7.0, 2.0, 0.05).density, 0)

  // European Alps (Chamonix valley ~1100 m): lush conifer-dominant forest
  const alpsValley = evaluateForestBiome(45.92, 6.87, 1100, 0.18)
  assert.ok(alpsValley.density > 0.25, `Expected Alps valley forest density > 0.25, got ${alpsValley.density}`)
  assert.ok(
    alpsValley.speciesWeights[SPECIES_CONIFER] > alpsValley.speciesWeights[SPECIES_BROADLEAF],
    'Alps high valley should favor Alpine Conifer over Broadleaf',
  )

  // Above Alpine treeline (Mont Blanc 3800 m): strictly treeless snow/rock
  assert.equal(evaluateForestBiome(45.83, 6.86, 3800, 0.2).density, 0)

  // Yosemite Valley (~1220 m) vs sheer granite cliff (slope 0.95)
  const yosemite = evaluateForestBiome(37.745, -119.593, 1220, 0.12)
  assert.ok(yosemite.density > 0.25, `Expected Yosemite valley density > 0.25, got ${yosemite.density}`)
  assert.equal(evaluateForestBiome(37.745, -119.593, 1220, 0.95).density, 0)

  // Scottish Highlands (57°N): lower treeline (~1400 m) than Alps (~2400 m)
  assert.ok(computeLocalTreelineMeters(57.0) < computeLocalTreelineMeters(45.0))
  assert.ok(evaluateForestBiome(56.8, -5.0, 320, 0.15).density > 0.2)
  assert.equal(evaluateForestBiome(56.8, -5.0, 1550, 0.15).density, 0)

  // Temperate lowland (London/Paris 51°N, 40 m): broadleaf + birch prominence
  const lowland = evaluateForestBiome(48.85, 2.35, 65, 0.03)
  assert.ok(
    lowland.speciesWeights[SPECIES_BROADLEAF] + lowland.speciesWeights[SPECIES_BIRCH] >
      lowland.speciesWeights[SPECIES_CONIFER],
    'Temperate lowlands should favor Broadleaf & Birch over Conifer',
  )

  // Sahara desert (24°N, 12°E, 450 m): heavily arid-suppressed
  const sahara = evaluateForestBiome(24.0, 12.0, 450, 0.05)
  assert.ok(sahara.aridity > 0.85 && sahara.density < 0.08, `Expected sparse Sahara density, got ${sahara.density}`)
})

test('water, building & road UV clipping helpers reject exact footprints and respect island holes', () => {
  const squareWithHole = [
    {
      rings: [
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
        [
          { x: 35, y: 35 },
          { x: 65, y: 35 },
          { x: 65, y: 65 },
          { x: 35, y: 65 },
        ],
      ],
      invExt: 1 / 100,
      minU: 0,
      maxU: 1,
      minV: 0,
      maxV: 1,
    },
  ]
  assert.equal(pointInAnyPolyUV(0.15, 0.15, squareWithHole), true, 'Point in lake should be rejected')
  assert.equal(pointInAnyPolyUV(0.5, 0.5, squareWithHole), false, 'Point on island inside lake should be allowed')

  const roadSegs = [0.2, 0.5, 0.8, 0.5, 0.02]
  assert.equal(pointNearAnyRoadUV(0.5, 0.505, roadSegs), true, 'Point on road centerline should be rejected')
  assert.equal(pointNearAnyRoadUV(0.5, 0.62, roadSegs), false, 'Point away from road should be allowed')
})

test('RealForestSystem uses exactly 3 InstancedMeshes, populates parks + wilderness, and hides cleanly above 28 km', async () => {
  const scene = new THREE.Scene()
  const af = createAnchorFrame(45.92, 6.87)
  const worldState = {
    realElapsedSec: 12.5,
    planet: {
      mode: 'real-earth',
      demVersion: 1,
      sampleRealElevation: (lat, lon) => 1050 + Math.sin(lat * 400) * 65 + Math.cos(lon * 400) * 45,
      sampleRealElevationWithZoom: (lat, lon) => ({
        elev: 1050 + Math.sin(lat * 400) * 65 + Math.cos(lon * 400) * 45,
        zoom: 13,
      }),
    },
    toggles: { cities: true, water: true },
    astronomy: { sunDirECEF: { x: 0.6, y: 0.7, z: 0.35 } },
    weather: { windVector: { x: 6.0, z: 2.5 }, windSpeedMs: 6.5, stormIndex: 0.2 },
    camera: {
      latDeg: 45.92,
      lonDeg: 6.87,
      altitude: 420,
      ecef: latLonAltToECEF(45.92, 6.87, 1470),
      lookDirECEF: null,
    },
    cities: {
      treeSites: [
        {
          latDeg: 45.9205,
          lonDeg: 6.8705,
          groundElev: 1055,
          ecef: latLonAltToECEF(45.9205, 6.8705, 1054.5),
          scale: 1.0,
          rotY: 0.5,
          speciesIdx: SPECIES_BROADLEAF,
          tint: 0.4,
        },
        {
          latDeg: 45.921,
          lonDeg: 6.871,
          groundElev: 1058,
          ecef: latLonAltToECEF(45.921, 6.871, 1057.5),
          scale: 0.95,
          rotY: 1.8,
          speciesIdx: SPECIES_BIRCH,
          tint: 0.7,
        },
      ],
      parkSites: [],
      tileMasks: new Map(),
      siteVersion: 1,
      maskVersion: 1,
      procTreesActive: false,
      realForestActive: false,
    },
    flora: {
      culling: { trees: { visible: 0, total: 0, culled: 0 } },
    },
  }

  const sys = new RealForestSystem()
  await sys.init({ scene, anchorFrame: af, worldState })

  assert.equal(sys._meshes.length, 3, 'Must maintain exactly 3 InstancedMeshes (1 per species)')
  assert.equal(worldState.cities.realForestActive, true)

  // Render several frames to let budgeted wilderness tile builds populate around Chamonix
  for (let i = 0; i < 6; i++) {
    worldState.realElapsedSec += 0.016
    sys.render(null, scene, null, worldState)
  }

  assert.equal(sys._group.visible, true)
  assert.ok(sys.stats.parkTrees >= 2, `Expected park trees rendered, got ${sys.stats.parkTrees}`)
  assert.ok(sys.stats.wildTrees > 20, `Expected Alps wilderness trees rendered, got ${sys.stats.wildTrees}`)
  assert.ok(sys.stats.drawCalls >= 1 && sys.stats.drawCalls <= 3, `Expected <= 3 draw calls, got ${sys.stats.drawCalls}`)
  assert.ok(sys._uTime.value > 12.5, 'Expected uTime uniform updated')
  assert.ok(sys._uWindStrength.value > 0.1, 'Expected uWindStrength uniform updated')

  // LEO / Orbit (> 28 km altitude): cleanly disabled with 0 draw calls!
  worldState.camera.altitude = 35_000
  worldState.camera.ecef = latLonAltToECEF(45.92, 6.87, 35_000)
  sys.render(null, scene, null, worldState)
  assert.equal(sys._group.visible, false)
  assert.equal(sys.stats.drawCalls, 0)
  assert.equal(sys.stats.visibleTrees, 0)

  sys.dispose()
})
