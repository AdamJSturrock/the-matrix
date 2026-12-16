import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'
import {
  LAMP_ROAD_HALF_WIDTHS,
  LAMP_SHOULDER_EXTRA_OFFSET_M,
  buildStreetlightGlowGeometry,
  buildStreetlightPoleGeometry,
  createStreetlightGlowMaterial,
  createStreetlightPoleMaterial,
  extractStreetlightSites,
} from './streetscapeProps.js'
import { RealCitySystem } from './RealCitySystem.js'
import { DEG2RAD, R_EARTH, createAnchorFrame, latLonAltToECEF } from '../../core/constants.js'

function assertValidGeometry(geo, label) {
  assert.ok(geo && geo.isBufferGeometry, `${label}: expected BufferGeometry`)
  const pos = geo.getAttribute('position')
  const nrm = geo.getAttribute('normal')
  const idx = geo.getIndex()
  assert.ok(pos && pos.count > 0, `${label}: expected non-empty position attribute`)
  assert.ok(nrm && nrm.count === pos.count, `${label}: expected matching normal attribute`)
  assert.ok(idx && idx.count > 0 && idx.count % 3 === 0, `${label}: expected valid triangle index`)

  for (let i = 0; i < pos.array.length; i++) {
    assert.ok(Number.isFinite(pos.array[i]), `${label}: NaN/Inf in position[${i}]`)
  }
  for (let i = 0; i < nrm.array.length; i++) {
    assert.ok(Number.isFinite(nrm.array[i]), `${label}: NaN/Inf in normal[${i}]`)
  }
  for (let i = 0; i < idx.array.length; i++) {
    const vi = idx.array[i]
    assert.ok(vi >= 0 && vi < pos.count, `${label}: index ${vi} out of bounds [0, ${pos.count})`)
  }

  geo.computeBoundingBox()
  const bb = geo.boundingBox
  const triCount = idx.count / 3
  return { bb, triCount, vertCount: pos.count }
}

/** Build a lightweight mock MVT layer matching @mapbox/vector-tile's `.length` + `.feature(i)` API. */
function makeMockLayer(features) {
  return {
    length: features.length,
    feature(i) {
      const f = features[i]
      return {
        type: f.type,
        extent: f.extent ?? 4096,
        properties: f.properties ?? {},
        loadGeometry() {
          return f.geom
        },
      }
    },
  }
}

test('buildStreetlightPoleGeometry & buildStreetlightGlowGeometry build grounded, finite, low-poly geometry (~6.2 m)', () => {
  const poleGeo = buildStreetlightPoleGeometry()
  const pole = assertValidGeometry(poleGeo, 'StreetlightPole')
  assert.ok(pole.bb.min.y >= -0.05 && pole.bb.min.y <= 0.05, `Expected pole min.y grounded near 0, got ${pole.bb.min.y}`)
  assert.ok(
    Math.abs(pole.bb.max.y - 6.2) <= 0.15,
    `Expected pole max.y ≈ 6.2 m, got ${pole.bb.max.y}`,
  )
  assert.ok(pole.triCount > 0 && pole.triCount < 120, `Expected low-poly pole (<120 tris), got ${pole.triCount}`)
  assert.ok(poleGeo.getAttribute('aColor'), 'Expected vertex aColor attribute on pole geometry')

  const glowGeo = buildStreetlightGlowGeometry()
  const glow = assertValidGeometry(glowGeo, 'StreetlightGlow')
  assert.ok(glow.bb.min.y >= -0.05, `Expected glow min.y >= -0.05, got ${glow.bb.min.y}`)
  assert.ok(
    Math.abs(glow.bb.max.y - 6.2) <= 0.25,
    `Expected glow max.y ≈ 6.2 m, got ${glow.bb.max.y}`,
  )
  assert.ok(glow.triCount > 0 && glow.triCount < 120, `Expected low-poly glow (<120 tris), got ${glow.triCount}`)
  assert.ok(glowGeo.getAttribute('aGlowRole'), 'Expected aGlowRole attribute on glow geometry')
  assert.ok(glowGeo.getAttribute('aGlowAlpha'), 'Expected aGlowAlpha attribute on glow geometry')

  const poleMat = createStreetlightPoleMaterial()
  assert.ok(poleMat.colorNode?.isNode, 'Expected TSL colorNode on pole material')

  const uNight = uniform(0)
  const glowMat = createStreetlightGlowMaterial(uNight)
  assert.ok(glowMat.colorNode?.isNode, 'Expected TSL colorNode on glow material')
  assert.ok(glowMat.opacityNode?.isNode, 'Expected TSL opacityNode on glow material')
  assert.equal(glowMat.blending, THREE.AdditiveBlending)
  assert.equal(glowMat.depthWrite, false)

  poleGeo.dispose()
  glowGeo.dispose()
  poleMat.dispose()
  glowMat.dispose()
})

