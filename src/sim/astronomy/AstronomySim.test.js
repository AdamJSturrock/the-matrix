import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as THREE from 'three/webgpu'
import { CameraRig } from '../../core/CameraRig.js'
import { SimulationKernel } from '../../core/SimulationKernel.js'
import { DEG2RAD, RAD2DEG, TAU, createAnchorFrame } from '../../core/constants.js'
import {
  AstronomySim,
  BRIGHT_STAR_CATALOG,
  computeEquilibriumTide,
  computeMoonEquatorial,
  computeSunEquatorial,
  dateToJulianDate,
  equatorialToECEF,
  equatorialToJ2000Unit,
  galacticToEquatorial,
  julianDateToGMST,
} from './AstronomySim.js'

const Y_AXIS = new THREE.Vector3(0, 1, 0)

function lunarPhase(jd) {
  const sun = computeSunEquatorial(jd)
  const moon = computeMoonEquatorial(jd)
  let angle = (moon.eclipticLon - sun.eclipticLon) % TAU
  if (angle < 0) angle += TAU
  return angle / TAU
}

function makeMockDomElement() {
  return {
    addEventListener() {},
    removeEventListener() {},
    setPointerCapture() {},
    releasePointerCapture() {},
  }
}

describe('AstronomySim ephemeris & celestial mechanics', () => {
  it('places the Sun near 0° declination and Prime Meridian (x > 0.98) on the 2026 Vernal Equinox at 12:00 UTC', () => {
    const jd = dateToJulianDate(new Date('2026-03-20T12:00:00Z'))
    const gmst = julianDateToGMST(jd)
    const sun = computeSunEquatorial(jd)
    const decDeg = sun.dec * RAD2DEG
    assert.ok(
      Math.abs(decDeg) <= 0.5,
      `Expected Vernal Equinox Sun declination within ±0.5° of 0°, got ${decDeg.toFixed(4)}°`,
    )

    const ecef = equatorialToECEF(sun.ra, sun.dec, gmst)
    assert.ok(
      ecef.x > 0.98,
      `Expected subsolar point near 0°E (x > 0.98) at 12:00 UTC, got x=${ecef.x.toFixed(4)}`,
    )
    assert.ok(Math.abs(ecef.y) < 0.01)
  })

  it('reaches ≈ +23.4° declination on the June Solstice and ≈ -23.4° on the December Solstice', () => {
    const jdJun = dateToJulianDate(new Date('2026-06-21T12:00:00Z'))
    const decJunDeg = computeSunEquatorial(jdJun).dec * RAD2DEG
    assert.ok(
      decJunDeg > 23.0 && decJunDeg < 23.6,
      `Expected June Solstice declination ≈ +23.4° (> 23.0°), got ${decJunDeg.toFixed(4)}°`,
    )

    const jdDec = dateToJulianDate(new Date('2026-12-21T12:00:00Z'))
    const decDecDeg = computeSunEquatorial(jdDec).dec * RAD2DEG
    assert.ok(
      decDecDeg < -23.0 && decDecDeg > -23.6,
      `Expected December Solstice declination ≈ -23.4° (< -23.0°), got ${decDecDeg.toFixed(4)}°`,
    )
  })

  it('moves the subsolar point Westward as UTC advances (12:00 UTC over 0°E -> 18:00 UTC over ~90°W)', () => {
    const jd12 = dateToJulianDate(new Date('2026-03-20T12:00:00Z'))
    const jd18 = dateToJulianDate(new Date('2026-03-20T18:00:00Z'))

    const sun12 = computeSunEquatorial(jd12)
    const sun18 = computeSunEquatorial(jd18)
    const ecef12 = equatorialToECEF(sun12.ra, sun12.dec, julianDateToGMST(jd12))
    const ecef18 = equatorialToECEF(sun18.ra, sun18.dec, julianDateToGMST(jd18))

    const lon12Deg = Math.atan2(-ecef12.z, ecef12.x) * RAD2DEG
    const lon18Deg = Math.atan2(-ecef18.z, ecef18.x) * RAD2DEG

    assert.ok(Math.abs(lon12Deg) < 3, `Expected ~0°E at 12:00 UTC, got ${lon12Deg.toFixed(2)}°`)
    assert.ok(
      Math.abs(lon18Deg - -90) < 3,
      `Expected ~90°W (-90°) at 18:00 UTC, got ${lon18Deg.toFixed(2)}°`,
    )
    // In our ECEF frame (+Z = 90°W), 18:00 UTC has z > 0.98
    assert.ok(ecef18.z > 0.98, `Expected ecef.z > 0.98 at 90°W, got ${ecef18.z.toFixed(4)}`)
  })

  it('matches Three.js rotateY(-gmst) on J2000 star vectors to equatorialToECEF(ra, dec, gmst) within < 1e-6', () => {
    const testDates = [
      '2026-01-01T00:00:00Z',
      '2026-03-20T12:00:00Z',
      '2026-06-21T18:45:00Z',
      '2026-12-21T05:17:33Z',
    ]

    assert.equal(BRIGHT_STAR_CATALOG.length, 25, 'Expected top 25 real brightest catalog stars')

    const q = new THREE.Quaternion()
    const v = new THREE.Vector3()

    for (const iso of testDates) {
      const gmst = julianDateToGMST(dateToJulianDate(new Date(iso)))
      q.setFromAxisAngle(Y_AXIS, -gmst)

      for (const star of BRIGHT_STAR_CATALOG) {
        const ra = star.raHours * 15 * DEG2RAD
        const dec = star.decDeg * DEG2RAD

        const j2000 = equatorialToJ2000Unit(ra, dec)
        v.set(j2000.x, j2000.y, j2000.z).applyQuaternion(q)

        const expected = equatorialToECEF(ra, dec, gmst)
        const err = Math.hypot(v.x - expected.x, v.y - expected.y, v.z - expected.z)
        assert.ok(
          err < 1e-6,
          `Sidereal rotation mismatch for ${star.name} at ${iso}: err=${err}`,
        )
      }
    }
  })

  it('maps the Milky Way Galactic Center (l=0°, b=0°) to Sagittarius (RA ≈ 17h45m, Dec ≈ -29°)', () => {
    const gc = galacticToEquatorial(0, 0)
    const raHours = (gc.ra * RAD2DEG) / 15
    const decDeg = gc.dec * RAD2DEG
    assert.ok(Math.abs(raHours - 17.76) < 0.05, `Expected GC RA ~17.76h, got ${raHours.toFixed(3)}h`)
    assert.ok(Math.abs(decDeg - -28.94) < 0.2, `Expected GC Dec ~-28.94°, got ${decDeg.toFixed(3)}°`)
  })

  it('advances Moon phase through one ~29.53-day synodic cycle (0 -> 0.5 -> 1)', () => {
    const synodicDays = 29.530588
    // Find a New Moon epoch in early 2026 by stepping in 0.1-day increments until phase crosses 0
    const startJd = dateToJulianDate(new Date('2026-01-01T00:00:00Z'))
    let newMoonJd = startJd
    let prev = lunarPhase(startJd)
    for (let step = 1; step <= 400; step++) {
      const jd = startJd + step * 0.1
      const p = lunarPhase(jd)
      if (prev > 0.85 && p < 0.15) {
        // Linear interpolation across wrap
        const frac = (1 - prev) / (1 - prev + p)
        newMoonJd = jd - 0.1 * (1 - frac)
        break
      }
      prev = p
    }

    const pNew = lunarPhase(newMoonJd)
    const pFirstQ = lunarPhase(newMoonJd + synodicDays * 0.25)
    const pFull = lunarPhase(newMoonJd + synodicDays * 0.5)
    const pLastQ = lunarPhase(newMoonJd + synodicDays * 0.75)
    const pNextNew = lunarPhase(newMoonJd + synodicDays)

    const wrapDist = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b))
    assert.ok(wrapDist(pNew, 0) < 0.02, `Expected New Moon ~0, got ${pNew.toFixed(4)}`)
    assert.ok(wrapDist(pFirstQ, 0.25) < 0.05, `Expected First Quarter ~0.25, got ${pFirstQ.toFixed(4)}`)
    assert.ok(wrapDist(pFull, 0.5) < 0.04, `Expected Full Moon ~0.5, got ${pFull.toFixed(4)}`)
    assert.ok(wrapDist(pLastQ, 0.75) < 0.05, `Expected Last Quarter ~0.75, got ${pLastQ.toFixed(4)}`)
    assert.ok(wrapDist(pNextNew, 0) < 0.03, `Expected next New Moon after 29.53d ~0, got ${pNextNew.toFixed(4)}`)
  })

  it('computes authentic spring vs neap equilibrium tidal amplitudes', () => {
    const up = { x: 1, y: 0, z: 0 }
    const springHigh = computeEquilibriumTide(up, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })
    const neapHigh = computeEquilibriumTide(up, { x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 })
    const lowTide = computeEquilibriumTide(up, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 })

    assert.ok(springHigh > 1.3, `Expected spring high tide > 1.3 m, got ${springHigh.toFixed(3)}`)
    assert.ok(springHigh > neapHigh, 'Spring tide must exceed neap tide')
    assert.ok(lowTide < -0.6, `Expected low tide < -0.6 m, got ${lowTide.toFixed(3)}`)
  })
})

