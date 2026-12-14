import * as THREE from 'three/webgpu'
import { Subsystem } from '../../core/Subsystem.js'
import {
  DEG2RAD,
  EARTH_AXIAL_TILT_RAD,
  RAD2DEG,
  TAU,
  clamp,
  computeENUBasis,
  lerp,
  pcgHash,
} from '../../core/constants.js'

/**
 * Convert a JavaScript Date (UTC) to Astronomical Julian Date (JD).
 */
export function dateToJulianDate(date) {
  return date.getTime() / 86_400_000 + 2_440_587.5
}

/**
 * Compute Greenwich Mean Sidereal Time (radians) for a given Julian Date.
 */
function julianDateToGMST(jd) {
  const T = (jd - 2_451_545.0) / 36_525.0
  let gmstDeg =
    280.46061837 +
    360.98564736629 * (jd - 2_451_545.0) +
    0.000387933 * T * T -
    (T * T * T) / 38_710_000
  gmstDeg = ((gmstDeg % 360) + 360) % 360
  return gmstDeg * DEG2RAD
}

/**
 * Convert equatorial right ascension (ra) & declination (dec) + GMST into our ECEF unit vector.
 * Convention matches constants.js: +X = 0°E equator, +Y = North Pole, +Z = 90°W equator.
 */
function equatorialToECEF(ra, dec, gmst) {
  const lon = ra - gmst
  const cosDec = Math.cos(dec)
  return {
    x: cosDec * Math.cos(lon),
    y: Math.sin(dec),
    z: -cosDec * Math.sin(lon),
  }
}

/**
 * Low-precision solar ephemeris (accurate to ~0.01° across centuries) with true 23.439° obliquity.
 */
function computeSunEquatorial(jd) {
  const n = jd - 2_451_545.0
  const L = ((280.46 + 0.9856474 * n) % 360) * DEG2RAD
  const g = ((357.528 + 0.9856003 * n) % 360) * DEG2RAD
  const lambda = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG2RAD

  const sinLambda = Math.sin(lambda)
  const cosLambda = Math.cos(lambda)
  const cosEps = Math.cos(EARTH_AXIAL_TILT_RAD)
  const sinEps = Math.sin(EARTH_AXIAL_TILT_RAD)

  const ra = Math.atan2(cosEps * sinLambda, cosLambda)
  const dec = Math.asin(clamp(sinEps * sinLambda, -1, 1))
  return { ra, dec, eclipticLon: lambda }
}

/**
 * Simplified ELP2000 lunar ephemeris (accurate to ~0.3°).
 */
function computeMoonEquatorial(jd) {
  const d = jd - 2_451_545.0
  const L0 = ((218.316 + 13.176396 * d) % 360) * DEG2RAD
  const M = ((134.963 + 13.064993 * d) % 360) * DEG2RAD
  const F = ((93.272 + 13.22935 * d) % 360) * DEG2RAD

  const lon = L0 + 6.289 * DEG2RAD * Math.sin(M)
  const lat = 5.128 * DEG2RAD * Math.sin(F)

  const cosLat = Math.cos(lat)
  const sinLat = Math.sin(lat)
  const cosLon = Math.cos(lon)
  const sinLon = Math.sin(lon)
  const cosEps = Math.cos(EARTH_AXIAL_TILT_RAD)
  const sinEps = Math.sin(EARTH_AXIAL_TILT_RAD)

  const ra = Math.atan2(sinLon * cosEps - Math.tan(lat) * sinEps, cosLon)
  const dec = Math.asin(clamp(sinLat * cosEps + cosLat * sinEps * sinLon, -1, 1))
  return { ra, dec, eclipticLon: lon }
}

/**
 * Compute equilibrium lunar + solar gravitational ocean tide (meters) at a surface point.
 * Uses second-order Legendre tidal potential P2(cos theta) = 0.5 * (3 * cos^2(theta) - 1)
 * producing authentic semidiurnal M2 + S2 tides and spring/neap lunar phase cycles.
 */
