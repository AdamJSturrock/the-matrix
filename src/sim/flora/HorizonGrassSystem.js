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
import {
  FRUSTUM_GUARD_BAND,
  HeightCellCache,
  MARCH_STEPS,
  MAX_GRASS_INSTANCES,
  N_HORIZON_SECTORS,
  createHorizonState,
  extractCameraFrustumPlanes,
  isPointHorizonOccluded,
  packHorizonGrassRings,
  rebuildHorizonTable,
} from './horizonGrassRings.js'

const DEBUG_RAY_STRIDE = 5 // Draw radial sightline fan every 10° (36 rays)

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
 *  - World-Locked Concentric Camera-Following Grass & Wildflower Rings (`0..96 m` fine inner
 *    ring + `96..420 m` distance-thinned outer ring) with frustum + horizon occlusion culling
 *    and tight GPU instance compaction (`0 .. visibleCount - 1`) — zero swimming or yaw boiling!
 *  - Live 3D Horizon Debug Overlay (`toggles.horizonDebug`) drawing the 360° horizon ridge
 *    ring + radial sightline fan around the camera
 */
export class HorizonGrassSystem extends Subsystem {
  constructor() {
    super({ id: 'flora', label: 'Flora & Horizon Culler', priority: 40 })
    this._grassMesh = null
    this._localRoot = null
    this._debugGroup = null
    this._debugRing = null
    this._debugRays = null

    // Per-step running max slope table: horizonSlopes[az * MARCH_STEPS + step]
    this._horizonState = createHorizonState()
    this._horizonSlopes = this._horizonState.slopes
    this._ridgePoints = this._horizonState.ridgePoints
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
    this._uAltFade = uniform(1)

    // Spatial LRU height cache & reusable frustum buffers
    this._heightCache = new HeightCellCache()
    this._frustumPlanes = new Float64Array(24)
    this._lastFrustumPlanes = new Float64Array(24)
    this._hadFrustum = false
    this._boundIsHorizonOccluded = (x, z, topY) => this.isHorizonOccluded(x, z, topY)

    this._lastCamX = Number.NaN
    this._lastCamY = Number.NaN
    this._lastCamZ = Number.NaN
    this._lastGrassCamX = Number.NaN
    this._lastGrassCamY = Number.NaN
    this._lastGrassCamZ = Number.NaN
    this._lastCullingEnabled = null
    this._lastGrassCullingEnabled = null
    this._lastDebugEnabled = null
    this._wasShowingGrass = false

    this._visibleCount = 0
    this._candidateCount = 0
    this._culledCount = 0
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
    this._localRoot = roots.localRoot

    this._buildHorizonGrass(roots.localRoot, sampleH, worldState.camera?.localPos)
    this._buildHorizonDebugOverlay(roots.localRoot)

    // Expose shared radial terrain horizon occlusion query on the worldState blackboard
    worldState.flora.horizonSectors = N_HORIZON_SECTORS
    worldState.flora.horizonSteps = MARCH_STEPS
    worldState.flora.isHorizonOccluded = this._boundIsHorizonOccluded
    worldState.flora.culling.grass = {
      visible: this._visibleCount,
      total: this._candidateCount,
      culled: this._culledCount,
    }
    worldState.flora.totalInstances = this._candidateCount
    worldState.flora.visibleInstances = this._visibleCount
  }

