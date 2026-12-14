import * as THREE from 'three/webgpu'
import { Subsystem } from '../../core/Subsystem.js'
import {
  DEG2RAD,
  GM_EARTH,
  RAD2DEG,
  R_EARTH,
  TAU,
  computeENUBasis,
  ecefToLatLonAlt,
  latLonAltToECEF,
} from '../../core/constants.js'

const DOMAIN_COLORS = {
  aircraft: new THREE.Color(0x38bdf8), // cyan-blue ADS-B flights
  ship: new THREE.Color(0x34d399), // emerald AIS vessels
  satellite: new THREE.Color(0xfbbf24), // amber orbital satellites
  ground: new THREE.Color(0xf472b6), // magenta local convoy / rovers
}

/**
 * Compute Keplerian circular/inclined orbital state in ECEF at time `tSec`.
 */
function evaluateSatelliteECEF(sat, tSec) {
  const r = R_EARTH + sat.altMeters
  const n = Math.sqrt(GM_EARTH / (r * r * r)) // mean motion (rad/s)
  const u = sat.phase0 + n * tSec
  const inc = sat.inclinationDeg * DEG2RAD
  // Account for Earth rotation beneath the inertial orbital plane
  const earthRot = (TAU / 86164.09) * tSec
  const raan = sat.raanDeg * DEG2RAD - earthRot

  const cosU = Math.cos(u)
  const sinU = Math.sin(u)
  const cosI = Math.cos(inc)
  const sinI = Math.sin(inc)
  const cosO = Math.cos(raan)
  const sinO = Math.sin(raan)

  // Position in inertial -> ECEF (+Y north pole, +X prime meridian, -Z 90°E)
  const x = r * (cosO * cosU - sinO * sinU * cosI)
  const z = -r * (sinO * cosU + cosO * sinU * cosI)
  const y = r * (sinU * sinI)

  // Forward velocity tangent for heading
  const u2 = u + 0.002
  const x2 = r * (cosO * Math.cos(u2) - sinO * Math.sin(u2) * cosI)
  const z2 = -r * (sinO * Math.cos(u2) + cosO * Math.sin(u2) * cosI)
  const y2 = r * (Math.sin(u2) * sinI)

  const geo = ecefToLatLonAlt({ x, y, z })
  const enu = computeENUBasis(geo.latDeg, geo.lonDeg)
  const vx = x2 - x
  const vy = y2 - y
  const vz = z2 - z
  const ve = vx * enu.east.x + vy * enu.east.y + vz * enu.east.z
  const vn = vx * enu.north.x + vy * enu.north.y + vz * enu.north.z
  const headingDeg = ((Math.atan2(ve, vn) * RAD2DEG) + 360) % 360

  return {
    ecef: { x, y, z },
    latDeg: geo.latDeg,
    lonDeg: geo.lonDeg,
    altitude: geo.altMeters,
    speedMs: Math.sqrt(GM_EARTH / r),
    headingDeg,
  }
}

/**
 * LiveTelemetrySim (inspired by bilawalsidhu/gods-eye-view, MIT):
 *  - Modular multi-domain entity tracker:
 *      1. Aircraft (ADS-B great-circle flights)
 *      2. Ships (AIS maritime vessels)
 *      3. Orbital Satellites (Keplerian / TLE orbits: ISS, Starlink, Hubble, NOAA-20, GPS)
 *      4. Ground Vehicles (terrain-hugging valley convoy & autonomous rovers)
 *  - Supports live Ride-Along camera lock onto ANY tracked entity with Float64 camera-relative precision!
 *  - Exposes `registerFeedAdapter(adapter)` for plugging in live OpenSky, AISStream, or CelesTrak feeds.
 */
export class LiveTelemetrySim extends Subsystem {
  constructor() {
    super({ id: 'telemetry', label: 'Live Telemetry (ADS-B/AIS/TLE)', priority: 50 })
    this._entities = []
    this._entityMap = new Map()
    this._feedAdapters = []

    this._beaconMesh = null
    this._orbitLinesGroup = null
    this._dummy = new THREE.Object3D()
    this._tmpPos = new THREE.Vector3()
    this._tmpFwd = new THREE.Vector3()
    this._tmpUp = new THREE.Vector3()
    this._lookMat = new THREE.Matrix4()
  }

