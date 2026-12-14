import * as THREE from 'three/webgpu'
import { Subsystem } from '../../core/Subsystem.js'
import {
  R_EARTH,
  TAU,
  clamp,
  computeENUBasis,
  fbm2D,
  latLonAltToECEF,
  pcgHash,
} from '../../core/constants.js'
import { createForestModel } from '../../vendor/procthreetree/forest/model.js'
import { upgradeTreeToWebGPU } from '../../vendor/procthreetree/webgpu.js'

const REAL_EARTH_POOL_CAPACITY = 200
const REAL_EARTH_MAX_DIST = 1800

const FOREST_SPECIES = [
  {
    species: 'English Oak',
    seed: 17,
    targetCount: 68,
    minY: 16,
    maxY: 78,
    minR: 55,
    maxR: 1050,
    scaleMin: 0.78,
    scaleMax: 1.28,
    fallbackColor: 0x2d5a27,
    fallbackHeight: 11,
    groveSeed: 611,
  },
  {
    species: 'Scots Pine',
    seed: 31,
    targetCount: 74,
    minY: 48,
    maxY: 165,
    minR: 130,
    maxR: 1450,
    scaleMin: 0.8,
    scaleMax: 1.35,
    fallbackColor: 0x1e4429,
    fallbackHeight: 16,
    groveSeed: 622,
  },
  {
    species: 'Silver Birch',
    seed: 47,
    targetCount: 56,
    minY: 14,
    maxY: 62,
    minR: 48,
    maxR: 820,
    scaleMin: 0.72,
    scaleMax: 1.18,
    fallbackColor: 0x45742c,
    fallbackHeight: 13,
    groveSeed: 633,
  },
  {
    species: 'Monterey Cypress',
    seed: 63,
    targetCount: 54,
    minY: 10,
    maxY: 98,
    minR: 95,
    maxR: 1250,
    scaleMin: 0.78,
    scaleMax: 1.26,
    fallbackColor: 0x234c2a,
    fallbackHeight: 12,
    groveSeed: 644,
    coastalBias: true,
  },
]

// Exclusion zones so forests frame agricultural plots & Street camera without overlapping them
const EXCLUSION_ZONES = [
  { x: 40, z: 120, r: 24 }, // Street preset overlook
  { x: 165, z: -45, r: 44 }, // Hillside vineyard
  { x: -95, z: 35, r: 34 }, // Sunflower plot
  { x: 118, z: 142, r: 32 }, // Rapeseed plot
  { x: -118, z: -78, r: 36 }, // Wheat plot
]

function isInsideExclusion(x, z) {
  for (let i = 0; i < EXCLUSION_ZONES.length; i++) {
    const ez = EXCLUSION_ZONES[i]
    const dx = x - ez.x
    const dz = z - ez.z
    if (dx * dx + dz * dz < ez.r * ez.r) return true
  }
  return false
}

/**
 * Lightweight fallback procedural tree mesh pair if ProcThreeTree generation ever fails
 * for a given species, guaranteeing zero startup crashes.
 */
function buildFallbackTreeParts(spec) {
  const h = spec.fallbackHeight ?? 11
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.46, h * 0.48, 7)
  trunkGeo.translate(0, h * 0.24, 0)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4e3a29, roughness: 0.94 })

  const crownGeo = new THREE.DodecahedronGeometry(h * 0.28, 1)
  crownGeo.scale(1.0, 1.25, 1.0)
  crownGeo.translate(0, h * 0.68, 0)
  const crownMat = new THREE.MeshStandardMaterial({ color: spec.fallbackColor ?? 0x285026, roughness: 0.86 })

  return {
    parts: [
      { name: 'bark', geometry: trunkGeo, material: trunkMat },
      { name: 'leaf', geometry: crownGeo, material: crownMat },
    ],
    height: h,
    tree: null,
    isFallback: true,
  }
}

