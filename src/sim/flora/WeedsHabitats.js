import * as THREE from 'three/webgpu'
import {
  Fn,
  clamp as tslClamp,
  cos,
  float,
  positionLocal,
  sin,
  uniform,
  vec3,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import { TAU, fbm2D, pcgHash } from '../../core/constants.js'
import { createPlantGeometry } from '../../vendor/weedsjs/geometry.js'

/**
 * Create a WebGPU TSL MeshStandardNodeMaterial that preserves WeedsJS linear-srgb
 * vertex colors and adds quadratic root-anchored wind sway driven by WeatherSim.
 */
function createWeedsWindMaterial(uTime, uWind, { maxHeight = 1.5, swayStrength = 0.026, roughness = 0.84 } = {}) {
  const mat = new THREE.MeshStandardNodeMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness,
    metalness: 0.0,
  })

  const hInv = float(1 / Math.max(0.2, maxHeight))
  const amp = float(swayStrength)

  mat.positionNode = Fn(() => {
    const hNorm = tslClamp(positionLocal.y.mul(hInv), 0.0, 1.0)
    const tipWeight = hNorm.mul(hNorm)
    const phase = uTime
      .mul(1.85)
      .add(positionLocal.x.mul(2.1))
      .add(positionLocal.z.mul(1.7))
      .add(positionLocal.y.mul(0.8))
    const gust = sin(phase).mul(0.55).add(cos(phase.mul(0.61)).mul(0.28)).add(0.45)
    const dx = uWind.x.mul(amp).mul(gust).mul(tipWeight)
    const dz = uWind.y.mul(amp).mul(gust).mul(tipWeight)
    return positionLocal.add(vec3(dx, float(0.0), dz))
  })()

  return mat
}

/**
 * WeedsHabitats:
 *  - Integrates the pure CPU geometry closure of WeedsJS (v0.15.0, MIT) to populate the
 *    local valley with instanced agricultural crops, hillside vineyards, shoreline reed beds,
 *    bramble hedgerow edges, and wildflower strips (`poppy`, `cornflower`, `chamomile`).
 *  - All instances sway with live `WeatherSim` wind via WebGPU TSL `positionNode` AND are
 *    occluded behind intervening hills via `worldState.flora.isHorizonOccluded(x, z, topY)`.
 */
export class WeedsHabitats extends Subsystem {
  constructor() {
    super({ id: 'habitats', label: 'WeedsJS Habitats', priority: 42 })
    this._batches = []
    this._zones = []
    this._group = null

    this._uTime = uniform(0)
    this._uWind = uniform(new THREE.Vector2(4, 2))
    this._dummy = new THREE.Object3D()

    this._lastHorizonVersion = -1
    this._totalInstances = 0
    this._visibleInstances = 0
  }