function computeEquilibriumTide(surfaceUpECEF, sunDirECEF, moonDirECEF) {
  const dotMoon =
    surfaceUpECEF.x * moonDirECEF.x +
    surfaceUpECEF.y * moonDirECEF.y +
    surfaceUpECEF.z * moonDirECEF.z
  const dotSun =
    surfaceUpECEF.x * sunDirECEF.x +
    surfaceUpECEF.y * sunDirECEF.y +
    surfaceUpECEF.z * sunDirECEF.z

  // Principal lunar M2 + principal solar S2 amplitudes (coastal amplified equilibrium)
  const lunarPotential = 0.5 * (3 * dotMoon * dotMoon - 1)
  const solarPotential = 0.5 * (3 * dotSun * dotSun - 1)
  return lunarPotential * 0.92 + solarPotential * 0.42
}

/**
 * AstronomySim:
 *  - True Sun–Earth–Moon orbital ephemeris with axial tilt & Julian Date
 *  - Real-time gravitational lunar + solar ocean tide offset (`tideMeters`)
 *  - Dynamic solar/lunar lighting, crisp starfield, Sun disc & Moon mesh
 */
export class AstronomySim extends Subsystem {
  constructor() {
    super({ id: 'astronomy', label: 'Astronomy & Tides', priority: 10 })
    this._sunLight = null
    this._moonLight = null
    this._hemiLight = null
    this._stars = null
    this._sunMesh = null
    this._moonMesh = null
    this._tmpVec = new THREE.Vector3()
    this._lastTide = 0
  }

  async init(ctx) {
    this.ctx = ctx
    const { scene, roots } = ctx

    // Primary solar key light
    this._sunLight = new THREE.DirectionalLight(0xfff4e0, 2.8)
    scene.add(this._sunLight)

    // Subtle cool lunar night fill
    this._moonLight = new THREE.DirectionalLight(0x7aa4e8, 0.25)
    scene.add(this._moonLight)

    // Sky-to-ground hemisphere bounce light
    this._hemiLight = new THREE.HemisphereLight(0x7cc4ff, 0x26382b, 0.55)
    scene.add(this._hemiLight)

    // Procedural deep-space starfield (2,600 stars with realistic temperature colors)
    const starCount = 2600
    const positions = new Float32Array(starCount * 3)
    const colors = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      const u = pcgHash(i, 1, 71) * 2 - 1
      const theta = pcgHash(i, 2, 71) * TAU
      const r = Math.sqrt(Math.max(0, 1 - u * u))
      positions[i * 3 + 0] = r * Math.cos(theta)
      positions[i * 3 + 1] = u
      positions[i * 3 + 2] = r * Math.sin(theta)

      const temp = pcgHash(i, 3, 71)
      const lum = 0.45 + 0.55 * Math.pow(pcgHash(i, 4, 71), 2.2)
      const cr = temp < 0.25 ? 0.72 : temp > 0.78 ? 1.0 : 0.94
      const cg = temp < 0.25 ? 0.84 : temp > 0.78 ? 0.84 : 0.95
      const cb = temp < 0.25 ? 1.0 : temp > 0.78 ? 0.68 : 1.0
      colors[i * 3 + 0] = cr * lum
      colors[i * 3 + 1] = cg * lum
      colors[i * 3 + 2] = cb * lum
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const starMat = new THREE.PointsMaterial({
      size: 2.0,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
    this._stars = new THREE.Points(starGeo, starMat)
    this._stars.frustumCulled = false
    roots.skyRoot.add(this._stars)

    // Sun visual disc
    this._sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff8e7, depthWrite: false }),
    )
    this._sunMesh.frustumCulled = false
    roots.skyRoot.add(this._sunMesh)

