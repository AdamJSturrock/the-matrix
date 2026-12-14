import * as THREE from 'three/webgpu'
import {
  Fn,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalWorld,
  normalize,
  positionLocal,
  pow,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import {
  DEG2RAD,
  EARTH_AXIAL_TILT_RAD,
  RAD2DEG,
  TAU,
  clamp as clampJS,
  computeENUBasis,
  lerp,
  pcgHash,
} from '../../core/constants.js'

const Y_AXIS = new THREE.Vector3(0, 1, 0)
const NORTH_POLE_ECEF = { x: 0, y: 1, z: 0 }

// IAU J2000 Galactic coordinate system poles for true Milky Way band orientation
const GALACTIC_NGP_RA = 192.85948 * DEG2RAD
const GALACTIC_NGP_DEC = 27.12825 * DEG2RAD
const GALACTIC_L_NCP = 122.93192 * DEG2RAD

/**
 * Top 25 real brightest stars (plus Polaris) at exact J2000 equatorial coordinates
 * with realistic spectral RGB tints.
 */
export const BRIGHT_STAR_CATALOG = [
  { name: 'Sirius', raHours: 6.7525, decDeg: -16.7161, vmag: -1.46, color: [0.80, 0.89, 1.0] },
  { name: 'Canopus', raHours: 6.3992, decDeg: -52.6957, vmag: -0.74, color: [0.95, 0.96, 1.0] },
  { name: 'Arcturus', raHours: 14.2610, decDeg: 19.1824, vmag: -0.05, color: [1.0, 0.80, 0.56] },
  { name: 'Alpha Centauri', raHours: 14.6601, decDeg: -60.8339, vmag: -0.27, color: [1.0, 0.95, 0.82] },
  { name: 'Vega', raHours: 18.6156, decDeg: 38.7837, vmag: 0.03, color: [0.82, 0.90, 1.0] },
  { name: 'Capella', raHours: 5.2782, decDeg: 45.9980, vmag: 0.08, color: [1.0, 0.92, 0.74] },
  { name: 'Rigel', raHours: 5.2423, decDeg: -8.2016, vmag: 0.13, color: [0.72, 0.85, 1.0] },
  { name: 'Procyon', raHours: 7.6550, decDeg: 5.2250, vmag: 0.34, color: [0.98, 0.96, 0.88] },
  { name: 'Achernar', raHours: 1.6286, decDeg: -57.2368, vmag: 0.46, color: [0.74, 0.86, 1.0] },
  { name: 'Betelgeuse', raHours: 5.9195, decDeg: 7.4071, vmag: 0.50, color: [1.0, 0.64, 0.42] },
  { name: 'Hadar', raHours: 14.0637, decDeg: -60.3730, vmag: 0.61, color: [0.70, 0.84, 1.0] },
  { name: 'Altair', raHours: 19.8464, decDeg: 8.8683, vmag: 0.76, color: [0.90, 0.94, 1.0] },
  { name: 'Acrux', raHours: 12.4433, decDeg: -63.0991, vmag: 0.76, color: [0.68, 0.82, 1.0] },
  { name: 'Aldebaran', raHours: 4.5987, decDeg: 16.5093, vmag: 0.86, color: [1.0, 0.74, 0.48] },
  { name: 'Spica', raHours: 13.4199, decDeg: -11.1613, vmag: 0.97, color: [0.70, 0.84, 1.0] },
  { name: 'Antares', raHours: 16.4901, decDeg: -26.4320, vmag: 0.96, color: [1.0, 0.58, 0.38] },
  { name: 'Pollux', raHours: 7.7553, decDeg: 28.0262, vmag: 1.14, color: [1.0, 0.84, 0.62] },
  { name: 'Fomalhaut', raHours: 22.9608, decDeg: -29.6222, vmag: 1.16, color: [0.88, 0.93, 1.0] },
  { name: 'Deneb', raHours: 20.6905, decDeg: 45.2803, vmag: 1.25, color: [0.85, 0.92, 1.0] },
  { name: 'Mimosa', raHours: 12.7953, decDeg: -59.6888, vmag: 1.25, color: [0.70, 0.83, 1.0] },
  { name: 'Regulus', raHours: 10.1395, decDeg: 11.9672, vmag: 1.35, color: [0.76, 0.87, 1.0] },
  { name: 'Adhara', raHours: 6.9771, decDeg: -28.9721, vmag: 1.50, color: [0.70, 0.84, 1.0] },
  { name: 'Castor', raHours: 7.5766, decDeg: 31.8883, vmag: 1.58, color: [0.86, 0.92, 1.0] },
  { name: 'Shaula', raHours: 17.5601, decDeg: -37.1038, vmag: 1.63, color: [0.72, 0.85, 1.0] },
  { name: 'Polaris', raHours: 2.5303, decDeg: 89.2641, vmag: 1.98, color: [1.0, 0.95, 0.80] },
]

// Pure TSL 3D value noise for procedural lunar maria, highland regolith & craters
const moonHash31 = Fn(([p]) => {
  const p3 = fract(p.mul(0.1031))
  const p3d = p3.add(dot(p3, p3.yzx.add(33.33)))
  return fract(p3d.x.add(p3d.y).mul(p3d.z))
})

const moonNoise3 = Fn(([p]) => {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)))

  const n000 = moonHash31(i)
  const n100 = moonHash31(i.add(vec3(1.0, 0.0, 0.0)))
  const n010 = moonHash31(i.add(vec3(0.0, 1.0, 0.0)))
  const n110 = moonHash31(i.add(vec3(1.0, 1.0, 0.0)))
  const n001 = moonHash31(i.add(vec3(0.0, 0.0, 1.0)))
  const n101 = moonHash31(i.add(vec3(1.0, 0.0, 1.0)))
  const n011 = moonHash31(i.add(vec3(0.0, 1.0, 1.0)))
  const n111 = moonHash31(i.add(vec3(1.0, 1.0, 1.0)))

  const nx00 = mix(n000, n100, u.x)
  const nx10 = mix(n010, n110, u.x)
  const nx01 = mix(n001, n101, u.x)
  const nx11 = mix(n011, n111, u.x)

  const nxy0 = mix(nx00, nx10, u.y)
  const nxy1 = mix(nx01, nx11, u.y)
  return mix(nxy0, nxy1, u.z)
})

