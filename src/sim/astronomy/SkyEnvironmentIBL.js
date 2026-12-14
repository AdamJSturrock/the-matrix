import * as THREE from 'three/webgpu'

const TAU = Math.PI * 2
const SUN_ELEV_RAD = (38 * Math.PI) / 180
const SUN_DIR_X = Math.cos(SUN_ELEV_RAD)
const SUN_DIR_Y = Math.sin(SUN_ELEV_RAD)
const SUN_DIR_Z = 0

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function hash3(ix, iy, iz, seed = 0) {
  let h = (
    Math.imul(ix | 0, 374761393) +
    Math.imul(iy | 0, 668265263) +
    Math.imul(iz | 0, 2246822519) +
    Math.imul(seed | 0, 3266489917)
  ) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = h ^ (h >>> 16)
  return (h >>> 0) / 4294967296
}

/** Seamless 3D value noise evaluated on unit-sphere direction vectors (zero meridian/pole seams). */
function noise3D(x, y, z, seed = 0) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const tx = x - ix
  const ty = y - iy
  const tz = z - iz
  const sx = tx * tx * (3 - 2 * tx)
  const sy = ty * ty * (3 - 2 * ty)
  const sz = tz * tz * (3 - 2 * tz)

  const c000 = hash3(ix, iy, iz, seed)
  const c100 = hash3(ix + 1, iy, iz, seed)
  const c010 = hash3(ix, iy + 1, iz, seed)
  const c110 = hash3(ix + 1, iy + 1, iz, seed)
  const c001 = hash3(ix, iy, iz + 1, seed)
  const c101 = hash3(ix + 1, iy, iz + 1, seed)
  const c011 = hash3(ix, iy + 1, iz + 1, seed)
  const c111 = hash3(ix + 1, iy + 1, iz + 1, seed)

  const x00 = c000 + (c100 - c000) * sx
  const x10 = c010 + (c110 - c010) * sx
  const x01 = c001 + (c101 - c001) * sx
  const x11 = c011 + (c111 - c011) * sx

  const y0 = x00 + (x10 - x00) * sy
  const y1 = x01 + (x11 - x01) * sy
  return y0 + (y1 - y0) * sz
}

function fbm3D(x, y, z, octaves = 4, seed = 0) {
  let sum = 0
  let amp = 0.5
  let norm = 0
  let freq = 1
  for (let i = 0; i < octaves; i++) {
    sum += noise3D(x * freq, y * freq, z * freq, seed + i * 73) * amp
    norm += amp
    amp *= 0.5
    freq *= 2.04
  }
  return norm > 0 ? sum / norm : 0.5
}

/**
 * Generates a 512x256 HDR HalfFloat equirectangular sky-dome DataTexture representing:
 *  - Upper hemisphere: deep azure zenith -> bright cerulean mid-sky -> luminous pale-blue/warm-gold
 *    horizon glow + soft sunlit white cumulus cloud bands + bright warm HDR solar specular lobe
 *    oriented at azimuth +X (elevation 38°).
 *  - Lower hemisphere: realistic urban earth bounce (soft cool concrete / slate-green ground bounce
 *    blending smoothly into a dark urban horizon so downward-angled glass reflects grounded tones).
 */
