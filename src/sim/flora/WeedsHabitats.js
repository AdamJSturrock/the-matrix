import * as THREE from 'three/webgpu'
import {
  Fn,
  clamp as tslClamp,
  cos,
  dot,
  float,
  length,
  max,
  positionGeometry,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import {
  R_EARTH,
  TAU,
  clamp,
  computeENUBasis,
  fbm2D,
  latLonAltToECEF,
  pcgHash,
  smoothstep as smoothstepJS,
} from '../../core/constants.js'
import { createPlantGeometry } from '../../vendor/weedsjs/geometry.js'

const REAL_EARTH_WEEDS_MAX_ALT = 1200
const REAL_EARTH_WEEDS_FADE_START = 850
const REAL_EARTH_WEEDS_MAX_DIST = 1400

const REAL_EARTH_WEEDS = [
  {
    species: 'poppy',
    lod: 'far',
    capacity: 260,
    swayStrength: 0.032,
    plantOpts: { maturity: 0.34, growth: 0.98 },
    scaleMin: 1.0,
    scaleMax: 1.65,
  },
  {
    species: 'cornflower',
    lod: 'far',
    capacity: 260,
    swayStrength: 0.032,
    plantOpts: { maturity: 0.34, growth: 0.98 },
    scaleMin: 1.0,
    scaleMax: 1.65,
  },
  {
    species: 'chamomile',
    lod: 'far',
    capacity: 260,
    swayStrength: 0.032,
    plantOpts: { maturity: 0.34, growth: 0.98 },
    scaleMin: 1.0,
    scaleMax: 1.65,
  },
  {
    species: 'bramble',
    lod: 'far',
    capacity: 220,
    swayStrength: 0.015,
    plantOpts: { maturity: 0.62, growth: 0.95 },
    scaleMin: 0.95,
    scaleMax: 1.55,
  },
  {
    species: 'reeds',
    lod: 'far',
    capacity: 220,
    swayStrength: 0.044,
    plantOpts: { maturity: 0.42, growth: 0.95 },
    scaleMin: 1.05,
    scaleMax: 1.75,
  },
]

/**
 * Create a WebGPU TSL MeshStandardNodeMaterial that preserves WeedsJS linear-srgb
 * vertex colors and adds quadratic root-anchored wind sway + coherent downwind
 * travelling gust-front waves driven by WeatherSim.
 */
function createWeedsWindMaterial(
  uTime,
  uWind,
  uGustStrength,
  {
    maxHeight = 1.5,
    swayStrength = 0.026,
    roughness = 0.84,
    uLocalEast = null,
    uLocalSouth = null,
  } = {},
) {
  const mat = new THREE.MeshStandardNodeMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness,
    metalness: 0.0,
  })

  const hInv = float(1 / Math.max(0.2, maxHeight))
  const amp = float(swayStrength)

  mat.positionNode = Fn(() => {
    // Use pre-instance `positionGeometry.y` so plant roots stay anchored on steep hillsides,
    // while post-instance `positionLocal` drives spatial gust fronts across the valley or park!
    const hNorm = tslClamp(positionGeometry.y.mul(hInv), 0.0, 1.0)
    const tipWeight = hNorm.mul(hNorm)

    const windLen = max(float(0.25), length(uWind))
    const windDirX = uWind.x.div(windLen)
    const windDirZ = uWind.y.div(windLen)

    const horizX = uLocalEast ? dot(positionLocal, uLocalEast) : positionLocal.x
    const horizZ = uLocalSouth ? dot(positionLocal, uLocalSouth) : positionLocal.z

    const alongWind = horizX.mul(windDirX).add(horizZ.mul(windDirZ))
    const acrossWind = horizZ.mul(windDirX).sub(horizX.mul(windDirZ))

    // Travelling gust-front wave envelope synced with ProcForest & WeatherSim
    const front1 = sin(alongWind.mul(0.075).add(acrossWind.mul(0.018)).sub(uTime.mul(1.35)))
    const front2 = sin(alongWind.mul(0.165).sub(acrossWind.mul(0.045)).sub(uTime.mul(2.15)))
    const gustCrest = smoothstep(-0.45, 0.85, front1.mul(0.6).add(front2.mul(0.4)))
    const gustEnvelope = float(0.62).add(
      gustCrest.mul(float(0.55).add(uGustStrength.mul(0.55))),
    )

    const phase = uTime
      .mul(1.95)
      .add(horizX.mul(2.1))
      .add(horizZ.mul(1.7))
      .add(positionGeometry.y.mul(0.9))
    const stemSway = sin(phase).mul(0.52).add(cos(phase.mul(0.61)).mul(0.26)).add(0.46)
    const gust = stemSway.mul(gustEnvelope)
    const dx = uWind.x.mul(amp).mul(gust).mul(tipWeight)
    const dz = uWind.y.mul(amp).mul(gust).mul(tipWeight)

    if (uLocalEast && uLocalSouth) {
      return positionLocal.add(uLocalEast.mul(dx)).add(uLocalSouth.mul(dz))
    }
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
    this._realGroup = null
    this._realPools = []

    this._uTime = uniform(0)
    this._uWind = uniform(new THREE.Vector2(4, 2))
    this._uGustStrength = uniform(0.35)
    this._uLocalEast = uniform(new THREE.Vector3(1, 0, 0))
    this._uLocalSouth = uniform(new THREE.Vector3(0, 0, 1))
    this._dummy = new THREE.Object3D()

    this._lastHorizonVersion = -1
    this._totalInstances = 0
    this._visibleInstances = 0

    // Real-Earth park wildflower / bramble / coastal reed streaming state
    this._realAnchorECEF = { x: 0, y: 0, z: 0 }
    this._lastCitySiteVersion = -1
    this._lastRealSyncECEF = null
    this._lastRealAltFade = -1
    this._realTotalInstances = 0
    this._realVisibleInstances = 0
    this._realSpeciesActive = 0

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
    group.name = 'WeedsJSHabitats'
    this._group = group
    roots.localRoot.add(group)

    // Real-Earth park flora group lives directly on `scene` (since `roots.localRoot` is hidden in Real Earth mode)
    const realGroup = new THREE.Group()
    realGroup.name = 'WeedsJSRealEarthParks'
    realGroup.visible = false
    this._realGroup = realGroup
    scene.add(realGroup)
    this._initRealEarthPools()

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
      const mat = createWeedsWindMaterial(this._uTime, this._uWind, this._uGustStrength, {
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

  _initRealEarthPools() {
    const white = new THREE.Color(1, 1, 1)
    for (const cfg of REAL_EARTH_WEEDS) {
      try {
        const geo = createPlantGeometry(cfg.species, {
          lod: cfg.lod,
          variant: 0,
          ...cfg.plantOpts,
        })
        if (!geo.index || geo.index.count === 0) {
          geo.dispose()
          continue
        }
        const maxY = Math.max(0.4, geo.boundingBox ? geo.boundingBox.max.y : 1.2)
        const mat = createWeedsWindMaterial(this._uTime, this._uWind, this._uGustStrength, {
          maxHeight: maxY,
          swayStrength: cfg.swayStrength,
          roughness: 0.82,
          uLocalEast: this._uLocalEast,
          uLocalSouth: this._uLocalSouth,
        })

        const mesh = new THREE.InstancedMesh(geo, mat, cfg.capacity)
        mesh.name = `WeedsReal_${cfg.species}`
        mesh.frustumCulled = false
        mesh.count = 0
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        mesh.setColorAt(0, white)
        if (mesh.instanceColor) {
          mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
          mesh.instanceColor.needsUpdate = true
        }

        this._realGroup.add(mesh)
        this._realPools.push({
          ...cfg,
          mesh,
          maxY,
          count: 0,
        })
      } catch (err) {
        console.warn(`[WeedsHabitats] Skipping Real-Earth species "${cfg.species}":`, err)
      }
    }
  }

  _syncRealEarthParks(worldState, altFade) {
    const sites = worldState.cities?.parkSites
    if (!sites || sites.length === 0 || this._realPools.length === 0 || altFade <= 0.001) {
      for (const pool of this._realPools) {
        pool.count = 0
        pool.mesh.count = 0
      }
      this._realTotalInstances = sites?.length ?? 0
      this._realVisibleInstances = 0
      this._realSpeciesActive = 0
      return
    }

    const af = this.ctx.anchorFrame
    const camECEF = worldState.camera.ecef
    const camR = Math.hypot(camECEF.x, camECEF.y, camECEF.z) || R_EARTH
    const camDirX = camECEF.x / camR
    const camDirY = camECEF.y / camR
    const camDirZ = camECEF.z / camR
    const cosHorizon = R_EARTH / Math.max(R_EARTH + 1, camR)
    const sampleElev = worldState.planet.sampleRealElevation
    const maxDist2 = REAL_EARTH_WEEDS_MAX_DIST * REAL_EARTH_WEEDS_MAX_DIST

    this._realAnchorECEF.x = camECEF.x
    this._realAnchorECEF.y = camECEF.y
    this._realAnchorECEF.z = camECEF.z

    // Reset per-pool write cursors
    for (const pool of this._realPools) {
      pool.count = 0
    }

    const poolBySpecies = new Map()
    for (const p of this._realPools) poolBySpecies.set(p.species, p)
    const flowerSpecies = ['poppy', 'cornflower', 'chamomile']

    const tmpPos = this._tmpPos
    const tmpEast = this._tmpEast
    const tmpUp = this._tmpUp
    const tmpSouth = this._tmpSouth
    const tmpColor = this._tmpColor

    let visibleTotal = 0
    let candidateTotal = 0

    for (let i = 0; i < sites.length; i++) {
      const st = sites[i]
      // Ground flush onto live Terrarium DEM elevation
      const liveElev =
        typeof sampleElev === 'function' ? sampleElev(st.latDeg, st.lonDeg) : st.groundElev ?? 0
      if (liveElev < -0.25) continue
      const groundElev = Math.max(0, liveElev)
      const ecef = latLonAltToECEF(st.latDeg, st.lonDeg, groundElev - 0.03)

      const dx = ecef.x - camECEF.x
      const dy = ecef.y - camECEF.y
      const dz = ecef.z - camECEF.z
      const dist2 = dx * dx + dy * dy + dz * dz
      candidateTotal++
      if (dist2 > maxDist2) continue

      const sR = Math.hypot(ecef.x, ecef.y, ecef.z) || R_EARTH
      const dotCam = (ecef.x * camDirX + ecef.y * camDirY + ecef.z * camDirZ) / sR
      if (dotCam < cosHorizon - 0.004) continue

      // Classify site habitat -> coastal/riparian reeds, forest-edge bramble, or wildflower meadow
      const seed = Number.isFinite(st.seed) ? st.seed : 0.5
      let targetSpecies = 'poppy'
      if (st.nearWater || (groundElev >= 0.05 && groundElev <= 5.5 && seed < 0.45)) {
        targetSpecies = 'reeds'
      } else if (st.kind === 'forest' || seed > 0.78) {
        targetSpecies = 'bramble'
      } else {
        // Spatial flower patch clustering so parks show organic drifts of poppies, cornflowers & chamomile
        const patchIdx = Math.floor(
          pcgHash(Math.floor(st.latDeg * 2400), Math.floor(st.lonDeg * 2400), 917) * 3,
        ) % 3
        targetSpecies = flowerSpecies[patchIdx]
      }

      const pool = poolBySpecies.get(targetSpecies)
      if (!pool || pool.count >= pool.capacity) continue

      af.ecefToCameraRel(ecef, this._realAnchorECEF, tmpPos)
      const enu = computeENUBasis(st.latDeg, st.lonDeg)
      af.ecefDirToScene(enu.east, tmpEast).normalize()
      af.ecefDirToScene(enu.up, tmpUp).normalize()
      af.ecefDirToScene(
        { x: -enu.north.x, y: -enu.north.y, z: -enu.north.z },
        tmpSouth,
      ).normalize()

      const baseScale = pool.scaleMin + seed * (pool.scaleMax - pool.scaleMin)
      const scale = baseScale * altFade
      const rotY = Number.isFinite(st.rotY) ? st.rotY : seed * TAU
      const c = Math.cos(rotY) * scale
      const s = Math.sin(rotY) * scale
      const idx = pool.count
      const arr = pool.mesh.instanceMatrix.array
      const o = idx * 16

      arr[o + 0] = tmpEast.x * c - tmpSouth.x * s
      arr[o + 1] = tmpEast.y * c - tmpSouth.y * s
      arr[o + 2] = tmpEast.z * c - tmpSouth.z * s
      arr[o + 3] = 0

      arr[o + 4] = tmpUp.x * scale
      arr[o + 5] = tmpUp.y * scale
      arr[o + 6] = tmpUp.z * scale
      arr[o + 7] = 0

      arr[o + 8] = tmpEast.x * s + tmpSouth.x * c
      arr[o + 9] = tmpEast.y * s + tmpSouth.y * c
      arr[o + 10] = tmpEast.z * s + tmpSouth.z * c
      arr[o + 11] = 0

      arr[o + 12] = tmpPos.x
      arr[o + 13] = tmpPos.y
      arr[o + 14] = tmpPos.z
      arr[o + 15] = 1

      const shade = 0.88 + (st.tint ?? 0.5) * 0.24
      tmpColor.setRGB(shade, shade, shade)
      pool.mesh.setColorAt(idx, tmpColor)

      pool.count++
      visibleTotal++
    }

    let speciesActive = 0
    for (const pool of this._realPools) {
      pool.mesh.count = pool.count
      pool.mesh.instanceMatrix.needsUpdate = true
      if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true
      if (pool.count > 0) speciesActive++
    }

    this._realTotalInstances = Math.max(visibleTotal, candidateTotal)
    this._realVisibleInstances = visibleTotal
    this._realSpeciesActive = speciesActive
    this._lastRealSyncECEF = { x: camECEF.x, y: camECEF.y, z: camECEF.z }
    this._lastRealAltFade = altFade
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const ws = worldState
    const alt = ws.camera.altitude

    // Live wind & travelling gust-front sync from WeatherSim
    this._uTime.value = ws.realElapsedSec
    const wv = ws.weather.windVector
    this._uWind.value.set(wv?.x ?? 4, wv?.z ?? 2)
    this._uGustStrength.value = clamp(0.28 + (ws.weather.stormIndex ?? 0.12) * 0.72, 0.2, 1.0)

    if (ws.planet?.mode === 'real-earth') {
      if (this._group) this._group.visible = false

      const parkSites = ws.cities?.parkSites
      const hasParkSites = Boolean(parkSites && parkSites.length > 0)
      const altFade =
        alt >= REAL_EARTH_WEEDS_MAX_ALT
          ? 0.0
          : alt <= REAL_EARTH_WEEDS_FADE_START
            ? 1.0
            : 1.0 - smoothstepJS(REAL_EARTH_WEEDS_FADE_START, REAL_EARTH_WEEDS_MAX_ALT, alt)
      const showReal = Boolean(ws.toggles.cities) && alt < REAL_EARTH_WEEDS_MAX_ALT && hasParkSites

      const af = this.ctx.anchorFrame
      const camECEF = ws.camera.ecef
      const siteVersion = ws.cities?.siteVersion ?? -1

      if (showReal) {
        // Keep wind gust axes strictly horizontal in the camera's local curved-Earth tangent plane
        const camEnu = computeENUBasis(ws.camera.latDeg, ws.camera.lonDeg)
        af.ecefDirToScene(camEnu.east, this._uLocalEast.value).normalize()
        af.ecefDirToScene(
          { x: -camEnu.north.x, y: -camEnu.north.y, z: -camEnu.north.z },
          this._uLocalSouth.value,
        ).normalize()

        const camMoved =
          !this._lastRealSyncECEF ||
          Math.hypot(
            camECEF.x - this._lastRealSyncECEF.x,
            camECEF.y - this._lastRealSyncECEF.y,
            camECEF.z - this._lastRealSyncECEF.z,
          ) > 120.0
        const fadeChanged = Math.abs(altFade - this._lastRealAltFade) > 0.04

        if (siteVersion !== this._lastCitySiteVersion || camMoved || fadeChanged) {
          this._syncRealEarthParks(ws, altFade)
          this._lastCitySiteVersion = siteVersion
        }
      } else if (siteVersion !== this._lastCitySiteVersion && !hasParkSites) {
        this._syncRealEarthParks(ws, 0)
        this._lastCitySiteVersion = siteVersion
      }

      const activeReal = showReal && this._realVisibleInstances > 0
      if (this._realGroup) {
        this._realGroup.visible = activeReal
        if (activeReal) {
          af.ecefToCameraRel(this._realAnchorECEF, camECEF, this._realGroup.position)
        }
      }

      const vis = activeReal ? this._realVisibleInstances : 0
      const tot = showReal ? this._realTotalInstances : 0
      ws.flora.culling.crops = {
        visible: vis,
        total: tot,
        culled: Math.max(0, tot - vis),
      }
      return
    }

    // Procedural Tectonic Valley Mode (existing vineyard, crops, reeds, brambles & wildflowers preserved 100%)
    if (this._realGroup) this._realGroup.visible = false
    const localPos = ws.camera.localPos
    const distFromAnchor = Math.hypot(localPos.x, localPos.z)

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
    if (this.ctx?.worldState?.planet?.mode === 'real-earth') {
      return {
        'Habitat Zones': `${this._realSpeciesActive || this._realPools.length} Real-Earth (Poppy · Cornflower · Chamomile · Bramble · Reeds)`,
        'Visible Plants': `${c.visible.toLocaleString()} / ${c.total.toLocaleString()}`,
        'Horizon Culled': `${c.culled.toLocaleString()} (${pct}%)`,
      }
    }
    return {
      'Habitat Zones': `${this._zones.length} (Vineyard · Crops · Reeds · Flowers)`,
      'Visible Plants': `${c.visible.toLocaleString()} / ${c.total.toLocaleString()}`,
      'Horizon Culled': `${c.culled.toLocaleString()} (${pct}%)`,
    }
  }

  dispose() {
    for (const pool of this._realPools) {
      pool.mesh.geometry.dispose()
      pool.mesh.material.dispose()
    }
    this._realPools.length = 0
    if (this._realGroup) {
      this.ctx?.scene.remove(this._realGroup)
      this._realGroup = null
    }
    for (const b of this._batches) {
      b.mesh.geometry.dispose()
      b.mesh.material.dispose()
    }
    this._batches.length = 0
  }
}