/**
 * Convert Galactic coordinates (l, b in radians) to J2000 Equatorial (ra, dec in radians).
 */
export function galacticToEquatorial(l, b) {
  const sinB = Math.sin(b)
  const cosB = Math.cos(b)
  const sinNGP = Math.sin(GALACTIC_NGP_DEC)
  const cosNGP = Math.cos(GALACTIC_NGP_DEC)
  const dL = GALACTIC_L_NCP - l
  const sinDec = sinB * sinNGP + cosB * cosNGP * Math.cos(dL)
  const dec = Math.asin(clampJS(sinDec, -1, 1))
  const y = cosB * Math.sin(dL)
  const x = sinB * cosNGP - cosB * sinNGP * Math.cos(dL)
  const ra = ((GALACTIC_NGP_RA + Math.atan2(y, x)) % TAU + TAU) % TAU
  return { ra, dec }
}

/**
 * Convert J2000 Equatorial (ra, dec in radians) to inertial J2000 unit vector
 * matching our right-handed equatorial/ECEF frame (+X = RA 0h, +Y = NCP, -Z = RA 6h).
 */
export function equatorialToJ2000Unit(ra, dec) {
  const cosDec = Math.cos(dec)
  return {
    x: cosDec * Math.cos(ra),
    y: Math.sin(dec),
    z: -cosDec * Math.sin(ra),
  }
}

/**
 * Convert a JavaScript Date (UTC) to Astronomical Julian Date (JD).
 */
export function dateToJulianDate(date) {
  return date.getTime() / 86_400_000 + 2_440_587.5
}

/**
 * Compute Greenwich Mean Sidereal Time (radians) for a given Julian Date.
 */
