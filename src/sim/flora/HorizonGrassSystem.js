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
  vec3,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import { TAU, fbm2D, pcgHash } from '../../core/constants.js'

const N_HORIZON_SECTORS = 180 // 2° azimuthal horizon buckets around camera
const MARCH_STEPS = 48 // Quadratic-spaced terrain height samples per radial ray
const HORIZON_MIN_DIST = 8 // Near clip for horizon marching (meters)
const HORIZON_MAX_DIST = 1800 // Covers grass, WeedsJS habitats, ProcForest, and CrowdSim
const HORIZON_SPAN = HORIZON_MAX_DIST - HORIZON_MIN_DIST
const DEBUG_RAY_STRIDE = 5 // Draw radial sightline fan every 10° (36 rays)

// Precomputed quadratic step distances (fine near camera, wide toward distant ridges)
const STEP_DISTANCES = new Float32Array(MARCH_STEPS)
for (let s = 0; s < MARCH_STEPS; s++) {
  const u = s / (MARCH_STEPS - 1)
  STEP_DISTANCES[s] = HORIZON_MIN_DIST + HORIZON_SPAN * u * u
}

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
 *  - High-resolution Grassworks-inspired Radial Terrain Horizon Culler
 *    (`180` azimuth sectors × `48` quadratic-spaced steps = 8,640 per-step running max slopes)
 *    that prevents distant ridges from falsely occluding closer hills, and shares
 *    `worldState.flora.isHorizonOccluded(x, z, topY)` with `WeedsHabitats`, `ProcForest`,
 *    and `CrowdSim`!
 *  - Live 3D Horizon Debug Overlay (`toggles.horizonDebug`) drawing the 360° horizon ridge
 *    ring + radial sightline fan around the camera
 *  - Organic PCG-hashed clumped grass & wildflower scatter with WebGPU TSL wind sway
 */
export class HorizonGrassSystem extends Subsystem {
  constructor() {
    super({ id: 'flora', label: 'Flora & Horizon Culler', priority: 40 })
    this._grassMesh = null
    this._debugGroup = null
    this._debugRing = null
    this._debugRays = null

    // Precomputed static clump descriptors for fast horizon-culling pass
    this._clumps = []

    // Per-step running max slope table: horizonSlopes[az * MARCH_STEPS + step]
    this._horizonSlopes = new Float32Array(N_HORIZON_SECTORS * MARCH_STEPS)
    this._ridgePoints = new Float32Array(N_HORIZON_SECTORS * 3)
    this._horizonActive = false
    this._horizonCamX = 0
    this._horizonCamY = 0
    this._horizonCamZ = 0
    this._horizonVersion = 0

    // Optional plug-in registries for external contributors
    this._treeFactory = null
    this._habitatZones = []

    this._uTime = uniform(0)
    this._uWind = uniform(new THREE.Vector2(4, 2))

    this._dummy = new THREE.Object3D()
    this._lastCamX = Number.NaN
    this._lastCamY = Number.NaN
    this._lastCamZ = Number.NaN
    this._lastCullingEnabled = null
    this._lastDebugEnabled = null
    this._visibleCount = 0
  }

  /** Optional plug-in hook for custom procedural forest factories. */
  registerTreeFactory(factoryFn) {
    this._treeFactory = factoryFn
  }

  /** Register an agricultural, vineyard, or wildflower habitat zone descriptor. */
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

    this._buildHorizonGrass(roots.localRoot, sampleH)
    this._buildHorizonDebugOverlay(roots.localRoot)