export function createSkyEquirectDataTexture(width = 512, height = 256) {
  const data = new Uint16Array(width * height * 4)
  const toHalf = THREE.DataUtils.toHalfFloat
  const oneHalf = toHalf(1.0)

  for (let y = 0; y < height; y++) {
    // DataTexture has flipY = false: y = 0 -> v = 0 (nadir, -Y), y = height-1 -> v = 1 (zenith, +Y)
    const v = (y + 0.5) / height
    const theta = (v - 0.5) * Math.PI
    const dy = Math.sin(theta)
    const cosT = Math.cos(theta)

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const phi = (u - 0.5) * TAU
      const dx = cosT * Math.cos(phi)
      const dz = cosT * Math.sin(phi)

      const sunCos = Math.max(0, dx * SUN_DIR_X + dy * SUN_DIR_Y + dz * SUN_DIR_Z)
      const sunAzimFactor = 0.5 + 0.5 * Math.cos(phi)

      // Upper hemisphere sky palette (linear HDR radiance)
      const elev = Math.max(0, dy)
      const midT = smoothstep(0.0, 0.36, elev)
      const zenithT = smoothstep(0.28, 0.92, elev)

      // Pale-blue / warm-gold sunlit horizon glow -> bright cerulean mid-sky -> deep azure zenith
      const horizR = lerp(0.68, 1.06, sunAzimFactor * 0.65)
      const horizG = lerp(0.84, 0.92, sunAzimFactor * 0.55)
      const horizB = lerp(1.04, 0.78, sunAzimFactor * 0.45)

      let skyR = lerp(horizR, 0.20, midT)
      let skyG = lerp(horizG, 0.48, midT)
      let skyB = lerp(horizB, 0.96, midT)

      skyR = lerp(skyR, 0.055, zenithT)
      skyG = lerp(skyG, 0.19, zenithT)
      skyB = lerp(skyB, 0.64, zenithT)

      // Soft sunlit cumulus cloud bands in lower-to-mid sky (3D noise on unit sphere -> seamless)
      const cloudBand = smoothstep(0.04, 0.16, elev) * smoothstep(0.76, 0.24, elev)
      if (cloudBand > 0.001) {
        const c1 = fbm3D(dx * 3.4 + 1.7, dy * 6.2 + 0.5, dz * 3.4 - 2.1, 4, 19)
        const c2 = fbm3D(dx * 7.5 - 3.1, dy * 10.0 + 2.3, dz * 7.5 + 1.4, 3, 61)
        const density = smoothstep(0.47, 0.74, c1 * 0.72 + c2 * 0.28) * cloudBand * 0.85

        // Sunlit warm-white cumulus tops with cooler atmospheric underside
        const cloudLit = clamp01(0.45 + 0.42 * sunCos + 0.25 * c2)
        const cloudR = lerp(0.56, 1.38, cloudLit)
        const cloudG = lerp(0.64, 1.34, cloudLit)
        const cloudB = lerp(0.78, 1.24, cloudLit)

        skyR = lerp(skyR, cloudR, density)
        skyG = lerp(skyG, cloudG, density)
        skyB = lerp(skyB, cloudB, density)
      }

      // Bright warm HDR solar specular lobe + soft golden aureole
      const sunCore = Math.pow(sunCos, 96) * 5.2
      const sunAureole = Math.pow(sunCos, 12) * 0.92
      const sunScatter = Math.pow(sunCos, 2.5) * 0.22
      const upperMask = smoothstep(-0.04, 0.06, dy)

      skyR += (sunCore * 1.0 + sunAureole * 1.0 + sunScatter * 1.0) * upperMask
      skyG += (sunCore * 0.94 + sunAureole * 0.84 + sunScatter * 0.88) * upperMask
      skyB += (sunCore * 0.80 + sunAureole * 0.58 + sunScatter * 0.72) * upperMask

      // Lower hemisphere: realistic urban earth bounce (soft cool concrete / slate-green ambient)
      const groundDepth = smoothstep(0.0, -0.58, dy)
      const urbanPatch = fbm3D(dx * 5.0 + 4.2, dy * 3.0, dz * 5.0 - 1.8, 3, 137)
      const skylineHazeR = lerp(0.16, 0.22, sunAzimFactor * 0.4)
      const skylineHazeG = lerp(0.19, 0.23, sunAzimFactor * 0.4)
      const skylineHazeB = lerp(0.24, 0.26, sunAzimFactor * 0.4)

      const concreteR = lerp(0.075, 0.115, urbanPatch)
      const concreteG = lerp(0.095, 0.130, urbanPatch)
      const concreteB = lerp(0.095, 0.125, urbanPatch)

      const groundR = lerp(skylineHazeR, concreteR, groundDepth)
      const groundG = lerp(skylineHazeG, concreteG, groundDepth)
      const groundB = lerp(skylineHazeB, concreteB, groundDepth)

      // Smooth atmospheric horizon blend across [-0.045, +0.055]
      const horizonBlend = smoothstep(-0.045, 0.055, dy)
      const r = lerp(groundR, skyR, horizonBlend)
      const g = lerp(groundG, skyG, horizonBlend)
      const b = lerp(groundB, skyB, horizonBlend)

      const idx = (y * width + x) * 4
      data[idx] = toHalf(r)
      data[idx + 1] = toHalf(g)
      data[idx + 2] = toHalf(b)
      data[idx + 3] = oneHalf
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.mapping = THREE.EquirectangularReflectionMapping
  tex.colorSpace = THREE.LinearSRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.flipY = false
  tex.needsUpdate = true
  return tex
}

/**
 * Generates a prefiltered PMREM environment map from our procedural HDR sunlit sky dome
 * so metallic mullions, curtain-wall glass skyscrapers, water, and standing-seam roofs
 * reflect vivid sky gradients, cumulus clouds, solar highlights, and grounded urban bounce.
 *
 * Call after `await renderer.init()`.
 * Returns `{ envMap, dispose() }`.
 */
export function createSkyEnvironmentIBL(renderer) {
  if (!renderer) {
    throw new Error('createSkyEnvironmentIBL requires an initialized Three.js renderer')
  }

  const equirectTex = createSkyEquirectDataTexture(512, 256)
  const pmrem = new THREE.PMREMGenerator(renderer)

  try {
    pmrem.compileEquirectangularShader?.()
    const renderTarget = pmrem.fromEquirectangular(equirectTex)
    return {
      envMap: renderTarget.texture,
      dispose() {
        renderTarget.dispose()
      },
    }
  } finally {
    equirectTex.dispose()
    pmrem.dispose()
  }
}
