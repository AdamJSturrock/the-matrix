import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { createAnchorFrame } from '../../core/constants.js'
import { RealEarthQuadtree } from '../planet/RealEarthQuadtree.js'
import { RealCitySystem } from '../city/RealCitySystem.js'
import { WATER_KIND_RIVER } from './sierraShoreField.js'

const ANCHOR = createAnchorFrame(37.7749, -122.4194)

function solidTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([20, 60, 90, 255]), 1, 1)
  tex.needsUpdate = true
  return tex
}

test('RealEarthQuadtree swaps tile materials per water style and disposes the previous one', () => {
  const quad = new RealEarthQuadtree({ parent: new THREE.Group(), anchorFrame: ANCHOR })
  const satTex = solidTexture()
  const classic = quad._createTileMaterial(satTex)
  assert.equal(classic.userData.waterStyle, 'classic')
  let classicDisposed = false
  classic.addEventListener('dispose', () => {
    classicDisposed = true
  })

  const rec = {
    mesh: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), classic),
    mat: classic,
    matStyle: 'classic',
    satTex,
    nightTex: null,
    bathyTex: null,
    demUvTransform: new THREE.Vector4(0, 0, 1, 1),
    nightUvTransform: new THREE.Vector4(0, 0, 1, 1),
  }
  assert.equal(quad._applyTileWaterStyle(rec, 'sierra'), true)
  const sierra = rec.mesh.material
  assert.notEqual(sierra, classic)
  assert.equal(rec.mat, sierra)
  assert.equal(sierra.userData.waterStyle, 'sierra')
  assert.equal(rec.matStyle, 'sierra')
  assert.equal(classicDisposed, true, 'previous style material is released')
  assert.equal(quad._applyTileWaterStyle(rec, 'sierra'), false, 'no-op when already applied')

  // Restoring Classic rebuilds the original graph for this tile.
  assert.equal(quad._applyTileWaterStyle(rec, 'classic'), true)
  assert.equal(rec.mesh.material.userData.waterStyle, 'classic')

  assert.doesNotThrow(() => quad._disposeTile(rec))
  quad.dispose()
})

test('RealCitySystem swaps street water to Sierra lazily with a tide-aware shore field', () => {
  const city = new RealCitySystem()
  city.ctx = { anchorFrame: ANCHOR, worldState: { water: { style: 'sierra' }, toggles: { water: true } } }
  city._waterMat = city._createSharedWaterMaterial()

  const tileMeters = 1932
  const rec = {
    key: '14/2620/6332',
    tx: 2620,
    ty: 6332,
    midGround: 1,
    waterMesh: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), city._waterMat),
    waterShape: {
      polygons: [
        {
          kind: WATER_KIND_RIVER,
          rings: [new Float32Array([-0.02, 0.4, 1.02, 0.4, 1.02, 0.6, -0.02, 0.6])],
        },
      ],
      tileOffU: (2620 & 15) * tileMeters,
      tileOffV: (6332 & 15) * tileMeters,
      tileMeters,
    },
    sierraWater: null,
    shoreTex: null,
    shoreFailed: false,
  }
  const ws = {
    astronomy: { tideMeters: 0.8 },
    planet: { sampleRealElevation: (lat, lon) => 5 + (lon + 122.45) * 40 },
  }

  // Classic: untouched shared material, nothing allocated, no field can be built.
  city._syncTileWaterStyle(rec, false, ws)
  assert.equal(rec.waterMesh.material, city._waterMat)
  assert.equal(rec.sierraWater, null)
  assert.equal(city._ensureTileShoreField(rec, ws), false)
  assert.equal(rec.shoreTex, null)

  // Sierra: per-tile material immediately (fallback field), shore field rasterized once on demand.
  city._syncTileWaterStyle(rec, true, ws)
  assert.ok(rec.sierraWater)
  assert.equal(rec.waterMesh.material, rec.sierraWater.material)
  assert.equal(rec.sierraWater.shoreNode.value, city._sierraFallbackShore)
  assert.equal(city._ensureTileShoreField(rec, ws), true)
  assert.ok(rec.shoreTex)
  assert.equal(rec.sierraWater.shoreNode.value, rec.shoreTex)
  assert.equal(city._ensureTileShoreField(rec, ws), false, 'field is built once')

  // Low-lying estuary tile follows the live tide; tile origin & ENU frame match the geometry.
  assert.ok(Math.abs(rec.sierraWater.tileTide.value - 0.8) < 1e-9)
  assert.ok(Math.abs(rec.sierraWater.tileOrigin.value.z - 1 / tileMeters) < 1e-12)
  assert.ok(rec.sierraWater.tileEast.value.x > 0.99)
  assert.ok(rec.sierraWater.tileSouth.value.z > 0.99)

  // Back to Classic restores the shared material; disposal frees the Sierra resources.
  city._syncTileWaterStyle(rec, false, ws)
  assert.equal(rec.waterMesh.material, city._waterMat)
  city._group = new THREE.Group()
  assert.doesNotThrow(() => city._disposeTile(rec))
  assert.equal(rec.sierraWater, null)
  assert.equal(rec.shoreTex, null)
})
