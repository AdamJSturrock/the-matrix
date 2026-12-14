import * as THREE from 'three/webgpu'
import { Subsystem } from '../../core/Subsystem.js'
import {
  DEG2RAD,
  GM_EARTH,
  RAD2DEG,
  R_EARTH,
  TAU,
  clamp,
  computeENUBasis,
  ecefToLatLonAlt,
  latLonAltToECEF,
} from '../../core/constants.js'
import { LivePublicFeedsAdapter } from './adapters/LivePublicFeeds.js'

const MAX_BEACONS = 96
const MAX_QUAKES = 32
const MAX_HAZARDS = 32
const GROUND_HIDE_ALT_M = 35_000

const DOMAIN_COLORS = {
  aircraft: new THREE.Color(0x38bdf8), // cyan-blue ADS-B flights
  aircraftLive: new THREE.Color(0x7dd3fc), // bright sky-cyan live OpenSky ADS-B
  ship: new THREE.Color(0x34d399), // emerald AIS vessels
  satellite: new THREE.Color(0xfbbf24), // amber orbital satellites
  quakeLow: new THREE.Color(0xfb923c), // amber-coral M2.5-3.9 seismic pulse
  quakeMid: new THREE.Color(0xf87171), // coral-red M4.0-5.4 seismic pulse
  quakeHigh: new THREE.Color(0xf43f5e), // crimson M5.5+ seismic pulse
  hazard: new THREE.Color(0xf97316), // fiery orange-amber NASA EONET wildfires/volcanoes/storms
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
 * Fit Keplerian (phase0, raanDeg, altMeters) to a live (latDeg, lonDeg, altMeters) ISS fix
 * so the satellite smoothly propagates along its real orbital plane between polls.
 */
function anchorSatelliteToLiveFix(sat, fix, tSec) {
  const inc = sat.inclinationDeg * DEG2RAD
  const sinI = Math.sin(inc)
  const cosI = Math.cos(inc)
  const latRad = fix.latDeg * DEG2RAD
  const lonRad = fix.lonDeg * DEG2RAD

  const sinU = clamp(Math.sin(latRad) / Math.max(1e-5, sinI), -1, 1)
  const baseAsin = Math.asin(sinU)
  const u = fix.ascending ? baseAsin : Math.PI - baseAsin
  const cosU = Math.cos(u)

  const alpha = Math.atan2(sinU * cosI, cosU)
  const raanNow = lonRad - alpha
  const earthRot = (TAU / 86164.09) * tSec

  sat.altMeters = fix.altMeters
  const r = R_EARTH + sat.altMeters
  const n = Math.sqrt(GM_EARTH / (r * r * r))
  sat.phase0 = u - n * tSec
  sat.raanDeg = (((raanNow + earthRot) * RAD2DEG + 540) % 360) - 180
}

/**
 * Spherical linear interpolation along a great-circle corridor between two (lat, lon) endpoints.
 * Completely dateline-safe and returns exact position + true heading!
 */
function evaluateCorridor(a, b, tFrac, altMeters) {
  const va = latLonAltToECEF(a[0], a[1], 0)
  const vb = latLonAltToECEF(b[0], b[1], 0)
  const ax = va.x / R_EARTH
  const ay = va.y / R_EARTH
  const az = va.z / R_EARTH
  const bx = vb.x / R_EARTH
  const by = vb.y / R_EARTH
  const bz = vb.z / R_EARTH

  const dot = clamp(ax * bx + ay * by + az * bz, -0.999999, 0.999999)
  const omega = Math.acos(dot)
  const sinO = Math.sin(omega) || 1e-6

  const evalUnit = (f) => {
    const wA = Math.sin((1 - f) * omega) / sinO
    const wB = Math.sin(f * omega) / sinO
    const x = ax * wA + bx * wB
    const y = ay * wA + by * wB
    const z = az * wA + bz * wB
    const len = Math.hypot(x, y, z) || 1
    return { x: x / len, y: y / len, z: z / len }
  }

  // Ping-pong smoothly along the corridor so routes loop without teleporting
  const cycle = ((tFrac % 2) + 2) % 2
  const forward = cycle <= 1
  const f = forward ? cycle : 2 - cycle
  const fNext = clamp(f + (forward ? 0.002 : -0.002), 0, 1)

  const u0 = evalUnit(f)
  const u1 = evalUnit(fNext)
  const r = R_EARTH + altMeters
  const ecef = { x: u0.x * r, y: u0.y * r, z: u0.z * r }
  const geo = ecefToLatLonAlt(ecef)
  const enu = computeENUBasis(geo.latDeg, geo.lonDeg)
  const dx = u1.x - u0.x
  const dy = u1.y - u0.y
  const dz = u1.z - u0.z
  const ve = dx * enu.east.x + dy * enu.east.y + dz * enu.east.z
  const vn = dx * enu.north.x + dy * enu.north.y + dz * enu.north.z
  const headingDeg = ((Math.atan2(ve, vn) * RAD2DEG) + 360) % 360

  return {
    ecef,
    latDeg: geo.latDeg,
    lonDeg: geo.lonDeg,
    altitude: altMeters,
    headingDeg,
    arcMeters: Math.max(50_000, omega * R_EARTH),
  }
}

/**
 * Build a flat double-concentric seismic epicentre ring BufferGeometry lying in XZ (normal +Y).
 */
function buildSeismicRingGeometry() {
  const outer = new THREE.RingGeometry(0.76, 1.0, 32)
  outer.rotateX(-Math.PI / 2)
  const inner = new THREE.RingGeometry(0.18, 0.38, 24)
  inner.rotateX(-Math.PI / 2)

  const parts = [outer.toNonIndexed(), inner.toNonIndexed()]
  outer.dispose()
  inner.dispose()

  let totalVerts = 0
  for (const g of parts) totalVerts += g.attributes.position.count

  const positions = new Float32Array(totalVerts * 3)
  const normals = new Float32Array(totalVerts * 3)
  let offset = 0
  for (const g of parts) {
    const pos = g.attributes.position.array
    const nrm = g.attributes.normal.array
    positions.set(pos, offset)
    normals.set(nrm, offset)
    offset += pos.length
    g.dispose()
  }

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  return merged
}

/**
 * Build a flat pulsing diamond beacon ring BufferGeometry lying in XZ (normal +Y)
 * for NASA EONET live natural hazards (wildfires, volcanoes, severe storms, ice).
 */
function buildHazardDiamondRingGeometry() {
  const outerDiamond = new THREE.RingGeometry(0.7, 1.0, 4)
  outerDiamond.rotateX(-Math.PI / 2)
  const innerCore = new THREE.CircleGeometry(0.32, 4)
  innerCore.rotateX(-Math.PI / 2)

  const parts = [outerDiamond.toNonIndexed(), innerCore.toNonIndexed()]
  outerDiamond.dispose()
  innerCore.dispose()

  let totalVerts = 0
  for (const g of parts) totalVerts += g.attributes.position.count

  const positions = new Float32Array(totalVerts * 3)
  const normals = new Float32Array(totalVerts * 3)
  let offset = 0
  for (const g of parts) {
    const pos = g.attributes.position.array
    const nrm = g.attributes.normal.array
    positions.set(pos, offset)
    normals.set(nrm, offset)
    offset += pos.length
    g.dispose()
  }

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  return merged
}

/**
 * LiveTelemetrySim:
 *  - Multi-domain live & simulated entity tracker across 6 domains:
 *      1. Aircraft (Optional proxied ADS-B ±4° around camera + global great-circle corridors)
 *      2. Ships (AIS maritime vessels along global chokepoints & shipping lanes)
 *      3. Orbital Satellites (Real Live ISS via WhereTheISS.at + Keplerian constellations)
 *      4. Seismic Epicentres (Real Live USGS M2.5+ Earthquakes rendered as pulsing globe rings)
 *      5. Natural Hazards (Real Live NASA EONET v3 Wildfires, Volcanoes & Storms as pulsing diamond beacons)
 *      6. Ground Vehicles (Local valley convoy & rovers — cleanly hidden above 35 km altitude)
 */
export class LiveTelemetrySim extends Subsystem {
  constructor() {
    super({ id: 'telemetry', label: 'Live Telemetry (ADS-B/AIS/USGS)', priority: 50 })
    this._baseEntities = []
    this._liveAircraft = []
    this._fallbackQuakes = []
    this._liveQuakes = []
    this._hazards = []
    this._entities = []
    this._entityMap = new Map()
    this._feedAdapters = []
    this._publicFeeds = null
    this._hasAppliedFirstIssFix = false

    this._beaconMesh = null
    this._quakeMesh = null
    this._hazardMesh = null
    this._orbitLinesGroup = null
    this._issOrbitLine = null

    this._dummy = new THREE.Object3D()
    this._tmpPos = new THREE.Vector3()
    this._tmpFwd = new THREE.Vector3()
    this._tmpUp = new THREE.Vector3()
    this._zeroVec = new THREE.Vector3(0, 0, 0)
    this._unitY = new THREE.Vector3(0, 1, 0)
    this._lookMat = new THREE.Matrix4()
    this._quakeQuat = new THREE.Quaternion()
    this._hazardQuat = new THREE.Quaternion()
  }

  /**
   * Plug-in hook for live external telemetry streams (OpenSky ADS-B, USGS, WhereTheISS, AISStream).
   * @param {{ id: string, poll: (dt: number, worldState: object) => void }} adapter
   */
  registerFeedAdapter(adapter) {
    this._feedAdapters.push(adapter)
  }

  getLiveFeedStatus() {
    return this._publicFeeds?.getStatusLabel?.() ?? 'Offline Sim'
  }

  async init(ctx) {
    this.ctx = ctx
    const { anchor } = ctx.worldState

    this._seedSimulatedEntities(anchor)
    this._rebuildEntityRegistry()
    this._buildVisuals(ctx.roots.telemetryRoot, ctx.roots.planetRoot)

    // Register real zero-API-key, zero-CORS live public feeds (USGS + ISS + NASA EONET + optional ADS-B proxy)
    this._publicFeeds = new LivePublicFeedsAdapter({
      onQuakes: (quakes) => this._handleLiveQuakes(quakes),
      onIss: (fix) => this._handleLiveIss(fix),
      onHazards: (hazards) => this._handleLiveHazards(hazards),
      onAircraft: (aircraft) => this._handleLiveAircraft(aircraft),
    })
    this.registerFeedAdapter(this._publicFeeds)

    ctx.worldState.telemetry.entities = this._entities
    ctx.worldState.telemetry.getEntityById = (id) => this._entityMap.get(id) ?? null
    ctx.worldState.telemetry.feedStatus = this.getLiveFeedStatus()

    this.tick(0, ctx.worldState)
  }

  _seedSimulatedEntities(anchor) {
    const base = []

    // 1. Orbital Satellites (Keplerian LEO / MEO; ISS synced live via WhereTheISS.at)
    const sats = [
      { id: 'sat-iss', name: 'ISS (ZARYA)', callsign: 'NORAD 25544', altMeters: 420_000, inclinationDeg: 51.64, raanDeg: -85, phase0: 0.72 },
      { id: 'sat-hubble', name: 'HST HUBBLE', callsign: 'NORAD 20580', altMeters: 535_000, inclinationDeg: 28.47, raanDeg: -30, phase0: 1.9 },
      { id: 'sat-noaa20', name: 'NOAA-20 POLAR', callsign: 'NORAD 43013', altMeters: 824_000, inclinationDeg: 98.7, raanDeg: 45, phase0: 0.25 },
      { id: 'sat-starlink-1', name: 'STARLINK-3141', callsign: 'SL-3141', altMeters: 550_000, inclinationDeg: 53.2, raanDeg: -115, phase0: 0.85 },
      { id: 'sat-starlink-2', name: 'STARLINK-3142', callsign: 'SL-3142', altMeters: 550_000, inclinationDeg: 53.2, raanDeg: 18, phase0: 2.15 },
      { id: 'sat-gps-1', name: 'GPS III SV06', callsign: 'NAVSTAR-82', altMeters: 20_200_000, inclinationDeg: 55.0, raanDeg: 15, phase0: 2.3 },
    ]
    for (const s of sats) {
      base.push({
        ...s,
        kind: 'satellite',
        domain: 'satellite',
        source: 'kepler',
        isLive: false,
        latDeg: 0,
        lonDeg: 0,
        altitude: s.altMeters,
        speedMs: 7660,
        headingDeg: 45,
        ecef: { x: R_EARTH + s.altMeters, y: 0, z: 0 },
      })
    }

    // 2. Fallback Aircraft distributed along real global aviation corridors (zero local ocean clump!)
    const flights = [
      // North Atlantic tracks
      { id: 'air-baw117', name: 'BAW117 LHR→JFK', callsign: 'BAW117', from: [51.47, -0.45], to: [40.64, -73.78], alt: 11_300, speedMs: 252, phase0: 0.36 },
      { id: 'air-afr006', name: 'AFR006 CDG→JFK', callsign: 'AFR006', from: [49.01, 2.55], to: [40.64, -73.78], alt: 10_950, speedMs: 248, phase0: 0.68 },
      // Trans-Pacific corridors
      { id: 'air-ana7', name: 'ANA7 NRT→SFO', callsign: 'ANA7', from: [35.76, 140.39], to: [37.62, -122.38], alt: 11_200, speedMs: 256, phase0: 0.44 },
      { id: 'air-ual863', name: 'UAL863 SFO→SYD', callsign: 'UAL863', from: [37.62, -122.38], to: [-33.94, 151.18], alt: 11_600, speedMs: 258, phase0: 0.28 },
      { id: 'air-qfa12', name: 'QFA12 LAX→SYD', callsign: 'QFA12', from: [33.94, -118.41], to: [-33.94, 151.18], alt: 11_800, speedMs: 260, phase0: 0.64 },
      // Europe–Asia corridors
      { id: 'air-sia321', name: 'SIA321 LHR→SIN', callsign: 'SIA321', from: [51.47, -0.45], to: [1.36, 103.99], alt: 11_500, speedMs: 254, phase0: 0.48 },
      { id: 'air-dlh716', name: 'DLH716 FRA→HND', callsign: 'DLH716', from: [50.03, 8.57], to: [35.55, 139.78], alt: 11_100, speedMs: 250, phase0: 0.56 },
      { id: 'air-uae215', name: 'UAE215 DXB→LAX', callsign: 'UAE215', from: [25.25, 55.36], to: [54.0, 14.0], alt: 11_400, speedMs: 255, phase0: 0.35 },
      // US Transcontinental & South America
      { id: 'air-dal404', name: 'DAL404 SFO→JFK', callsign: 'DAL404', from: [37.62, -122.38], to: [40.64, -73.78], alt: 10_600, speedMs: 245, phase0: 0.42 },
      { id: 'air-lan800', name: 'LAN800 SCL→GRU', callsign: 'LAN800', from: [-33.39, -70.79], to: [-23.43, -46.47], alt: 10_800, speedMs: 242, phase0: 0.51 },
    ]
    for (const f of flights) {
      const sample = evaluateCorridor(f.from, f.to, f.phase0, f.alt)
      base.push({
        ...f,
        kind: 'aircraft',
        domain: 'aircraft',
        source: 'corridor',
        isLive: false,
        arcMeters: sample.arcMeters,
        latDeg: sample.latDeg,
        lonDeg: sample.lonDeg,
        altitude: f.alt,
        headingDeg: sample.headingDeg,
        ecef: sample.ecef,
      })
    }

    // 3. Fallback Ships distributed along real global maritime corridors & chokepoints
    const ships = [
      // English Channel
      { id: 'ship-channel', name: 'MV CHANNEL EXPRESS', callsign: 'MMSI 235091200', from: [49.95, -4.6], to: [51.18, 1.55], speedMs: 10.2, phase0: 0.52 },
      // Strait of Malacca
      { id: 'ship-malacca', name: 'EVERGREEN MALACCA', callsign: 'MMSI 416455000', from: [5.65, 98.4], to: [1.22, 103.62], speedMs: 10.8, phase0: 0.46 },
      // Suez / Red Sea corridor
      { id: 'ship-suez', name: 'MAERSK SUEZ', callsign: 'MMSI 219028400', from: [29.88, 32.55], to: [13.1, 43.18], speedMs: 11.0, phase0: 0.34 },
      // Panama / Caribbean corridor
      { id: 'ship-panama', name: 'COSCO PANAMA', callsign: 'MMSI 477332100', from: [9.42, -79.92], to: [17.4, -73.6], speedMs: 10.5, phase0: 0.31 },
      // North Atlantic shipping lane
      { id: 'ship-atlantic', name: 'CMA CGM ATLANTIC', callsign: 'MMSI 228339800', from: [48.1, -12.5], to: [40.2, -67.5], speedMs: 11.4, phase0: 0.55 },
      // Trans-Pacific shipping lane
      { id: 'ship-transpac', name: 'NYK TRANSPACIFIC', callsign: 'MMSI 431008900', from: [34.8, 143.5], to: [36.8, -128.0], speedMs: 11.2, phase0: 0.48 },
      // Cape of Good Hope
      { id: 'ship-cape', name: 'HAPAG CAPE', callsign: 'MMSI 218402000', from: [-35.5, 13.8], to: [-34.1, 27.6], speedMs: 10.9, phase0: 0.44 },
      // Pacific coastal lane (well offshore so no overlap with valley)
      { id: 'ship-pacific', name: 'MV PACIFIC HORIZON', callsign: 'MMSI 368204100', from: [33.8, -121.0], to: [40.6, -125.4], speedMs: 10.1, phase0: 0.52 },
    ]
    for (const s of ships) {
      const sample = evaluateCorridor(s.from, s.to, s.phase0, 4)
      base.push({
        ...s,
        kind: 'ship',
        domain: 'ship',
        source: 'corridor',
        isLive: false,
        arcMeters: sample.arcMeters,
        latDeg: sample.latDeg,
        lonDeg: sample.lonDeg,
        altitude: 4,
        headingDeg: sample.headingDeg,
        ecef: sample.ecef,
      })
    }

    // 4. Local Ground Vehicles (strictly hidden above 35 km altitude!)
    const rovers = [
      { id: 'gnd-rover-1', name: 'MATRIX ROVER-01', callsign: 'UGV-01', centerX: 60, centerZ: 55, radiusX: 165, radiusZ: 125, speedMs: 13.5, phase0: 0.2 },
      { id: 'gnd-rover-2', name: 'HIGHLAND CONVOY-A', callsign: 'CONVOY-A', centerX: -95, centerZ: -40, radiusX: 220, radiusZ: 150, speedMs: 16.0, phase0: 2.1 },
      { id: 'gnd-rover-3', name: 'COASTAL PATROL-07', callsign: 'PATROL-07', centerX: 140, centerZ: 110, radiusX: 140, radiusZ: 190, speedMs: 14.2, phase0: 4.3 },
    ]
    for (const r of rovers) {
      base.push({
        ...r,
        kind: 'ground',
        domain: 'ground',
        source: 'local',
        isLive: false,
        latDeg: anchor.latDeg,
        lonDeg: anchor.lonDeg,
        altitude: 20,
        headingDeg: 0,
        ecef: latLonAltToECEF(anchor.latDeg, anchor.lonDeg, 20),
      })
    }

    this._baseEntities = base

    // 5. Fallback Ring-of-Fire seismic reference markers (replaced automatically by live USGS M2.5+ feed)
    const fallbackQuakes = [
      { id: 'quake-sim-1', name: 'M4.6 Honshu Trench (Sim)', place: 'Off East Coast of Honshu, Japan', mag: 4.6, latDeg: 37.4, lonDeg: 142.3, depthKm: 34 },
      { id: 'quake-sim-2', name: 'M3.8 San Andreas (Sim)', place: 'Central California Fault Zone', mag: 3.8, latDeg: 36.15, lonDeg: -120.72, depthKm: 11 },
      { id: 'quake-sim-3', name: 'M5.1 Tonga Trench (Sim)', place: 'Kermadec–Tonga Subduction Zone', mag: 5.1, latDeg: -21.2, lonDeg: -174.4, depthKm: 48 },
      { id: 'quake-sim-4', name: 'M4.4 Atacama Trench (Sim)', place: 'Off Coast of Northern Chile', mag: 4.4, latDeg: -23.6, lonDeg: -70.8, depthKm: 41 },
      { id: 'quake-sim-5', name: 'M4.1 Aegean Arc (Sim)', place: 'Crete / Hellenic Subduction Arc', mag: 4.1, latDeg: 35.1, lonDeg: 25.4, depthKm: 22 },
    ]
    this._fallbackQuakes = fallbackQuakes.map((q) => ({
      ...q,
      kind: 'quake',
      domain: 'quake',
      source: 'procedural',
      isLive: false,
      callsign: `M${q.mag.toFixed(1)} · ${q.depthKm} km`,
      time: Date.now(),
      altitude: 250,
      speedMs: 0,
      headingDeg: 0,
      ecef: latLonAltToECEF(q.latDeg, q.lonDeg, 250),
    }))
  }

  _rebuildEntityRegistry() {
    const activeQuakes = this._liveQuakes.length > 0 ? this._liveQuakes : this._fallbackQuakes

    // Order: Satellites, Live ADS-B Aircraft, Global Corridor Aircraft, Ships, Quakes, Hazards, Ground
    const next = []
    for (const e of this._baseEntities) {
      if (e.kind === 'satellite') next.push(e)
    }
    for (const a of this._liveAircraft) next.push(a)
    for (const e of this._baseEntities) {
      if (e.kind === 'aircraft' || e.kind === 'ship') next.push(e)
    }
    for (const q of activeQuakes) next.push(q)
    for (const h of this._hazards) next.push(h)
    for (const e of this._baseEntities) {
      if (e.kind === 'ground') next.push(e)
    }

    this._entities = next
    this._entityMap.clear()
    for (const e of next) this._entityMap.set(e.id, e)

    if (this.ctx?.worldState?.telemetry) {
      this.ctx.worldState.telemetry.entities = this._entities
      this.ctx.worldState.telemetry.feedStatus = this.getLiveFeedStatus()
    }
  }

  _handleLiveQuakes(quakes) {
    this._liveQuakes = quakes.map((q) => ({
      ...q,
      ecef: latLonAltToECEF(q.latDeg, q.lonDeg, q.altitude ?? 250),
    }))
    this._rebuildEntityRegistry()
  }

  _handleLiveHazards(hazards) {
    this._hazards = hazards.map((h) => ({
      ...h,
      kind: 'hazard',
      domain: 'hazard',
      ecef: latLonAltToECEF(h.latDeg, h.lonDeg, h.altitude ?? 500),
    }))
    this._rebuildEntityRegistry()
  }

  _handleLiveIss(fix) {
    const iss = this._baseEntities.find((e) => e.id === 'sat-iss')
    if (!iss || !this.ctx) return

    const ws = this.ctx.worldState
    iss.isLive = true
    iss.source = 'wheretheiss'
    iss.liveFix = fix

    // Always anchor on first live fix, and continuously re-sync when in real-time/live pace
    const isRealTimePace = !ws.paused && Math.abs(ws.timeScale) <= 2
    if (!this._hasAppliedFirstIssFix || isRealTimePace) {
      this._hasAppliedFirstIssFix = true
      anchorSatelliteToLiveFix(iss, fix, ws.elapsedSimSec)
      this._updateIssOrbitLine(iss)
    }

    if (ws.telemetry) {
      ws.telemetry.feedStatus = this.getLiveFeedStatus()
    }
  }

  _handleLiveAircraft(aircraft) {
    this._liveAircraft = aircraft.map((a) => ({
      ...a,
      ecef: latLonAltToECEF(a.latDeg, a.lonDeg, a.altitude),
    }))
    this._rebuildEntityRegistry()
  }

  _updateIssOrbitLine(iss) {
    if (!this._issOrbitLine) return
    const posAttr = this._issOrbitLine.geometry.attributes.position
    if (!posAttr) return
    const segs = posAttr.count - 1
    const r = R_EARTH + iss.altMeters
    const periodSec = TAU * Math.sqrt((r * r * r) / GM_EARTH)
    const t0 = this.ctx?.worldState?.elapsedSimSec ?? 0
    for (let k = 0; k <= segs; k++) {
      const sample = evaluateSatelliteECEF(iss, t0 + (k / segs) * periodSec)
      posAttr.setXYZ(k, sample.ecef.x, sample.ecef.y, sample.ecef.z)
    }
    posAttr.needsUpdate = true
  }

  _buildVisuals(telemetryRoot, planetRoot) {
    // 1. Directional dart/chevron instanced mesh (Aircraft, Ships, Satellites, Ground)
    const dartGeo = new THREE.ConeGeometry(0.42, 1.75, 4)
    dartGeo.rotateX(-Math.PI / 2)
    const dartMat = new THREE.MeshBasicMaterial({ color: 0xffffff })

    this._beaconMesh = new THREE.InstancedMesh(dartGeo, dartMat, MAX_BEACONS)
    this._beaconMesh.name = 'LiveTelemetryBeacons'
    this._beaconMesh.frustumCulled = false
    for (let i = 0; i < MAX_BEACONS; i++) {
      this._beaconMesh.setColorAt(i, DOMAIN_COLORS.aircraft)
    }
    if (this._beaconMesh.instanceColor) this._beaconMesh.instanceColor.needsUpdate = true
    this._beaconMesh.count = 0
    telemetryRoot.add(this._beaconMesh)

    // 2. Pulsing seismic epicentre rings instanced mesh (USGS Live Earthquakes)
    const ringGeo = buildSeismicRingGeometry()
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
    this._quakeMesh = new THREE.InstancedMesh(ringGeo, ringMat, MAX_QUAKES)
    this._quakeMesh.name = 'LiveSeismicEpicentreRings'
    this._quakeMesh.frustumCulled = false
    for (let i = 0; i < MAX_QUAKES; i++) {
      this._quakeMesh.setColorAt(i, DOMAIN_COLORS.quakeMid)
    }
    if (this._quakeMesh.instanceColor) this._quakeMesh.instanceColor.needsUpdate = true
    this._quakeMesh.count = 0
    telemetryRoot.add(this._quakeMesh)

    // 2b. Pulsing diamond beacon rings instanced mesh (NASA EONET Live Natural Hazards)
    const hazardGeo = buildHazardDiamondRingGeometry()
    const hazardMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    })
    this._hazardMesh = new THREE.InstancedMesh(hazardGeo, hazardMat, MAX_HAZARDS)
    this._hazardMesh.name = 'LiveHazardBeaconRings'
    this._hazardMesh.frustumCulled = false
    for (let i = 0; i < MAX_HAZARDS; i++) {
      this._hazardMesh.setColorAt(i, DOMAIN_COLORS.hazard)
    }
    if (this._hazardMesh.instanceColor) this._hazardMesh.instanceColor.needsUpdate = true
    this._hazardMesh.count = 0
    telemetryRoot.add(this._hazardMesh)

    // 3. Crisp glowing orbital rings in ECEF planetRoot for every tracked satellite
    this._orbitLinesGroup = new THREE.Group()
    this._orbitLinesGroup.name = 'SatelliteOrbitRings'
    for (const e of this._baseEntities) {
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
        opacity: e.id === 'sat-iss' ? 0.65 : 0.28,
      })
      const line = new THREE.Line(lineGeo, lineMat)
      line.frustumCulled = false
      if (e.id === 'sat-iss') this._issOrbitLine = line
      this._orbitLinesGroup.add(line)
    }
    planetRoot.add(this._orbitLinesGroup)
  }

  tick(dt, worldState) {
    const tSec = worldState.elapsedSimSec
    const nowMs = performance.now()
    const af = worldState.anchorFrame
    const sampleH = worldState.planet.sampleLocalHeight
    const tideM = worldState.astronomy.tideMeters ?? 0

    let aircraft = 0
    let ship = 0
    let satellite = 0
    let quake = 0
    let hazard = 0
    let ground = 0

    for (const e of this._entities) {
      if (e.kind === 'satellite') {
        satellite++
        const st = evaluateSatelliteECEF(e, tSec)
        e.ecef = st.ecef
        e.latDeg = st.latDeg
        e.lonDeg = st.lonDeg
        e.altitude = st.altitude
        e.speedMs = e.isLive && e.liveFix ? e.liveFix.speedMs : st.speedMs
        e.headingDeg = st.headingDeg
      } else if (e.kind === 'aircraft') {
        aircraft++
        if (e.source === 'opensky') {
          // Smooth dead-reckoning between 30 s OpenSky polls along true track
          const dtLive = clamp((nowMs - e.liveFixTimeMs) / 1000, 0, 90)
          const distM = e.speedMs * dtLive
          const hdgRad = e.headingDeg * DEG2RAD
          const dLat = (distM * Math.cos(hdgRad)) / 111_320
          const cosLat = Math.max(0.15, Math.cos(e.liveFixLat * DEG2RAD))
          const dLon = (distM * Math.sin(hdgRad)) / (111_320 * cosLat)
          e.latDeg = clamp(e.liveFixLat + dLat, -85, 85)
          e.lonDeg = ((e.liveFixLon + dLon + 540) % 360) - 180
          e.altitude = e.liveFixAlt
          e.ecef = latLonAltToECEF(e.latDeg, e.lonDeg, e.altitude)
        } else {
          // Great-circle global aviation corridor
          const frac = e.phase0 + (e.speedMs * tSec) / (e.arcMeters || 5_000_000)
          const st = evaluateCorridor(e.from, e.to, frac, e.altitude)
          e.latDeg = st.latDeg
          e.lonDeg = st.lonDeg
          e.headingDeg = st.headingDeg
          e.ecef = st.ecef
        }
      } else if (e.kind === 'ship') {
        ship++
        const frac = e.phase0 + (e.speedMs * tSec) / (e.arcMeters || 1_000_000)
        const st = evaluateCorridor(e.from, e.to, frac, tideM + 3.5)
        e.latDeg = st.latDeg
        e.lonDeg = st.lonDeg
        e.altitude = st.altitude
        e.headingDeg = st.headingDeg
        e.ecef = st.ecef
      } else if (e.kind === 'quake') {
        quake++
        if (!e.ecef) {
          e.ecef = latLonAltToECEF(e.latDeg, e.lonDeg, e.altitude ?? 250)
        }
      } else if (e.kind === 'hazard' || e.domain === 'hazard') {
        hazard++
        if (!e.ecef) {
          e.ecef = latLonAltToECEF(e.latDeg, e.lonDeg, e.altitude ?? 500)
        }
      } else if (e.kind === 'ground') {
        ground++
        const omega = e.speedMs / Math.max(60, (e.radiusX + e.radiusZ) * 0.5)
        const ang = e.phase0 + omega * worldState.realElapsedSec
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

    // Poll external live public feed adapters (USGS, WhereTheISS, OpenSky)
    for (const adapter of this._feedAdapters) {
      adapter.poll?.(dt, worldState)
    }

    worldState.telemetry.counts = { aircraft, ship, satellite, quake, hazard, ground }
    worldState.telemetry.feedStatus = this.getLiveFeedStatus()
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const visible = worldState.toggles.telemetry
    this._beaconMesh.visible = visible
    this._quakeMesh.visible = visible
    this._hazardMesh.visible = visible
    this._orbitLinesGroup.visible = visible && worldState.camera.altitude > 18_000
    if (!visible) return

    const af = worldState.anchorFrame
    const camECEF = worldState.camera.ecef
    const camAlt = worldState.camera.altitude
    const realSec = worldState.realElapsedSec
    const hideGround = camAlt > GROUND_HIDE_ALT_M

    let beaconIdx = 0
    let quakeIdx = 0
    let hazardIdx = 0

    for (let i = 0; i < this._entities.length; i++) {
      const e = this._entities[i]

      if (e.kind === 'quake') {
        if (quakeIdx >= MAX_QUAKES) continue
        af.ecefToCameraRel(e.ecef, camECEF, this._tmpPos)
        const dist = this._tmpPos.length()
        const enu = computeENUBasis(e.latDeg, e.lonDeg)
        af.ecefDirToScene(enu.up, this._tmpUp).normalize()

        // Lift ring slightly above terrain surface along local zenith to prevent z-fighting
        const lift = Math.max(350, dist * 0.0012)
        this._tmpPos.addScaledVector(this._tmpUp, lift)

        const mag = e.mag ?? 3.5
        const magScale = clamp(0.65 + (mag - 2.5) * 0.3, 0.7, 2.15)
        const pulse = 0.82 + 0.36 * (0.5 + 0.5 * Math.sin(realSec * 3.1 + quakeIdx * 0.85))
        const ringScale = clamp(Math.max(1_800, dist * 0.0145) * magScale * pulse, 1_500, 420_000)

        this._quakeQuat.setFromUnitVectors(this._unitY, this._tmpUp)
        this._dummy.position.copy(this._tmpPos)
        this._dummy.quaternion.copy(this._quakeQuat)
        this._dummy.scale.setScalar(ringScale)
        this._dummy.updateMatrix()

        this._quakeMesh.setMatrixAt(quakeIdx, this._dummy.matrix)
        const qColor =
          mag >= 5.5 ? DOMAIN_COLORS.quakeHigh : mag >= 4.0 ? DOMAIN_COLORS.quakeMid : DOMAIN_COLORS.quakeLow
        this._quakeMesh.setColorAt(quakeIdx, qColor)
        quakeIdx++
        continue
      }

      if (e.kind === 'hazard' || e.domain === 'hazard') {
        if (hazardIdx >= MAX_HAZARDS) continue
        af.ecefToCameraRel(e.ecef, camECEF, this._tmpPos)
        const dist = this._tmpPos.length()
        const enu = computeENUBasis(e.latDeg, e.lonDeg)
        af.ecefDirToScene(enu.up, this._tmpUp).normalize()

        // Lift diamond beacon slightly above terrain surface along local zenith to prevent z-fighting
        const lift = Math.max(450, dist * 0.0014)
        this._tmpPos.addScaledVector(this._tmpUp, lift)

        const pulse = 0.84 + 0.34 * (0.5 + 0.5 * Math.sin(realSec * 3.6 + hazardIdx * 1.05))
        const diamondScale = clamp(Math.max(1_800, dist * 0.0155) * pulse, 1_500, 390_000)

        this._hazardQuat.setFromUnitVectors(this._unitY, this._tmpUp)
        this._dummy.position.copy(this._tmpPos)
        this._dummy.quaternion.copy(this._hazardQuat)
        this._dummy.scale.setScalar(diamondScale)
        this._dummy.updateMatrix()

        this._hazardMesh.setMatrixAt(hazardIdx, this._dummy.matrix)
        this._hazardMesh.setColorAt(hazardIdx, DOMAIN_COLORS.hazard)
        hazardIdx++
        continue
      }

      if (beaconIdx >= MAX_BEACONS) continue

      // Strictly hide local ground rovers above 35 km altitude so they NEVER clump in the ocean from orbit!
      if (e.kind === 'ground' && hideGround) continue

      af.ecefToCameraRel(e.ecef, camECEF, this._tmpPos)
      const dist = this._tmpPos.length()

      // Clean altitude-aware beacon sizing (crisp readable pins with zero orbital pile-up)
      let scale
      if (e.kind === 'satellite') {
        scale = clamp(Math.max(18, dist * 0.0056), 18, 92_000)
      } else if (e.kind === 'aircraft') {
        // Slightly more compact from high orbit so live ±4° OpenSky traffic stays clean & legible
        const factor = camAlt > 1_500_000 ? 0.0033 : 0.0044
        scale = clamp(Math.max(12, dist * factor), 12, 52_000)
      } else if (e.kind === 'ship') {
        scale = clamp(Math.max(10, dist * 0.0038), 10, 46_000)
      } else {
        // ground rovers (only visible <= 35 km)
        scale = clamp(Math.max(2.2, dist * 0.0055), 2.2, 240)
      }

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
      this._lookMat.lookAt(this._zeroVec, this._tmpFwd, this._tmpUp)
      this._dummy.quaternion.setFromRotationMatrix(this._lookMat)
      this._dummy.scale.setScalar(scale)
      this._dummy.updateMatrix()

      this._beaconMesh.setMatrixAt(beaconIdx, this._dummy.matrix)
      const bColor =
        e.kind === 'aircraft' && e.isLive
          ? DOMAIN_COLORS.aircraftLive
          : DOMAIN_COLORS[e.kind] ?? DOMAIN_COLORS.aircraft
      this._beaconMesh.setColorAt(beaconIdx, bColor)
      beaconIdx++
    }

    this._beaconMesh.count = beaconIdx
    this._beaconMesh.instanceMatrix.needsUpdate = true
    if (this._beaconMesh.instanceColor) this._beaconMesh.instanceColor.needsUpdate = true

    this._quakeMesh.count = quakeIdx
    this._quakeMesh.instanceMatrix.needsUpdate = true
    if (this._quakeMesh.instanceColor) this._quakeMesh.instanceColor.needsUpdate = true

    this._hazardMesh.count = hazardIdx
    this._hazardMesh.instanceMatrix.needsUpdate = true
    if (this._hazardMesh.instanceColor) this._hazardMesh.instanceColor.needsUpdate = true
  }

  getTelemetry() {
    const c = this.ctx?.worldState.telemetry.counts
    const lockId = this.ctx?.worldState.camera.rideAlongId
    const locked = lockId ? this._entityMap.get(lockId) : null
    if (!c) return {}
    const eonetLive = Boolean(this._publicFeeds?.status?.eonet?.live)
    return {
      Feeds: this.getLiveFeedStatus(),
      'Air / Sea': `${c.aircraft} ADS-B · ${c.ship} AIS`,
      'Space / Quake': `${c.satellite} Orbits · ${c.quake ?? 0} Quakes`,
      Hazards: `${c.hazard ?? 0} ${eonetLive ? 'EONET Live' : 'Hotspots'}`,
      'Ground Rovers': `${c.ground} local`,
      'Ride-Along': locked ? `${locked.name}` : 'Free Camera',
    }
  }

  dispose() {
    for (const adapter of this._feedAdapters) {
      adapter.dispose?.()
    }
    this._beaconMesh?.geometry.dispose()
    this._beaconMesh?.material.dispose()
    this._quakeMesh?.geometry.dispose()
    this._quakeMesh?.material.dispose()
    this._hazardMesh?.geometry.dispose()
    this._hazardMesh?.material.dispose()
    this._orbitLinesGroup?.traverse((obj) => {
      if (obj.isLine) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
    })
  }
}