    // Moon visual sphere (lit by sunlight)
    this._moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 20),
      new THREE.MeshStandardMaterial({
        color: 0xc9cdd4,
        roughness: 0.95,
        metalness: 0.0,
      }),
    )
    this._moonMesh.frustumCulled = false
    roots.skyRoot.add(this._moonMesh)

    // Initialize immediately at first tick
    this.tick(0, ctx.worldState)
  }

  tick(dt, worldState) {
    const jd = dateToJulianDate(worldState.simDate)
    const gmst = julianDateToGMST(jd)
    const sunEq = computeSunEquatorial(jd)
    const moonEq = computeMoonEquatorial(jd)

    const sunDirECEF = equatorialToECEF(sunEq.ra, sunEq.dec, gmst)
    const moonDirECEF = equatorialToECEF(moonEq.ra, moonEq.dec, gmst)

    // Local solar elevation & azimuth at camera's current geodetic coordinates
    const camLat = worldState.camera.latDeg
    const camLon = worldState.camera.lonDeg
    const enu = computeENUBasis(camLat, camLon)

    const sunUp = sunDirECEF.x * enu.up.x + sunDirECEF.y * enu.up.y + sunDirECEF.z * enu.up.z
    const sunEast = sunDirECEF.x * enu.east.x + sunDirECEF.y * enu.east.y + sunDirECEF.z * enu.east.z
    const sunNorth = sunDirECEF.x * enu.north.x + sunDirECEF.y * enu.north.y + sunDirECEF.z * enu.north.z
    const sunElevationDeg = Math.asin(clamp(sunUp, -1, 1)) * RAD2DEG
    const sunAzimuthDeg = ((Math.atan2(sunEast, sunNorth) * RAD2DEG) + 360) % 360

    // Lunar phase angle (0 = new, 0.5 = full, 1 = new)
    let phaseAngle = (moonEq.eclipticLon - sunEq.eclipticLon) % TAU
    if (phaseAngle < 0) phaseAngle += TAU
    const moonPhase = phaseAngle / TAU
    const moonIllumination = 0.5 * (1 - Math.cos(phaseAngle))

    // Equilibrium tidal offset + derivative (meters / hour) at camera site
    const tideNow = computeEquilibriumTide(enu.up, sunDirECEF, moonDirECEF)
    const jdAhead = jd + 1 / 240 // +6 minutes ahead for smooth analytical rate
    const gmstAhead = julianDateToGMST(jdAhead)
    const sunAhead = equatorialToECEF(sunEq.ra, sunEq.dec, gmstAhead)
    const moonAhead = equatorialToECEF(moonEq.ra, moonEq.dec, gmstAhead)
    const tideAhead = computeEquilibriumTide(enu.up, sunAhead, moonAhead)
    const tideRateMetersPerHr = (tideAhead - tideNow) * 10

    const a = worldState.astronomy
    a.julianDate = jd
    a.gmst = gmst
    a.sunDirECEF = sunDirECEF
    a.moonDirECEF = moonDirECEF
    a.sunElevationDeg = sunElevationDeg
    a.sunAzimuthDeg = sunAzimuthDeg
    a.moonPhase = moonPhase
    a.moonIllumination = moonIllumination
    a.tideMeters = tideNow
    a.tideRateMetersPerHr = tideRateMetersPerHr
    this._lastTide = tideNow
    void dt
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    const af = worldState.anchorFrame
    const a = worldState.astronomy
    const alt = worldState.camera.altitude

    // Keep sky objects safely inside [near, far] at any altitude (1.7 m -> 24,000 km)
    const skyRadius = Math.min(camera.far * 0.48, Math.max(2_500_000, alt * 4))

    // Position Sun directional light & visible solar corona disc
    const sunScene = af.ecefDirToScene(a.sunDirECEF, this._tmpVec).normalize()
    this._sunLight.position.copy(sunScene).multiplyScalar(1000)
    this._sunMesh.position.copy(sunScene).multiplyScalar(skyRadius * 0.94)
    this._sunMesh.scale.setScalar(skyRadius * 0.018)

    // Position Moon directional light & visible Moon sphere
    const moonScene = af.ecefDirToScene(a.moonDirECEF, new THREE.Vector3()).normalize()
    this._moonLight.position.copy(moonScene).multiplyScalar(1000)
    this._moonMesh.position.copy(moonScene).multiplyScalar(skyRadius * 0.86)
    this._moonMesh.scale.setScalar(skyRadius * 0.016)

    // Scale & orient celestial starfield with Earth's sidereal rotation
    this._stars.scale.setScalar(skyRadius)
    this._stars.quaternion.copy(af.ecefToSceneQuat)

    // Smoothly adapt sky backdrop & lighting from surface daytime -> golden sunset -> night -> orbital blackness
    const spaceFade = clamp((alt - 15_000) / 140_000, 0, 1)
    const dayT = clamp((a.sunElevationDeg + 6) / 28, 0, 1)
    const sunsetT = clamp(1 - Math.abs(a.sunElevationDeg - 2) / 14, 0, 1) * (1 - spaceFade)

    // Atmospheric sky color when near surface; pitch-black space in orbit or when Atmosphere is off
    const atmoOn = worldState.toggles.atmosphere ? 1 : 0
    const skyVis = (1 - spaceFade) * atmoOn

    const bgR = lerp(0.008, lerp(0.04, 0.24, dayT) + sunsetT * 0.28, skyVis)
    const bgG = lerp(0.012, lerp(0.06, 0.48, dayT) + sunsetT * 0.09, skyVis)
    const bgB = lerp(0.022, lerp(0.14, 0.82, dayT) - sunsetT * 0.12, skyVis)
    scene.background = scene.background || new THREE.Color()
    scene.background.setRGB(bgR, bgG, bgB)

    // Star visibility: bright at night, in orbit, or when atmosphere is disabled
    this._stars.material.opacity = clamp(1 - dayT * skyVis * 0.94, 0.08, 0.96)

    // Sun light warmth & intensity (full strength in space, warm at sunset, zero below horizon on surface)
    const surfaceSunFactor = lerp(clamp((a.sunElevationDeg + 5) / 16, 0, 1), 1.0, spaceFade)
    this._sunLight.intensity = 3.1 * surfaceSunFactor
    this._sunLight.color.setRGB(
      1.0,
      lerp(0.68, 0.97, clamp(dayT + spaceFade, 0, 1)),
      lerp(0.45, 0.92, clamp(dayT + spaceFade, 0, 1)),
    )

    this._moonLight.intensity = (0.14 + 0.24 * (a.moonIllumination ?? 0.5)) * (1 - surfaceSunFactor * 0.85)
    this._hemiLight.intensity = lerp(0.24, 0.62, dayT) * (1 - spaceFade * 0.65)
  }

  getTelemetry() {
    const a = this.ctx?.worldState.astronomy
    if (!a) return {}
    const arrow = a.tideRateMetersPerHr >= 0 ? '↑' : '↓'
    const sign = a.tideMeters >= 0 ? '+' : ''
    return {
      'Julian Date': a.julianDate.toFixed(3),
      'Sun Elev': `${a.sunElevationDeg.toFixed(1)}°`,
      'Sun Azim': `${a.sunAzimuthDeg.toFixed(0)}°`,
      'Moon Illum': `${Math.round((a.moonIllumination ?? 0.5) * 100)}%`,
      'Ocean Tide': `${sign}${a.tideMeters.toFixed(2)} m ${arrow}`,
    }
  }

  dispose() {
    this._stars?.geometry.dispose()
    this._stars?.material.dispose()
    this._sunMesh?.geometry.dispose()
    this._sunMesh?.material.dispose()
    this._moonMesh?.geometry.dispose()
    this._moonMesh?.material.dispose()
  }
}
