import * as THREE from 'three/webgpu'

/** Physical & Astronomical Constants (SI units: meters, seconds, radians) */
export const R_EARTH = 6_371_000 // Mean volumetric radius of Earth (m)
export const ATMO_RADIUS_RATIO = 1.03 // Outer Rayleigh scattering shell = 1.03 * R_EARTH (~191 km)
export const CLOUD_RADIUS_RATIO = 1.0022 // Global cloud deck altitude (~14 km)
export const GM_EARTH = 3.986004418e14 // Standard gravitational parameter (m^3 / s^2)
export const EARTH_AXIAL_TILT_DEG = 23.439281
export const EARTH_AXIAL_TILT_RAD = (EARTH_AXIAL_TILT_DEG * Math.PI) / 180
export const MOON_MEAN_DISTANCE = 384_400_000 // Mean Earth-Moon distance (m)
export const AU_METERS = 149_597_870_700

export const DEG2RAD = Math.PI / 180
export const RAD2DEG = 180 / Math.PI
export const TAU = Math.PI * 2

/** Default Anchor Site: Coastal highland valley meeting open ocean (Marin Headlands / Pacific Coast) */
export const DEFAULT_ANCHOR = {
  name: 'Pacific Highland Valley',
  latDeg: 37.827,
  lonDeg: -122.499,
}

/**
 * Convert spherical geodetic coordinates (latDeg, lonDeg, altMeters above R_EARTH)
 * to right-handed ECEF Float64 coordinates:
 *   +X = 0°N, 0°E (Prime Meridian / Equator)
 *   +Y = North Pole (90°N)
 *   +Z = 0°N, 90°W (right-handed with Y up, X east-prime)
 */
export function latLonAltToECEF(latDeg, lonDeg, altMeters = 0) {
  const lat = latDeg * DEG2RAD
  const lon = lonDeg * DEG2RAD
  const r = R_EARTH + altMeters
  const cosLat = Math.cos(lat)
  return {
    x: r * cosLat * Math.cos(lon),
    y: r * Math.sin(lat),
    z: -r * cosLat * Math.sin(lon),
  }
}

/**
 * Convert ECEF {x, y, z} back to { latDeg, lonDeg, altMeters }.
 */
export function ecefToLatLonAlt(ecef) {
  const r = Math.hypot(ecef.x, ecef.y, ecef.z)
  if (r < 1e-6) return { latDeg: 0, lonDeg: 0, altMeters: -R_EARTH }
  const lat = Math.asin(clamp(ecef.y / r, -1, 1))
  const lon = Math.atan2(-ecef.z, ecef.x)
  return {
    latDeg: lat * RAD2DEG,
    lonDeg: lon * RAD2DEG,
    altMeters: r - R_EARTH,
  }
}

/**
 * Compute orthonormal local East-North-Up (ENU) basis vectors in ECEF space at (latDeg, lonDeg).
 */
export function computeENUBasis(latDeg, lonDeg) {
  const lat = latDeg * DEG2RAD
  const lon = lonDeg * DEG2RAD
  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const sinLon = Math.sin(lon)
  const cosLon = Math.cos(lon)

  const up = {
    x: cosLat * cosLon,
    y: sinLat,
    z: -cosLat * sinLon,
  }
  const east = {
    x: -sinLon,
    y: 0,
    z: -cosLon,
  }
  const north = {
    x: -sinLat * cosLon,
    y: cosLat,
    z: sinLat * sinLon,
  }
  return { east, north, up }
}

/**
 * Create a Scene Coordinate Transform anchored at (latDeg, lonDeg) where:
 *   Scene +X = anchor East
 *   Scene +Y = anchor Up
 *   Scene -Z = anchor North  (i.e. Scene +Z = anchor South)
 * All high-precision positions stay Float64 in ECEF; conversions subtract camECEF
 * in Float64 BEFORE casting to Float32 Three.js Vector3 for zero floating-origin jitter.
 */
