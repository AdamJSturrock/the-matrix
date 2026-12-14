import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { float, vec2, vec3, vec4 } from 'three/tsl'
import {
  DEFAULT_MAX_DEM_ZOOM,
  computeDemUvTransform,
  encodeBathyTexture,
  encodeBathyTextureData,
  evaluateOceanWaterTSL,
} from './oceanWaterTSL.js'

function smoothstepRef(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

test('encodeBathyTextureData: encodes deep abyss (-4000 m), shallow reef (-3 m), shoreline (0 m), and land (+50 m)', () => {
  const dem = new Float32Array([-4000, -3, 0, 50])
  const rgba = encodeBathyTextureData(dem, 4, 1)

  assert.equal(rgba.length, 16)

  // Pixel 0: Deep abyss (-4000 m)
  assert.equal(rgba[0], 255, 'abyss R (shelf depth clamped at 400 m)')
  assert.equal(rgba[1], Math.round((4000 / 5500) * 255), 'abyss G (4000/5500)')
  assert.equal(rgba[2], 255, 'abyss B (100% sea mask)')
  assert.equal(rgba[3], 0, 'abyss A (outside 0..14 m surf zone)')

  // Pixel 1: Shallow reef (-3 m)
  assert.equal(rgba[4], Math.round((3 / 400) * 255), 'reef R (3/400)')
  assert.equal(rgba[5], Math.round((3 / 5500) * 255), 'reef G (3/5500)')
  assert.equal(rgba[6], 255, 'reef B (100% sea mask)')
  assert.equal(rgba[7], Math.round((1 - 3 / 14) * 255), 'reef A (1 - 3/14 surf/reef zone)')

  // Pixel 2: Shoreline (0 m)
  assert.equal(rgba[8], 0, 'shoreline R (0 m depth)')
  assert.equal(rgba[9], 0, 'shoreline G (0 m depth)')
  assert.equal(
    rgba[10],
    Math.round(smoothstepRef(0.8, -0.5, 0) * 255),
    'shoreline B (anti-aliased sea mask at 0 m)',
  )
  assert.equal(rgba[11], 255, 'shoreline A (max coastal surf zone at 0 m)')

  // Pixel 3: Land (+50 m)
  assert.equal(rgba[12], 0, 'land R')
  assert.equal(rgba[13], 0, 'land G')
  assert.equal(rgba[14], 0, 'land B (dry land)')
  assert.equal(rgba[15], 0, 'land A (dry land)')
})

test('encodeBathyTextureData: boundary clamping & non-finite safety', () => {
  const dem = new Float32Array([-11000, -14, 0.5, 0.6, NaN])
  const rgba = encodeBathyTextureData(dem, 5, 1)

  // Mariana Trench (-11000 m): clamps cleanly to 255
  assert.equal(rgba[0], 255)
  assert.equal(rgba[1], 255)
  assert.equal(rgba[2], 255)
  assert.equal(rgba[3], 0)

  // -14 m: exact outer boundary of surf zone (A = 0)
  assert.equal(rgba[7], 0)
  assert.equal(rgba[6], 255)

  // +0.5 m: included in coastal surf edge (elev <= 0.5 -> A = 255)
  assert.equal(rgba[11], 255)
  assert.ok(rgba[10] > 0 && rgba[10] < 255, 'anti-aliased sea mask at +0.5 m')

  // +0.6 m: above 0.5 m surf cutoff -> A = 0, small partial B
  assert.equal(rgba[15], 0)
  assert.ok(rgba[14] > 0 && rgba[14] < 60)

  // NaN defaults safely to 0 m (no NaN/corrupted values)
  assert.equal(rgba[16], 0)
  assert.equal(rgba[17], 0)
  assert.equal(rgba[18], Math.round(smoothstepRef(0.8, -0.5, 0) * 255))
  assert.equal(rgba[19], 255)
})

test('encodeBathyTexture: creates RGBA8 linear DataTexture with flipY = true matching satTex 1:1', () => {
  // 2x2 tile: North row (y=0) is ocean (-200 m), South row (y=1) is mountain (+800 m)
  const dem = {
    width: 2,
    height: 2,
    data: new Float32Array([-200, -200, 800, 800]),
  }
  const tex = encodeBathyTexture(dem)

  assert.equal(tex.format, THREE.RGBAFormat)
  assert.equal(tex.type, THREE.UnsignedByteType)
  assert.equal(tex.minFilter, THREE.LinearFilter)
  assert.equal(tex.magFilter, THREE.LinearFilter)
  assert.equal(tex.wrapS, THREE.ClampToEdgeWrapping)
  assert.equal(tex.wrapT, THREE.ClampToEdgeWrapping)
  assert.equal(tex.flipY, true, 'flipY=true puts row 0 (North) at UV.y=1.0 matching satTex')
  assert.equal(tex.generateMipmaps, false)
  assert.equal(tex.image.width, 2)
  assert.equal(tex.image.height, 2)

  // Verify row 0 (North) is ocean (B=255) and row 1 (South) is land (B=0)
  const d = tex.image.data
  assert.equal(d[2], 255, 'North row pixel (0,0) is sea')
  assert.equal(d[6], 255, 'North row pixel (1,0) is sea')
  assert.equal(d[10], 0, 'South row pixel (0,1) is land')
  assert.equal(d[14], 0, 'South row pixel (1,1) is land')

  tex.dispose()
})

test('computeDemUvTransform: maps z <= MAX_DEM_ZOOM to identity (0, 0, 1, 1)', () => {
  for (const [z, tx, ty] of [
    [2, 1, 2],
    [10, 163, 395],
    [14, 2621, 6332],
  ]) {
    const tr = computeDemUvTransform(z, tx, ty, DEFAULT_MAX_DEM_ZOOM)
    assert.deepEqual([tr.x, tr.y, tr.z, tr.w], [0, 0, 1, 1], `z=${z} should map to identity`)
  }
})

test('computeDemUvTransform: z=15..18 flipY=true sub-quadrants match sampleTileDem to exact pixel', () => {
  const MAX_DEM_ZOOM = 14
  const parentX = 2621
  const parentY = 6332
  const testUVs = [
    [0.0, 0.0], // North-West corner
    [1.0, 0.0], // North-East corner
    [0.0, 1.0], // South-West corner
    [1.0, 1.0], // South-East corner
    [0.37, 0.71], // Interior point
  ]

  for (let z = 15; z <= 18; z++) {
    const shift = z - MAX_DEM_ZOOM
    const subDiv = 1 << shift
    const samples = [
      [0, 0],
      [subDiv - 1, 0],
      [0, subDiv - 1],
      [subDiv - 1, subDiv - 1],
      [Math.floor(subDiv / 3), Math.floor((subDiv * 2) / 3)],
    ]

    for (const [subX, subY] of samples) {
      const tx = (parentX << shift) + subX
      const ty = (parentY << shift) + subY
      const tr = computeDemUvTransform(z, tx, ty, MAX_DEM_ZOOM)

      assert.ok(Math.abs(tr.z - 1 / subDiv) < 1e-12)
      assert.ok(Math.abs(tr.w - 1 / subDiv) < 1e-12)

      for (const [u, v] of testUVs) {
        // RealEarthQuadtree._buildTileGeometry sets mesh UV = (u, 1 - v) (v=0 is North -> uv.y=1)
        const vUvX = u
        const vUvY = 1 - v

        // Shader computes bathyUv = vUv * tr.zw + tr.xy
        const bathyUvX = vUvX * tr.z + tr.x
        const bathyUvY = vUvY * tr.w + tr.y

        // With flipY = true, bathyUv samples parent row-space (parentU = bathyUvX, parentV = 1 - bathyUvY)
        const parentUFromShader = bathyUvX
        const parentVFromShader = 1 - bathyUvY

        // sampleTileDem computes ((subX + u) / subDiv, (subY + v) / subDiv)
        const expectedParentU = (subX + u) / subDiv
        const expectedParentV = (subY + v) / subDiv

        assert.ok(
          Math.abs(parentUFromShader - expectedParentU) < 1e-12,
          `z=${z} sub=(${subX},${subY}) uv=(${u},${v}) U mismatch: ${parentUFromShader} vs ${expectedParentU}`,
        )
        assert.ok(
          Math.abs(parentVFromShader - expectedParentV) < 1e-12,
          `z=${z} sub=(${subX},${subY}) uv=(${u},${v}) V mismatch: ${parentVFromShader} vs ${expectedParentV}`,
        )
      }
    }
  }
})

test('evaluateOceanWaterTSL: constructs valid TSL nodes for waterMask, color, roughness, and emissive', () => {
  const res = evaluateOceanWaterTSL({
    satRgb: vec3(0.05, 0.22, 0.34),
    bathySample: vec4(0.25, 0.05, 1.0, 0.6),
    uDir: vec3(0.0, 1.0, 0.0),
    nWorld: vec3(0.0, 1.0, 0.0),
    viewDir: vec3(0.0, 0.707, 0.707),
    sunDirECEF: vec3(0.5, 0.7, 0.5),
    sunDirScene: vec3(0.5, 0.7, 0.5),
    wPos: vec3(12.3, 0.0, 45.6),
    camDist: float(450.0),
    camAlt: float(220.0),
    time: float(12.5),
    windVec: vec2(5.9, 2.7),
    windSpeed: float(11.0),
    tideMeters: float(0.45),
    waterVisible: float(1.0),
  })

  assert.equal(res.waterMask?.isNode, true, 'waterMask should be a TSL node')
  assert.equal(res.color?.isNode, true, 'color should be a TSL node')
  assert.equal(res.roughness?.isNode, true, 'roughness should be a TSL node')
  assert.equal(res.emissive?.isNode, true, 'emissive should be a TSL node')
})
