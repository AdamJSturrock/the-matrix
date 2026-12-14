import * as THREE from 'three/webgpu'
import {
  Fn,
  cos,
  float,
  mix,
  positionLocal,
  sin,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import { TAU, clamp, fbm2D, pcgHash } from '../../core/constants.js'

const N_HORIZON_SECTORS = 72 // 5° azimuthal horizon buckets around camera
const MARCH_STEPS = 20 // Terrain height samples per radial horizon ray
const HORIZON_MAX_DIST = 460 // Local grass field horizon radius (meters)

/**
 * Build a multi-blade crossed grass tuft BufferGeometry (3 angled tapered blades per tuft).
 */
function createGrassTuftGeometry() {
  const positions = []
  const uvs = []
  const indices = []
  const blades = 3

  for (let b = 0; b < blades; b++) {
    const angle = (b / blades) * Math.PI + b * 0.25
    const ox = Math.cos(angle) * 0.08
    const oz = Math.sin(angle) * 0.08
    const w = 0.075
    const h = 0.58 + (b % 2) * 0.16
    const tx = Math.cos(angle)
    const tz = Math.sin(angle)
    const base = b * 5

    // 5 vertices: bottom-left, bottom-right, mid-left, mid-right, tip
    positions.push(
      ox - tx * w, 0, oz - tz * w,
      ox + tx * w, 0, oz + tz * w,
      ox - tx * w * 0.55 + tz * 0.06, h * 0.52, oz - tz * w * 0.55 - tx * 0.06,
      ox + tx * w * 0.55 + tz * 0.06, h * 0.52, oz + tz * w * 0.55 - tx * 0.06,
      ox + tz * 0.14, h, oz - tx * 0.14,
    )
    uvs.push(0, 0, 1, 0, 0, 0.55, 1, 0.55, 0.5, 1)
    indices.push(
      base + 0, base + 1, base + 2,
      base + 1, base + 3, base + 2,
      base + 2, base + 3, base + 4,
    )
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * HorizonGrassSystem:
 *  - Grassworks-inspired Radial Terrain Horizon Culling (`N_HORIZON_SECTORS = 72` radial rays)
 *    that hides grass/wildflower clumps occluded behind intervening ridges & hills!
 *  - Organic PCG-hashed clumped grass & wildflower scatter (zero grid regularity) with WebGPU TSL wind sway
 *  - Paired with procedural valley canopy trees + plug-in hooks for:
 *      - `ProcThreeTree` (`threejs-tree-gen/webgpu` forest models)
 *      - `WeedsJS`-style agricultural crop / vineyard habitat zones (`registerHabitatZone`)
 */
export class HorizonGrassSystem extends Subsystem {
  constructor() {
    super({ id: 'flora', label: 'Flora & Horizon Grass', priority: 40 })
    this._grassMesh = null
    this._treeTrunks = null
    this._treeCanopies = null
    this._vineyardMesh = null

    // Precomputed static clump descriptors for fast horizon-culling pass
    this._clumps = []
    this._horizonSlopes = new Float32Array(N_HORIZON_SECTORS)
    this._horizonDistances = new Float32Array(N_HORIZON_SECTORS)

    // Plug-in registries for ProcThreeTree & WeedsJS habitat zones
    this._treeFactory = null
    this._habitatZones = []

    this._uTime = uniform(0)
    this._uWind = uniform(new THREE.Vector2(4, 2))

    this._dummy = new THREE.Object3D()
    this._lastCamX = Number.NaN
    this._lastCamZ = Number.NaN
    this._lastCullingEnabled = null
    this._visibleCount = 0
  }

  /**
   * Optional plug-in hook to replace stylized canopy trees with full `ProcThreeTree`
   * (`threejs-tree-gen/webgpu`) procedural forests.
   */
  registerTreeFactory(factoryFn) {
    this._treeFactory = factoryFn
  }

  /**
   * Register a `WeedsJS`-style crop, orchard, or wildflower habitat zone in local valley meters.
   */
  registerHabitatZone(zone) {
    this._habitatZones.push(zone)
    if (this.ctx) {
      this.ctx.worldState.flora.habitatZones = this._habitatZones.length
    }
  }

  async init(ctx) {
    this.ctx = ctx
    const { roots, worldState } = ctx
    const sampleH = worldState.planet.sampleLocalHeight

    // Default WeedsJS-style sunlit hillside vineyard habitat zone
    this.registerHabitatZone({
      id: 'coastal-vineyard',
      kind: 'vineyard',
      centerX: 195,
      centerZ: -85,
      width: 110,
      depth: 85,
      rowSpacing: 4.5,
    })

    this._buildHorizonGrass(roots.localRoot, sampleH)
    this._buildValleyTrees(roots.localRoot, sampleH)
    this._buildHabitatVineyard(roots.localRoot, sampleH)

    worldState.flora.totalInstances = this._clumps.length
    worldState.flora.visibleInstances = this._clumps.length
    worldState.flora.habitatZones = this._habitatZones.length
  }

  _buildHorizonGrass(parent, sampleH) {
    const targetCount = 4800
    const radius = 390
    const geo = createGrassTuftGeometry()

    // WebGPU TSL wind-bending grass material
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })

    mat.positionNode = Fn(() => {
      const tipWeight = uv().y.mul(uv().y) // root anchored, tip sways quadratically
      const phase = this._uTime.mul(2.1).add(positionLocal.x.mul(3.7)).add(positionLocal.z.mul(2.9))
      const sway = sin(phase).mul(0.16).add(cos(phase.mul(0.57)).mul(0.08))
      const dx = this._uWind.x.mul(0.022).mul(sway.add(0.45)).mul(tipWeight)
      const dz = this._uWind.y.mul(0.022).mul(sway.add(0.45)).mul(tipWeight)
      return positionLocal.add(vec3(dx, float(0.0), dz))
    })()

    mat.colorNode = Fn(() => {
      const rootCol = vec3(0.09, 0.21, 0.07)
      const tipCol = vec3(0.28, 0.52, 0.16)
      return mix(rootCol, tipCol, uv().y)
    })()

    // Organic PCG-hashed clumped scatter (biased to valley meadows & wildflower pockets above shoreline)
    const color = new THREE.Color()
    const clumps = []
    let seed = 101
    while (clumps.length < targetCount && seed < targetCount * 6) {
      seed++
      // Radial polar scatter with subtle organic clumping via 2D fBM density mask
      const r = Math.sqrt(pcgHash(seed, 1, 17)) * radius
      const theta = pcgHash(seed, 2, 17) * TAU
      const x = Math.cos(theta) * r + 15
      const z = Math.sin(theta) * r + 75

      const density = fbm2D(x * 0.018 + 3.1, z * 0.018 - 1.7, 3, 303)
      if (pcgHash(seed, 3, 17) > density * 1.15) continue

      const y = sampleH(x, z)
      if (y < 2.2 || y > 135) continue // stay above tidal shoreline & below barren rock peaks

      const scale = 0.7 + pcgHash(seed, 4, 17) * 1.25
      const rotY = pcgHash(seed, 5, 17) * TAU
      const isWildflower = pcgHash(seed, 6, 17) > 0.91

      clumps.push({ x, y, z, scale, rotY, isWildflower, tint: pcgHash(seed, 7, 17) })
    }
    this._clumps = clumps

    const mesh = new THREE.InstancedMesh(geo, mat, clumps.length)
    mesh.name = 'HorizonCulledGrass'
    mesh.frustumCulled = false

    for (let i = 0; i < clumps.length; i++) {
      const c = clumps[i]
      this._dummy.position.set(c.x, c.y, c.z)
      this._dummy.rotation.set(0, c.rotY, 0)
      this._dummy.scale.set(c.scale, c.scale, c.scale)
      this._dummy.updateMatrix()
      mesh.setMatrixAt(i, this._dummy.matrix)

      if (c.isWildflower) {
        // Golden poppy / lupine wildflower accents
        if (c.tint > 0.5) color.setRGB(0.96, 0.72, 0.16)
        else color.setRGB(0.62, 0.56, 0.96)
      } else {
        const g = 0.78 + c.tint * 0.36
        color.setRGB(0.76 * g, 0.98 * g, 0.72 * g)
      }
      mesh.setColorAt(i, color)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true

    this._grassMesh = mesh
    parent.add(mesh)
  }

  _buildValleyTrees(parent, sampleH) {
    // Stylized coastal cypress/oak groves (ready to be swapped with ProcThreeTree via registerTreeFactory!)
    const treePositions = []
    for (let i = 0; i < 240; i++) {
      const r = 45 + Math.sqrt(pcgHash(i, 11, 88)) * 1150
      const theta = pcgHash(i, 12, 88) * TAU
      const x = Math.cos(theta) * r + 80
      const z = Math.sin(theta) * r - 40
      const y = sampleH(x, z)
      if (y < 7 || y > 130) continue
      const grove = fbm2D(x * 0.005, z * 0.005, 3, 616)
      if (grove < 0.44) continue
      treePositions.push({
        x,
        y,
        z,
        scale: 0.75 + pcgHash(i, 13, 88) * 1.15,
        rotY: pcgHash(i, 14, 88) * TAU,
      })
    }

    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 5.2, 7)
    trunkGeo.translate(0, 2.6, 0)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3828, roughness: 0.94 })

    const canopyGeo = new THREE.DodecahedronGeometry(3.1, 1)
    canopyGeo.scale(1.0, 1.28, 1.0)
    canopyGeo.translate(0, 6.8, 0)
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x244a22, roughness: 0.86 })

    this._treeTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length)
    this._treeCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treePositions.length)
    const tint = new THREE.Color()

    for (let i = 0; i < treePositions.length; i++) {
      const t = treePositions[i]
      this._dummy.position.set(t.x, t.y, t.z)
      this._dummy.rotation.set(0, t.rotY, 0)
      this._dummy.scale.setScalar(t.scale)
      this._dummy.updateMatrix()
      this._treeTrunks.setMatrixAt(i, this._dummy.matrix)
      this._treeCanopies.setMatrixAt(i, this._dummy.matrix)

      const shade = 0.8 + pcgHash(i, 15, 88) * 0.35
      tint.setRGB(0.18 * shade, 0.42 * shade, 0.16 * shade)
      this._treeCanopies.setColorAt(i, tint)
    }
    this._treeTrunks.instanceMatrix.needsUpdate = true
    this._treeCanopies.instanceMatrix.needsUpdate = true
    if (this._treeCanopies.instanceColor) this._treeCanopies.instanceColor.needsUpdate = true

    parent.add(this._treeTrunks, this._treeCanopies)
  }

  _buildHabitatVineyard(parent, sampleH) {
    const zone = this._habitatZones[0]
    if (!zone) return

    const rowGeo = new THREE.BoxGeometry(1.1, 1.35, 2.2)
    rowGeo.translate(0, 0.67, 0)
    const rowMat = new THREE.MeshStandardMaterial({ color: 0x2e5822, roughness: 0.88 })

    const posts = []
    const halfW = zone.width * 0.5
    const halfD = zone.depth * 0.5
    for (let rx = -halfW; rx <= halfW; rx += zone.rowSpacing) {
      for (let rz = -halfD; rz <= halfD; rz += 2.6) {
        const x = zone.centerX + rx
        const z = zone.centerZ + rz
        const y = sampleH(x, z)
        if (y < 4) continue
        posts.push({ x, y, z })
      }
    }

    this._vineyardMesh = new THREE.InstancedMesh(rowGeo, rowMat, posts.length)
    this._vineyardMesh.name = 'HabitatVineyardRows'
    for (let i = 0; i < posts.length; i++) {
      this._dummy.position.set(posts[i].x, posts[i].y, posts[i].z)
      this._dummy.rotation.set(0, 0, 0)
      this._dummy.scale.set(1, 0.9 + pcgHash(i, 9, 44) * 0.25, 1)
      this._dummy.updateMatrix()
      this._vineyardMesh.setMatrixAt(i, this._dummy.matrix)
    }
    this._vineyardMesh.instanceMatrix.needsUpdate = true
    parent.add(this._vineyardMesh)
  }

  /**
   * Grassworks-inspired Radial Terrain Horizon Culling:
   * Marches 72 azimuthal rays from the camera's local position across `sampleLocalHeight`
   * to find the steepest intervening ridge angle per sector, then culls every grass tuft
   * sitting below that horizon envelope!
   */
  _updateRadialHorizonCulling(camLocal, sampleH, cullingEnabled) {
    const clumps = this._clumps
    const mesh = this._grassMesh
    if (!mesh || clumps.length === 0) return

    const cx = camLocal.x
    const cy = camLocal.y
    const cz = camLocal.z

    if (cullingEnabled) {
      for (let s = 0; s < N_HORIZON_SECTORS; s++) {
        const ang = (s / N_HORIZON_SECTORS) * TAU
        const dx = Math.cos(ang)
        const dz = Math.sin(ang)
        let maxSlope = -1e9
        let ridgeDist = HORIZON_MAX_DIST

        for (let step = 1; step <= MARCH_STEPS; step++) {
          const dist = (step / MARCH_STEPS) * HORIZON_MAX_DIST
          const th = sampleH(cx + dx * dist, cz + dz * dist)
          const slope = (th - cy) / dist
          if (slope > maxSlope) {
            maxSlope = slope
            ridgeDist = dist
          }
        }
        this._horizonSlopes[s] = maxSlope
        this._horizonDistances[s] = ridgeDist
      }
    }

    let visible = 0
    for (let i = 0; i < clumps.length; i++) {
      const c = clumps[i]
      let keep = true

      if (cullingEnabled) {
        const dx = c.x - cx
        const dz = c.z - cz
        const dist = Math.hypot(dx, dz)

        if (dist > 14) {
          let ang = Math.atan2(dz, dx)
          if (ang < 0) ang += TAU
          const sector = Math.min(N_HORIZON_SECTORS - 1, Math.floor((ang / TAU) * N_HORIZON_SECTORS))
          const clumpTopSlope = (c.y + c.scale * 0.9 - cy) / dist
          // Cull if behind the sector's horizon ridge and below the ridge sightline
          if (dist > this._horizonDistances[sector] && clumpTopSlope < this._horizonSlopes[sector] - 0.015) {
            keep = false
          }
        }
      }

      if (keep) {
        visible++
        this._dummy.position.set(c.x, c.y, c.z)
        this._dummy.rotation.set(0, c.rotY, 0)
        this._dummy.scale.set(c.scale, c.scale, c.scale)
      } else {
        this._dummy.position.set(c.x, c.y - 10, c.z)
        this._dummy.scale.set(0, 0, 0)
      }
      this._dummy.updateMatrix()
      mesh.setMatrixAt(i, this._dummy.matrix)
    }

    mesh.instanceMatrix.needsUpdate = true
    this._visibleCount = visible
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const ws = worldState
    const alt = ws.camera.altitude
    const localPos = ws.camera.localPos
    const distFromAnchor = Math.hypot(localPos.x, localPos.z)

    // Sync TSL wind uniforms directly from WeatherSim
    this._uTime.value = ws.realElapsedSec
    this._uWind.value.set(ws.weather.windVector.x, ws.weather.windVector.z)

    // Altitude-based LOD visibility
    const showGrass = alt < 1800 && distFromAnchor < 2200
    const showTrees = alt < 14_000 && distFromAnchor < 18_000
    this._grassMesh.visible = showGrass
    this._treeTrunks.visible = showTrees
    this._treeCanopies.visible = showTrees
    if (this._vineyardMesh) this._vineyardMesh.visible = alt < 6500 && distFromAnchor < 8000

    // Re-evaluate Radial Terrain Horizon Culling whenever camera moves > 2 m or toggle flips
    const cullingEnabled = ws.toggles.horizonCulling
    const moved =
      Number.isNaN(this._lastCamX) ||
      Math.hypot(localPos.x - this._lastCamX, localPos.z - this._lastCamZ) > 2.0 ||
      cullingEnabled !== this._lastCullingEnabled

    if (showGrass && moved) {
      this._updateRadialHorizonCulling(localPos, ws.planet.sampleLocalHeight, cullingEnabled)
      this._lastCamX = localPos.x
      this._lastCamZ = localPos.z
      this._lastCullingEnabled = cullingEnabled
    }

    const total = this._clumps.length
    const vis = showGrass ? this._visibleCount : 0
    ws.flora.totalInstances = total
    ws.flora.visibleInstances = vis
    ws.flora.culledPercent = total > 0 ? Math.round(((total - vis) / total) * 100) : 0
  }

  getTelemetry() {
    const f = this.ctx?.worldState.flora
    const on = this.ctx?.worldState.toggles.horizonCulling
    if (!f) return {}
    return {
      'Horizon Cull': on ? `ON (${f.culledPercent}% culled)` : 'OFF',
      'Grass Tufts': `${f.visibleInstances.toLocaleString()} / ${f.totalInstances.toLocaleString()}`,
      'Habitat Zones': `${f.habitatZones} (Vineyard)`,
    }
  }

  dispose() {
    for (const m of [this._grassMesh, this._treeTrunks, this._treeCanopies, this._vineyardMesh]) {
      m?.geometry.dispose()
      m?.material.dispose()
    }
  }
}