describe('AstronomySim subsystem, live UTC kernel & inertial orbit', () => {
  it('rotates starfield with GMST and keeps TSL Moon phase-lit at night when sunLight intensity is 0', async () => {
    const sim = new AstronomySim()
    const scene = new THREE.Scene()
    const skyRoot = new THREE.Group()
    const af = createAnchorFrame(37.785, -122.392)
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.25, 12_000_000)

    const worldState = {
      simDate: new Date('2026-03-20T06:00:00Z'), // Nighttime in San Francisco
      anchorFrame: af,
      camera: { latDeg: 37.785, lonDeg: -122.392, altitude: 1200, ecef: af.anchorECEF },
      toggles: { atmosphere: true },
      weather: { stormIndex: 0, lightningFlash: 0 },
      astronomy: {},
    }

    await sim.init({ scene, roots: { skyRoot }, worldState })
    sim.render(null, scene, camera, worldState)

    // Verify nighttime: local sun directional light drops to 0, while TSL Moon still receives true uSunDirScene
    assert.ok(worldState.astronomy.sunElevationDeg < -10)
    assert.equal(sim._sunLight.intensity, 0)
    assert.ok(sim._moonMesh.material instanceof THREE.MeshBasicNodeMaterial)
    assert.ok(sim._sunHaloMesh, 'Expected solar corona halo mesh')
    assert.ok(sim._uSunDirScene.value.length() > 0.999)

    const qBefore = sim._stars.quaternion.clone()
    const gmstBefore = worldState.astronomy.gmst

    // Advance 6 hours -> GMST rotates ~90.25° and starfield quaternion must update accordingly
    worldState.simDate = new Date('2026-03-20T12:00:00Z')
    sim.tick(0, worldState)
    sim.render(null, scene, camera, worldState)

    const angleDeltaDeg = qBefore.angleTo(sim._stars.quaternion) * RAD2DEG
    assert.ok(
      Math.abs(angleDeltaDeg - 90.25) < 0.5,
      `Expected ~90.25° starfield sidereal rotation over 6h, got ${angleDeltaDeg.toFixed(3)}° (gmst delta=${((worldState.astronomy.gmst - gmstBefore) * RAD2DEG).toFixed(2)}°)`,
    )

    sim.dispose()
  })

  it('defaults SimulationKernel to live UTC 1x clock with inertialOrbit=true and supports date/season controls', () => {
    const beforeMs = Date.now()
    const kernel = new SimulationKernel({
      renderer: { backend: {} },
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
    })
    const afterMs = Date.now()
    const ws = kernel.worldState

    assert.equal(ws.timeMode, 'live')
    assert.equal(ws.timeScale, 1)
    assert.equal(ws.paused, false)
    assert.equal(ws.toggles.inertialOrbit, true)
    assert.ok(ws.simDate.getTime() >= beforeMs - 50 && ws.simDate.getTime() <= afterMs + 50)

    const events = []
    kernel.events.on('time:changed', (e) => events.push(e))

    // Switching to 3600x transitions to custom mode
    kernel.setTimeScale(3600)
    assert.equal(ws.timeScale, 3600)
    assert.equal(ws.timeMode, 'custom')
    assert.equal(ws.paused, false)

    // setSimDate sets explicit UTC timestamp
    kernel.setSimDate('2026-01-15T14:23:45.000Z')
    assert.equal(ws.simDate.toISOString(), '2026-01-15T14:23:45.000Z')
    assert.equal(ws.timeMode, 'custom')

    // setDayOfYear moves to June Solstice (day 172 = Jun 21) while preserving 14:23:45 UTC
    kernel.setDayOfYear(172)
    assert.equal(ws.simDate.getUTCMonth(), 5) // June (0-indexed)
    assert.equal(ws.simDate.getUTCDate(), 21)
    assert.equal(ws.simDate.getUTCHours(), 14)
    assert.equal(ws.simDate.getUTCMinutes(), 23)
    assert.equal(ws.simDate.getUTCSeconds(), 45)

    // syncToLiveNow restores real current UTC, 1x, unpaused, live mode
    kernel.setTimeScale(0)
    assert.equal(ws.paused, true)
    const syncBefore = Date.now()
    kernel.syncToLiveNow()
    const syncAfter = Date.now()
    assert.equal(ws.timeMode, 'live')
    assert.equal(ws.timeScale, 1)
    assert.equal(ws.paused, false)
    assert.ok(ws.simDate.getTime() >= syncBefore - 50 && ws.simDate.getTime() <= syncAfter + 50)
    assert.equal(events.length, 5)
  })

  it('drifts orbital CameraRig westward at Earth sidereal rate when inertialOrbit is enabled in Orbit', () => {
    // Provide minimal global window stub for CameraRig event listeners in Node
    const hadWindow = 'window' in globalThis
    const prevWindow = globalThis.window
    if (!hadWindow) {
      globalThis.window = {
        addEventListener() {},
        removeEventListener() {},
      }
    }

    try {
      const kernel = new SimulationKernel({
        renderer: { backend: {} },
        scene: new THREE.Scene(),
        camera: new THREE.PerspectiveCamera(),
      })
      const rig = new CameraRig(kernel.camera, makeMockDomElement(), kernel)

      // Initial load in live mode must NOT overwrite real-time UTC clock
      assert.equal(kernel.worldState.timeMode, 'live')
      assert.ok(Math.abs(Date.now() - kernel.worldState.simDate.getTime()) < 5000)

      // Enter Orbit preset immediately at 3600x
      rig.applyPreset('orbit', true)
      kernel.setTimeScale(3600)
      const startLon = rig.lonDeg

      // Simulate 1 second of real time at 3600x (= 3600 simulated seconds = 1 hour -> ~15.041° westward)
      rig.update(1.0)
      const expectedShift = -(360.985647 / 86400) * 3600
      const actualShift = ((((rig.lonDeg - startLon + 180) % 360) + 360) % 360) - 180
      assert.ok(
        Math.abs(actualShift - expectedShift) < 0.01,
        `Expected inertial orbit shift ${expectedShift.toFixed(4)}°, got ${actualShift.toFixed(4)}°`,
      )

      // When paused or below 2,000 km altitude, longitude must stay locked
      kernel.setTimeScale(0)
      const pausedLon = rig.lonDeg
      rig.update(1.0)
      assert.ok(Math.abs(rig.lonDeg - pausedLon) < 1e-6)

      kernel.setTimeScale(3600)
      rig.applyPreset('sky', true)
      const skyLon = rig.lonDeg
      rig.update(1.0)
      assert.ok(Math.abs(rig.lonDeg - skyLon) < 1e-6)

      rig.dispose()
    } finally {
      if (!hadWindow) delete globalThis.window
      else globalThis.window = prevWindow
    }
  })
})