  async init(ctx) {
    this.ctx = ctx
    const { roots, worldState } = ctx
    const sampleH = worldState.planet.sampleLocalHeight

    const group = new THREE.Group()
    group.name = 'WeedsJSHabitats'
    this._group = group
    roots.localRoot.add(group)

    // 1. Sunlit Hillside Vineyard rows (terraced eastern slope)
    this._populateRowCropZone(sampleH, {
      id: 'hillside-vineyard',
      label: 'Vineyard',
      species: 'vineyard',
      lod: 'far',
      variants: [0, 1],
      centerX: 165,
      centerZ: -45,
      width: 68,
      depth: 54,
      rowSpacing: 4.8,
      plantSpacing: 3.4,
      yaw: 0.18,
      scaleMin: 0.92,
      scaleMax: 1.12,
      swayStrength: 0.008,
      plantOpts: { maturity: 0.88, growth: 0.96 },
      seedBase: 1000,
    })

    // 2. Sunflower Agricultural Plot
    this._populateRowCropZone(sampleH, {
      id: 'sunflower-plot',
      label: 'Sunflowers',
      species: 'sunflower',
      lod: 'far',
      variants: [0, 1],
      centerX: -95,
      centerZ: 35,
      width: 48,
      depth: 40,
      rowSpacing: 3.4,
      plantSpacing: 2.9,
      yaw: -0.14,
      scaleMin: 0.85,
      scaleMax: 1.2,
      swayStrength: 0.024,
      plantOpts: { maturity: 0.56, growth: 0.98 },
      seedBase: 2000,
    })

    // 3. Rapeseed Golden Crop Plot
    this._populateRowCropZone(sampleH, {
      id: 'rapeseed-plot',
      label: 'Rapeseed',
      species: 'rapeseed',
      lod: 'far',
      variants: [0, 1],
      centerX: 118,
      centerZ: 142,
      width: 44,
      depth: 38,
      rowSpacing: 2.7,
      plantSpacing: 2.5,
      yaw: 0.1,
      scaleMin: 0.9,
      scaleMax: 1.25,
      swayStrength: 0.028,
      plantOpts: { maturity: 0.48, growth: 0.96 },
      seedBase: 3000,
    })

    // 4. Golden Wheat Plot
    this._populateRowCropZone(sampleH, {
      id: 'wheat-plot',
      label: 'Wheat',
      species: 'wheat',
      lod: 'mid',
      variants: [0, 1],
      centerX: -118,
      centerZ: -78,
      width: 52,
      depth: 44,
      rowSpacing: 2.8,
      plantSpacing: 2.6,
      yaw: 0.25,
      scaleMin: 0.95,
      scaleMax: 1.32,
      swayStrength: 0.036,
      plantOpts: { maturity: 0.72, growth: 0.98 },
      seedBase: 4000,
    })

    // 5. Tidal Bay Shoreline Reed Beds (hugs real SW shoreline elevations 0.3m..6.5m)
    this._populateShorelineReeds(sampleH)

    // 6. Bramble Hedgerow Edges bordering the vineyard & crop fields
    this._populateBrambleEdges(sampleH)

    // 7. Wildflower Meadow Strips (poppy, cornflower, chamomile) around Street & Valley trails
    this._populateWildflowerStrips(sampleH)

    // Sync zone counts with shared flora blackboard & HorizonGrassSystem registry
    const floraSub = ctx.kernel.getSubsystem('flora')
    for (const z of this._zones) {
      floraSub?.registerHabitatZone?.(z)
    }

    this._totalInstances = this._batches.reduce((sum, b) => sum + b.instances.length, 0)
    this._visibleInstances = this._totalInstances
    worldState.flora.habitatZones = this._zones.length
    worldState.flora.culling.crops = {
      visible: this._visibleInstances,
      total: this._totalInstances,
      culled: 0,
    }
  }