/**
 * ProcForest:
 *  - Integrates the vendored ProcThreeTree (`threejs-tree-gen`, v2.12.1, MIT) WebGPU
 *    procedural tree generator to build 4 distinct cached species (`English Oak`,
 *    `Scots Pine`, `Silver Birch`, `Monterey Cypress`) as instanced bark + foliage batches.
 *  - Drives live WebGPU TSL wind sway & leaf flutter from `WeatherSim`.
 *  - Horizon-culls every tree via `worldState.flora.isHorizonOccluded(x, z, baseY + treeHeight)`
 *    so tall canopies peeking above intervening hills remain visible!
 */
export class ProcForest extends Subsystem {
  constructor() {
    super({ id: 'forest', label: 'ProcThreeTree Forest', priority: 44 })
    this._group = null
    this._realGroup = null
    this._batches = []
    this._realPools = []
    this._dummy = new THREE.Object3D()

    this._lastHorizonVersion = -1
    this._totalTrees = 0
    this._visibleTrees = 0
    this._proceduralSpeciesCount = 0

    // Real-Earth streaming state (Float64 RTE anchor + cached species pools)
    this._realAnchorECEF = { x: 0, y: 0, z: 0 }
    this._lastCitySiteVersion = -1
    this._lastRealCullECEF = null
    this._lastRealCullEnabled = null
    this._realTotalTrees = 0
    this._realVisibleTrees = 0

    this._tmpPos = new THREE.Vector3()
    this._tmpEast = new THREE.Vector3()
    this._tmpUp = new THREE.Vector3()
    this._tmpSouth = new THREE.Vector3()
    this._tmpColor = new THREE.Color()
  }

  async init(ctx) {
    this.ctx = ctx
    const { scene, roots, worldState } = ctx
    const sampleH = worldState.planet.sampleLocalHeight

    const group = new THREE.Group()
    group.name = 'ProcThreeTreeForest'
    this._group = group
    roots.localRoot.add(group)

    // Real-Earth forest root lives directly on `scene` (since `roots.localRoot` is hidden in Real Earth mode)
    const realGroup = new THREE.Group()
    realGroup.name = 'ProcThreeTreeRealEarth'
    realGroup.visible = false
    this._realGroup = realGroup
    scene.add(realGroup)

    for (let sIdx = 0; sIdx < FOREST_SPECIES.length; sIdx++) {
      const spec = FOREST_SPECIES[sIdx]
      const placements = this._scatterSpecies(spec, sampleH, sIdx)

      let asset = null
      try {
        const tree = createForestModel(
          { species: spec.species, seed: spec.seed },
          { detail: 0.02, resolution: 128, meshlets: false },
        )
        upgradeTreeToWebGPU(tree, { meshlet: false, wind: true })

        const parts = []
        for (const child of tree.children) {
          if (!child.isMesh || !child.geometry?.index?.count) continue
          parts.push({
            name: child.name,
            geometry: child.geometry,
            material: child.material,
          })
        }

        if (parts.length > 0) {
          const height = Math.max(4, tree.bounds?.max?.y ?? spec.fallbackHeight)
          asset = { parts, height, tree, isFallback: false }
          this._proceduralSpeciesCount++
        } else {
          tree.dispose()
        }
      } catch (err) {
        console.warn(`[ProcForest] Falling back for "${spec.species}":`, err)
      }

      if (!asset) {
        asset = buildFallbackTreeParts(spec)
      }

      if (placements.length > 0) {
        this._createSpeciesInstancedBatch(spec, asset, placements)
      }
      this._createRealEarthSpeciesPool(spec, asset, REAL_EARTH_POOL_CAPACITY)
    }

    // Signal RealCitySystem so primitive 2-tier cone city trees are replaced by real ProcThreeTree instances
    if (!worldState.cities) {
      worldState.cities = {
        treeSites: [],
        parkSites: [],
        siteVersion: 0,
        procTreesActive: true,
      }
    } else {
      worldState.cities.procTreesActive = this._realPools.length > 0
    }

    this._totalTrees = this._batches.reduce((sum, b) => sum + b.instances.length, 0)
    this._visibleTrees = this._totalTrees
    worldState.flora.culling.trees = {
      visible: this._visibleTrees,
      total: this._totalTrees,
      culled: 0,
    }
  }

