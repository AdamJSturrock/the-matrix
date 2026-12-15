import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MINIMAP_INTERVAL_MS,
  MINIMAP_SIZE_PX,
  Minimap,
  computeMinimapSpanMeters,
  computeNorthPipPosition,
  formatScaleBar,
  formatTraversalSpeedBadge,
  projectGlobalToRadar,
  projectLocalToMinimap,
} from './Minimap.js'

test('computeMinimapSpanMeters clamps altitude * 2.2 into [220, 4500]', () => {
  assert.equal(computeMinimapSpanMeters(0), 220)
  assert.equal(computeMinimapSpanMeters(1.75), 220)
  assert.equal(computeMinimapSpanMeters(500), 1100)
  assert.equal(computeMinimapSpanMeters(10_000), 4500)
  assert.equal(computeMinimapSpanMeters(Number.NaN), 220)
})

test('formatScaleBar returns crisp metric labels and bounded fractions', () => {
  const street = formatScaleBar(220)
  assert.equal(street.label, '50 m')
  assert.equal(street.meters, 50)
  assert.ok(street.fraction > 0.1 && street.fraction < 0.5)

  const block = formatScaleBar(360)
  assert.equal(block.label, '100 m')

  const valley = formatScaleBar(1800)
  assert.equal(valley.label, '500 m')

  const sky = formatScaleBar(4500)
  assert.equal(sky.label, '1 km')

  const wide = formatScaleBar(8000)
  assert.equal(wide.label, '2 km')

  const invalid = formatScaleBar(Number.NaN)
  assert.equal(invalid.label, '50 m')
})

test('projectLocalToMinimap projects heading-up coordinates accurately across headings', () => {
  const camLat = 37.785
  const camLon = -122.392
  const span = 1000
  const size = 200
  const half = size / 2

  // Same point maps to exact center
  const center = projectLocalToMinimap(camLat, camLon, camLat, camLon, 0, span, size)
  assert.ok(Math.abs(center.x - half) < 1e-6)
  assert.ok(Math.abs(center.y - half) < 1e-6)
  assert.equal(center.inBounds, true)

  // Point ~111 m due North (+0.001 deg lat)
  const northLat = camLat + 0.001
  const pHdg0 = projectLocalToMinimap(northLat, camLon, camLat, camLon, 0, span, size)
  assert.ok(Math.abs(pHdg0.x - half) < 1e-3, 'Due North should stay on vertical centerline when heading 0°')
  assert.ok(pHdg0.y < half - 15, 'Due North should project UP (-Y) when heading 0°')

  // Rotate camera heading to 90° (facing East): point due North is now to our LEFT (-X)
  const pHdg90 = projectLocalToMinimap(northLat, camLon, camLat, camLon, 90, span, size)
  assert.ok(pHdg90.x < half - 15, 'Due North should project LEFT (-X) when facing East (90°)')
  assert.ok(Math.abs(pHdg90.y - half) < 1e-3, 'Due North should sit on horizontal centerline when facing East')

  // Rotate camera heading to 180° (facing South): point due North is now behind us (+Y)
  const pHdg180 = projectLocalToMinimap(northLat, camLon, camLat, camLon, 180, span, size)
  assert.ok(Math.abs(pHdg180.x - half) < 1e-3)
  assert.ok(pHdg180.y > half + 15, 'Due North should project DOWN (+Y) when facing South (180°)')

  // Point due East when facing East (90°) projects straight UP (-Y)
  const eastLon = camLon + 0.001
  const eastFacingEast = projectLocalToMinimap(camLat, eastLon, camLat, camLon, 90, span, size)
  assert.ok(Math.abs(eastFacingEast.x - half) < 1e-3)
  assert.ok(eastFacingEast.y < half - 10)
})

test('projectLocalToMinimap handles antimeridian wrap and non-finite safety', () => {
  const p = projectLocalToMinimap(0, -179.999, 0, 179.999, 0, 1000, 200)
  assert.ok(p.eastMeters > 100 && p.eastMeters < 300, 'Expected ~222 m eastward across antimeridian')
  assert.ok(p.x > 100)

  const bad = projectLocalToMinimap(Number.NaN, 0, 0, 0, 0, 500, 172)
  assert.equal(bad.x, 86)
  assert.equal(bad.y, 86)
  assert.equal(bad.inBounds, false)
})

test('computeNorthPipPosition rotates True North pip around minimap rim', () => {
  const size = 172
  const rimR = 75
  const half = size / 2

  const n0 = computeNorthPipPosition(0, size, rimR)
  assert.ok(Math.abs(n0.x - half) < 1e-6)
  assert.ok(Math.abs(n0.y - (half - rimR)) < 1e-6)

  const n90 = computeNorthPipPosition(90, size, rimR)
  assert.ok(Math.abs(n90.x - (half - rimR)) < 1e-6)
  assert.ok(Math.abs(n90.y - half) < 1e-6)

  const n180 = computeNorthPipPosition(180, size, rimR)
  assert.ok(Math.abs(n180.x - half) < 1e-6)
  assert.ok(Math.abs(n180.y - (half + rimR)) < 1e-6)

  const n270 = computeNorthPipPosition(270, size, rimR)
  assert.ok(Math.abs(n270.x - (half + rimR)) < 1e-6)
  assert.ok(Math.abs(n270.y - half) < 1e-6)
})