export function createAnchorFrame(latDeg, lonDeg) {
  const anchorECEF = latLonAltToECEF(latDeg, lonDeg, 0)
  const basis = computeENUBasis(latDeg, lonDeg)
  const south = { x: -basis.north.x, y: -basis.north.y, z: -basis.north.z }

  // Rotation matrix mapping ECEF direction -> Scene direction (rows = east, up, south)
  const ecefToSceneMat4 = new THREE.Matrix4().set(
    basis.east.x, basis.east.y, basis.east.z, 0,
    basis.up.x, basis.up.y, basis.up.z, 0,
    south.x, south.y, south.z, 0,
    0, 0, 0, 1,
  )
  const ecefToSceneQuat = new THREE.Quaternion().setFromRotationMatrix(ecefToSceneMat4)

  function ecefDirToScene(v, out = new THREE.Vector3()) {
    return out.set(
      v.x * basis.east.x + v.y * basis.east.y + v.z * basis.east.z,
      v.x * basis.up.x + v.y * basis.up.y + v.z * basis.up.z,
      v.x * south.x + v.y * south.y + v.z * south.z,
    )
  }

  function sceneDirToEcef(v) {
    return {
      x: v.x * basis.east.x + v.y * basis.up.x + v.z * south.x,
      y: v.x * basis.east.y + v.y * basis.up.y + v.z * south.y,
      z: v.x * basis.east.z + v.y * basis.up.z + v.z * south.z,
    }
  }

  function ecefToCameraRel(targetECEF, camECEF, out = new THREE.Vector3()) {
    const dx = targetECEF.x - camECEF.x
    const dy = targetECEF.y - camECEF.y
    const dz = targetECEF.z - camECEF.z
    return out.set(
      dx * basis.east.x + dy * basis.east.y + dz * basis.east.z,
      dx * basis.up.x + dy * basis.up.y + dz * basis.up.z,
      dx * south.x + dy * south.y + dz * south.z,
    )
  }

  function localMetersToECEF(localX, localY, localZ) {
    return {
      x: anchorECEF.x + localX * basis.east.x + localY * basis.up.x + localZ * south.x,
      y: anchorECEF.y + localX * basis.east.y + localY * basis.up.y + localZ * south.y,
      z: anchorECEF.z + localX * basis.east.z + localY * basis.up.z + localZ * south.z,
    }
  }

  function ecefToLocalMeters(ecef) {
    const dx = ecef.x - anchorECEF.x
    const dy = ecef.y - anchorECEF.y
    const dz = ecef.z - anchorECEF.z
    return {
      x: dx * basis.east.x + dy * basis.east.y + dz * basis.east.z,
      y: dx * basis.up.x + dy * basis.up.y + dz * basis.up.z,
      z: dx * south.x + dy * south.y + dz * south.z,
    }
  }

  return {
    latDeg,
    lonDeg,
    anchorECEF,
    basis,
    south,
    ecefToSceneMat4,
    ecefToSceneQuat,
    ecefDirToScene,
    sceneDirToEcef,
    ecefToCameraRel,
    localMetersToECEF,
    ecefToLocalMeters,
  }
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

export function lerp(a, b, t) {
  return a + (b - a) * t
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Fast deterministic PCG-style integer hash -> [0, 1) */
export function pcgHash(x, y = 0, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function valueNoise2D(x, z, seed = 1337) {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const xf = x - xi
  const zf = z - zi
  const u = xf * xf * (3 - 2 * xf)
  const v = zf * zf * (3 - 2 * zf)
  const n00 = pcgHash(xi, zi, seed)
  const n10 = pcgHash(xi + 1, zi, seed)
  const n01 = pcgHash(xi, zi + 1, seed)
  const n11 = pcgHash(xi + 1, zi + 1, seed)
  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v)
}

export function fbm2D(x, z, octaves = 5, seed = 1337) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq, seed + i * 97)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / norm
}

export function formatAltitude(meters) {
  const abs = Math.abs(meters)
  if (abs < 1000) return `${meters.toFixed(1)} m`
  if (abs < 1_000_000) return `${(meters / 1000).toFixed(2)} km`
  return `${(meters / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })} km`
}

export function formatLatLon(latDeg, lonDeg) {
  const ns = latDeg >= 0 ? 'N' : 'S'
  const ew = lonDeg >= 0 ? 'E' : 'W'
  return `${Math.abs(latDeg).toFixed(4)}°${ns} ${Math.abs(lonDeg).toFixed(4)}°${ew}`
}