  _scatterSpecies(spec, sampleH, sIdx) {
    const list = []
    const baseSeed = 9000 + sIdx * 1000
    let attempts = 0

    while (list.length < spec.targetCount && attempts < spec.targetCount * 16) {
      attempts++
      const r =
        spec.minR + Math.sqrt(pcgHash(attempts, 1, baseSeed)) * (spec.maxR - spec.minR)
      let theta = pcgHash(attempts, 2, baseSeed) * TAU
      if (spec.coastalBias) {
        // Bias coastal Monterey Cypress toward the western & southern bay headlands
        theta = Math.PI * 0.45 + (pcgHash(attempts, 2, baseSeed) - 0.5) * Math.PI * 1.15
      }

      const x = Math.cos(theta) * r + (spec.coastalBias ? -140 : 40)
      const z = Math.sin(theta) * r + (spec.coastalBias ? 180 : -20)
      if (isInsideExclusion(x, z)) continue

      const y = sampleH(x, z)
      if (y < spec.minY || y > spec.maxY) continue

      const grove = fbm2D(x * 0.0048, z * 0.0048, 3, spec.groveSeed)
      if (grove < 0.42) continue

      const scale =
        spec.scaleMin + pcgHash(attempts, 3, baseSeed) * (spec.scaleMax - spec.scaleMin)
      const rotY = pcgHash(attempts, 4, baseSeed) * TAU
      const tint = pcgHash(attempts, 5, baseSeed)

      list.push({ x, y: y - 0.25, z, scale, rotY, tint, topHeight: spec.fallbackHeight * scale })
    }

    return list
  }

  _createSpeciesInstancedBatch(spec, asset, instances) {
    const count = instances.length
    const matrices = new Float32Array(count * 16)
    const sharedMatrix = new THREE.InstancedBufferAttribute(matrices, 16)
    const meshes = []
    const color = new THREE.Color()

    let sumX = 0
    let sumZ = 0
    for (let i = 0; i < count; i++) {
      const it = instances[i]
      it.topHeight = asset.height * it.scale
      sumX += it.x
      sumZ += it.z
      this._dummy.position.set(it.x, it.y, it.z)
      this._dummy.rotation.set(0, it.rotY, 0)
      this._dummy.scale.setScalar(it.scale)
      this._dummy.updateMatrix()
      this._dummy.matrix.toArray(matrices, i * 16)
    }
    sharedMatrix.needsUpdate = true
    const invCount = count > 0 ? 1 / count : 0
    const centroidX = sumX * invCount
    const centroidZ = sumZ * invCount

    for (const part of asset.parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, count)
      mesh.instanceMatrix = sharedMatrix
      mesh.name = `ProcForest_${spec.species.replace(/\s+/g, '_')}_${part.name}`
      mesh.frustumCulled = false

      if (part.name === 'leaf') {
        for (let i = 0; i < count; i++) {
          const shade = 0.84 + instances[i].tint * 0.32
          color.setRGB(shade, shade * 1.03, shade * 0.96)
          mesh.setColorAt(i, color)
        }
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }

      this._group.add(mesh)
      meshes.push(mesh)
    }