  _addSpeciesBatch({ species, lod = 'far', variant = 0, plantOpts = {}, swayStrength = 0.024, instances }) {
    if (!instances || instances.length === 0) return
    try {
      const geo = createPlantGeometry(species, { lod, variant, ...plantOpts })
      if (!geo.index || geo.index.count === 0) {
        geo.dispose()
        return
      }

      const maxY = Math.max(0.4, geo.boundingBox ? geo.boundingBox.max.y : 1.2)
      const mat = createWeedsWindMaterial(this._uTime, this._uWind, {
        maxHeight: maxY,
        swayStrength,
        roughness: species === 'vineyard' ? 0.86 : 0.82,
      })

      const mesh = new THREE.InstancedMesh(geo, mat, instances.length)
      mesh.name = `Weeds_${species}_v${variant}`
      mesh.frustumCulled = false

      const tint = new THREE.Color()
      for (let i = 0; i < instances.length; i++) {
        const it = instances[i]
        it.topHeight = maxY * it.scale
        this._dummy.position.set(it.x, it.y, it.z)
        this._dummy.rotation.set(0, it.rotY, 0)
        this._dummy.scale.setScalar(it.scale)
        this._dummy.updateMatrix()
        mesh.setMatrixAt(i, this._dummy.matrix)

        const shade = 0.9 + it.tint * 0.2
        tint.setRGB(shade, shade, shade)
        mesh.setColorAt(i, tint)
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true

      this._group.add(mesh)
      this._batches.push({ species, mesh, instances, maxY })
    } catch (err) {
      console.warn(`[WeedsHabitats] Skipping species "${species}" v${variant}:`, err)
    }
  }

  _populateRowCropZone(sampleH, cfg) {
    const cosY = Math.cos(cfg.yaw)
    const sinY = Math.sin(cfg.yaw)
    const halfW = cfg.width * 0.5
    const halfD = cfg.depth * 0.5
    const buckets = cfg.variants.map(() => [])

    let idx = 0
    for (let rx = -halfW; rx <= halfW; rx += cfg.rowSpacing) {
      for (let rz = -halfD; rz <= halfD; rz += cfg.plantSpacing) {
        idx++
        const jx = (pcgHash(idx, 1, cfg.seedBase) - 0.5) * cfg.rowSpacing * 0.24
        const jz = (pcgHash(idx, 2, cfg.seedBase) - 0.5) * cfg.plantSpacing * 0.24
        const lx = rx + jx
        const lz = rz + jz
        const x = cfg.centerX + lx * cosY - lz * sinY
        const z = cfg.centerZ + lx * sinY + lz * cosY
        const y = sampleH(x, z)
        if (y < 4.5 || y > 125) continue

        const vIdx = Math.floor(pcgHash(idx, 3, cfg.seedBase) * buckets.length)
        const scale =
          cfg.scaleMin + pcgHash(idx, 4, cfg.seedBase) * (cfg.scaleMax - cfg.scaleMin)
        const rotY =
          cfg.species === 'vineyard'
            ? cfg.yaw + (pcgHash(idx, 5, cfg.seedBase) - 0.5) * 0.08
            : pcgHash(idx, 5, cfg.seedBase) * TAU
        buckets[vIdx].push({
          x,
          y,
          z,
          scale,
          rotY,
          tint: pcgHash(idx, 6, cfg.seedBase),
          topHeight: 1.5,
        })
      }
    }

    for (let v = 0; v < cfg.variants.length; v++) {
      this._addSpeciesBatch({
        species: cfg.species,
        lod: cfg.lod,
        variant: cfg.variants[v],
        plantOpts: cfg.plantOpts,
        swayStrength: cfg.swayStrength,
        instances: buckets[v],
      })
    }

    this._zones.push({
      id: cfg.id,
      kind: cfg.species,
      label: cfg.label,
      centerX: cfg.centerX,
      centerZ: cfg.centerZ,
      count: buckets.reduce((a, b) => a + b.length, 0),
    })
  }

  _populateShorelineReeds(sampleH) {
    const buckets = [[], []]
    let seed = 5000
    const target = 240
    let attempts = 0

    // Scan the SW tidal bay shoreline contour (0.3m .. 6.8m above MSL)
    while (buckets[0].length + buckets[1].length < target && attempts < 4500) {
      attempts++
      seed++
      const x = -1250 + pcgHash(seed, 1, 55) * 800
      const z = 520 + pcgHash(seed, 2, 55) * 820
      const y = sampleH(x, z)
      if (y < 0.35 || y > 6.8) continue

      // Cluster into natural wetland beds
      const bed = fbm2D(x * 0.015, z * 0.015, 2, 515)
      if (bed < 0.36) continue

      const vIdx = pcgHash(seed, 3, 55) > 0.5 ? 1 : 0
      buckets[vIdx].push({
        x,
        y: y - 0.06,
        z,
        scale: 0.95 + pcgHash(seed, 4, 55) * 0.65,
        rotY: pcgHash(seed, 5, 55) * TAU,
        tint: pcgHash(seed, 6, 55),
        topHeight: 2.1,
      })
    }

    for (let v = 0; v < 2; v++) {
      this._addSpeciesBatch({
        species: 'reeds',
        lod: 'mid',
        variant: v,
        plantOpts: { maturity: 0.42, growth: 0.95 },
        swayStrength: 0.044,
        instances: buckets[v],
      })
    }

    this._zones.push({
      id: 'tidal-bay-reeds',
      kind: 'reeds',
      label: 'Shoreline Reeds',
      centerX: -850,
      centerZ: 920,
      count: buckets[0].length + buckets[1].length,
    })
  }

  _populateBrambleEdges(sampleH) {
    const buckets = [[], []]
    // Hedgerow segments framing the vineyard, sunflower, and wheat fields
    const edges = [
      { x0: 126, z0: -76, x1: 204, z1: -76, count: 24 },
      { x0: 126, z0: -14, x1: 204, z1: -14, count: 24 },
      { x0: -124, z0: 60, x1: -66, z1: 60, count: 20 },
      { x0: -148, z0: -52, x1: -88, z1: -52, count: 20 },
      { x0: 90, z0: 118, x1: 146, z1: 118, count: 20 },
    ]

    let idx = 0
    for (const seg of edges) {
      for (let i = 0; i < seg.count; i++) {
        idx++
        const t = i / Math.max(1, seg.count - 1)
        const x = seg.x0 + (seg.x1 - seg.x0) * t + (pcgHash(idx, 1, 610) - 0.5) * 2.2
        const z = seg.z0 + (seg.z1 - seg.z0) * t + (pcgHash(idx, 2, 610) - 0.5) * 2.2
        const y = sampleH(x, z)
        if (y < 4.0) continue
        const vIdx = idx % 2
        buckets[vIdx].push({
          x,
          y,
          z,
          scale: 0.85 + pcgHash(idx, 3, 610) * 0.5,
          rotY: pcgHash(idx, 4, 610) * TAU,
          tint: pcgHash(idx, 5, 610),
          topHeight: 1.3,
        })
      }
    }

    for (let v = 0; v < 2; v++) {
      this._addSpeciesBatch({
        species: 'bramble',
        lod: 'far',
        variant: v,
        plantOpts: { maturity: 0.62, growth: 0.95 },
        swayStrength: 0.015,
        instances: buckets[v],
      })
    }

    this._zones.push({
      id: 'bramble-hedgerows',
      kind: 'bramble',
      label: 'Bramble Edges',
      centerX: 40,
      centerZ: 10,
      count: buckets[0].length + buckets[1].length,
    })
  }

  _populateWildflowerStrips(sampleH) {
    // Rich wildflower strips framing the Street overlook (40, 120) and valley paths
    const stripConfigs = [
      {
        species: 'poppy',
        anchors: [
          { cx: 48, cz: 105, rx: 28, rz: 16, n: 45 },
          { cx: 18, cz: 78, rx: 32, rz: 18, n: 45 },
          { cx: -25, cz: 120, rx: 35, rz: 20, n: 35 },
        ],
        seedBase: 7100,
      },
      {
        species: 'cornflower',
        anchors: [
          { cx: 34, cz: 92, rx: 26, rz: 16, n: 45 },
          { cx: 74, cz: 126, rx: 30, rz: 18, n: 45 },
          { cx: -40, cz: 82, rx: 34, rz: 20, n: 35 },
        ],
        seedBase: 7200,
      },
      {
        species: 'chamomile',
        anchors: [
          { cx: 56, cz: 132, rx: 26, rz: 18, n: 45 },
          { cx: 8, cz: 108, rx: 30, rz: 18, n: 45 },
          { cx: 92, cz: 82, rx: 32, rz: 20, n: 35 },
        ],
        seedBase: 7300,
      },
    ]

    let totalFlowers = 0
    for (const sc of stripConfigs) {
      const list = []
      let idx = 0
      for (const a of sc.anchors) {
        for (let i = 0; i < a.n; i++) {
          idx++
          const ang = pcgHash(idx, 1, sc.seedBase) * TAU
          const rad = Math.sqrt(pcgHash(idx, 2, sc.seedBase))
          const x = a.cx + Math.cos(ang) * rad * a.rx
          const z = a.cz + Math.sin(ang) * rad * a.rz
          const y = sampleH(x, z)
          if (y < 3.0 || y > 120) continue
          list.push({
            x,
            y,
            z,
            scale: 0.9 + pcgHash(idx, 3, sc.seedBase) * 0.55,
            rotY: pcgHash(idx, 4, sc.seedBase) * TAU,
            tint: pcgHash(idx, 5, sc.seedBase),
            topHeight: 0.85,
          })
        }
      }

      this._addSpeciesBatch({
        species: sc.species,
        lod: 'far',
        variant: 0,
        plantOpts: { maturity: 0.34, growth: 0.98 },
        swayStrength: 0.032,
        instances: list,
      })
      totalFlowers += list.length
    }

    this._zones.push({
      id: 'wildflower-strips',
      kind: 'wildflowers',
      label: 'Wildflower Strips',
      centerX: 35,
      centerZ: 105,
      count: totalFlowers,
    })
  }

  _applyHorizonCulling(worldState) {
    const isOccluded = worldState.flora.isHorizonOccluded
    const cullingEnabled = Boolean(worldState.toggles.horizonCulling)

    let visible = 0
    for (const batch of this._batches) {
      const { mesh, instances } = batch
      for (let i = 0; i < instances.length; i++) {
        const it = instances[i]
        const occluded = cullingEnabled && isOccluded(it.x, it.z, it.y + it.topHeight)
        if (!occluded) {
          visible++
          this._dummy.position.set(it.x, it.y, it.z)
          this._dummy.rotation.set(0, it.rotY, 0)
          this._dummy.scale.setScalar(it.scale)
        } else {
          this._dummy.position.set(it.x, it.y - 12, it.z)
          this._dummy.scale.set(0, 0, 0)
        }
        this._dummy.updateMatrix()
        mesh.setMatrixAt(i, this._dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }

    this._visibleInstances = visible
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const ws = worldState
    const alt = ws.camera.altitude
    const localPos = ws.camera.localPos
    const distFromAnchor = Math.hypot(localPos.x, localPos.z)

    // Live wind sync from WeatherSim
    this._uTime.value = ws.realElapsedSec
    this._uWind.value.set(ws.weather.windVector.x, ws.weather.windVector.z)

    const show = alt < 6500 && distFromAnchor < 8000
    if (this._group) this._group.visible = show

    if (show && ws.flora.horizonVersion !== this._lastHorizonVersion) {
      this._applyHorizonCulling(ws)
      this._lastHorizonVersion = ws.flora.horizonVersion
    }

    const vis = show ? this._visibleInstances : 0
    const culled = show ? this._totalInstances - vis : 0
    ws.flora.culling.crops = {
      visible: vis,
      total: this._totalInstances,
      culled,
    }
  }

  getTelemetry() {
    const c = this.ctx?.worldState.flora.culling.crops
    if (!c) return {}
    const pct = c.total > 0 ? Math.round((c.culled / c.total) * 100) : 0
    return {
      'Habitat Zones': `${this._zones.length} (Vineyard · Crops · Reeds · Flowers)`,
      'Visible Plants': `${c.visible.toLocaleString()} / ${c.total.toLocaleString()}`,
      'Horizon Culled': `${c.culled.toLocaleString()} (${pct}%)`,
    }
  }

  dispose() {
    for (const b of this._batches) {
      b.mesh.geometry.dispose()
      b.mesh.material.dispose()
    }
    this._batches.length = 0
  }
}