  _buildHorizonGrass(parent, sampleH, initialCamPos) {
    const geo = createGrassTuftGeometry()

    // WebGPU TSL wind-bending grass material with smooth altitude tip scale fade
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
      return positionLocal.add(vec3(dx, float(0.0), dz)).mul(this._uAltFade)
    })()

    mat.colorNode = Fn(() => {
      const rootCol = vec3(0.09, 0.21, 0.07)
      const tipCol = vec3(0.28, 0.52, 0.16)
      return mix(rootCol, tipCol, uv().y)
    })()

    const mesh = new THREE.InstancedMesh(geo, mat, MAX_GRASS_INSTANCES)
    mesh.name = 'HorizonCulledGrass'
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)

    // Pre-allocate instanceColor attribute upfront so TSL compiles per-instance color multiplier
    mesh.setColorAt(0, new THREE.Color(1, 1, 1))
    if (mesh.instanceColor) {
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
    }
    mesh.count = 0

    this._grassMesh = mesh
    parent.add(mesh)

    // Populate initial world-locked concentric rings prior to first render()
    const startX = initialCamPos?.x ?? 15
    const startZ = initialCamPos?.z ?? 75
    this._packGrassRings(startX, startZ, sampleH, null, false)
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
   */
  _rebuildHorizonTable(camLocal, sampleH) {
    rebuildHorizonTable(this._horizonState, camLocal, sampleH)
    this._horizonCamX = this._horizonState.camX
    this._horizonCamY = this._horizonState.camY
    this._horizonCamZ = this._horizonState.camZ
  }

  /**
   * Shared Radial Terrain Horizon Occlusion query used by Grass, WeedsJS Habitats,
   * ProcThreeTree Forests, and CrowdSim agents.
   */
  isHorizonOccluded(x, z, topY) {
    this._horizonState.active = this._horizonActive
    this._horizonState.camX = this._horizonCamX
    this._horizonState.camY = this._horizonCamY
    this._horizonState.camZ = this._horizonCamZ
    return isPointHorizonOccluded(this._horizonState, x, z, topY)
  }

  _hasFrustumChanged(planes) {
    if (!planes) {
      if (this._hadFrustum) {
        this._hadFrustum = false
        return true
      }
      return false
    }
    if (!this._hadFrustum) {
      this._hadFrustum = true
      this._lastFrustumPlanes.set(planes)
      return true
    }

    const prev = this._lastFrustumPlanes
    for (let p = 0; p < 6; p++) {
      const off = p * 4
      if (
        Math.abs(planes[off] - prev[off]) > 0.006 ||
        Math.abs(planes[off + 1] - prev[off + 1]) > 0.006 ||
        Math.abs(planes[off + 2] - prev[off + 2]) > 0.006
      ) {
        prev.set(planes)
        return true
      }
    }
    return false
  }

  _packGrassRings(camX, camZ, sampleH, frustumPlanes, cullingEnabled) {
    const mesh = this._grassMesh
    if (!mesh) return

    const matrixAttr = mesh.instanceMatrix
    const colorAttr = mesh.instanceColor

    const { visibleCount, candidateTotal, culledCount } = packHorizonGrassRings({
      camX,
      camZ,
      sampleH,
      matrixArray: matrixAttr.array,
      colorArray: colorAttr ? colorAttr.array : null,
      maxInstances: MAX_GRASS_INSTANCES,
      frustumPlanes,
      guardBand: FRUSTUM_GUARD_BAND,
      cullingEnabled,
      isHorizonOccluded: this._boundIsHorizonOccluded,
      heightCache: this._heightCache,
    })

    mesh.count = visibleCount
    if (visibleCount > 0) {
      if (typeof matrixAttr.clearUpdateRanges === 'function') {
        matrixAttr.clearUpdateRanges()
      }
      if (typeof matrixAttr.addUpdateRange === 'function') {
        matrixAttr.addUpdateRange(0, visibleCount * 16)
      }
      matrixAttr.needsUpdate = true

      if (colorAttr) {
        if (typeof colorAttr.clearUpdateRanges === 'function') {
          colorAttr.clearUpdateRanges()
        }
        if (typeof colorAttr.addUpdateRange === 'function') {
          colorAttr.addUpdateRange(0, visibleCount * 3)
        }
        colorAttr.needsUpdate = true
      }
    }

    this._visibleCount = visibleCount
    this._candidateCount = candidateTotal
    this._culledCount = culledCount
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

    const ws = worldState
    const alt = ws.camera.altitude
    const localPos = ws.camera.localPos

    // Sync TSL wind & smooth altitude tip-fade (1,400 .. 1,800 m) uniforms
    this._uTime.value = ws.realElapsedSec
    this._uWind.value.set(ws.weather.windVector.x, ws.weather.windVector.z)

    let altFade = 1.0
    if (alt >= 1800) {
      altFade = 0.0
    } else if (alt > 1400) {
      const t = (alt - 1400) / 400
      altFade = 1.0 - t * t * (3.0 - 2.0 * t)
    }
    this._uAltFade.value = altFade

    // Altitude-based LOD visibility (skip invisible 0.5m grass above 420m in Real Earth mode!)
    const isRealEarth = ws.planet.mode === 'real-earth'
    const inHorizonRange = alt < (isRealEarth ? 1400 : 2400)
    const showGrass = alt < (isRealEarth ? 420 : 1800)
    if (this._grassMesh) {
      this._grassMesh.visible = showGrass
    }

    const cullingEnabled = Boolean(ws.toggles.horizonCulling)
    const debugEnabled = Boolean(ws.toggles.horizonDebug) && inHorizonRange
    this._horizonActive = cullingEnabled && inHorizonRange
    this._horizonState.active = this._horizonActive

    const moveThreshold = isRealEarth ? 4.5 : 2.0
    const horizonMoved =
      Number.isNaN(this._lastCamX) ||
      Math.hypot(localPos.x - this._lastCamX, localPos.z - this._lastCamZ) > moveThreshold ||
      Math.abs(localPos.y - this._lastCamY) > 2.5 ||
      cullingEnabled !== this._lastCullingEnabled ||
      debugEnabled !== this._lastDebugEnabled

    let horizonRebuilt = false
    if (inHorizonRange && horizonMoved) {
      if (cullingEnabled || debugEnabled) {
        this._rebuildHorizonTable(localPos, ws.planet.sampleLocalHeight)
        horizonRebuilt = true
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
    } else if (!inHorizonRange && this._lastCullingEnabled !== false) {
      this._horizonVersion++
      ws.flora.horizonVersion = this._horizonVersion
      this._lastCullingEnabled = false
    }

    if (showGrass) {
      this._grassMesh?.updateWorldMatrix?.(true, false)
      const planes = extractCameraFrustumPlanes(
        camera,
        this._grassMesh?.matrixWorld ?? this._localRoot?.matrixWorld ?? null,
        localPos,
        this._frustumPlanes,
      )

      const grassMoved =
        !this._wasShowingGrass ||
        horizonRebuilt ||
        cullingEnabled !== this._lastGrassCullingEnabled ||
        Number.isNaN(this._lastGrassCamX) ||
        Math.hypot(localPos.x - this._lastGrassCamX, localPos.z - this._lastGrassCamZ) > 0.75 ||
        Math.abs(localPos.y - this._lastGrassCamY) > 0.75

      const frustumChanged = this._hasFrustumChanged(planes)

      if (grassMoved || frustumChanged) {
        if (planes) {
          this._hadFrustum = true
          this._lastFrustumPlanes.set(planes)
        }
        this._packGrassRings(
          localPos.x,
          localPos.z,
          ws.planet.sampleLocalHeight,
          planes,
          this._horizonActive,
        )
        this._lastGrassCamX = localPos.x
        this._lastGrassCamY = localPos.y
        this._lastGrassCamZ = localPos.z
        this._lastGrassCullingEnabled = cullingEnabled
      }
    }
    this._wasShowingGrass = showGrass

    if (this._debugGroup) {
      this._debugGroup.visible = debugEnabled
    }

    // Update grass culling stats + compute combined total across grass, crops, trees, agents
    const gTotal = showGrass ? this._candidateCount : 0
    const gVis = showGrass ? this._visibleCount : 0
    const gCulled = showGrass ? this._culledCount : 0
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
      'Culled Breakdown': `G:${c.grass.culled} C:${c.crops?.culled ?? 0} T:${c.trees?.culled ?? 0} A:${c.agents?.culled ?? 0}`,
    }
  }

  dispose() {
    this._heightCache.clear()
    this._grassMesh?.geometry.dispose()
    this._grassMesh?.material.dispose()
    this._debugRing?.geometry.dispose()
    this._debugRing?.material.dispose()
    this._debugRays?.geometry.dispose()
    this._debugRays?.material.dispose()
  }
}