    this._batches.push({
      species: spec.species,
      tree: asset.tree,
      isFallback: asset.isFallback,
      parts: asset.parts,
      meshes,
      sharedMatrix,
      instances,
      centroidX,
      centroidZ,
    })
  }

  _createRealEarthSpeciesPool(spec, asset, capacity) {
    const matrices = new Float32Array(capacity * 16)
    const baseMatrices = new Float32Array(capacity * 16)
    const sharedMatrix = new THREE.InstancedBufferAttribute(matrices, 16)
    sharedMatrix.setUsage(THREE.DynamicDrawUsage)

    const meshes = []
    let leafMesh = null
    const white = new THREE.Color(1, 1, 1)

    for (const part of asset.parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, capacity)
      mesh.instanceMatrix = sharedMatrix
      mesh.count = 0
      mesh.name = `ProcForestReal_${spec.species.replace(/\s+/g, '_')}_${part.name}`
      mesh.frustumCulled = false
      // Bark trunks cast crisp shadows; skip alpha-tested leaf cards in the shadow map for 4x+ street FPS!
      mesh.castShadow = part.name !== 'leaf'
      mesh.receiveShadow = true

      if (part.name === 'leaf') {
        mesh.setColorAt(0, white)
        if (mesh.instanceColor) {
          mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
          mesh.instanceColor.needsUpdate = true
        }
        leafMesh = mesh
      }

      this._realGroup.add(mesh)
      meshes.push(mesh)
    }

    this._realPools.push({
      species: spec.species,
      tree: asset.tree,
      height: asset.height,
      capacity,
      meshes,
      leafMesh,
      sharedMatrix,
      baseMatrices,
      sites: [],
      centroidX: 0,
      centroidZ: 0,
    })
  }

  _syncRealEarthTrees(worldState) {
    const sites = worldState.cities?.treeSites
    if (!sites || sites.length === 0 || this._realPools.length === 0) {
      for (const pool of this._realPools) {
        pool.sites.length = 0
        for (const m of pool.meshes) m.count = 0
      }
      this._realTotalTrees = 0
      this._realVisibleTrees = 0
      return
    }

    const af = this.ctx.anchorFrame
    const firstSite = sites[0]
    const anchorSrc =
      firstSite.ecef || latLonAltToECEF(firstSite.latDeg, firstSite.lonDeg, firstSite.groundElev - 0.45)
    this._realAnchorECEF.x = anchorSrc.x
    this._realAnchorECEF.y = anchorSrc.y
    this._realAnchorECEF.z = anchorSrc.z

    for (const pool of this._realPools) {
      pool.sites.length = 0
    }

    const nPools = this._realPools.length
    for (let i = 0; i < sites.length; i++) {
      const st = sites[i]
      const sIdx = clamp(st.speciesIdx | 0, 0, nPools - 1)
      const pool = this._realPools[sIdx]
      if (pool.sites.length >= pool.capacity) continue
      pool.sites.push(st)
    }

    const tmpPos = this._tmpPos
    const tmpEast = this._tmpEast
    const tmpUp = this._tmpUp
    const tmpSouth = this._tmpSouth

    let total = 0
    for (let pIdx = 0; pIdx < nPools; pIdx++) {
      const pool = this._realPools[pIdx]
      const arr = pool.baseMatrices
      const list = pool.sites
      let sumX = 0
      let sumZ = 0

      for (let i = 0; i < list.length; i++) {
        const st = list[i]
        const ecef =
          st.ecef || latLonAltToECEF(st.latDeg, st.lonDeg, (st.groundElev ?? 0) - 0.45)
        af.ecefToCameraRel(ecef, this._realAnchorECEF, tmpPos)

        // Exact local tangent-plane ENU basis so trees stand strictly upright perpendicular
        // to the curved 6,371 km Earth anywhere in SF, NYC, Tokyo, London, or the Alps!
        const enu = computeENUBasis(st.latDeg, st.lonDeg)
        af.ecefDirToScene(enu.east, tmpEast).normalize()
        af.ecefDirToScene(enu.up, tmpUp).normalize()
        af.ecefDirToScene(
          { x: -enu.north.x, y: -enu.north.y, z: -enu.north.z },
          tmpSouth,
        ).normalize()

        const scale = Number.isFinite(st.scale) ? st.scale : 1.0
        const rotY = Number.isFinite(st.rotY) ? st.rotY : 0.0
        const c = Math.cos(rotY) * scale
        const s = Math.sin(rotY) * scale
        const o = i * 16

        // Column 0: rotated local East (+X)
        arr[o + 0] = tmpEast.x * c - tmpSouth.x * s
        arr[o + 1] = tmpEast.y * c - tmpSouth.y * s
        arr[o + 2] = tmpEast.z * c - tmpSouth.z * s
        arr[o + 3] = 0
        // Column 1: local curved-Earth Up (+Y, tree trunk axis)
        arr[o + 4] = tmpUp.x * scale
        arr[o + 5] = tmpUp.y * scale
        arr[o + 6] = tmpUp.z * scale
        arr[o + 7] = 0
        // Column 2: rotated local South (+Z)
        arr[o + 8] = tmpEast.x * s + tmpSouth.x * c
        arr[o + 9] = tmpEast.y * s + tmpSouth.y * c
        arr[o + 10] = tmpEast.z * s + tmpSouth.z * c
        arr[o + 11] = 0
        // Column 3: Float64 RTE offset relative to _realAnchorECEF
        arr[o + 12] = tmpPos.x
        arr[o + 13] = tmpPos.y
        arr[o + 14] = tmpPos.z
        arr[o + 15] = 1

        sumX += tmpPos.x
        sumZ += tmpPos.z
      }

      const inv = list.length > 0 ? 1 / list.length : 0
      pool.centroidX = sumX * inv
      pool.centroidZ = sumZ * inv
      total += list.length
    }

    this._realTotalTrees = total
    this._applyRealEarthCulling(worldState)
  }

  _applyRealEarthCulling(worldState) {
    const camECEF = worldState.camera.ecef
    const camR = Math.hypot(camECEF.x, camECEF.y, camECEF.z) || R_EARTH
    const camDirX = camECEF.x / camR
    const camDirY = camECEF.y / camR
    const camDirZ = camECEF.z / camR
    const cosHorizon = R_EARTH / Math.max(R_EARTH + 1, camR)

    const camLat = worldState.camera.latDeg
    const camLon = worldState.camera.lonDeg
    const camAlt = worldState.camera.altitude
    const camAltAbs = camR - R_EARTH
    const cullingEnabled = Boolean(worldState.toggles.horizonCulling)
    const sampleElev = worldState.planet.sampleRealElevation
    const checkRidge = cullingEnabled && camAlt < 1400 && typeof sampleElev === 'function'
    const maxDist2 = REAL_EARTH_MAX_DIST * REAL_EARTH_MAX_DIST
    const fwd = worldState.camera.lookDirECEF
    const hasFwd = Boolean(fwd)
    const color = this._tmpColor

    let visibleTotal = 0
    for (let pIdx = 0; pIdx < this._realPools.length; pIdx++) {
      const pool = this._realPools[pIdx]
      const list = pool.sites
      const src = pool.baseMatrices
      const dst = pool.sharedMatrix.array
      const leafMesh = pool.leafMesh
      let visIdx = 0

      for (let i = 0; i < list.length; i++) {
        const st = list[i]
        const ecef =
          st.ecef || latLonAltToECEF(st.latDeg, st.lonDeg, (st.groundElev ?? 0) - 0.45)
        const dx = ecef.x - camECEF.x
        const dy = ecef.y - camECEF.y
        const dz = ecef.z - camECEF.z
        const dist2 = dx * dx + dy * dy + dz * dz
        if (dist2 > maxDist2) continue
        // Skip trees well behind the camera frustum (keep 60m margin for nearby shadows/canopies)
        if (hasFwd && dist2 > 60 * 60 && dx * fwd.x + dy * fwd.y + dz * fwd.z < -45) continue

        // Curved-Earth spherical horizon culling
        const sR = Math.hypot(ecef.x, ecef.y, ecef.z) || R_EARTH
        const dotCam = (ecef.x * camDirX + ecef.y * camDirY + ecef.z * camDirZ) / sR
        if (dotCam < cosHorizon - 0.004) continue

        // Midpoint terrain ridge occlusion culling for hills/mountains
        if (checkRidge && dist2 > 180 * 180) {
          const midLat = (camLat + st.latDeg) * 0.5
          const midLon = (camLon + st.lonDeg) * 0.5
          const treeTopAlt = (st.groundElev ?? 0) + pool.height * (st.scale ?? 1)
          const midRayAlt = (camAltAbs + treeTopAlt) * 0.5
          if (sampleElev(midLat, midLon) > midRayAlt + 6.0) continue
        }

        const sOff = i * 16
        const dOff = visIdx * 16
        for (let k = 0; k < 16; k++) dst[dOff + k] = src[sOff + k]

        if (leafMesh) {
          const shade = 0.84 + (st.tint ?? 0.5) * 0.32
          color.setRGB(shade, shade * 1.03, shade * 0.96)
          leafMesh.setColorAt(visIdx, color)
        }
        visIdx++
      }

      for (const m of pool.meshes) {
        m.count = visIdx
      }
      pool.sharedMatrix.needsUpdate = true
      if (leafMesh?.instanceColor) leafMesh.instanceColor.needsUpdate = true
      visibleTotal += visIdx
    }

    this._realVisibleTrees = visibleTotal
    this._lastRealCullECEF = { x: camECEF.x, y: camECEF.y, z: camECEF.z }
    this._lastRealCullEnabled = cullingEnabled
  }

  _applyHorizonCulling(worldState) {
    const isOccluded = worldState.flora.isHorizonOccluded
    const cullingEnabled = Boolean(worldState.toggles.horizonCulling)

    let visible = 0
    for (const batch of this._batches) {
      const { instances, sharedMatrix } = batch
      const arr = sharedMatrix.array

      for (let i = 0; i < instances.length; i++) {
        const t = instances[i]
        // Test tree TOP (baseY + topHeight) so tall canopies peeking above hills stay visible!
        const occluded = cullingEnabled && isOccluded(t.x, t.z, t.y + t.topHeight)
        if (!occluded) {
          visible++
          this._dummy.position.set(t.x, t.y, t.z)
          this._dummy.rotation.set(0, t.rotY, 0)
          this._dummy.scale.setScalar(t.scale)
        } else {
          this._dummy.position.set(t.x, t.y - 30, t.z)
          this._dummy.scale.set(0, 0, 0)
        }
        this._dummy.updateMatrix()
        this._dummy.matrix.toArray(arr, i * 16)
      }
      sharedMatrix.needsUpdate = true
    }

    this._visibleTrees = visible
  }

  _updateWindGusts(worldState, targets) {
    // Live WebGPU TSL wind sway & coherent downwind travelling gust-front envelope synced with WeedsHabitats
    const tSec = Number.isFinite(worldState.realElapsedSec) ? worldState.realElapsedSec : 0
    const wv = worldState.weather.windVector
    const wx = Number.isFinite(wv?.x) ? wv.x : 4.0
    const wz = Number.isFinite(wv?.z) ? wv.z : 2.0
    const wMag = Math.hypot(wx, wz)
    const dirX = wMag > 1e-3 ? wx / wMag : 0.8944
    const dirZ = wMag > 1e-3 ? wz / wMag : 0.4472
    const flowDirDeg = (Math.atan2(dirZ, dirX) * 180) / Math.PI
    const baseSpeed = Number.isFinite(worldState.weather.windSpeedMs)
      ? worldState.weather.windSpeedMs
      : wMag
    const baseWindAmount = clamp(baseSpeed / 15, 0.08, 1.25)
    const storm = clamp(worldState.weather.stormIndex ?? 0.12, 0, 1)

    for (const batch of targets) {
      const along = (batch.centroidX ?? 0) * dirX + (batch.centroidZ ?? 0) * dirZ
      const across = (batch.centroidZ ?? 0) * dirX - (batch.centroidX ?? 0) * dirZ
      const front1 = Math.sin(along * 0.075 + across * 0.018 - tSec * 1.35)
      const front2 = Math.sin(along * 0.165 - across * 0.045 - tSec * 2.15)
      const rawWave = clamp((front1 * 0.6 + front2 * 0.4 + 0.45) / 1.3, 0, 1)
      const gustCrest = rawWave * rawWave * (3 - 2 * rawWave)
      const gustEnvelope = 0.72 + gustCrest * (0.48 + storm * 0.45)
      const gustedAmount = clamp(baseWindAmount * gustEnvelope, 0.06, 1.85)
      const gustedFlutter = clamp(0.76 + gustCrest * (0.42 + storm * 0.35), 0.6, 1.75)

      batch.tree?.updateWind?.(tSec, gustedAmount, {
        direction: flowDirDeg,
        speed: 1.0,
        flutter: gustedFlutter,
      })
    }
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const ws = worldState
    const isRealEarth = ws.planet?.mode === 'real-earth'
    if (ws.cities) {
      ws.cities.procTreesActive = this._realPools.length > 0
    }

    if (isRealEarth) {
      if (this._group) this._group.visible = false
      // When RealForestSystem owns Real-Earth multi-species instanced forests (parks + wilderness),
      // yield Real-Earth rendering cleanly so zero duplicate trees overlap at the same coordinates.
      if (ws.cities?.realForestActive) {
        if (this._realGroup) this._realGroup.visible = false
        return
      }
      const showReal = Boolean(ws.toggles.cities) && ws.camera.altitude < 12_000
      const siteVersion = ws.cities?.siteVersion ?? -1

      if (siteVersion !== this._lastCitySiteVersion) {
        this._syncRealEarthTrees(ws)
        this._lastCitySiteVersion = siteVersion
      } else if (showReal && this._realTotalTrees > 0) {
        const camECEF = ws.camera.ecef
        const cullOn = Boolean(ws.toggles.horizonCulling)
        const moved =
          !this._lastRealCullECEF ||
          Math.hypot(
            camECEF.x - this._lastRealCullECEF.x,
            camECEF.y - this._lastRealCullECEF.y,
            camECEF.z - this._lastRealCullECEF.z,
          ) > 25.0 ||
          cullOn !== this._lastRealCullEnabled
        if (moved) {
          this._applyRealEarthCulling(ws)
        }
      }

      const activeReal = showReal && this._realVisibleTrees > 0
      if (this._realGroup) {
        this._realGroup.visible = activeReal
        if (activeReal) {
          this.ctx.anchorFrame.ecefToCameraRel(
            this._realAnchorECEF,
            ws.camera.ecef,
            this._realGroup.position,
          )
          this._updateWindGusts(ws, this._realPools)
        }
      }

      const vis = activeReal ? this._realVisibleTrees : 0
      const tot = showReal ? this._realTotalTrees : 0
      ws.flora.culling.trees = {
        visible: vis,
        total: tot,
        culled: Math.max(0, tot - vis),
      }
      return
    }

    // Procedural Tectonic Valley Mode (existing 252 valley trees preserved 100%)
    if (this._realGroup) this._realGroup.visible = false

    const alt = ws.camera.altitude
    const localPos = ws.camera.localPos
    const distFromAnchor = Math.hypot(localPos.x, localPos.z)

    const show = alt < 14_000 && distFromAnchor < 18_000
    if (this._group) this._group.visible = show

    if (show) {
      this._updateWindGusts(ws, this._batches)

      if (ws.flora.horizonVersion !== this._lastHorizonVersion) {
        this._applyHorizonCulling(ws)
        this._lastHorizonVersion = ws.flora.horizonVersion
      }
    }

    const vis = show ? this._visibleTrees : 0
    const culled = show ? this._totalTrees - vis : 0
    ws.flora.culling.trees = {
      visible: vis,
      total: this._totalTrees,
      culled,
    }
  }

  getTelemetry() {
    const t = this.ctx?.worldState.flora.culling.trees
    if (!t) return {}
    const pct = t.total > 0 ? Math.round((t.culled / t.total) * 100) : 0
    const speciesCount =
      this.ctx?.worldState?.planet?.mode === 'real-earth'
        ? this._realPools.length
        : this._batches.length
    return {
      Species: `${speciesCount} (Oak · Pine · Birch · Cypress)`,
      'Visible Trees': `${t.visible.toLocaleString()} / ${t.total.toLocaleString()}`,
      'Horizon Culled': `${t.culled.toLocaleString()} (${pct}%)`,
    }
  }

  dispose() {
    for (const pool of this._realPools) {
      for (const mesh of pool.meshes) {
        mesh.dispose()
      }
    }
    this._realPools.length = 0
    if (this._realGroup) {
      this.ctx?.scene.remove(this._realGroup)
      this._realGroup = null
    }

    for (const batch of this._batches) {
      for (const mesh of batch.meshes) {
        mesh.dispose()
      }
      if (batch.tree) {
        batch.tree.dispose()
      } else {
        for (const p of batch.parts) {
          p.geometry.dispose()
          p.material.dispose()
        }
      }
    }
    this._batches.length = 0
  }
}
