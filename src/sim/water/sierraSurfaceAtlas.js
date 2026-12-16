/**
 * Sierra procedural surface atlas.
 *
 * Adapted from `surfaceAtlas()` in `src/water.js` of "Sierra Water" by Rehan —
 * https://patch.gg/rehan/sierra-water (MIT License, see `SIERRA_WATER_NOTICE.md`).
 *
 * One seeded periodic 256x256 RGBA8 tile supplies two wave slopes (R, G), an intensity field (B)
 * and the distance to the nearest bubble/pebble cell edge (A). It is built once on the CPU with
 * no external assets, and all octaves mip cleanly. The Matrix splits the original into a pure data
 * builder (unit-testable in Node) and a lazily created, shared GPU texture.
 */
import * as THREE from 'three/webgpu'

export const SIERRA_ATLAS_SIZE = 256

/** Build the RGBA8 atlas bytes (deterministic for a given seed). */
export function buildSierraSurfaceAtlasData(n = SIERRA_ATLAS_SIZE, seed0 = 0x719cada) {
  if (!Number.isInteger(Math.log2(n))) throw new RangeError('Atlas size must be a power of two')
  const m = n - 1
  const size = n * n
  let seed = seed0 >>> 0
  function rng() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const randomTable = () => Float32Array.from({ length: size }, rng)
  const random = randomTable()
  function tile(x, y, cells, offset) {
    x *= cells
    y *= cells
    const i = Math.floor(x)
    const j = Math.floor(y)
    const wrap = cells - 1
    const a = (i & wrap) + offset
    const b = ((i + 1) & wrap) + offset
    const c = (j & wrap) * n
    const d = ((j + 1) & wrap) * n
    x -= i
    y -= j
    x *= x * (3 - 2 * x)
    y *= y * (3 - 2 * y)
    return (
      (random[c + a] * (1 - x) + random[c + b] * x) * (1 - y) +
      (random[d + a] * (1 - x) + random[d + b] * x) * y
    )
  }
  const foamX = randomTable()
  const foamY = randomTable()
  function edge(x, y) {
    x *= 16
    y *= 16
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    let d1 = 10
    let d2 = 10
    for (let j = iy - 1; j <= iy + 1; j++) {
      for (let i = ix - 1; i <= ix + 1; i++) {
        const p = (i & 15) + (j & 15) * 16
        const dx = i + foamX[p] - x
        const dy = j + foamY[p] - y
        const d = dx * dx + dy * dy
        d2 = Math.min(d2, Math.max(d1, d))
        d1 = Math.min(d1, d)
      }
    }
    return Math.sqrt(d2) - Math.sqrt(d1)
  }
  const data = new Uint8Array(size * 4)
  const height = new Float32Array(size)
  const packed = (x) => Math.min(255, Math.max(0, Math.round(255 * x)))
  const shift = Math.log2(n)
  for (let i = 0; i < size; i++) {
    const u = (i & m) / n
    const v = (i >> shift) / n
    const x = u + 0.066 * tile(u, v, 8, 0) + 0.012 * tile(u, v, 16, 16)
    const y = v + 0.065 * tile(u, v, 8, 32) + 0.012 * tile(u, v, 16, 48)
    const a = tile(x, y, 4, 60)
    const b = tile(x, y, 8, 64)
    const c = tile(x, y, 16, 72)
    const d = tile(x, y, 32, 88)
    const e = tile(x, y, 64, 120)
    height[i] = 0.43 * b + 0.33 * c + 0.17 * d + 0.07 * e
    data[4 * i + 2] = packed(a * 0.41 + b * 0.29 + c * 0.19 + d * 0.18 + e * 0.13 - 0.1)
    data[4 * i + 3] = packed(edge(x, y) * 1.64)
  }
  for (let i = 0; i < size; i++) {
    const row = i & ~m
    const dx = height[row + ((i + 1) & m)] - height[row + ((i - 1) & m)]
    const dz = height[(i + n) & (size - 1)] - height[(i - n) & (size - 1)]
    data[4 * i] = packed(0.5 - dx * 3.6)
    data[4 * i + 1] = packed(0.5 - dz * 3.6)
  }
  return data
}

let sharedAtlas = null

/** Shared, lazily built mipmapped atlas texture (only allocated once Sierra is first enabled). */
export function getSierraSurfaceAtlas() {
  if (sharedAtlas) return sharedAtlas
  const n = SIERRA_ATLAS_SIZE
  const tex = new THREE.DataTexture(buildSierraSurfaceAtlasData(n), n, n, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.colorSpace = THREE.NoColorSpace
  tex.name = 'SierraSurfaceAtlas'
  tex.needsUpdate = true
  sharedAtlas = tex
  return tex
}