export function julianDateToGMST(jd) {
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
export function equatorialToECEF(ra, dec, gmst) {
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
export function computeSunEquatorial(jd) {
  const n = jd - 2_451_545.0
  const L = ((280.46 + 0.9856474 * n) % 360) * DEG2RAD
  const g = ((357.528 + 0.9856003 * n) % 360) * DEG2RAD
  const lambda = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG2RAD

  const sinLambda = Math.sin(lambda)
  const cosLambda = Math.cos(lambda)
  const cosEps = Math.cos(EARTH_AXIAL_TILT_RAD)
  const sinEps = Math.sin(EARTH_AXIAL_TILT_RAD)

  const ra = Math.atan2(cosEps * sinLambda, cosLambda)
  const dec = Math.asin(clampJS(sinEps * sinLambda, -1, 1))
  return { ra, dec, eclipticLon: lambda }
}

/**
 * Simplified ELP2000 lunar ephemeris (accurate to ~0.3°).
 */
export function computeMoonEquatorial(jd) {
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
  const dec = Math.asin(clampJS(sinLat * cosEps + cosLat * sinEps * sinLon, -1, 1))
  return { ra, dec, eclipticLon: lon }
}

/**
 * Compute equilibrium lunar + solar gravitational ocean tide (meters) at a surface point.
 * Uses second-order Legendre tidal potential P2(cos theta) = 0.5 * (3 * cos^2(theta) - 1)
 * producing authentic semidiurnal M2 + S2 tides and spring/neap lunar phase cycles.
 */
export function computeEquilibriumTide(surfaceUpECEF, sunDirECEF, moonDirECEF) {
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
    this._fieldStars = null
    this._brightStars = null
    this._sunMesh = null
    this._sunHaloMesh = null
    this._moonMesh = null

    // Shared TSL GPU uniforms for real phase-lit Moon & radiant solar corona
    this._uSunDirScene = uniform(new THREE.Vector3(0.5, 0.6, 0.5))
    this._uSunColor = uniform(new THREE.Color(1.0, 0.96, 0.89))
    this._uSunGlowStrength = uniform(1.0)
    this._uMoonSkyVeil = uniform(new THREE.Color(0, 0, 0))

    this._siderealQuat = new THREE.Quaternion()
    this._tmpVec = new THREE.Vector3()
    this._tmpMoon = new THREE.Vector3()
    this._tmpPole = new THREE.Vector3()
    this._tmpUp = new THREE.Vector3()
    this._tmpNorth = new THREE.Vector3()
    this._tmpFwd = new THREE.Vector3()
    this._tmpRight = new THREE.Vector3()
    this._tmpLightUp = new THREE.Vector3()
    this._tmpTarget = new THREE.Vector3()
    this._lastTide = 0
  }

  async init(ctx) {
    this.ctx = ctx
    const { scene, roots } = ctx

    // Primary solar key light with crisp real-time PCFSoft shadow map
    this._sunLight = new THREE.DirectionalLight(0xfff4e0, 3.4)
    this._sunLight.castShadow = true
    this._sunLight.shadow.mapSize.set(1024, 1024)
    this._sunLight.shadow.camera.left = -950
    this._sunLight.shadow.camera.right = 950
    this._sunLight.shadow.camera.top = 950
    this._sunLight.shadow.camera.bottom = -950
    this._sunLight.shadow.camera.near = 100
    this._sunLight.shadow.camera.far = 4200
    this._sunLight.shadow.camera.updateProjectionMatrix()
    this._sunLight.shadow.bias = -0.0005
    this._sunLight.shadow.normalBias = 0.8
    scene.add(this._sunLight)
    scene.add(this._sunLight.target)

    // Subtle cool lunar night fill
    this._moonLight = new THREE.DirectionalLight(0x7aa4e8, 0.25)
    scene.add(this._moonLight)

    // Sky-to-ground hemisphere bounce light
    this._hemiLight = new THREE.HemisphereLight(0x7cc4ff, 0x26382b, 0.55)
    scene.add(this._hemiLight)

    // Build sidereal J2000 celestial sphere: Milky Way galactic band + background stars + top 25 real catalog stars
    this._buildCelestialStarfield(roots.skyRoot)

    // Build radiant Sun disc + additive solar corona glow halo
    this._buildSunAndCorona(roots.skyRoot)

    // Build real phase-lit WebGPU TSL Moon sphere (never pitch-black at night!)
    this._buildMoonMesh(roots.skyRoot)

    // Initialize immediately at first tick
    this.tick(0, ctx.worldState)
  }

  _buildCelestialStarfield(parent) {
    this._stars = new THREE.Group()
    this._stars.name = 'SiderealStarfieldJ2000'

    // 1. Milky Way galactic band (~2,200 stars clustered within |b| < 14°) + 2,400 isotropic background stars
    const mwCount = 2200
    const bgCount = 2400
    const totalField = mwCount + bgCount
    const fieldPos = new Float32Array(totalField * 3)
    const fieldCol = new Float32Array(totalField * 3)

    // Milky Way galactic band stars transformed from Galactic (l, b) -> Equatorial J2000
    for (let i = 0; i < mwCount; i++) {
      const l = pcgHash(i, 11, 137) * TAU
      // Approximate Gaussian clustering around galactic plane (|b| < 14°)
      const gSum = pcgHash(i, 12, 137) + pcgHash(i, 13, 137) + pcgHash(i, 14, 137) - 1.5
      const bDeg = clampJS(gSum * 9.3, -13.9, 13.9)
      const b = bDeg * DEG2RAD
      const { ra, dec } = galacticToEquatorial(l, b)
      const unit = equatorialToJ2000Unit(ra, dec)

      fieldPos[i * 3 + 0] = unit.x
      fieldPos[i * 3 + 1] = unit.y
      fieldPos[i * 3 + 2] = unit.z

      // Brighter warm-gold bulge near Galactic Center (l ~ 0° in Sagittarius), cooler blue-white outer arms
      const bulge = 0.5 + 0.5 * Math.cos(l)
      const planeFocus = 1 - Math.abs(bDeg) / 14
      const lum = (0.22 + 0.42 * Math.pow(pcgHash(i, 15, 137), 2.1)) * (0.65 + 0.35 * planeFocus) * (0.75 + 0.35 * bulge)
      const warmMix = bulge * 0.45 + pcgHash(i, 16, 137) * 0.25
      fieldCol[i * 3 + 0] = lerp(0.76, 1.0, warmMix) * lum
      fieldCol[i * 3 + 1] = lerp(0.84, 0.92, warmMix) * lum
      fieldCol[i * 3 + 2] = lerp(1.0, 0.78, warmMix) * lum
    }

    // Isotropic deep-space background stars in J2000 equatorial coordinates
    for (let j = 0; j < bgCount; j++) {
      const idx = mwCount + j
      const sinDec = pcgHash(j, 1, 71) * 2 - 1
      const ra = pcgHash(j, 2, 71) * TAU
      const dec = Math.asin(clampJS(sinDec, -1, 1))
      const unit = equatorialToJ2000Unit(ra, dec)

      fieldPos[idx * 3 + 0] = unit.x
      fieldPos[idx * 3 + 1] = unit.y
      fieldPos[idx * 3 + 2] = unit.z

      const temp = pcgHash(j, 3, 71)
      const lum = 0.38 + 0.58 * Math.pow(pcgHash(j, 4, 71), 2.3)
      const cr = temp < 0.25 ? 0.72 : temp > 0.78 ? 1.0 : 0.94
      const cg = temp < 0.25 ? 0.84 : temp > 0.78 ? 0.84 : 0.95
      const cb = temp < 0.25 ? 1.0 : temp > 0.78 ? 0.68 : 1.0
      fieldCol[idx * 3 + 0] = cr * lum
      fieldCol[idx * 3 + 1] = cg * lum
      fieldCol[idx * 3 + 2] = cb * lum
    }

    const fieldGeo = new THREE.BufferGeometry()
    fieldGeo.setAttribute('position', new THREE.BufferAttribute(fieldPos, 3))
    fieldGeo.setAttribute('color', new THREE.BufferAttribute(fieldCol, 3))
    const fieldMat = new THREE.PointsMaterial({
      size: 1.9,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
    this._fieldStars = new THREE.Points(fieldGeo, fieldMat)
    this._fieldStars.frustumCulled = false
    this._fieldStars.renderOrder = -45
    this._stars.add(this._fieldStars)

    // 2. Top 25 real brightest catalog stars at exact J2000 (RA, Dec)
    const brightCount = BRIGHT_STAR_CATALOG.length
    const brightPos = new Float32Array(brightCount * 3)
    const brightCol = new Float32Array(brightCount * 3)
    for (let i = 0; i < brightCount; i++) {
      const s = BRIGHT_STAR_CATALOG[i]
      const ra = s.raHours * 15 * DEG2RAD
      const dec = s.decDeg * DEG2RAD
      const unit = equatorialToJ2000Unit(ra, dec)
      brightPos[i * 3 + 0] = unit.x
      brightPos[i * 3 + 1] = unit.y
      brightPos[i * 3 + 2] = unit.z

      // Map visual magnitude (-1.46 .. +2.0) to crisp star luminance (0.78 .. 1.0)
      const magBoost = clampJS(1.05 - (s.vmag + 1.5) * 0.08, 0.78, 1.0)
      brightCol[i * 3 + 0] = s.color[0] * magBoost
      brightCol[i * 3 + 1] = s.color[1] * magBoost
      brightCol[i * 3 + 2] = s.color[2] * magBoost
    }

    const brightGeo = new THREE.BufferGeometry()
    brightGeo.setAttribute('position', new THREE.BufferAttribute(brightPos, 3))
    brightGeo.setAttribute('color', new THREE.BufferAttribute(brightCol, 3))
    const brightMat = new THREE.PointsMaterial({
      size: 3.6,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    })
    this._brightStars = new THREE.Points(brightGeo, brightMat)
    this._brightStars.frustumCulled = false
    this._brightStars.renderOrder = -44
    this._stars.add(this._brightStars)

    parent.add(this._stars)
  }

  _buildSunAndCorona(parent) {
    // Solar photosphere disc
    const sunGeo = new THREE.SphereGeometry(1, 24, 16)
    const sunMat = new THREE.MeshBasicNodeMaterial({ depthWrite: false })
    sunMat.colorNode = Fn(() => {
      const core = mix(this._uSunColor, vec3(1.0, 0.99, 0.96), 0.72).mul(1.35)
      return vec4(core, 1.0)
    })()
    this._sunMesh = new THREE.Mesh(sunGeo, sunMat)
    this._sunMesh.name = 'SolarPhotosphere'
    this._sunMesh.frustumCulled = false
    this._sunMesh.renderOrder = -41
    parent.add(this._sunMesh)

    // Radiant additive solar corona & soft atmospheric glow halo
    const haloGeo = new THREE.PlaneGeometry(2, 2)
    const haloMat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    haloMat.colorNode = Fn(() => {
      const r = length(positionLocal.xy)
      const edgeFade = smoothstep(1.0, 0.12, r)
      const innerCorona = exp(r.mul(-7.5)).mul(1.25)
      const midGlow = exp(r.mul(-3.1)).mul(0.36)
      const outerHaze = exp(r.mul(-1.55)).mul(0.09)
      const intensity = innerCorona.add(midGlow).add(outerHaze).mul(edgeFade).mul(this._uSunGlowStrength)
      const col = mix(this._uSunColor, vec3(1.0, 0.99, 0.95), clamp(innerCorona, 0.0, 1.0))
      return vec4(col.mul(intensity), clamp(intensity, 0.0, 1.0))
    })()
    this._sunHaloMesh = new THREE.Mesh(haloGeo, haloMat)
    this._sunHaloMesh.name = 'SolarCoronaHalo'
    this._sunHaloMesh.frustumCulled = false
    this._sunHaloMesh.renderOrder = -42
    parent.add(this._sunHaloMesh)
  }

  _buildMoonMesh(parent) {
    // Phase-lit WebGPU TSL Moon: illuminated directly by uSunDirScene (never dimmed by local sunset!)
    // with procedural multi-octave lunar maria/highlands + subtle cool blue-grey Earthshine.
    const moonGeo = new THREE.SphereGeometry(1, 48, 32)
    const moonMat = new THREE.MeshBasicNodeMaterial({ depthWrite: false })
    moonMat.colorNode = Fn(() => {
      const p = normalize(positionLocal)

      // Multi-octave 3D procedural lunar maria (dark basalt basins) & bright highlands + crater pitting
      const n1 = moonNoise3(p.mul(2.4).add(vec3(1.7, -0.9, 2.3)))
      const n2 = moonNoise3(p.mul(5.2).add(vec3(-3.1, 2.4, 1.1)))
      const n3 = moonNoise3(p.mul(11.5).add(vec3(4.2, 1.8, -2.7)))
      const n4 = moonNoise3(p.mul(24.0).add(vec3(-1.5, -4.3, 3.6)))

      const mariaNoise = n1.mul(0.58).add(n2.mul(0.28)).add(n3.mul(0.14))
      const mariaMask = smoothstep(0.38, 0.62, mariaNoise)
      const craterPits = smoothstep(0.22, 0.54, n3.mul(0.6).add(n4.mul(0.4)))
      const rimSparkle = smoothstep(0.76, 0.94, n4).mul(0.16)

      const mariaCol = vec3(0.32, 0.33, 0.36)
      const highlandCol = vec3(0.82, 0.81, 0.78)
      const albedo = mix(mariaCol, highlandCol, mariaMask)
        .mul(float(0.78).add(craterPits.mul(0.26)))
        .add(vec3(rimSparkle))

      // Exact 3D solar phase illumination using scene-space normal & sun direction
      const N = normalize(normalWorld)
      const L = normalize(this._uSunDirScene)
      const ndl = dot(N, L)
      const terminator = smoothstep(-0.045, 0.065, ndl)
      const regolithDiff = pow(max(ndl, float(0.0)), 0.72)

      const sunlit = albedo
        .mul(float(0.12).add(regolithDiff.mul(1.12)))
        .mul(terminator)
        .mul(vec3(1.0, 0.985, 0.955))

      // Subtle cool blue-grey Earthshine (~0.035) on the unlit limb
      const earthshine = albedo
        .mul(vec3(0.032, 0.039, 0.052))
        .mul(float(1.0).sub(terminator.mul(0.9)))

      // Subtle atmospheric inscatter veil in daytime (zero at night & in orbital space)
      const col = sunlit.add(earthshine).add(this._uMoonSkyVeil)
      return vec4(col, 1.0)
    })()

    this._moonMesh = new THREE.Mesh(moonGeo, moonMat)
    this._moonMesh.name = 'LunarPhaseSphere'
    this._moonMesh.frustumCulled = false
    this._moonMesh.renderOrder = -38
    parent.add(this._moonMesh)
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
    const sunElevationDeg = Math.asin(clampJS(sunUp, -1, 1)) * RAD2DEG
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

    // Position Sun directional light, photosphere disc & radiant solar corona halo
    const sunScene = af.ecefDirToScene(a.sunDirECEF, this._tmpVec).normalize()
    this._uSunDirScene.value.copy(sunScene)
    this._sunMesh.position.copy(sunScene).multiplyScalar(skyRadius * 0.94)
    this._sunMesh.scale.setScalar(skyRadius * 0.018)

    if (this._sunHaloMesh) {
      this._sunHaloMesh.position.copy(this._sunMesh.position)
      this._sunHaloMesh.scale.setScalar(skyRadius * 0.14)
      this._sunHaloMesh.lookAt(0, 0, 0)
    }

    // Real-time directional sun shadows below 2.2 km when sun is above 4°; disabled in Sky/LEO/Orbit
    const shadowsActive = alt < 2_200 && a.sunElevationDeg > 4
    this._sunLight.castShadow = shadowsActive

    if (shadowsActive) {
      const enu = computeENUBasis(worldState.camera.latDeg, worldState.camera.lonDeg)
      const camUpScene = af.ecefDirToScene(enu.up, this._tmpUp).normalize()
      const camNorthScene = af.ecefDirToScene(enu.north, this._tmpNorth).normalize()

      // Keep shadow camera up-axis stable at any latitude/longitude (prevents gimbal lock at solar zenith)
      const sc = this._sunLight.shadow.camera
      if (Math.abs(sunScene.dot(camUpScene)) < 0.96) {
        sc.up.copy(camUpScene)
      } else {
        sc.up.copy(camNorthScene)
      }

      // Ground target directly below & slightly ahead of camera along local tangent plane
      const target = this._tmpTarget.copy(camUpScene).multiplyScalar(-Math.min(alt, 1500))
      camera.getWorldDirection(this._tmpFwd)
      const fwdUpDot = this._tmpFwd.dot(camUpScene)
      this._tmpFwd.addScaledVector(camUpScene, -fwdUpDot)
      if (this._tmpFwd.lengthSq() > 1e-4) {
        this._tmpFwd.normalize()
        target.addScaledVector(this._tmpFwd, Math.min(alt * 0.42, 320))
      }

      // Texel-snap shadow target in Float64 world light-plane space to eliminate shadow edge shimmer
      const lightRight = this._tmpRight.crossVectors(sc.up, sunScene).normalize()
      const lightUp = this._tmpLightUp.crossVectors(sunScene, lightRight).normalize()
      const rightECEF = af.sceneDirToEcef(lightRight)
      const upECEF = af.sceneDirToEcef(lightUp)
      const camECEF = worldState.camera.ecef
      const dx = camECEF.x - af.anchorECEF.x
      const dy = camECEF.y - af.anchorECEF.y
      const dz = camECEF.z - af.anchorECEF.z
      const projR = dx * rightECEF.x + dy * rightECEF.y + dz * rightECEF.z + target.dot(lightRight)
      const projU = dx * upECEF.x + dy * upECEF.y + dz * upECEF.z + target.dot(lightUp)
      const texelSize = (950 * 2) / 1024
      const remR = projR - Math.floor(projR / texelSize) * texelSize
      const remU = projU - Math.floor(projU / texelSize) * texelSize
      target.addScaledVector(lightRight, -remR)
      target.addScaledVector(lightUp, -remU)

      this._sunLight.target.position.copy(target)
      this._sunLight.position.copy(target).addScaledVector(sunScene, 1800)
      this._sunLight.target.updateMatrixWorld()
    } else {
      this._sunLight.target.position.set(0, 0, 0)
      this._sunLight.position.copy(sunScene).multiplyScalar(1800)
      this._sunLight.target.updateMatrixWorld()
    }

    // Position Moon directional light & tidally-locked phase-lit Moon sphere
    const moonScene = af.ecefDirToScene(a.moonDirECEF, this._tmpMoon).normalize()
    this._moonLight.position.copy(moonScene).multiplyScalar(1000)
    this._moonMesh.position.copy(moonScene).multiplyScalar(skyRadius * 0.86)
    this._moonMesh.scale.setScalar(skyRadius * 0.0175)
    const poleScene = af.ecefDirToScene(NORTH_POLE_ECEF, this._tmpPole).normalize()
    if (Math.abs(moonScene.dot(poleScene)) < 0.99) {
      this._moonMesh.up.copy(poleScene)
    } else {
      this._moonMesh.up.set(0, 1, 0)
    }
    this._moonMesh.lookAt(0, 0, 0)

    // Scale & orient celestial starfield with Earth's true sidereal rotation (J2000 -> ECEF -> Scene)
    this._stars.scale.setScalar(skyRadius)
    this._siderealQuat.setFromAxisAngle(Y_AXIS, -(a.gmst ?? 0))
    this._stars.quaternion.copy(af.ecefToSceneQuat).multiply(this._siderealQuat)

    // Smoothly adapt sky backdrop & lighting from surface daytime -> golden sunset -> night -> orbital blackness
    const spaceFade = clampJS((alt - 15_000) / 140_000, 0, 1)
    const dayT = clampJS((a.sunElevationDeg + 6) / 28, 0, 1)
    const sunsetT = clampJS(1 - Math.abs(a.sunElevationDeg - 2) / 14, 0, 1) * (1 - spaceFade)

    // Weather-driven storm dimming & live lightning sky flash pulse
    const stormIndex = worldState.weather?.stormIndex ?? 0
    const lightningFlash = worldState.weather?.lightningFlash ?? 0
    const inAtmo = 1 - spaceFade
    const stormDim = lerp(1.0, 1.0 - stormIndex * 0.56, inAtmo)
    const flashPulse = lightningFlash > 0.1 ? clampJS((lightningFlash - 0.1) * 1.15, 0, 1.2) * inAtmo : 0

    // Atmospheric sky color when near surface; pitch-black space in orbit or when Atmosphere is off
    const atmoOn = worldState.toggles.atmosphere ? 1 : 0
    const skyVis = inAtmo * atmoOn
    const skyStormTint = lerp(1.0, 0.52, stormIndex * skyVis)

    const bgR = clampJS(lerp(0.008, (lerp(0.04, 0.24, dayT) + sunsetT * 0.28) * skyStormTint, skyVis) + flashPulse * 0.36 * atmoOn, 0, 1)
    const bgG = clampJS(lerp(0.012, (lerp(0.06, 0.48, dayT) + sunsetT * 0.09) * skyStormTint, skyVis) + flashPulse * 0.46 * atmoOn, 0, 1)
    const bgB = clampJS(lerp(0.022, (lerp(0.14, 0.82, dayT) - sunsetT * 0.12) * lerp(1.0, 0.65, stormIndex * skyVis), skyVis) + flashPulse * 0.64 * atmoOn, 0, 1)
    scene.background = scene.background || new THREE.Color()
    scene.background.setRGB(bgR, bgG, bgB)

    // Star visibility: bright at night, in orbit, or when atmosphere is disabled
    const fieldStarOpacity = clampJS(1 - dayT * skyVis * 0.94, 0.08, 0.96)
    const brightStarOpacity = clampJS(1 - dayT * skyVis * 0.85, 0.16, 1.0)
    if (this._fieldStars) this._fieldStars.material.opacity = fieldStarOpacity
    if (this._brightStars) this._brightStars.material.opacity = brightStarOpacity

    // Sun light warmth & intensity (rich 3.4 clear day contrast, dimmed by storms, warm golden sunset)
    const surfaceSunFactor = lerp(clampJS((a.sunElevationDeg + 5) / 16, 0, 1), 1.0, spaceFade)
    this._sunLight.intensity = 3.4 * surfaceSunFactor * stormDim
    const sunWarmT = clampJS(dayT + spaceFade, 0, 1)
    const sunG = lerp(0.66, 0.96, sunWarmT)
    const sunB = lerp(0.42, 0.89, sunWarmT)
    this._sunLight.color.setRGB(1.0, sunG, sunB)
    this._uSunColor.value.setRGB(1.0, lerp(0.68, 0.97, sunWarmT), lerp(0.42, 0.90, sunWarmT))
    this._uSunGlowStrength.value = lerp(1.0, 0.35, stormIndex * inAtmo)

    // Subtle daylight atmospheric veil in front of Moon (zero at night or in orbit)
    const moonVeilT = dayT * skyVis * 0.78
    this._uMoonSkyVeil.value.setRGB(bgR * moonVeilT, bgG * moonVeilT, bgB * moonVeilT)

    this._moonLight.intensity = (0.14 + 0.24 * (a.moonIllumination ?? 0.5)) * (1 - surfaceSunFactor * 0.85)
    this._hemiLight.color.setRGB(
      lerp(lerp(0.49, 0.36, stormIndex * inAtmo), 0.78, clampJS(flashPulse, 0, 1)),
      lerp(lerp(0.77, 0.44, stormIndex * inAtmo), 0.9, clampJS(flashPulse, 0, 1)),
      lerp(lerp(1.0, 0.56, stormIndex * inAtmo), 1.0, clampJS(flashPulse, 0, 1)),
    )
    this._hemiLight.intensity =
      lerp(0.24, 0.64, dayT) * (1 - spaceFade * 0.65) * lerp(1.0, 0.74, stormIndex * inAtmo) +
      flashPulse * 1.45

    // Smoothly modulate scene PMREM sky IBL intensity with solar elevation, orbital altitude & storms
    scene.environmentIntensity =
      lerp(0.18, 1.05, dayT) * (1 - spaceFade * 0.72) * (1 - stormIndex * 0.35)
    if (scene.environmentRotation && Math.hypot(sunScene.x, sunScene.z) > 1e-4) {
      scene.environmentRotation.set(0, Math.atan2(-sunScene.z, sunScene.x), 0)
    }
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
    this._fieldStars?.geometry.dispose()
    this._fieldStars?.material.dispose()
    this._brightStars?.geometry.dispose()
    this._brightStars?.material.dispose()
    this._sunMesh?.geometry.dispose()
    this._sunMesh?.material.dispose()
    this._sunHaloMesh?.geometry.dispose()
    this._sunHaloMesh?.material.dispose()
    this._moonMesh?.geometry.dispose()
    this._moonMesh?.material.dispose()
  }
}