test('extractStreetlightSites respects maxPerTile, offsets outside road carriageway, and handles empty/missing layers gracefully', () => {
  // Empty / missing layers
  assert.deepEqual(extractStreetlightSites(null, { tx: 2620, ty: 6332 }, 44), [])
  assert.deepEqual(extractStreetlightSites(undefined, { tx: 2620, ty: 6332 }, 44), [])
  assert.deepEqual(extractStreetlightSites(makeMockLayer([]), { tx: 2620, ty: 6332 }, 44), [])
  assert.deepEqual(
    extractStreetlightSites(
      makeMockLayer([
        {
          type: 2,
          properties: { class: 'primary', brunnel: 'tunnel' },
          geom: [[{ x: 500, y: 2048 }, { x: 3500, y: 2048 }]],
        },
        {
          type: 3, // polygon, not line
          properties: { class: 'pedestrian' },
          geom: [[{ x: 100, y: 100 }, { x: 400, y: 100 }, { x: 400, y: 400 }, { x: 100, y: 100 }]],
        },
      ]),
      { tx: 2620, ty: 6332 },
      44,
    ),
    [],
  )

  // Long straight East-West primary avenue through the middle of a San Francisco z14 tile (v = 0.5)
  const tx = 2620
  const ty = 6332
  const zoom = 14
  const n = 1 << zoom
  const midMercY = Math.PI * (1 - (2 * (ty + 0.5)) / n)
  const roadLatDeg = (Math.atan(Math.sinh(midMercY)) * 180) / Math.PI
  const tileMeters = ((2 * Math.PI * R_EARTH) / n) * Math.cos(roadLatDeg * DEG2RAD)

  const longRoadLayer = makeMockLayer([
    {
      type: 2,
      extent: 4096,
      properties: { class: 'primary' },
      geom: [[{ x: 128, y: 2048 }, { x: 3968, y: 2048 }]],
    },
    {
      type: 2,
      extent: 4096,
      properties: { class: 'residential' },
      geom: [[{ x: 128, y: 1200 }, { x: 3968, y: 1200 }]],
    },
  ])

  const tileCtx = {
    tx,
    ty,
    zoom,
    tileMeters,
    sampleElev: () => 18.5,
    midGround: 18.5,
    tideM: 0,
  }

  // Respects custom small cap
  const capped10 = extractStreetlightSites(longRoadLayer, tileCtx, 10)
  assert.equal(capped10.length, 10, `Expected exactly 10 sites when maxPerTile=10, got ${capped10.length}`)

  // Respects default cap (44)
  const cappedDefault = extractStreetlightSites(longRoadLayer, tileCtx)
  assert.ok(cappedDefault.length > 10 && cappedDefault.length <= 44, `Expected 11..44 sites, got ${cappedDefault.length}`)

  // Deterministic across repeated calls
  const repeat = extractStreetlightSites(longRoadLayer, tileCtx, 10)
  assert.deepEqual(repeat, capped10)

  // Verify every lamp on the primary road is offset strictly outside the carriageway (halfWidth + 1.4 m)
  const singlePrimary = makeMockLayer([
    {
      type: 2,
      extent: 4096,
      properties: { class: 'primary' },
      geom: [[{ x: 200, y: 2048 }, { x: 3896, y: 2048 }]],
    },
  ])
  const primarySites = extractStreetlightSites(singlePrimary, tileCtx, 30)
  assert.ok(primarySites.length >= 15, `Expected dense ~42m spacing along tile avenue, got ${primarySites.length}`)

  const expectedOffsetM = LAMP_ROAD_HALF_WIDTHS.primary + LAMP_SHOULDER_EXTRA_OFFSET_M
  const metersPerDegLat = (Math.PI * R_EARTH) / 180
  for (const st of primarySites) {
    assert.ok(Number.isFinite(st.latDeg) && Number.isFinite(st.lonDeg))
    assert.ok(Number.isFinite(st.groundElev) && st.groundElev === 18.5)
    assert.ok(Number.isFinite(st.rotY))
    assert.ok(st.ecef && Number.isFinite(st.ecef.x) && Number.isFinite(st.ecef.y) && Number.isFinite(st.ecef.z))

    const lateralDistM = Math.abs(st.latDeg - roadLatDeg) * metersPerDegLat
    assert.ok(
      lateralDistM > LAMP_ROAD_HALF_WIDTHS.primary + 0.5,
      `Expected post outside carriageway (${LAMP_ROAD_HALF_WIDTHS.primary} m), got ${lateralDistM.toFixed(2)} m`,
    )
    assert.ok(
      Math.abs(lateralDistM - expectedOffsetM) < 0.85,
      `Expected offset ≈ ${expectedOffsetM} m, got ${lateralDistM.toFixed(2)} m`,
    )
  }
})