  /**
   * Plug-in hook for live external telemetry streams (OpenSky ADS-B, AISStream, CelesTrak TLE).
   * @param {{ id: string, poll: (dt: number, worldState: object) => Array<object> }} adapter
   */
  registerFeedAdapter(adapter) {
    this._feedAdapters.push(adapter)
  }

  async init(ctx) {
    this.ctx = ctx
    const { anchor } = ctx.worldState

    this._seedSimulatedEntities(anchor)
    this._buildVisuals(ctx.roots.telemetryRoot, ctx.roots.planetRoot)

    ctx.worldState.telemetry.entities = this._entities
    ctx.worldState.telemetry.getEntityById = (id) => this._entityMap.get(id) ?? null
    this.tick(0, ctx.worldState)
  }

  _seedSimulatedEntities(anchor) {
    const entities = []

    // 1. Orbital Satellites (Keplerian LEO / MEO)
    const sats = [
      { id: 'sat-iss', name: 'ISS (ZARYA)', callsign: 'NORAD 25544', altMeters: 420_000, inclinationDeg: 51.64, raanDeg: -85, phase0: 0.72 },
      { id: 'sat-hubble', name: 'HST HUBBLE', callsign: 'NORAD 20580', altMeters: 535_000, inclinationDeg: 28.47, raanDeg: -30, phase0: 1.9 },
      { id: 'sat-noaa20', name: 'NOAA-20 POLAR', callsign: 'NORAD 43013', altMeters: 824_000, inclinationDeg: 98.7, raanDeg: 45, phase0: 0.25 },
      { id: 'sat-starlink-1', name: 'STARLINK-3141', callsign: 'SL-3141', altMeters: 550_000, inclinationDeg: 53.2, raanDeg: -115, phase0: 0.85 },
      { id: 'sat-starlink-2', name: 'STARLINK-3142', callsign: 'SL-3142', altMeters: 550_000, inclinationDeg: 53.2, raanDeg: -115, phase0: 0.94 },
      { id: 'sat-gps-1', name: 'GPS III SV06', callsign: 'NAVSTAR-82', altMeters: 20_200_000, inclinationDeg: 55.0, raanDeg: 15, phase0: 2.3 },
    ]
    for (const s of sats) {
      entities.push({
        ...s,
        kind: 'satellite',
        latDeg: 0,
        lonDeg: 0,
        altitude: s.altMeters,
        speedMs: 7660,
        headingDeg: 45,
        ecef: { x: R_EARTH + s.altMeters, y: 0, z: 0 },
      })
    }

    // 2. Aircraft (ADS-B flights cruising locally & globally)
    const flights = [
      { id: 'air-ual863', name: 'UAL863 SFO→SYD', callsign: 'UAL863', lat0: anchor.latDeg - 0.04, lon0: anchor.lonDeg - 0.06, alt: 3_400, speedMs: 225, headingDeg: 52, orbitRadiusDeg: 0.14 },
      { id: 'air-dal404', name: 'DAL404 SEA→LAX', callsign: 'DAL404', lat0: anchor.latDeg + 0.12, lon0: anchor.lonDeg + 0.05, alt: 10_600, speedMs: 248, headingDeg: 162, orbitRadiusDeg: 1.8 },
      { id: 'air-ana7', name: 'ANA7 NRT→SFO', callsign: 'ANA7', lat0: anchor.latDeg + 0.5, lon0: anchor.lonDeg - 1.4, alt: 11_200, speedMs: 256, headingDeg: 95, orbitRadiusDeg: 4.5 },
      { id: 'air-baw287', name: 'BAW287 LHR→SFO', callsign: 'BAW287', lat0: 51.4, lon0: -18.0, alt: 11_500, speedMs: 252, headingDeg: 282, orbitRadiusDeg: 16.0 },
      { id: 'air-qfa12', name: 'QFA12 LAX→SYD', callsign: 'QFA12', lat0: -14.2, lon0: -158.0, alt: 11_800, speedMs: 260, headingDeg: 235, orbitRadiusDeg: 14.0 },
      { id: 'air-hlx1', name: 'COASTGUARD-01', callsign: 'CG-6542', lat0: anchor.latDeg + 0.005, lon0: anchor.lonDeg - 0.006, alt: 480, speedMs: 68, headingDeg: 115, orbitRadiusDeg: 0.018 },
    ]
    for (let i = 0; i < flights.length; i++) {
      const f = flights[i]
      entities.push({
        ...f,
        kind: 'aircraft',
        phase0: i * 1.1,
        latDeg: f.lat0,
        lonDeg: f.lon0,
        altitude: f.alt,
        ecef: latLonAltToECEF(f.lat0, f.lon0, f.alt),
      })
    }

    // 3. Ships (AIS vessels in local bay & open Pacific / Atlantic lanes)
    const ships = [
      { id: 'ship-pacific', name: 'MV PACIFIC HORIZON', callsign: 'MMSI 368204100', lat0: anchor.latDeg - 0.011, lon0: anchor.lonDeg - 0.016, speedMs: 9.8, headingDeg: 128, loopRadiusDeg: 0.012 },
      { id: 'ship-maersk', name: 'MAERSK SENTINEL', callsign: 'MMSI 219028400', lat0: anchor.latDeg - 0.35, lon0: anchor.lonDeg - 0.85, speedMs: 11.2, headingDeg: 245, loopRadiusDeg: 0.45 },
      { id: 'ship-atlantic', name: 'CMA CGM ATLAS', callsign: 'MMSI 228339800', lat0: 36.2, lon0: -42.5, speedMs: 10.6, headingDeg: 78, loopRadiusDeg: 3.5 },
      { id: 'ship-malacca', name: 'EVERGREEN STAR', callsign: 'MMSI 416455000', lat0: 12.8, lon0: 135.4, speedMs: 11.0, headingDeg: 32, loopRadiusDeg: 4.2 },
    ]
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i]
      entities.push({
        ...s,
        kind: 'ship',
        phase0: i * 1.7,
        latDeg: s.lat0,
        lonDeg: s.lon0,
        altitude: 4,
        ecef: latLonAltToECEF(s.lat0, s.lon0, 4),
      })
    }

    // 4. Ground Vehicles (local valley ridge road convoy & autonomous surveyor rover)
    const rovers = [
      { id: 'gnd-rover-1', name: 'MATRIX ROVER-01', callsign: 'UGV-01', centerX: 60, centerZ: 55, radiusX: 165, radiusZ: 125, speedMs: 13.5, phase0: 0.2 },
      { id: 'gnd-rover-2', name: 'HIGHLAND CONVOY-A', callsign: 'CONVOY-A', centerX: -95, centerZ: -40, radiusX: 220, radiusZ: 150, speedMs: 16.0, phase0: 2.1 },
      { id: 'gnd-rover-3', name: 'COASTAL PATROL-07', callsign: 'PATROL-07', centerX: 140, centerZ: 110, radiusX: 140, radiusZ: 190, speedMs: 14.2, phase0: 4.3 },
    ]
    for (const r of rovers) {
      entities.push({
        ...r,
        kind: 'ground',
        latDeg: anchor.latDeg,
        lonDeg: anchor.lonDeg,
        altitude: 20,
        headingDeg: 0,
        ecef: latLonAltToECEF(anchor.latDeg, anchor.lonDeg, 20),
      })
    }

    this._entities = entities
    this._entityMap.clear()
    for (const e of entities) this._entityMap.set(e.id, e)
  }

  _buildVisuals(telemetryRoot, planetRoot) {
    // Sleek directional dart/chevron marker geometry pointing along -Z
    const dartGeo = new THREE.ConeGeometry(0.45, 1.8, 4)
    dartGeo.rotateX(-Math.PI / 2)
    const dartMat = new THREE.MeshBasicMaterial({ color: 0xffffff })

    this._beaconMesh = new THREE.InstancedMesh(dartGeo, dartMat, Math.max(1, this._entities.length))
    this._beaconMesh.name = 'LiveTelemetryBeacons'
    this._beaconMesh.frustumCulled = false

    for (let i = 0; i < this._entities.length; i++) {
      this._beaconMesh.setColorAt(i, DOMAIN_COLORS[this._entities[i].kind] ?? DOMAIN_COLORS.aircraft)
    }
    if (this._beaconMesh.instanceColor) this._beaconMesh.instanceColor.needsUpdate = true
    telemetryRoot.add(this._beaconMesh)

    // Render crisp glowing orbital rings in ECEF planetRoot for every tracked satellite
    this._orbitLinesGroup = new THREE.Group()
    this._orbitLinesGroup.name = 'SatelliteOrbitRings'
    for (const e of this._entities) {
      if (e.kind !== 'satellite') continue
      const pts = []
      const segs = 96
      const r = R_EARTH + e.altMeters
      const periodSec = TAU * Math.sqrt((r * r * r) / GM_EARTH)
      for (let k = 0; k <= segs; k++) {
        const sample = evaluateSatelliteECEF(e, (k / segs) * periodSec)
        pts.push(new THREE.Vector3(sample.ecef.x, sample.ecef.y, sample.ecef.z))
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts)
      const lineMat = new THREE.LineBasicMaterial({
        color: e.id === 'sat-iss' ? 0xfbbf24 : 0x60a5fa,
        transparent: true,
        opacity: e.id === 'sat-iss' ? 0.62 : 0.28,
      })
      const line = new THREE.Line(lineGeo, lineMat)
      line.frustumCulled = false
      this._orbitLinesGroup.add(line)
    }
    planetRoot.add(this._orbitLinesGroup)
  }

  tick(dt, worldState) {
    const tSec = worldState.elapsedSimSec
    const af = worldState.anchorFrame
    const sampleH = worldState.planet.sampleLocalHeight
    const tideM = worldState.astronomy.tideMeters ?? 0

    let aircraft = 0
    let ship = 0
    let satellite = 0
    let ground = 0

    for (const e of this._entities) {
      if (e.kind === 'satellite') {
        satellite++
        const st = evaluateSatelliteECEF(e, tSec)
        e.ecef = st.ecef
        e.latDeg = st.latDeg
        e.lonDeg = st.lonDeg
        e.altitude = st.altitude
        e.speedMs = st.speedMs
        e.headingDeg = st.headingDeg
      } else if (e.kind === 'aircraft') {
        aircraft++
        const omega = e.speedMs / Math.max(800, e.orbitRadiusDeg * 111_000)
        const ang = e.phase0 + omega * tSec
        e.latDeg = e.lat0 + Math.sin(ang) * e.orbitRadiusDeg * 0.65
        e.lonDeg = ((e.lon0 + Math.cos(ang) * e.orbitRadiusDeg + 540) % 360) - 180
        e.headingDeg = ((Math.atan2(-Math.sin(ang), Math.cos(ang) * 0.65) * RAD2DEG) + 360) % 360
        e.ecef = latLonAltToECEF(e.latDeg, e.lonDeg, e.altitude)
      } else if (e.kind === 'ship') {
        ship++
        const omega = e.speedMs / Math.max(400, e.loopRadiusDeg * 111_000)
        const ang = e.phase0 + omega * tSec
        e.latDeg = e.lat0 + Math.sin(ang) * e.loopRadiusDeg * 0.55
        e.lonDeg = ((e.lon0 + Math.cos(ang) * e.loopRadiusDeg + 540) % 360) - 180
        e.headingDeg = ((Math.atan2(-Math.sin(ang), Math.cos(ang) * 0.55) * RAD2DEG) + 360) % 360
        e.altitude = tideM + 3.5
        e.ecef = latLonAltToECEF(e.latDeg, e.lonDeg, e.altitude)
      } else if (e.kind === 'ground') {
        ground++
        const omega = e.speedMs / Math.max(60, (e.radiusX + e.radiusZ) * 0.5)
        const ang = e.phase0 + omega * worldState.realElapsedSec // real-time smooth local driving
        const lx = e.centerX + Math.cos(ang) * e.radiusX
        const lz = e.centerZ + Math.sin(ang) * e.radiusZ
        const vx = -Math.sin(ang) * e.radiusX
        const vz = Math.cos(ang) * e.radiusZ
        const groundY = Math.max(tideM + 1.2, sampleH(lx, lz)) + 1.8
        e.ecef = af.localMetersToECEF(lx, groundY, lz)
        const geo = ecefToLatLonAlt(e.ecef)
        e.latDeg = geo.latDeg
        e.lonDeg = geo.lonDeg
        e.altitude = geo.altMeters
        e.headingDeg = ((Math.atan2(vx, -vz) * RAD2DEG) + 360) % 360
      }
    }

    // Optional external feed adapters (OpenSky / AIS / CelesTrak)
    for (const adapter of this._feedAdapters) {
      adapter.poll?.(dt, worldState)
    }

    worldState.telemetry.counts = { aircraft, ship, satellite, ground }
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const visible = worldState.toggles.telemetry
    this._beaconMesh.visible = visible
    this._orbitLinesGroup.visible = visible && worldState.camera.altitude > 18_000
    if (!visible) return

    const af = worldState.anchorFrame
    const camECEF = worldState.camera.ecef

    for (let i = 0; i < this._entities.length; i++) {
      const e = this._entities[i]
      af.ecefToCameraRel(e.ecef, camECEF, this._tmpPos)

      // Scale beacon proportionally to viewing distance so vehicles are human-sized up close
      // and crisp glowing pips from 12,500 km orbit!
      const dist = this._tmpPos.length()
      const baseSize =
        e.kind === 'ground' ? 2.6 : e.kind === 'ship' ? 14 : e.kind === 'aircraft' ? 16 : 22
      const scale = Math.max(baseSize, dist * 0.0115)

      // Orient chevron along true local heading in planetary ENU
      const enu = computeENUBasis(e.latDeg, e.lonDeg)
      const hdg = e.headingDeg * DEG2RAD
      const fwdECEF = {
        x: enu.east.x * Math.sin(hdg) + enu.north.x * Math.cos(hdg),
        y: enu.east.y * Math.sin(hdg) + enu.north.y * Math.cos(hdg),
        z: enu.east.z * Math.sin(hdg) + enu.north.z * Math.cos(hdg),
      }
      af.ecefDirToScene(fwdECEF, this._tmpFwd).normalize()
      af.ecefDirToScene(enu.up, this._tmpUp).normalize()

      this._dummy.position.copy(this._tmpPos)
      this._lookMat.lookAt(new THREE.Vector3(0, 0, 0), this._tmpFwd, this._tmpUp)
      this._dummy.quaternion.setFromRotationMatrix(this._lookMat)
      this._dummy.scale.setScalar(scale)
      this._dummy.updateMatrix()
      this._beaconMesh.setMatrixAt(i, this._dummy.matrix)
    }
    this._beaconMesh.instanceMatrix.needsUpdate = true
  }

  getTelemetry() {
    const c = this.ctx?.worldState.telemetry.counts
    const lockId = this.ctx?.worldState.camera.rideAlongId
    const locked = lockId ? this._entityMap.get(lockId) : null
    if (!c) return {}
    return {
      'Air / Sea': `${c.aircraft} ADS-B · ${c.ship} AIS`,
      'Space / Ground': `${c.satellite} Orbits · ${c.ground} Rovers`,
      'Ride-Along': locked ? `${locked.name}` : 'Free Camera',
    }
  }

  dispose() {
    this._beaconMesh?.geometry.dispose()
    this._beaconMesh?.material.dispose()
    this._orbitLinesGroup?.traverse((obj) => {
      if (obj.isLine) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
    })
  }
}