test('projectGlobalToRadar handles orthographic hemisphere visibility', () => {
  const center = projectGlobalToRadar(37.785, -122.392, 37.785, -122.392, MINIMAP_SIZE_PX)
  assert.equal(center.visible, true)
  assert.ok(Math.abs(center.x - MINIMAP_SIZE_PX / 2) < 1e-6)
  assert.ok(Math.abs(center.y - MINIMAP_SIZE_PX / 2) < 1e-6)

  const antipode = projectGlobalToRadar(-37.785, 57.608, 37.785, -122.392, MINIMAP_SIZE_PX)
  assert.equal(antipode.visible, false)

  const northFromEq = projectGlobalToRadar(45, 0, 0, 0, MINIMAP_SIZE_PX)
  assert.equal(northFromEq.visible, true)
  assert.ok(northFromEq.y < MINIMAP_SIZE_PX / 2)
})

test('formatTraversalSpeedBadge formats Walk, Drive, Flight, and Orbital modes', () => {
  assert.equal(formatTraversalSpeedBadge('walk', 1.8, 2), 'WALK 6 km/h')
  assert.equal(formatTraversalSpeedBadge('drive', 20, 2), 'DRIVE 72 km/h')
  assert.equal(formatTraversalSpeedBadge('flight', 92.6, 200), 'FLIGHT 180 kt')
  assert.equal(formatTraversalSpeedBadge('free', 0, 420_000), 'LEO RADAR')
  assert.equal(formatTraversalSpeedBadge('free', 0, 12_500_000), 'ORBIT RADAR')
  assert.equal(formatTraversalSpeedBadge('free', 0, 140), 'FREE CAM')
})

test('Minimap safely handles null canvas, null context, and empty worldState', () => {
  const nullMap = new Minimap(null)
  assert.equal(nullMap.render(null, 1000, true), false)
  assert.equal(nullMap.render({}, 2000, true), false)

  const noCtxCanvas = { width: 0, height: 0, getContext: () => null }
  const noCtxMap = new Minimap(noCtxCanvas)
  assert.equal(noCtxMap.render({}, 1000, true), false)
  assert.equal(noCtxMap.toggle(), false)
  assert.equal(noCtxMap.isVisible(), false)
  noCtxMap.dispose()
})

test('Minimap draws local & orbital frames cleanly and throttles to ~12 Hz', () => {
  const ops = []
  const mockCtx = {
    save() { ops.push('save') },
    restore() { ops.push('restore') },
    setTransform() {},
    clearRect() { ops.push('clear') },
    createRadialGradient() {
      return { addColorStop() {} }
    },
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    arc() {},
    rect() {},
    stroke() {},
    fill() {},
    clip() {},
    translate() {},
    rotate() {},
    setLineDash() {},
    fillText() {},
    measureText(s) { return { width: String(s).length * 5 } },
  }
  const mockCanvas = { width: 0, height: 0, getContext: () => mockCtx }
  const minimap = new Minimap(mockCanvas)

  const localState = {
    camera: {
      latDeg: 37.785,
      lonDeg: -122.392,
      altitude: 140,
      headingDeg: 42,
      traversalMode: 'drive',
      speedMs: 20,
    },
    cities: {
      minimapData: {
        roads: [
          { lat0: 37.784, lon0: -122.393, lat1: 37.786, lon1: -122.391, width: 2 },
        ],
      },
    },
    telemetry: {
      entities: [
        { id: 'air-1', kind: 'aircraft', latDeg: 37.7855, lonDeg: -122.3915, headingDeg: 90 },
        { id: 'ship-1', kind: 'ship', latDeg: 37.7848, lonDeg: -122.3924 },
        { id: 'quake-1', kind: 'quake', latDeg: 37.7851, lonDeg: -122.3921, mag: 4.5 },
        { id: 'haz-1', kind: 'hazard', latDeg: 37.7852, lonDeg: -122.3918 },
      ],
    },
  }

  // First draw succeeds
  assert.equal(minimap.render(localState, 1000), true)
  // Within 83ms throttle window -> skipped
  assert.equal(minimap.render(localState, 1020), false)
  // After 83ms interval -> redraws
  assert.equal(minimap.render(localState, 1000 + MINIMAP_INTERVAL_MS + 1), true)

  // Orbital mode (>= 25 km) with ISS track & empty fallback safety
  const orbitState = {
    camera: { latDeg: 37.785, lonDeg: -122.392, altitude: 420_000, headingDeg: 0, traversalMode: 'free', speedMs: 0 },
    telemetry: {
      entities: [
        { id: 'sat-iss', kind: 'satellite', latDeg: 38.2, lonDeg: -120.5, inclinationDeg: 51.64, headingDeg: 55 },
        { id: 'q-1', kind: 'quake', latDeg: 35.0, lonDeg: -118.0, mag: 5.2 },
        { id: 'h-1', kind: 'hazard', latDeg: 40.0, lonDeg: -124.0 },
      ],
    },
  }
  assert.equal(minimap.render(orbitState, 2000), true)
  assert.ok(ops.length > 0)
})