test('RealCitySystem builds sidewalks/curbs/plazas/bridge parapets, rural flora kinds, minimapData, and night streetlights', async () => {
  const city = new RealCitySystem()
  const af = createAnchorFrame(37.78, -122.42)
  const scene = new THREE.Group()
  const ws = {
    planet: { mode: 'real-earth', sampleRealElevation: () => 20, demVersion: 1 },
    toggles: { cities: true, water: true },
    astronomy: {
      sunDirECEF: { x: 0.5, y: 0.6, z: 0.4 },
      sunElevationDeg: 25,
      tideMeters: 0,
    },
    camera: {
      latDeg: 37.78,
      lonDeg: -122.42,
      altitude: 120,
      ecef: latLonAltToECEF(37.78, -122.42, 120),
    },
    realElapsedSec: 10,
  }

  await city.init({ scene, anchorFrame: af, worldState: ws })

  assert.equal(city._lampPostMesh.count, 0)
  assert.equal(city._lampPostMesh.instanceMatrix.count, 360)
  assert.equal(city._lampGlowMesh.instanceMatrix.count, 360)

  const tx = 2620
  const ty = 6332
  const centerECEF = latLonAltToECEF(37.78, -122.42, 20)
  const ctxTile = {
    tx,
    ty,
    zoom: 14,
    basis: af.basis,
    south: af.south,
    sampleElev: () => 20,
    tideM: 0,
    midGround: 20,
    centerECEF,
    tileMeters: 1930,
    procTreesActive: true,
    realForestActive: true,
  }

  // Test _buildRoadsGeo: arterial road (sidewalks + curbs), bridge (parapets), footway & pedestrian plaza (pavers)
  const transportLayer = makeMockLayer([
    {
      type: 2,
      properties: { class: 'primary' },
      geom: [[{ x: 400, y: 2000 }, { x: 3600, y: 2000 }]],
    },
    {
      type: 2,
      properties: { class: 'secondary', brunnel: 'bridge' },
      geom: [[{ x: 800, y: 1200 }, { x: 2400, y: 1200 }]],
    },
    {
      type: 2,
      properties: { class: 'footway' },
      geom: [[{ x: 600, y: 2800 }, { x: 2000, y: 2800 }]],
    },
    {
      type: 3,
      properties: { class: 'pedestrian' },
      geom: [[
        { x: 1000, y: 3000 },
        { x: 1500, y: 3000 },
        { x: 1500, y: 3500 },
        { x: 1000, y: 3500 },
        { x: 1000, y: 3000 },
      ]],
    },
  ])

  const roads = city._buildRoadsGeo(transportLayer, ctxTile)
  assertValidGeometry(roads.geo, 'RoadsWithSidewalks')
  const rc = roads.geo.getAttribute('aRoadClass')
  assert.equal(rc.itemSize, 3, 'Expected aRoadClass vec3(tier, isBridge, surfaceType)')

  const surfTypes = new Set()
  for (let i = 0; i < rc.count; i++) surfTypes.add(Math.round(rc.getZ(i)))
  assert.ok(surfTypes.has(0), 'Expected asphalt surfaceType=0')
  assert.ok(surfTypes.has(1), 'Expected raised concrete sidewalk surfaceType=1')
  assert.ok(surfTypes.has(2), 'Expected granite curb riser surfaceType=2')
  assert.ok(surfTypes.has(3), 'Expected pedestrian stone paver/plaza surfaceType=3')
  assert.ok(surfTypes.has(4), 'Expected bridge concrete parapet surfaceType=4')
  assert.ok(roads.minimapRoads.length >= 2, 'Expected minimapRoads summary extracted')
  roads.geo.dispose()

  // Test rural & suburban flora extraction in _buildTreesGeo
  const fullSquare = (x0, y0, x1, y1) => [[
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
    { x: x0, y: y0 },
  ]]
  const landuseLayer = makeMockLayer([
    { type: 3, properties: { class: 'vineyard' }, geom: fullSquare(100, 100, 1800, 1800) },
    { type: 3, properties: { class: 'farmland' }, geom: fullSquare(2100, 100, 3900, 1800) },
    { type: 3, properties: { class: 'residential' }, geom: fullSquare(100, 2100, 1800, 3900) },
  ])
  const landcoverLayer = makeMockLayer([
    { type: 3, properties: { class: 'wetland' }, geom: fullSquare(2100, 2100, 3900, 3900) },
  ])
  const flora = city._buildTreesGeo(
    landcoverLayer,
    null,
    landuseLayer,
    null,
    null,
    null,
    null,
    null,
    0,
    ctxTile,
  )
  assert.ok(flora.treeSites.length > 0, 'Expected rural/suburban treeSites extracted')
  assert.ok(flora.parkSites.length > 0, 'Expected rural/suburban parkSites extracted')
  const kinds = new Set(flora.parkSites.map((s) => s.kind))
  assert.ok(kinds.has('vineyard'), `Expected vineyard kind in parkSites, got ${[...kinds]}`)
  assert.ok(kinds.has('farmland'), `Expected farmland kind in parkSites, got ${[...kinds]}`)
  assert.ok(kinds.has('wetland'), `Expected wetland kind in parkSites, got ${[...kinds]}`)
  assert.ok(kinds.has('park'), `Expected park (residential) kind in parkSites, got ${[...kinds]}`)

  // Test minimapData publication & cap + nightGlow uniform driving
  const lampSites = extractStreetlightSites(transportLayer, ctxTile, 44)
  const manyRoads = Array.from({ length: 400 }, (_, i) => ({
    coords: [[37.78, -122.42 + i * 1e-4], [37.781, -122.42 + i * 1e-4]],
    cls: 'primary',
  }))
  const manyBldgs = Array.from({ length: 220 }, (_, i) => ({
    lat: 37.78,
    lon: -122.42,
    h: 10 + i,
  }))
  city._publishCityFloraSites(ws, [
    {
      key: '14/2620/6332',
      priority: 0,
      siteRevision: 1,
      treeSites: flora.treeSites,
      parkSites: flora.parkSites,
      minimapRoads: manyRoads,
      minimapBuildings: manyBldgs,
      tileMask: flora.tileMask,
    },
  ])
  assert.equal(ws.cities.minimapData.roads.length, 300, 'Expected minimapData.roads capped at 300')
  assert.equal(ws.cities.minimapData.buildings.length, 150, 'Expected minimapData.buildings capped at 150')
  assert.ok(ws.cities.minimapData.version >= 1)

  // Verify streetlight instancing sync & nightGlow response
  city._syncStreetlights(ws, [{ lampSites }], 'sig-1')
  assert.equal(city._lampActiveCount, lampSites.length)
  assert.equal(city._lampPostMesh.count, lampSites.length)
  assert.equal(city._lampGlowMesh.count, lampSites.length)

  // Daylight (sunElevationDeg = 25) -> uNightGlow = 0; Night (sunElevationDeg = -6) -> uNightGlow = 1
  city._tiles.set('14/2620/6332', {
    key: '14/2620/6332',
    tx,
    ty,
    centerECEF,
    status: 'ready',
    priority: 0,
    lastUsedFrame: 1,
    group: new THREE.Group(),
    buildingCount: 10,
    treeCount: 10,
    roadSegCount: 10,
    hasWater: false,
    lampSites,
    minimapRoads: [],
    minimapBuildings: [],
    treeSites: [],
    parkSites: [],
    siteRevision: 2,
  })
  city._group.add(city._tiles.get('14/2620/6332').group)

  ws.astronomy.sunElevationDeg = 25
  ws.camera.altitude = 120
  city.render(null, null, null, ws)
  assert.equal(city._uNightGlow.value, 0)
  assert.equal(city._lampGroup.visible, true)
  assert.equal(city._lampGlowMesh.visible, false)

  ws.astronomy.sunElevationDeg = -6
  city.render(null, null, null, ws)
  assert.equal(city._uNightGlow.value, 1)
  assert.equal(city._lampGroup.visible, true)
  assert.equal(city._lampGlowMesh.visible, true)

  // High altitude retires the posts but keeps the lamp clusters.
  ws.camera.altitude = 1500
  city.render(null, null, null, ws)
  assert.equal(city._lampGroup.visible, false)
  ws.camera.ecef = latLonAltToECEF(37.78, -122.42, 1500)
  city.render(null, null, null, ws)
  assert.equal(city._lampLod.mesh.visible, true)
  assert.ok(city._lampLod.stats.blocks + city._lampLod.stats.districts > 0)

  ws.astronomy.sunElevationDeg = 25
  city.render(null, null, null, ws)
  assert.equal(city._lampLod.mesh.visible, false)
  ws.astronomy.sunElevationDeg = -6
  city.render(null, null, null, ws)
  assert.equal(city._lampLod.mesh.visible, true)
  ws.camera.altitude = 3000
  city.render(null, null, null, ws)
  assert.equal(city._lampLod.mesh.visible, false)
  ws.camera.altitude = 1500
  ws.toggles.cities = false
  city.render(null, null, null, ws)
  assert.equal(city._lampLod.mesh.visible, false)

  city.dispose()
})