    // Expose shared radial terrain horizon occlusion query on the worldState blackboard
    worldState.flora.horizonSectors = N_HORIZON_SECTORS
    worldState.flora.horizonSteps = MARCH_STEPS
    worldState.flora.isHorizonOccluded = (x, z, topY) => this.isHorizonOccluded(x, z, topY)
    worldState.flora.culling.grass = {
      visible: this._clumps.length,
      total: this._clumps.length,
      culled: 0,
    }
    worldState.flora.totalInstances = this._clumps.length
    worldState.flora.visibleInstances = this._clumps.length
  }

  _buildHorizonGrass(parent, sampleH) {
    const targetCount = 5200
    const radius = 420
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

    // Organic PCG-hashed clumped scatter across valley meadows above shoreline
    const color = new THREE.Color()
    const clumps = []
    let seed = 101
    while (clumps.length < targetCount && seed < targetCount * 6) {
      seed++
      const r = Math.sqrt(pcgHash(seed, 1, 17)) * radius
      const theta = pcgHash(seed, 2, 17) * TAU
      const x = Math.cos(theta) * r + 15
      const z = Math.sin(theta) * r + 75

      const density = fbm2D(x * 0.018 + 3.1, z * 0.018 - 1.7, 3, 303)
      if (pcgHash(seed, 3, 17) > density * 1.18) continue

      const y = sampleH(x, z)
      if (y < 2.2 || y > 135) continue

      const scale = 0.7 + pcgHash(seed, 4, 17) * 1.25
      const rotY = pcgHash(seed, 5, 17) * TAU
      const isWildflower = pcgHash(seed, 6, 17) > 0.92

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

  _buildHorizonDebugOverlay(parent) {
    const group = new THREE.Group()
    group.name = 'HorizonDebugOverlay'
    group.visible = false

    // 360° horizon ridge silhouette ring (180 vertices)
    const ringGeo = new THREE.BufferGeometry()
    ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_HORIZON_SECTORS * 3), 3))
    const ringMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.92,
      depthTest: true,
    })
    const ring = new THREE.LineLoop(ringGeo, ringMat)
    ring.frustumCulled = false

    // Radial sightline fan rays from camera to dominant horizon crest per 10°
    const rayCount = Math.ceil(N_HORIZON_SECTORS / DEBUG_RAY_STRIDE)
    const rayGeo = new THREE.BufferGeometry()
    rayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rayCount * 2 * 3), 3))
    const rayMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.42,
      depthTest: true,
    })
    const rays = new THREE.LineSegments(rayGeo, rayMat)
    rays.frustumCulled = false

    group.add(ring, rays)
    parent.add(group)

    this._debugGroup = group
    this._debugRing = ring
    this._debugRays = rays
  }

  /**
   * Build the 180 × 48 per-step running max terrain slope horizon table around `camLocal`.
   * Each slot `horizonSlopes[az * MARCH_STEPS + step]` records the maximum intervening
   * terrain elevation slope encountered strictly up to `STEP_DISTANCES[step]`.
   */
  _rebuildHorizonTable(camLocal, sampleH) {
    const cx = camLocal.x
    const cy = camLocal.y
    const cz = camLocal.z
    this._horizonCamX = cx
    this._horizonCamY = cy
    this._horizonCamZ = cz

    const slopes = this._horizonSlopes
    const ridgePoints = this._ridgePoints

    for (let az = 0; az < N_HORIZON_SECTORS; az++) {
      const ang = (az / N_HORIZON_SECTORS) * TAU
      const dx = Math.cos(ang)
      const dz = Math.sin(ang)
      const rowOffset = az * MARCH_STEPS

      let runningMax = -1e9
      let bestX = cx + dx * HORIZON_MAX_DIST
      let bestY = cy
      let bestZ = cz + dz * HORIZON_MAX_DIST

      for (let step = 0; step < MARCH_STEPS; step++) {
        const dist = STEP_DISTANCES[step]
        const sx = cx + dx * dist
        const sz = cz + dz * dist
        const th = sampleH(sx, sz)
        const slope = (th - cy) / dist
        if (slope > runningMax) {
          runningMax = slope
          bestX = sx
          bestY = th
          bestZ = sz
        }
        slopes[rowOffset + step] = runningMax
      }

      ridgePoints[az * 3] = bestX
      ridgePoints[az * 3 + 1] = bestY + 1.8
      ridgePoints[az * 3 + 2] = bestZ
    }
  }

  /**
   * Shared Radial Terrain Horizon Occlusion query used by Grass, WeedsJS Habitats,
   * ProcThreeTree Forests, and CrowdSim agents.
   *
   * Tests whether the top of an object `(x, z, topY)` lies strictly below the intervening
   * terrain horizon silhouette in front of it. Tall trees peeking above a ridge remain visible!
   */
  isHorizonOccluded(x, z, topY) {
    if (!this._horizonActive) return false

    const dx = x - this._horizonCamX
    const dz = z - this._horizonCamZ
    const dist = Math.hypot(dx, dz)

    if (dist <= HORIZON_MIN_DIST + 4 || dist >= HORIZON_MAX_DIST) return false

    // Map distance back to the quadratic step strictly IN FRONT of this object
    const u = Math.sqrt((dist - HORIZON_MIN_DIST) / HORIZON_SPAN)
    const step = Math.floor(u * (MARCH_STEPS - 1)) - 1
    if (step < 0) return false

    let ang = Math.atan2(dz, dx)
    if (ang < 0) ang += TAU
    const fSector = (ang / TAU) * N_HORIZON_SECTORS
    const az0 = Math.floor(fSector) % N_HORIZON_SECTORS
    const az1 = (az0 + 1) % N_HORIZON_SECTORS

    // Conservative minimum across bracketing sectors prevents false edge popping
    const s0 = this._horizonSlopes[az0 * MARCH_STEPS + step]
    const s1 = this._horizonSlopes[az1 * MARCH_STEPS + step]
    const interveningSlope = s0 < s1 ? s0 : s1

    const objTopSlope = (topY - this._horizonCamY) / dist
    return objTopSlope < interveningSlope - 0.012
  }

  _updateGrassMatrices(cullingEnabled) {
    const clumps = this._clumps
    const mesh = this._grassMesh
    if (!mesh || clumps.length === 0) return

    let visible = 0
    for (let i = 0; i < clumps.length; i++) {
      const c = clumps[i]
      const occluded = cullingEnabled && this.isHorizonOccluded(c.x, c.z, c.y + c.scale * 0.85)

      if (!occluded) {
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

  _updateDebugOverlayGeometry() {
    if (!this._debugRing || !this._debugRays) return

    const ringPos = this._debugRing.geometry.attributes.position
    ringPos.array.set(this._ridgePoints)
    ringPos.needsUpdate = true

    const rayPos = this._debugRays.geometry.attributes.position
    const arr = rayPos.array
    const ox = this._horizonCamX
    const oy = this._horizonCamY - 0.8
    const oz = this._horizonCamZ

    let ptr = 0
    for (let az = 0; az < N_HORIZON_SECTORS; az += DEBUG_RAY_STRIDE) {
      arr[ptr++] = ox
      arr[ptr++] = oy
      arr[ptr++] = oz
      arr[ptr++] = this._ridgePoints[az * 3]
      arr[ptr++] = this._ridgePoints[az * 3 + 1]
      arr[ptr++] = this._ridgePoints[az * 3 + 2]
    }
    rayPos.needsUpdate = true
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
    const inValleyRange = alt < 2400 && distFromAnchor < 2600
    const showGrass = alt < 1800 && distFromAnchor < 2200
    this._grassMesh.visible = showGrass

    const cullingEnabled = Boolean(ws.toggles.horizonCulling)
    const debugEnabled = Boolean(ws.toggles.horizonDebug) && inValleyRange
    this._horizonActive = cullingEnabled && inValleyRange

    const moved =
      Number.isNaN(this._lastCamX) ||
      Math.hypot(localPos.x - this._lastCamX, localPos.z - this._lastCamZ) > 2.0 ||
      Math.abs(localPos.y - this._lastCamY) > 1.5 ||
      cullingEnabled !== this._lastCullingEnabled ||
      debugEnabled !== this._lastDebugEnabled

    if (inValleyRange && moved) {
      if (cullingEnabled || debugEnabled) {
        this._rebuildHorizonTable(localPos, ws.planet.sampleLocalHeight)
      }
      if (showGrass) {
        this._updateGrassMatrices(cullingEnabled)
      }
      if (debugEnabled) {
        this._updateDebugOverlayGeometry()
      }
      this._horizonVersion++
      ws.flora.horizonVersion = this._horizonVersion

      this._lastCamX = localPos.x
      this._lastCamY = localPos.y
      this._lastCamZ = localPos.z
      this._lastCullingEnabled = cullingEnabled
      this._lastDebugEnabled = debugEnabled
    } else if (!inValleyRange && this._lastCullingEnabled !== false) {
      this._horizonVersion++
      ws.flora.horizonVersion = this._horizonVersion
      this._lastCullingEnabled = false
    }

    if (this._debugGroup) {
      this._debugGroup.visible = debugEnabled
    }

    // Update grass culling stats + compute combined total across grass, crops, trees, agents
    const gTotal = this._clumps.length
    const gVis = showGrass ? this._visibleCount : 0
    const gCulled = showGrass ? gTotal - gVis : 0
    ws.flora.culling.grass = { visible: gVis, total: gTotal, culled: gCulled }

    const c = ws.flora.culling
    const combinedTotal =
      (c.grass?.total ?? 0) +
      (c.crops?.total ?? 0) +
      (c.trees?.total ?? 0) +
      (c.agents?.total ?? 0)
    const combinedCulled =
      (c.grass?.culled ?? 0) +
      (c.crops?.culled ?? 0) +
      (c.trees?.culled ?? 0) +
      (c.agents?.culled ?? 0)
    const combinedVis = Math.max(0, combinedTotal - combinedCulled)

    ws.flora.totalInstances = combinedTotal
    ws.flora.visibleInstances = combinedVis
    ws.flora.culledPercent =
      combinedTotal > 0 ? Math.round((combinedCulled / combinedTotal) * 100) : 0
  }

  getTelemetry() {
    const f = this.ctx?.worldState.flora
    const on = this.ctx?.worldState.toggles.horizonCulling
    if (!f) return {}
    const c = f.culling
    const totalCulled =
      (c.grass?.culled ?? 0) +
      (c.crops?.culled ?? 0) +
      (c.trees?.culled ?? 0) +
      (c.agents?.culled ?? 0)
    return {
      'Horizon Cull': on ? `ON · ${f.culledPercent}% (${totalCulled.toLocaleString()})` : 'OFF',
      'Horizon Grid': `${f.horizonSectors} az × ${f.horizonSteps} steps`,
      'Grass Tufts': `${c.grass.visible.toLocaleString()} / ${c.grass.total.toLocaleString()}`,
      'Culled Breakdown': `G:${c.grass.culled} C:${c.crops.culled} T:${c.trees.culled} A:${c.agents.culled}`,
    }
  }

  dispose() {
    this._grassMesh?.geometry.dispose()
    this._grassMesh?.material.dispose()
    this._debugRing?.geometry.dispose()
    this._debugRing?.material.dispose()
    this._debugRays?.geometry.dispose()
    this._debugRays?.material.dispose()
  }
}
