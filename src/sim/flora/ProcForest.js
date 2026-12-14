import * as THREE from 'three/webgpu'
import { Subsystem } from '../../core/Subsystem.js'
import { TAU, clamp, fbm2D, pcgHash } from '../../core/constants.js'
import { createForestModel } from '../../vendor/procthreetree/forest/model.js'
import { upgradeTreeToWebGPU } from '../../vendor/procthreetree/webgpu.js'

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
    this._batches = []
    this._dummy = new THREE.Object3D()

    this._lastHorizonVersion = -1
    this._totalTrees = 0
    this._visibleTrees = 0
    this._proceduralSpeciesCount = 0
  }

  async init(ctx) {
    this.ctx = ctx
    const { roots, worldState } = ctx
    const sampleH = worldState.planet.sampleLocalHeight

    const group = new THREE.Group()
    group.name = 'ProcThreeTreeForest'
    this._group = group
    roots.localRoot.add(group)

    for (let sIdx = 0; sIdx < FOREST_SPECIES.length; sIdx++) {
      const spec = FOREST_SPECIES[sIdx]
      const placements = this._scatterSpecies(spec, sampleH, sIdx)
      if (placements.length === 0) continue

      let asset = null
      try {
        const tree = createForestModel(
          { species: spec.species, seed: spec.seed },
          { detail: 0.08, resolution: 128, meshlets: false },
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

      this._createSpeciesInstancedBatch(spec, asset, placements)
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

    for (let i = 0; i < count; i++) {
      const it = instances[i]
      it.topHeight = asset.height * it.scale
      this._dummy.position.set(it.x, it.y, it.z)
      this._dummy.rotation.set(0, it.rotY, 0)
      this._dummy.scale.setScalar(it.scale)
      this._dummy.updateMatrix()
      this._dummy.matrix.toArray(matrices, i * 16)
    }
    sharedMatrix.needsUpdate = true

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
    })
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

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const ws = worldState
    const alt = ws.camera.altitude
    const localPos = ws.camera.localPos
    const distFromAnchor = Math.hypot(localPos.x, localPos.z)

    const show = alt < 14_000 && distFromAnchor < 18_000
    if (this._group) this._group.visible = show

    if (show) {
      // Live WebGPU TSL wind sway & leaf flutter driven by WeatherSim
      const windAmount = clamp((ws.weather.windSpeedMs ?? 5) / 15, 0.08, 1.35)
      const windDir = ws.weather.windDirDeg ?? 245
      for (const batch of this._batches) {
        batch.tree?.updateWind?.(ws.realElapsedSec, windAmount, {
          direction: windDir,
          speed: 1.0,
          flutter: 0.9,
        })
      }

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
    return {
      Species: `${this._batches.length} (Oak · Pine · Birch · Cypress)`,
      'Visible Trees': `${t.visible.toLocaleString()} / ${t.total.toLocaleString()}`,
      'Horizon Culled': `${t.culled.toLocaleString()} (${pct}%)`,
    }
  }

  dispose() {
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
