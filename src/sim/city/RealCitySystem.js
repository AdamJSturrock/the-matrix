import * as THREE from 'three/webgpu'
import {
  Fn,
  If,
  abs,
  attribute,
  cameraPosition,
  clamp,
  cos,
  cross,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  mod,
  normalLocal,
  normalWorld,
  normalWorldGeometry,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  transformNormalToView,
  uniform,
  varying,
  vec2,
  vec3,
} from 'three/tsl'
import { PbfReader } from 'pbf'
import { VectorTile, classifyRings } from '@mapbox/vector-tile'
import { Earcut } from 'three/src/extras/Earcut.js'
import { Subsystem } from '../../core/Subsystem.js'
import {
  DEG2RAD,
  R_EARTH,
  TAU,
  clamp as clampJS,
  computeENUBasis,
  fbm2D,
  latLonAltToECEF,
  smoothstep as smoothstepJS,
} from '../../core/constants.js'
import {
  CITY_FACADE_CONSTANTS,
  evalCrownGlassNormalTSL,
  evalInteriorRoomTSL,
  evalMasonryWeatheringTSL,
} from './cityFacadeTSL.js'
import { StreetlightLod, VIIRS_HANDOFF_M } from './streetlightLod.js'
import { createCityFacadeAtlas } from './cityFacadeAtlas.js'
import {
  buildStreetlightGlowGeometry,
  buildStreetlightPoleGeometry,
  createStreetlightGlowMaterial,
  createStreetlightPoleMaterial,
  extractStreetlightSites,
} from './streetscapeProps.js'
import {
  SPECIES_BIRCH,
  SPECIES_BROADLEAF,
  SPECIES_CONIFER,
  pointInAnyPolyUV,
  pointNearAnyRoadUV,
} from '../vegetation/RealForestSystem.js'
import {
  createFallbackShoreTexture,
  createShoreTexture,
  createSierraCityWaterMaterial,
  getSierraWaterRuntime,
} from '../water/sierraWaterTSL.js'
import { buildSierraShoreField, classifyWaterKind } from '../water/sierraShoreField.js'

const CITY_ZOOM = 14
const MAX_MERC_LAT = 85.05112878
const MAX_VERTS_PER_MESH = 60_000
const MAX_TREES_PER_TILE = 350
const MAX_PROC_TREES_PER_TILE = 280
const MAX_PARK_SITES_PER_TILE = 180
const MAX_LAMPS_PER_TILE = 44
const LAMP_POOL_CAPACITY = 360
const LAMP_MAX_ALTITUDE_M = 1_200
const LAMP_MAX_DIST_M = 850
const LAMP_REBUILD_MOVE_M = 85
const SIERRA_SHORE_MAX_ALT_M = 4_000
const MAX_MINIMAP_ROADS = 300
const MAX_MINIMAP_BUILDINGS = 150
const SIDEWALK_WIDTH_M = 2.2
const CURB_HEIGHT_M = 0.14
const CURB_BEVEL_M = 0.08
const BRIDGE_PARAPET_HEIGHT_M = 0.92
const BRIDGE_PARAPET_WIDTH_M = 0.34
const ROAD_SUBDIV_METERS = 36.0
const DEM_PROBE_UVS = [
  [0.5, 0.5],
  [0.2, 0.2],
  [0.8, 0.2],
  [0.2, 0.8],
  [0.8, 0.8],
]
const TILE_TEMPLATE =
  /^https:\/\/tiles\.openfreemap\.org\/planet\/[a-z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/i

const ROAD_WIDTHS = {
  motorway: 14,
  trunk: 11,
  primary: 11,
  secondary: 8,
  tertiary: 6,
  minor: 5.5,
  residential: 5.5,
  living_street: 5.0,
  service: 2.4,
  pedestrian: 2.4,
  footway: 2.4,
  path: 2.4,
}

const ROAD_TIERS = {
  path: 0.0,
  footway: 0.0,
  pedestrian: 0.0,
  service: 0.0,
  living_street: 0.0,
  residential: 0.0,
  minor: 0.0,
  tertiary: 0.05,
  secondary: 0.35,
  primary: 0.7,
  trunk: 0.78,
  motorway: 1.0,
}

const ROAD_PRIORITIES = {
  motorway: 0,
  trunk: 1,
  primary: 2,
  secondary: 3,
  tertiary: 4,
  minor: 5,
  residential: 6,
  living_street: 7,
  pedestrian: 8,
  service: 9,
  footway: 10,
  path: 11,
}

const SIDEWALK_ROAD_CLASSES = new Set([
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'minor',
  'living_street',
])

const PEDESTRIAN_PAVER_CLASSES = new Set([
  'footway',
  'path',
  'pedestrian',
  'service',
])

const LANDCOVER_TREE_CLASSES = new Set([
  'wood',
  'forest',
  'grass',
  'crop',
  'farmland',
  'wetland',
  'scrub',
])
const LANDCOVER_TREE_SUBCLASSES = new Set([
  'park',
  'wood',
  'forest',
  'garden',
  'recreation_ground',
  'cemetery',
  'grass',
  'farmland',
  'vineyard',
  'orchard',
  'meadow',
  'allotments',
  'wetland',
  'scrub',
  'crop',
  'marsh',
  'bog',
  'reedbed',
  'heath',
  'grassland',
])
const LANDUSE_PARK_CLASSES = new Set([
  'park',
  'meadow',
  'grass',
  'cemetery',
  'recreation_ground',
  'garden',
  'village_green',
  'orchard',
  'allotments',
  'farmland',
  'vineyard',
  'residential',
])
const NATURAL_TREE_CLASSES = new Set([
  'wood',
  'forest',
  'scrub',
  'heath',
  'grassland',
  'meadow',
  'park',
  'garden',
  'wetland',
])
const PAVED_LANDUSE_CLASSES = new Set([
  'industrial',
  'commercial',
  'retail',
  'railway',
  'quarry',
  'garages',
  'parking',
  'construction',
])
const ROAD_CLIP_WIDTHS = {
  motorway: 16,
  trunk: 13,
  primary: 12,
  secondary: 10,
  tertiary: 8,
  minor: 7,
  residential: 7,
  service: 5,
  rail: 6,
}

const GLASS_PALETTE = [
  [0.14, 0.24, 0.38], // Deep steel-blue glass
  [0.20, 0.34, 0.48], // Sky-blue curtain wall
  [0.14, 0.30, 0.30], // Emerald architectural glass
  [0.26, 0.33, 0.40], // Silver-slate aluminum glass
  [0.22, 0.28, 0.36], // Graphite reflective glass
  [0.30, 0.36, 0.42], // Crisp daylight chrome-glass
  [0.18, 0.32, 0.38], // Coastal teal tower glass
]

const MASONRY_PALETTE = [
  [0.54, 0.46, 0.37], // Warm sandstone
  [0.58, 0.34, 0.25], // European terracotta brick
  [0.64, 0.59, 0.50], // Travertine limestone
  [0.46, 0.43, 0.40], // Urban architectural concrete
  [0.62, 0.52, 0.40], // Ochre stucco
  [0.48, 0.29, 0.23], // Classic red-brown brick
  [0.58, 0.55, 0.50], // Warm Parisian ashlar stone
  [0.52, 0.47, 0.42], // Granite mid-rise
]

const TREE_FOLIAGE_PALETTE = [
  [0.08, 0.24, 0.08], // Deep emerald
  [0.06, 0.19, 0.08], // Rich alpine pine
  [0.14, 0.28, 0.09], // Sunlit olive-green
  [0.10, 0.26, 0.11], // Parkland canopy green
  [0.17, 0.27, 0.10], // Mediterranean cypress-olive
]

function latLonToTileXY(latDeg, lonDeg, z) {
  const n = 1 << z
  const lat = clampJS(latDeg, -MAX_MERC_LAT, MAX_MERC_LAT) * DEG2RAD
  const fx = ((lonDeg + 180) / 360) * n
  const fy = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) * 0.5) * n
  return {
    tx: ((Math.floor(fx) % n) + n) % n,
    ty: clampJS(Math.floor(fy), 0, n - 1),
  }
}

function tileUVToLatLon(z, tx, ty, u, v) {
  const n = 1 << z
  const lonDeg = ((tx + u) / n) * 360 - 180
  const mercY = Math.PI * (1 - (2 * (ty + v)) / n)
  const latDeg = (Math.atan(Math.sinh(mercY)) * 180) / Math.PI
  return { latDeg, lonDeg }
}

function hashSeed(a, b) {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453
  return s - Math.floor(s)
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

/** Parse valid OSM hex colour (#rrggbb or #rgb) into clamped linear RGB tuple, or null. */
function parseOsmHexColor(raw) {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  let r = 0
  let g = 0
  let b = 0
  if (/^#[0-9a-f]{6}$/i.test(s)) {
    r = parseInt(s.slice(1, 3), 16) / 255
    g = parseInt(s.slice(3, 5), 16) / 255
    b = parseInt(s.slice(5, 7), 16) / 255
  } else if (/^#[0-9a-f]{3}$/i.test(s)) {
    r = parseInt(s[1] + s[1], 16) / 255
    g = parseInt(s[2] + s[2], 16) / 255
    b = parseInt(s[3] + s[3], 16) / 255
  } else {
    return null
  }
  return [
    clampJS(srgbToLinear(r), 0.04, 0.86),
    clampJS(srgbToLinear(g), 0.04, 0.86),
    clampJS(srgbToLinear(b), 0.04, 0.86),
  ]
}

/** Pick realistic architectural linear RGB color from OSM colour or height-aware palette. */
function pickBuildingColor(props, height, seed) {
  const osmCol = parseOsmHexColor(props.colour ?? props['building:colour'])
  if (osmCol) return osmCol
  const pal = height > 45 ? GLASS_PALETTE : MASONRY_PALETTE
  const idx = Math.floor(seed * pal.length) % pal.length
  const base = pal[idx]
  const jitter = 0.9 + hashSeed(seed * 73.1, height * 0.37) * 0.2
  return [
    clampJS(base[0] * jitter, 0.04, 0.86),
    clampJS(base[1] * jitter, 0.04, 0.86),
    clampJS(base[2] * jitter, 0.04, 0.86),
  ]
}

/** Ray-casting point-in-ring test in normalized tile UV space. */
function pointInRingUV(u, v, ring, invExtent) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x * invExtent
    const yi = ring[i].y * invExtent
    const xj = ring[j].x * invExtent
    const yj = ring[j].y * invExtent
    if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** Build a right-handed orthonormal local frame (right, up, fwd) in scene space from unit up. */
function buildRightHandedFrame(ux, uy, uz) {
  const rx = Math.abs(uy) < 0.9 ? 0 : 1
  const ry = Math.abs(uy) < 0.9 ? 1 : 0
  const rz = 0
  // right = normalize(ref x up)
  let rvx = ry * uz - rz * uy
  let rvy = rz * ux - rx * uz
  let rvz = rx * uy - ry * ux
  const rLen = Math.hypot(rvx, rvy, rvz) || 1
  rvx /= rLen
  rvy /= rLen
  rvz /= rLen
  // fwd = right x up (so right x up = fwd, fwd x right = up)
  const fvx = rvy * uz - rvz * uy
  const fvy = rvz * ux - rvx * uz
  const fvz = rvx * uy - rvy * ux
  return { rvx, rvy, rvz, fvx, fvy, fvz }
}

/**
 * RealCitySystem — Unified Living-Earth 3D Reconstruction Engine!
 *
 * Parses ALL 4 real OpenFreeMap vector layers from EVERY `z = 14` `.pbf` tile in ONE pass
 * (zero extra network requests!) and reconstructs them onto the curved 6,371 km Earth at exact
 * Float64 RTE coordinates with 4 shared WebGPU TSL PBR materials:
 *  1. AAA PBR 3D Buildings (`building`): real OSM hex colours, stepped rooftop mechanical crowns
 *     on towers > 40 m, sky-Fresnel glass reflection, dark mullions, ground AO, & glowing night windows.
 *  2. Real 3D Reflective Animated Water (`water`): Earcut-triangulated rivers/bays/lakes with
 *     dual-scrolling distance-attenuated 3D wave normals, Fresnel sky reflection, & solar sparkle.
 *  3. Real 3D Crisp Asphalt Roads & Bridges (`transportation`): mitered highway/arterial ribbons
 *     with raised bridge decks, micro-textured charcoal asphalt, dashed lane markings, & curbs.
 *  4. Real 3D Parks & Forests (`landcover` + `park`): deterministically scattered low-poly layered
 *     3D trees inside real park/forest polygons, grounded on live Terrarium elevation.
 */
export class RealCitySystem extends Subsystem {
  constructor() {
    super({ id: 'cities', label: 'Live 3D Cities', priority: 32 })
    this._group = null
    this._forestSystem = null
    this._buildingMat = null
    this._waterMat = null
    this._roadMat = null
    this._treeMat = null
    this._lampLod = null
    this._lampGroup = null
    this._lampPostGeo = null
    this._lampPostMat = null
    this._lampPostMesh = null
    this._lampGlowGeo = null
    this._lampGlowMat = null
    this._lampGlowMesh = null
    this._lampAnchorECEF = { x: 0, y: 0, z: 0 }
    this._lampActiveCount = 0
    this._lastLampSyncKey = ''
    this._tmpLampPos = new THREE.Vector3()
    this._tmpLampEast = new THREE.Vector3()
    this._tmpLampUp = new THREE.Vector3()
    this._tmpLampSouth = new THREE.Vector3()
    this._tiles = new Map() // key `${z}/${tx}/${ty}` -> record
    this._endpointPromise = null
    this._inFlight = 0
    this._maxConcurrent = 3
    this._queue = []
    this._frameCounter = 0
    this._lastActiveSiteKey = ''
    this._siteRevisionCounter = 0
    this._minimapVersion = 0

    // Sierra water (lazy): per-tile materials & shore fields exist only after Sierra is selected
    this._sierraFallbackShore = null

    this._uSunDirECEF = uniform(new THREE.Vector3(0.5, 0.4, 0.7))
    this._uSunDirScene = uniform(new THREE.Vector3(0.5, 0.6, 0.4))
    this._uTime = uniform(0)
    this._uNightGlow = uniform(0)
    this._uBasisEast = uniform(new THREE.Vector3(1, 0, 0))
    this._uBasisUp = uniform(new THREE.Vector3(0, 1, 0))
    this._uBasisSouth = uniform(new THREE.Vector3(0, 0, 1))

    this.stats = {
      activeTiles: 0,
      buildingsRendered: 0,
      treesRendered: 0,
      roadSegsRendered: 0,
      waterTilesRendered: 0,
      sierraShoresReady: 0,
      streetlightsRendered: 0,
      streaming: 0,
    }
  }

  async init(ctx) {
    this.ctx = ctx
    this._group = new THREE.Group()
    this._group.name = 'RealCitySystemRoot'
    ctx.scene.add(this._group)

    const af = ctx.anchorFrame
    if (af) {
      this._uBasisEast.value.set(af.basis.east.x, af.basis.east.y, af.basis.east.z)
      this._uBasisUp.value.set(af.basis.up.x, af.basis.up.y, af.basis.up.z)
      this._uBasisSouth.value.set(af.south.x, af.south.y, af.south.z)
    }

    this._facadeAtlas = createCityFacadeAtlas()
    this._buildingMat = this._createSharedBuildingMaterial()
    this._waterMat = this._createSharedWaterMaterial()
    this._roadMat = this._createSharedRoadMaterial()
    this._treeMat = this._createSharedTreeMaterial()

    // Shared instanced streetlight pools (dark charcoal-steel poles + night warm glow halos)
    this._lampGroup = new THREE.Group()
    this._lampGroup.name = 'RealCityStreetlights'
    this._lampGroup.visible = false
    this._group.add(this._lampGroup)

    this._lampPostGeo = buildStreetlightPoleGeometry()
    this._lampPostMat = createStreetlightPoleMaterial()
    this._lampPostMesh = new THREE.InstancedMesh(this._lampPostGeo, this._lampPostMat, LAMP_POOL_CAPACITY)
    this._lampPostMesh.name = 'RealCityStreetlightPosts'
    this._lampPostMesh.frustumCulled = false
    this._lampPostMesh.castShadow = true
    this._lampPostMesh.receiveShadow = false
    this._lampPostMesh.count = 0
    this._lampGroup.add(this._lampPostMesh)

    this._lampGlowGeo = buildStreetlightGlowGeometry()
    this._lampGlowMat = createStreetlightGlowMaterial(this._uNightGlow)
    this._lampGlowMesh = new THREE.InstancedMesh(this._lampGlowGeo, this._lampGlowMat, LAMP_POOL_CAPACITY)
    this._lampGlowMesh.name = 'RealCityStreetlightGlows'
    this._lampGlowMesh.frustumCulled = false
    this._lampGlowMesh.castShadow = false
    this._lampGlowMesh.receiveShadow = false
    this._lampGlowMesh.count = 0
    this._lampGlowMesh.visible = false
    this._lampGroup.add(this._lampGlowMesh)

    // Thirteen active tiles in the z14 diamond. Cluster positions are
    // camera-relative, unlike the independently anchored pole instances.
    this._lampLod = new StreetlightLod(13 * MAX_LAMPS_PER_TILE, this._uNightGlow)
    this._group.add(this._lampLod.mesh)

    const ws = ctx.worldState
    if (!ws.cities) {
      ws.cities = {
        treeSites: [],
        parkSites: [],
        tileMasks: new Map(),
        siteVersion: 0,
        maskVersion: 0,
        procTreesActive: false,
        realForestActive: false,
        minimapData: { version: 0, roads: [], buildings: [] },
      }
    } else {
      if (!Array.isArray(ws.cities.treeSites)) ws.cities.treeSites = []
      if (!Array.isArray(ws.cities.parkSites)) ws.cities.parkSites = []
      if (!(ws.cities.tileMasks instanceof Map)) ws.cities.tileMasks = new Map()
      if (typeof ws.cities.siteVersion !== 'number') ws.cities.siteVersion = 0
      if (typeof ws.cities.maskVersion !== 'number') ws.cities.maskVersion = 0
      if (typeof ws.cities.procTreesActive !== 'boolean') ws.cities.procTreesActive = false
      if (typeof ws.cities.realForestActive !== 'boolean') ws.cities.realForestActive = false
      if (!ws.cities.minimapData) ws.cities.minimapData = { version: 0, roads: [], buildings: [] }
    }
  }

  /** Optional direct link to RealForestSystem for synchronized frame uniform & mask handoff. */
  setForestSystem(forestSystem) {
    this._forestSystem = forestSystem ?? null
    if (this._forestSystem && this.ctx?.worldState?.cities) {
      this.ctx.worldState.cities.realForestActive = true
    }
  }

  // =========================================================================
  // 1. SHARED TSL MATERIALS (4 total globally -> zero compile stalls!)
  // =========================================================================

  _createSharedBuildingMaterial() {
    if (!this._facadeAtlas) {
      this._facadeAtlas = createCityFacadeAtlas()
    }
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.6,
      metalness: 0.24,
    })

    // aColor = linear RGB architectural color (from real OSM colour or height palette)
    // aMeta  = (buildingHeightM, localYAboveBaseM, surfaceType [0=wall, 0.35=crown, 1=roof], seed01)
    // aStyle = integer tile index (0..4 facade style, 6 flat roof, 7 standing-seam pitched roof)
    // aLocalXZ = (wallPerimeterMeters or roofLX, roofLZ)
    const vColor = varying(attribute('aColor', 'vec3'))
    const vMeta = varying(attribute('aMeta', 'vec4'))
    const vStyle = varying(attribute('aStyle', 'float'))
    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))
    const vLocalXZ = varying(attribute('aLocalXZ', 'vec2'))

    const atlasAlbedo = this._facadeAtlas.albedoMap
    const atlasNormal = this._facadeAtlas.normalMap
    const atlasOrm = this._facadeAtlas.ormMap
    const atlasEmissive = this._facadeAtlas.emissiveMap

    // Resolve exact atlas UV (4x2 grid of 512x512 tiles, 0.8% bleed-safe margin per cell!)
    const computeAtlasUV = Fn(() => {
      const hM = vMeta.x
      const yLocal = vMeta.y
      const surf = vMeta.z
      const isRoof = surf.greaterThan(0.65)
      const isStorefront = surf.lessThan(0.15).and(yLocal.greaterThanEqual(0.0)).and(yLocal.lessThan(5.2)).and(hM.greaterThan(7.5))

      const tileIdx = isRoof
        .select(vStyle, isStorefront.select(float(5.0), clamp(vStyle, 0.0, 4.0)))
        .toVar()

      const rawU = isRoof
        .select(fract(vLocalXZ.x.div(18.0)), isStorefront.select(fract(vLocalXZ.x.div(14.0)), fract(vLocalXZ.x.div(13.6))))
      const rawV = isRoof
        .select(fract(vLocalXZ.y.div(18.0)), isStorefront.select(clamp(yLocal.div(5.2), 0.0, 1.0), fract(max(float(0.0), yLocal.sub(5.2)).div(14.4))))

      // Inset 0.8% inside each 512x512 atlas cell so mipmaps/bilinear never bleed across neighbors!
      const uSafe = rawU.mul(0.984).add(0.008)
      const vSafe = rawV.mul(0.984).add(0.008)

      const col = mod(floor(tileIdx.add(0.5)), 4.0)
      const row = floor(floor(tileIdx.add(0.5)).div(4.0))
      const atlasU = col.add(uSafe).mul(0.25)
      const atlasV = float(1.0).sub(row).mul(0.5).add(vSafe.mul(0.5))
      return vec2(atlasU, atlasV)
    })

    // Transform planet radial up `vUnitDir` (ECEF) into Scene/World space
    const getSceneUpDir = Fn(() => {
      const uEcef = normalize(vUnitDir)
      const rawSceneUp = vec3(
        dot(uEcef, this._uBasisEast),
        dot(uEcef, this._uBasisUp),
        dot(uEcef, this._uBasisSouth),
      )
      return rawSceneUp.div(max(float(1e-5), length(rawSceneUp)))
    })

    // Hemisphere-aware poleward shaded aspect (+1 = damp shaded pole-facing stone, -1 = sun-bleached face)
    const getPolewardShadedAspect = Fn(([uDirScene, nWall]) => {
      const northAxisScene = vec3(
        this._uBasisEast.y,
        this._uBasisUp.y,
        this._uBasisSouth.y,
      )
      const horizNorth = northAxisScene.sub(uDirScene.mul(dot(northAxisScene, uDirScene)))
      const localNorth = horizNorth.div(max(float(1e-4), length(horizNorth)))
      const hemiSign = vUnitDir.y.greaterThanEqual(0.0).select(float(1.0), float(-1.0))
      return clamp(dot(nWall, localNorth).mul(hemiSign), -1.0, 1.0)
    })

    // Tangent-space baked PBR facade & roof normal map + per-pane Crown-Glass bowing (< 1,100 m)
    mat.normalNode = Fn(() => {
      const baseLocalN = normalize(normalLocal)
      const nOut = baseLocalN.toVar()
      const dist = cameraPosition.sub(positionWorld).length()

      If(dist.lessThan(1100.0), () => {
        const atlasUV = computeAtlasUV()
        const nTex = texture(atlasNormal, atlasUV).rgb.mul(2.0).sub(1.0)
        const nFade = float(1.0).sub(smoothstep(550.0, 1080.0, dist))

        // Orthonormal wall/roof tangent basis in scene space
        const uDir = getSceneUpDir()
        const rawT = cross(uDir, baseLocalN)
        const tLen = length(rawT)
        const fallbackAxis = abs(baseLocalN.y).lessThan(0.9).select(vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0))
        const T = tLen.greaterThan(0.01).select(rawT.div(max(float(1e-4), tLen)), normalize(cross(fallbackAxis, baseLocalN)))
        const B = normalize(cross(baseLocalN, T))

        const bumpScale = float(0.85).mul(nFade)
        const mappedN = normalize(
          baseLocalN
            .add(T.mul(nTex.x.mul(bumpScale)))
            .add(B.mul(nTex.y.mul(bumpScale))),
        )
        nOut.assign(mappedN)

        If(dist.lessThan(650.0).and(vMeta.z.lessThan(0.15)).and(vMeta.y.greaterThan(5.2)), () => {
          const hM = vMeta.x
          const yLocal = vMeta.y
          const seed = vMeta.w
          const tallT = smoothstep(38.0, 105.0, hM)
          const bayWidth = float(3.4)
          const floorIdx = floor(yLocal.div(3.6))
          const colIdx = floor(vLocalXZ.x.div(bayWidth))
          const winU = fract(vLocalXZ.x.div(bayWidth))
          const winV = fract(yLocal.div(3.6))
          const paneU = clamp(winU.sub(0.12).div(0.76), 0.0, 1.0)
          const paneV = clamp(winV.sub(0.18).div(0.68), 0.0, 1.0)
          const rawPane = smoothstep(0.12, 0.18, winU)
            .mul(smoothstep(0.88, 0.82, winU))
            .mul(smoothstep(0.18, 0.24, winV))
            .mul(smoothstep(0.86, 0.8, winV))
          nOut.assign(
            evalCrownGlassNormalTSL({
              nWall: nOut,
              uDir,
              paneU,
              paneV,
              floorIdx,
              colIdx,
              seed,
              inPane: rawPane,
              isRoof: float(0.0),
              tallT,
              camDistM: dist,
            }),
          )
        })
      })

      return transformNormalToView(nOut)
    })()

    mat.colorNode = Fn(() => {
      const hM = vMeta.x
      const yLocal = vMeta.y
      const surf = vMeta.z
      const seed = vMeta.w

      const isRoof = smoothstep(0.65, 0.9, surf)
      const isCrown = smoothstep(0.15, 0.3, surf).mul(float(1.0).sub(isRoof))
      const nonMainWall = smoothstep(0.15, 0.3, surf)
      const tallT = smoothstep(38.0, 105.0, hM)

      const viewToCam = cameraPosition.sub(positionWorld)
      const dist = viewToCam.length()
      const atlasUV = computeAtlasUV()

      // Sample real baked 2048x1024 PBR Architectural Facade & Roof Atlas!
      const texCol = texture(atlasAlbedo, atlasUV).rgb
      const orm = texture(atlasOrm, atlasUV).rgb
      const atlasAO = orm.r
      const atlasGlass = smoothstep(0.35, 0.65, orm.b).mul(float(1.0).sub(smoothstep(0.28, 0.55, orm.g)))

      // Subtle OSM building color tinting without washing out crisp brick/stone/curtain-wall texture detail
      const tintStrength = mix(float(0.32), float(0.22), atlasGlass)
      const osmTint = mix(vec3(1.0, 1.0, 1.0), clamp(vColor.mul(1.55), 0.38, 1.25), tintStrength)
      const baseAO = mix(float(0.62), float(1.0), smoothstep(0.0, 16.0, yLocal))

      const wallCol = texCol.mul(osmTint).mul(mix(float(0.55), float(1.0), atlasAO)).toVar()

      // Subtle sky Fresnel polish on glass panes (complementing real PMREM scene.environment IBL!)
      const viewDir = viewToCam.div(max(float(1e-4), dist))
      const nW = normalize(normalWorld)
      const ndv = clamp(dot(nW, viewDir), 0.0, 1.0)
      const fresnel = pow(float(1.0).sub(ndv), 3.2)
      const ndl = dot(normalize(vUnitDir), normalize(this._uSunDirECEF))
      const dayMask = smoothstep(-0.1, 0.25, ndl)
      const sunsetMask = pow(clamp(float(1.0).sub(abs(ndl.sub(0.04)).div(0.22)), 0.0, 1.0), 2.0)
      const skyDay = mix(vec3(0.42, 0.68, 0.96), vec3(0.98, 0.64, 0.36), sunsetMask.mul(0.62))
      const skyRefl = mix(vec3(0.04, 0.07, 0.14), skyDay, dayMask)

      // Close-range (< 1,100 m) weathering + 3D parallax interior rooms inside glass panes
      If(dist.lessThan(CITY_FACADE_CONSTANTS.MAX_DETAIL_DIST_M).and(surf.lessThan(0.2)), () => {
        const nWallGeo = normalize(normalWorldGeometry)
        const uDirScene = getSceneUpDir()
        const shadedAspect = getPolewardShadedAspect(uDirScene, nWallGeo)

        const weather = evalMasonryWeatheringTSL({
          hM,
          yLocal,
          colCoord: vLocalXZ.x,
          tallT,
          seed,
          shadedAspect,
          camDistM: dist,
          isRoof: nonMainWall,
        })
        wallCol.assign(wallCol.mul(mix(weather.tint, vec3(1.0, 1.0, 1.0), atlasGlass.mul(0.85))))

        If(atlasGlass.greaterThan(0.25).and(dist.lessThan(900.0)).and(yLocal.greaterThan(5.2)), () => {
          const floorIdx = floor(yLocal.div(3.6))
          const colIdx = floor(vLocalXZ.x.div(3.4))
          const winU = fract(vLocalXZ.x.div(3.4))
          const winV = fract(yLocal.div(3.6))
          const paneU = clamp(winU.sub(0.12).div(0.76), 0.0, 1.0)
          const paneV = clamp(winV.sub(0.18).div(0.68), 0.0, 1.0)
          const winHash = fract(sin(floorIdx.mul(17.3).add(colIdx.mul(31.7)).add(seed.mul(91.1))).mul(43758.5453))
          const room = evalInteriorRoomTSL({
            paneU,
            paneV,
            uDir: uDirScene,
            nWall: nWallGeo,
            viewRay: viewDir.negate(),
            tallT,
            roomHash: winHash,
            inPane: atlasGlass,
            isRoof: nonMainWall,
            camDistM: dist,
          })
          const interiorBlend = room.dayColor
            .mul(float(1.0).sub(clamp(fresnel.mul(0.85), 0.0, 0.85)))
            .add(wallCol.mul(0.45))
          wallCol.assign(mix(wallCol, interiorBlend, room.lodFade.mul(atlasGlass).mul(0.55)))
        })
      })

      // Add subtle parapet cornice band along top 1.1m of every building wall
      const topDist = max(float(0.0), hM.sub(yLocal))
      const parapetBand = smoothstep(1.35, 0.7, topDist).mul(float(1.0).sub(nonMainWall))
      const mainFacade = mix(wallCol.add(skyRefl.mul(fresnel).mul(atlasGlass).mul(0.55)), vColor.mul(0.68).add(vec3(0.12, 0.12, 0.12)), parapetBand.mul(0.55)).mul(baseAO)

      // Rooftop mechanical crown & HVAC equipment boxes: crisp louvered aluminum/steel
      const louver = smoothstep(0.22, 0.55, fract(yLocal.mul(2.1)))
      const crownCol = mix(vec3(0.32, 0.35, 0.39), vColor.mul(0.52), float(0.4)).mul(mix(float(0.78), float(1.08), louver))

      // Roofs directly use Tiles 6 & 7 from our baked PBR Atlas (tar-and-gravel / standing-seam zinc-slate!)
      const isPitched = smoothstep(6.5, 6.8, vStyle)
      const pitchedTint = mix(vec3(0.72, 0.76, 0.82), vec3(0.88, 0.56, 0.44), smoothstep(0.55, 0.85, seed))
      const roofCol = texCol.mul(mix(vec3(0.95, 0.95, 0.96), pitchedTint, isPitched)).mul(mix(float(0.65), float(1.0), atlasAO))

      const wallOrCrown = mix(mainFacade, crownCol, isCrown)
      return mix(wallOrCrown, roofCol, isRoof)
    })()

    mat.roughnessNode = Fn(() => {
      const surf = vMeta.z
      const isRoof = smoothstep(0.65, 0.9, surf)
      const isCrown = smoothstep(0.15, 0.3, surf).mul(float(1.0).sub(isRoof))
      const atlasUV = computeAtlasUV()
      const orm = texture(atlasOrm, atlasUV).rgb
      const texRough = clamp(orm.g, 0.08, 0.96)
      return mix(mix(texRough, float(0.56), isCrown), clamp(texRough, 0.38, 0.94), isRoof)
    })()

    mat.metalnessNode = Fn(() => {
      const surf = vMeta.z
      const isRoof = smoothstep(0.65, 0.9, surf)
      const isCrown = smoothstep(0.15, 0.3, surf).mul(float(1.0).sub(isRoof))
      const atlasUV = computeAtlasUV()
      const orm = texture(atlasOrm, atlasUV).rgb
      const texMetal = clamp(orm.b, 0.02, 0.88)
      return mix(mix(texMetal, float(0.38), isCrown), clamp(texMetal, 0.04, 0.55), isRoof)
    })()

    // Glowing PBR Atlas interiors + bright warm ground-floor retail storefronts + dusk/night city glow!
    mat.emissiveNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const sunDir = normalize(this._uSunDirECEF)
      const ndl = dot(uDir, sunDir)
      const nightMask = smoothstep(0.16, -0.06, ndl)
      const duskMask = smoothstep(0.24, -0.02, ndl)

      const hM = vMeta.x
      const yLocal = vMeta.y
      const surf = vMeta.z
      const seed = vMeta.w
      const nonMainWall = smoothstep(0.15, 0.3, surf)
      const mainWallMask = float(1.0).sub(nonMainWall)
      const tallT = smoothstep(38.0, 105.0, hM)

      const atlasUV = computeAtlasUV()
      const emitSample = texture(atlasEmissive, atlasUV).rgb

      const floorIdx = floor(yLocal.div(3.6))
      const colIdx = floor(vLocalXZ.x.div(3.4))
      const winHash = fract(sin(floorIdx.mul(17.3).add(colIdx.mul(31.7)).add(seed.mul(91.1))).mul(43758.5453))
      const floorHash = fract(sin(floorIdx.mul(23.7).add(seed.mul(57.3))).mul(43758.5453))
      const combined = mix(winHash, floorHash, tallT.mul(0.45))
      const isLit = smoothstep(0.38, 0.56, combined)

      // Ground-floor storefronts glow warmly even at dusk & late afternoon!
      const isStorefront = mainWallMask.mul(smoothstep(5.5, 4.7, yLocal)).mul(smoothstep(6.5, 8.5, hM))
      const storeGlow = emitSample.mul(isStorefront).mul(mix(float(0.18), float(2.1), duskMask))
      const upperGlow = emitSample.mul(float(1.0).sub(isStorefront)).mul(isLit).mul(mainWallMask).mul(nightMask).mul(1.85)

      const dayFill = vec3(0.035, 0.045, 0.06).mul(smoothstep(-0.1, 0.25, ndl))
      return dayFill.add(storeGlow).add(upperGlow)
    })()

    return mat
  }

  _createSharedWaterMaterial() {
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.1,
      metalness: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })

    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))
    const vWaterUV = varying(attribute('aWaterUV', 'vec2'))
    const vWaterClass = varying(attribute('aWaterClass', 'float'))

    // Helper: build distance-attenuated dual-scrolling 3D wave normal in local/scene space
    const buildWaveNormal = () => {
      const N = normalize(normalLocal)
      const refAxis = mix(vec3(0.0, 0.0, 1.0), vec3(1.0, 0.0, 0.0), smoothstep(0.85, 0.95, abs(N.z)))
      const T = normalize(cross(refAxis, N))
      const B = cross(N, T)

      const dist = cameraPosition.sub(positionWorld).length()
      const rippleFade = float(1.0).sub(smoothstep(120.0, 1800.0, dist))
      const chopFade = float(1.0).sub(smoothstep(450.0, 3800.0, dist))

      const t = this._uTime
      const wx = vWaterUV.x
      const wz = vWaterUV.y

      // Isotropic 6-direction non-collinear chop + capillary ripples (zero corduroy stripes!)
      const p1 = wx.mul(0.37).add(wz.mul(0.23)).add(t.mul(1.35))
      const p2 = wx.mul(-0.29).add(wz.mul(0.41)).add(t.mul(1.05))
      const p3 = wx.mul(0.83).add(wz.mul(-0.57)).add(t.mul(2.15))
      const p4 = wx.mul(-0.61).add(wz.mul(-0.79)).sub(t.mul(1.65))
      const p5 = wx.mul(0.14).add(wz.mul(-0.19)).add(t.mul(0.62))
      const p6 = wx.mul(-0.18).add(wz.mul(0.11)).sub(t.mul(0.51))

      const dhdx = cos(p1)
        .mul(0.22)
        .sub(cos(p2).mul(0.2))
        .add(cos(p3).mul(0.24))
        .sub(cos(p4).mul(0.18))
        .mul(0.034)
        .mul(rippleFade)
        .add(cos(p5).sub(cos(p6)).mul(0.011).mul(chopFade))

      const dhdz = cos(p1)
        .mul(0.18)
        .add(cos(p2).mul(0.25))
        .sub(cos(p3).mul(0.19))
        .sub(cos(p4).mul(0.22))
        .mul(0.034)
        .mul(rippleFade)
        .add(cos(p6).sub(cos(p5)).mul(0.011).mul(chopFade))

      return normalize(N.sub(T.mul(dhdx)).sub(B.mul(dhdz)))
    }

    mat.normalNode = Fn(() => transformNormalToView(buildWaveNormal()))()

    mat.colorNode = Fn(() => {
      const wN = buildWaveNormal()
      const viewDir = normalize(cameraPosition.sub(positionWorld))
      const ndv = clamp(dot(wN, viewDir), 0.0, 1.0)
      const fresnel = pow(float(1.0).sub(ndv), 3.8)

      const ndl = dot(normalize(vUnitDir), normalize(this._uSunDirECEF))
      const dayMask = smoothstep(-0.12, 0.24, ndl)
      const sunsetMask = pow(clamp(float(1.0).sub(abs(ndl.sub(0.03)).div(0.22)), 0.0, 1.0), 2.0)

      // Subtle broad wave color variation
      const t = this._uTime
      const swell = sin(vWaterUV.x.mul(0.055).add(vWaterUV.y.mul(0.048)).sub(t.mul(0.5))).mul(0.5).add(0.5)

      const deepNavy = vec3(0.012, 0.048, 0.125)
      const coastalTeal = vec3(0.025, 0.155, 0.215)
      const parkTeal = vec3(0.032, 0.195, 0.21)
      const bodyCol = mix(mix(deepNavy, coastalTeal, swell.mul(0.55)), parkTeal, vWaterClass.mul(0.65))

      const skyDay = mix(vec3(0.34, 0.58, 0.86), vec3(0.92, 0.52, 0.26), sunsetMask.mul(0.65))
      const skyRefl = mix(vec3(0.015, 0.035, 0.085), skyDay, dayMask)

      return mix(bodyCol, skyRefl, clamp(fresnel.mul(0.84).add(0.08), 0.0, 0.92))
    })()

    mat.roughnessNode = Fn(() => {
      const dist = cameraPosition.sub(positionWorld).length()
      return mix(float(0.08), float(0.24), smoothstep(260.0, 4200.0, dist))
    })()

    mat.emissiveNode = Fn(() => {
      const wN = buildWaveNormal()
      const viewDir = normalize(cameraPosition.sub(positionWorld))
      const sunScene = normalize(this._uSunDirScene)
      const ndl = dot(normalize(vUnitDir), normalize(this._uSunDirECEF))
      const dayLit = smoothstep(-0.02, 0.18, ndl)

      // Crisp sunlit wave sparkle (GGX-like tight + broad solar specular)
      const halfVec = normalize(viewDir.add(sunScene))
      const ndh = max(float(0.0), dot(wN, halfVec))
      const sparkleSharp = pow(ndh, 240.0).mul(1.85)
      const sparkleBroad = pow(ndh, 30.0).mul(0.2)
      const sunTint = vec3(1.0, 0.94, 0.82)
      const sunGlint = sunTint.mul(sparkleSharp.add(sparkleBroad)).mul(dayLit)

      // Subtle night skyline reflection shimmer
      const nightMask = smoothstep(0.08, -0.1, ndl)
      const ndv = clamp(dot(wN, viewDir), 0.0, 1.0)
      const fresnel = pow(float(1.0).sub(ndv), 3.2)
      const nightGlow = vec3(0.09, 0.11, 0.18).mul(fresnel).mul(nightMask).mul(0.55)

      return sunGlint.add(nightGlow)
    })()

    return mat
  }

  _createSharedRoadMaterial() {
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.86,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })

    // aRoadUV    = (uAcross [-1..+1] or [0..1] for sidewalks/curbs/parapets or metric U for plazas, distAlongMeters)
    // aRoadClass = (classTier [0..1], isBridge [0 or 1], surfaceType [0=asphalt, 1=sidewalk, 2=curb, 3=paver/plaza, 4=parapet])
    const vRoadUV = varying(attribute('aRoadUV', 'vec2'))
    const vRoadClass = varying(attribute('aRoadClass', 'vec3'))
    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))

    mat.colorNode = Fn(() => {
      const u = vRoadUV.x
      const absU = abs(u)
      const dM = vRoadUV.y
      const tier = vRoadClass.x
      const isBridge = vRoadClass.y
      const surf = vRoadClass.z

      const dist = cameraPosition.sub(positionWorld).length()
      const markFade = float(1.0).sub(smoothstep(500.0, 2200.0, dist))
      const grainFade = float(1.0).sub(smoothstep(120.0, 900.0, dist))
      const detailFade = float(1.0).sub(smoothstep(180.0, 1100.0, dist))

      // --- 0) Charcoal Asphalt Carriageway ---
      const grain = fract(sin(floor(u.mul(18.0)).mul(12.9898).add(floor(dM.mul(2.5)).mul(78.233))).mul(43758.5453))
      const asphaltBase = mix(vec3(0.072, 0.075, 0.082), vec3(0.115, 0.118, 0.126), grain.mul(grainFade).add(0.35))
      const tireWear = float(1.0).sub(smoothstep(0.18, 0.0, abs(absU.sub(0.44))).mul(0.14))
      const asphaltCol = asphaltBase.mul(tireWear).toVar()

      // Subtle gutter / asphalt shoulder band
      const curbMask = smoothstep(0.86, 0.95, absU)
      const gutterCol = mix(vec3(0.24, 0.24, 0.23), vec3(0.38, 0.39, 0.40), isBridge)
      asphaltCol.assign(mix(asphaltCol, gutterCol, curbMask))

      // Crisp dashed center line (amber/gold on major roads, crisp white/amber on smaller roads)
      const isMajor = smoothstep(0.45, 0.65, tier)
      const hasCenterLine = smoothstep(0.02, 0.08, tier)
      const dashCycle = fract(dM.div(9.0))
      const dashMask = smoothstep(0.28, 0.34, dashCycle).mul(smoothstep(0.84, 0.78, dashCycle))

      const centerBand = float(1.0).sub(smoothstep(0.025, 0.058, absU))
      const doubleCenter = float(1.0).sub(smoothstep(0.02, 0.045, abs(absU.sub(0.045))))
      const centerLine = mix(centerBand.mul(dashMask), doubleCenter, isMajor).mul(hasCenterLine)
      const centerCol = mix(vec3(0.88, 0.86, 0.78), vec3(0.92, 0.68, 0.14), isMajor)
      asphaltCol.assign(mix(asphaltCol, centerCol, centerLine.mul(markFade).mul(0.9)))

      // Dashed white multi-lane stripes on motorways / trunks / primaries
      const laneStripe = float(1.0).sub(smoothstep(0.018, 0.042, abs(absU.sub(0.48)))).mul(dashMask).mul(isMajor)
      asphaltCol.assign(mix(asphaltCol, vec3(0.86, 0.88, 0.9), laneStripe.mul(markFade).mul(0.75)))

      // Crisp white shoulder edge lines on highways
      const edgeLine = smoothstep(0.78, 0.81, absU).mul(smoothstep(0.86, 0.83, absU)).mul(isMajor)
      asphaltCol.assign(mix(asphaltCol, vec3(0.82, 0.84, 0.86), edgeLine.mul(markFade).mul(0.65)))

      // --- 1) Raised Concrete / Stone Sidewalk Top (+0.14 m, 2.2 m wide) ---
      const swU = clamp(u, 0.0, 1.0)
      const slabAlong = fract(dM.div(1.8))
      const slabAcross = fract(swU.mul(2.0))
      const jointAlong = float(1.0).sub(smoothstep(0.0, 0.045, slabAlong)).add(smoothstep(0.955, 1.0, slabAlong))
      const jointAcross = float(1.0).sub(smoothstep(0.0, 0.04, slabAcross)).add(smoothstep(0.96, 1.0, slabAcross))
      const slabJoint = clamp(jointAlong.add(jointAcross), 0.0, 1.0).mul(detailFade)
      const slabSeed = fract(sin(floor(dM.div(1.8)).mul(17.13).add(floor(swU.mul(2.0)).mul(43.71))).mul(43758.5453))
      const swBase = mix(vec3(0.41, 0.40, 0.38), vec3(0.50, 0.48, 0.45), slabSeed.mul(0.55).add(0.25))
      // Crisp stone curb lip highlight at street edge (swU ~ 0) and gentle shading at outer edge
      const curbLip = float(1.0).sub(smoothstep(0.0, 0.14, swU))
      const sidewalkCol = mix(swBase, vec3(0.54, 0.53, 0.51), curbLip.mul(0.35)).mul(float(1.0).sub(slabJoint.mul(0.24)))

      // --- 2) Vertical Granite / Concrete Curb Riser (0 -> +0.14 m) ---
      const curbBlock = fract(dM.div(1.15))
      const curbJoint = float(1.0).sub(smoothstep(0.0, 0.05, curbBlock)).mul(detailFade)
      const curbAO = mix(float(0.62), float(1.04), clamp(u, 0.0, 1.0))
      const curbRiserCol = vec3(0.34, 0.34, 0.33).mul(curbAO).mul(float(1.0).sub(curbJoint.mul(0.28)))

      // --- 3) Pedestrian Footways, Paths, Plazas & Service Stone Pavers ---
      const pRow = floor(dM.div(0.62))
      const stagger = mod(pRow, 2.0).mul(0.5)
      const pCol = floor(u.mul(1.8).add(stagger))
      const pU = fract(u.mul(1.8).add(stagger))
      const pV = fract(dM.div(0.62))
      const mortarU = float(1.0).sub(smoothstep(0.0, 0.075, pU)).add(smoothstep(0.925, 1.0, pU))
      const mortarV = float(1.0).sub(smoothstep(0.0, 0.075, pV)).add(smoothstep(0.925, 1.0, pV))
      const mortar = clamp(mortarU.add(mortarV), 0.0, 1.0).mul(detailFade)
      const paverHash = fract(sin(pRow.mul(23.17).add(pCol.mul(59.41))).mul(43758.5453))
      const paverBase = mix(vec3(0.37, 0.35, 0.32), vec3(0.49, 0.46, 0.41), paverHash)
      const paverCol = mix(paverBase, vec3(0.21, 0.20, 0.19), mortar.mul(0.45))

      // --- 4) Bridge-Deck Concrete Guardrails & Parapets ---
      const paraPanel = fract(dM.div(4.0))
      const paraJoint = float(1.0).sub(smoothstep(0.0, 0.035, paraPanel)).mul(detailFade)
      const paraHeight = clamp(u, 0.0, 1.0)
      const paraAO = mix(float(0.74), float(1.08), paraHeight)
      const parapetCol = vec3(0.50, 0.51, 0.52).mul(paraAO).mul(float(1.0).sub(paraJoint.mul(0.25)))

      // Select crisp surface channel (0=asphalt, 1=sidewalk, 2=curb, 3=paver, 4=parapet)
      const isSidewalk = smoothstep(0.5, 0.85, surf).mul(float(1.0).sub(smoothstep(1.15, 1.5, surf)))
      const isCurb = smoothstep(1.5, 1.85, surf).mul(float(1.0).sub(smoothstep(2.15, 2.5, surf)))
      const isPaver = smoothstep(2.5, 2.85, surf).mul(float(1.0).sub(smoothstep(3.15, 3.5, surf)))
      const isParapet = smoothstep(3.5, 3.85, surf)

      const outCol = asphaltCol.toVar()
      outCol.assign(mix(outCol, sidewalkCol, isSidewalk))
      outCol.assign(mix(outCol, curbRiserCol, isCurb))
      outCol.assign(mix(outCol, paverCol, isPaver))
      outCol.assign(mix(outCol, parapetCol, isParapet))
      return outCol
    })()

    mat.roughnessNode = Fn(() => {
      const surf = vRoadClass.z
      const isNonAsphalt = smoothstep(0.5, 0.85, surf)
      return mix(float(0.83), float(0.91), isNonAsphalt)
    })()

    mat.emissiveNode = Fn(() => {
      // Warm streetlight spill pools along roads, sidewalks, and pedestrian walkways at dusk & night
      const ndl = dot(normalize(vUnitDir), normalize(this._uSunDirECEF))
      const nightMask = max(smoothstep(0.1, -0.08, ndl), this._uNightGlow.mul(0.85))
      const tier = vRoadClass.x
      const surf = vRoadClass.z
      const dM = vRoadUV.y
      const isParapet = smoothstep(3.5, 3.85, surf)
      // Synchronize warm pool cadence (~42 m lamp spacing -> 2*pi/42 ≈ 0.1496 rad/m)
      const lampPulse = pow(sin(dM.mul(0.15)).mul(0.5).add(0.5), 2.8)
      const streetWeight = mix(tier.mul(0.65).add(0.28), float(0.12), isParapet)
      return vec3(0.24, 0.16, 0.065).mul(lampPulse).mul(streetWeight).mul(nightMask)
    })()

    return mat
  }

  _createSharedTreeMaterial() {
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.82,
      metalness: 0.02,
    })

    // aColor    = per-vertex linear RGB bark or emerald/olive/pine foliage color
    // aTreeMeta = (isFoliage [0=bark, 1=canopy], crownHeight01 [0=base..1=apex])
    const vColor = varying(attribute('aColor', 'vec3'))
    const vTreeMeta = varying(attribute('aTreeMeta', 'vec2'))
    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))

    mat.colorNode = Fn(() => {
      const isFoliage = vTreeMeta.x
      const h01 = vTreeMeta.y

      // Canopy vertical AO (deeper emerald inside/underneath, brighter sunlit tips)
      const canopyAO = mix(float(0.66), float(1.16), h01)
      const shade = mix(float(1.0), canopyAO, isFoliage)

      // Subtle organic leaf cluster modulation fading with distance
      const dist = cameraPosition.sub(positionWorld).length()
      const leafFade = float(1.0).sub(smoothstep(180.0, 1400.0, dist))
      const dapple = sin(positionWorld.x.mul(1.7).add(positionWorld.z.mul(1.9)))
        .mul(cos(positionWorld.y.mul(2.1)))
        .mul(0.08)
        .mul(leafFade)
        .mul(isFoliage)

      return vColor.mul(shade.add(dapple))
    })()

    mat.roughnessNode = Fn(() => mix(float(0.94), float(0.76), vTreeMeta.x))()

    mat.emissiveNode = Fn(() => {
      // Gentle daytime canopy subsurface translucency so parks look lush, not dark plastic
      const ndl = dot(normalize(vUnitDir), normalize(this._uSunDirECEF))
      const dayLit = smoothstep(-0.05, 0.3, ndl)
      const isFoliage = vTreeMeta.x
      const h01 = vTreeMeta.y
      return vec3(0.035, 0.075, 0.022).mul(isFoliage).mul(h01.mul(0.7).add(0.3)).mul(dayLit)
    })()

    return mat
  }

  // =========================================================================
  // 2. TILE STREAMING & LIFECYCLE
  // =========================================================================

  async _resolveOpenFreeMapEndpoint() {
    if (!this._endpointPromise) {
      this._endpointPromise = fetch('https://tiles.openfreemap.org/planet', {
        mode: 'cors',
        credentials: 'omit',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((meta) => {
          const tpl = Array.isArray(meta?.tiles) ? meta.tiles[0] : null
          if (typeof tpl === 'string' && TILE_TEMPLATE.test(tpl)) {
            return tpl.slice(0, tpl.indexOf('{z}'))
          }
          return null
        })
        .catch(() => null)
    }
    const root = await this._endpointPromise
    if (!root) this._endpointPromise = null
    return root
  }

  _sampleTileDemState(tx, ty, ws) {
    const sampleZoom = ws?.planet?.sampleRealElevationWithZoom
    const sampleElev = ws?.planet?.sampleRealElevation
    const hasZoomApi = typeof sampleZoom === 'function'
    const probeElevs = new Float32Array(DEM_PROBE_UVS.length)
    let minZoom = hasZoomApi ? Infinity : -1

    for (let i = 0; i < DEM_PROBE_UVS.length; i++) {
      const [u, v] = DEM_PROBE_UVS[i]
      const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
      if (hasZoomApi) {
        const res = sampleZoom(ll.latDeg, ll.lonDeg)
        const elev = Number.isFinite(res?.elev)
          ? res.elev
          : Number.isFinite(res?.elevation)
            ? res.elevation
            : sampleElev
              ? sampleElev(ll.latDeg, ll.lonDeg)
              : 0
        const z = Number.isFinite(res?.zoom) ? res.zoom : 0
        probeElevs[i] = elev
        if (z < minZoom) minZoom = z
      } else {
        probeElevs[i] = sampleElev ? sampleElev(ll.latDeg, ll.lonDeg) : 0
      }
    }

    if (!Number.isFinite(minZoom)) minZoom = 0
    return { minZoom, probeElevs, hasZoomApi }
  }

  _requestTile(tx, ty, dist2) {
    const key = `${CITY_ZOOM}/${tx}/${ty}`
    let rec = this._tiles.get(key)
    if (rec) {
      rec.lastUsedFrame = this._frameCounter
      rec.priority = dist2
      return rec
    }
    const midLL = tileUVToLatLon(CITY_ZOOM, tx, ty, 0.5, 0.5)
    const centerECEF = latLonAltToECEF(midLL.latDeg, midLL.lonDeg, 0)
    rec = {
      key,
      tx,
      ty,
      centerECEF,
      status: 'queued',
      priority: dist2,
      lastUsedFrame: this._frameCounter,
      group: null,
      buildingMesh: null,
      waterMesh: null,
      roadMesh: null,
      treeMesh: null,
      buildingCount: 0,
      treeCount: 0,
      roadSegCount: 0,
      hasWater: false,
      rawBytes: null,
      midGround: 0,
      builtDemVersion: -1,
      builtDemZoom: -1,
      probeElevs: null,
      rebuiltWithDem: false,
      treeSites: null,
      parkSites: null,
      lampSites: null,
      minimapRoads: null,
      minimapBuildings: null,
      tileMask: null,
      siteRevision: 0,
      waterShape: null,
      sierraWater: null,
      shoreTex: null,
      shoreFailed: false,
    }
    this._tiles.set(key, rec)
    this._queue.push(rec)
    return rec
  }

  _pumpQueue() {
    if (this._inFlight >= this._maxConcurrent || this._queue.length === 0) return
    this._queue.sort((a, b) => a.priority - b.priority)
    while (this._inFlight < this._maxConcurrent && this._queue.length > 0) {
      const rec = this._queue.shift()
      if (!rec || rec.status !== 'queued' || !this._tiles.has(rec.key)) continue
      if (rec.lastUsedFrame < this._frameCounter - 6) {
        this._tiles.delete(rec.key)
        continue
      }
      this._fetchTile(rec)
    }
  }

  async _fetchTile(rec) {
    rec.status = 'loading'
    this._inFlight++
    try {
      const root = await this._resolveOpenFreeMapEndpoint()
      if (!root || !this._tiles.has(rec.key)) {
        rec.status = 'failed'
        return
      }
      const res = await fetch(`${root}${rec.key}.pbf`, {
        mode: 'cors',
        credentials: 'omit',
      })
      if (!res.ok) {
        rec.status = 'empty'
        return
      }
      const bytes = await res.arrayBuffer()
      if (!this._tiles.has(rec.key)) return
      if (bytes.byteLength > 5_500_000) {
        rec.status = 'empty'
        return
      }

      const rawBytes = new Uint8Array(bytes)
      const ws = this.ctx.worldState
      const demState = this._sampleTileDemState(rec.tx, rec.ty, ws)
      const built = this._buildUnifiedTile(rawBytes, rec.tx, rec.ty)
      if (!built) {
        rec.status = 'empty'
        return
      }

      const tileGroup = new THREE.Group()
      tileGroup.name = `RealCityTile_${rec.key}`
      tileGroup.visible = false
      this._group.add(tileGroup)
      rec.group = tileGroup

      this._attachBuiltGeometries(rec, built)
      rec.builtDemVersion = ws.planet.demVersion ?? 0
      rec.builtDemZoom = demState.minZoom
      rec.probeElevs = demState.probeElevs
      // Retain compact ~30 KB PBF buffer until high-res (>= z13) DEM has snapped this tile
      rec.rawBytes = demState.hasZoomApi && demState.minZoom >= 13 ? null : rawBytes
      rec.rebuiltWithDem = demState.hasZoomApi ? demState.minZoom >= 12 : Math.abs(built.midGround) > 0.01
      rec.siteRevision = ++this._siteRevisionCounter
      rec.status = 'ready'
    } catch {
      rec.status = 'failed'
    } finally {
      this._inFlight--
    }
  }

  _attachBuiltGeometries(rec, built) {
    const swapMesh = (field, geo, mat, name, castShadow, receiveShadow) => {
      if (geo) {
        if (rec[field]) {
          rec[field].geometry.dispose()
          rec[field].geometry = geo
        } else {
          const mesh = new THREE.Mesh(geo, mat)
          mesh.name = `${name}_${rec.key}`
          mesh.frustumCulled = false
          mesh.castShadow = castShadow
          mesh.receiveShadow = receiveShadow
          rec.group.add(mesh)
          rec[field] = mesh
        }
      } else if (rec[field]) {
        rec.group.remove(rec[field])
        rec[field].geometry.dispose()
        rec[field] = null
      }
    }

    swapMesh('buildingMesh', built.buildingGeo, this._buildingMat, 'RealBldg', true, true)
    swapMesh('waterMesh', built.waterGeo, this._waterMat, 'RealWater', false, false)
    swapMesh('roadMesh', built.roadGeo, this._roadMat, 'RealRoad', false, true)
    swapMesh('treeMesh', built.treeGeo, this._treeMat, 'RealTrees', true, true)
    if (
      rec.treeMesh &&
      (this.ctx?.worldState?.cities?.realForestActive || this.ctx?.worldState?.cities?.procTreesActive)
    ) {
      rec.treeMesh.visible = false
    }

    rec.centerECEF = built.centerECEF
    rec.midGround = built.midGround
    rec.buildingCount = built.buildingCount
    rec.treeCount = built.treeCount
    rec.roadSegCount = built.roadSegCount
    rec.hasWater = Boolean(built.waterGeo)
    // A DEM re-snap re-reads the same MVT polygons, so an existing Sierra shore field stays valid.
    rec.waterShape = built.waterShape || null
    rec.treeSites = built.treeSites || []
    rec.parkSites = built.parkSites || []
    rec.lampSites = built.lampSites || []
    rec.minimapRoads = built.minimapRoads || []
    rec.minimapBuildings = built.minimapBuildings || []
    rec.tileMask = built.tileMask || null
  }

  // --- Sierra water (lazy, per tile): material + shore/current field, built only when selected ---

  _createTileSierraWater(rec) {
    if (!this._sierraFallbackShore) this._sierraFallbackShore = createFallbackShoreTexture()
    const sw = createSierraCityWaterMaterial({
      sunDirECEF: this._uSunDirECEF,
      sunDirScene: this._uSunDirScene,
      nightGlow: this._uNightGlow,
      shoreTexture: rec.shoreTex || this._sierraFallbackShore,
    })
    const shape = rec.waterShape
    if (shape) sw.tileOrigin.value.set(shape.tileOffU, shape.tileOffV, 1 / Math.max(1, shape.tileMeters), 0)
    // Tile-local East/South in scene space so the bank-parallel current follows real geography
    const af = this.ctx.anchorFrame
    const mid = tileUVToLatLon(CITY_ZOOM, rec.tx, rec.ty, 0.5, 0.5)
    const enu = computeENUBasis(mid.latDeg, mid.lonDeg)
    af.ecefDirToScene(enu.east, sw.tileEast.value).normalize()
    af.ecefDirToScene({ x: -enu.north.x, y: -enu.north.y, z: -enu.north.z }, sw.tileSouth.value).normalize()
    return sw
  }

  _buildTileShoreTexture(rec, ws) {
    const shape = rec.waterShape
    if (!shape || shape.polygons.length === 0) return null
    const sampleElev = ws.planet?.sampleRealElevation
    const elevAtUV = sampleElev
      ? (u, v) => {
          const ll = tileUVToLatLon(CITY_ZOOM, rec.tx, rec.ty, u, v)
          return sampleElev(ll.latDeg, ll.lonDeg)
        }
      : null
    const field = buildSierraShoreField(shape.polygons, { tileMeters: shape.tileMeters, elevAtUV })
    return createShoreTexture(field.data, field.size)
  }

  /** Point a visible water mesh at the active style (cheap; no rasterization here). */
  _syncTileWaterStyle(rec, sierra, ws) {
    const mesh = rec.waterMesh
    if (!sierra) {
      if (mesh.material !== this._waterMat) mesh.material = this._waterMat
      return
    }
    if (!rec.sierraWater) rec.sierraWater = this._createTileSierraWater(rec)
    const sw = rec.sierraWater
    // Estuaries near sea level breathe with the live tide (shallows cover & uncover)
    const tideM = ws.astronomy?.tideMeters ?? 0
    const estuary = 1 - smoothstepJS(1.5, 5, rec.midGround ?? 0)
    sw.tileTide.value = tideM * estuary
    if (mesh.material !== sw.material) mesh.material = sw.material
  }

  /** Rasterize a tile's Sierra shore/current field once. Returns true if work was done. */
  _ensureTileShoreField(rec, ws) {
    if (rec.shoreTex || rec.shoreFailed || !rec.waterShape || !rec.sierraWater) return false
    try {
      rec.shoreTex = this._buildTileShoreTexture(rec, ws)
      if (rec.shoreTex) rec.sierraWater.shoreNode.value = rec.shoreTex
      else rec.shoreFailed = true
    } catch (err) {
      rec.shoreFailed = true
      console.warn('[RealCitySystem] Sierra shore field skipped for tile', rec.key, err)
    }
    return true
  }

  // =========================================================================
  // 3. SINGLE-PASS 4-LAYER MVT RECONSTRUCTION ENGINE
  // =========================================================================

  _buildUnifiedTile(bytes, tx, ty) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
    const vt = new VectorTile(new PbfReader(u8))
    const af = this.ctx.anchorFrame
    const basis = af.basis
    const south = af.south
    const ws = this.ctx.worldState
    const sampleElev = ws.planet.sampleRealElevation
    const tideM = ws.astronomy?.tideMeters ?? 0

    const midLL = tileUVToLatLon(CITY_ZOOM, tx, ty, 0.5, 0.5)
    const midGround = sampleElev ? sampleElev(midLL.latDeg, midLL.lonDeg) : 0
    const centerECEF = latLonAltToECEF(midLL.latDeg, midLL.lonDeg, midGround)

    const n = 1 << CITY_ZOOM
    const tileMeters = ((2 * Math.PI * R_EARTH) / n) * Math.max(0.22, Math.cos(midLL.latDeg * DEG2RAD))

    const ctxTile = {
      tx,
      ty,
      zoom: CITY_ZOOM,
      basis,
      south,
      sampleElev,
      tideM,
      midGround,
      centerECEF,
      tileMeters,
      procTreesActive: Boolean(ws.cities?.procTreesActive),
      realForestActive: Boolean(ws.cities?.realForestActive || this._forestSystem),
    }

    // Parse all real OpenFreeMap vector layers from the same VectorTile in ONE pass!
    const bldg = this._buildBuildingsGeo(vt.layers['building'], ctxTile)
    const water = this._buildWaterGeo(vt.layers['water'], ctxTile)
    const roads = this._buildRoadsGeo(vt.layers['transportation'], ctxTile)
    const lampSites = extractStreetlightSites(vt.layers['transportation'], ctxTile, MAX_LAMPS_PER_TILE)
    const trees = this._buildTreesGeo(
      vt.layers['landcover'],
      vt.layers['park'],
      vt.layers['landuse'],
      vt.layers['natural'],
      vt.layers['water'],
      vt.layers['building'],
      vt.layers['transportation'],
      vt.layers['aeroway'],
      bldg.count,
      ctxTile,
    )

    if (
      !bldg.geo &&
      !water.geo &&
      !roads.geo &&
      !trees.geo &&
      trees.treeSites.length === 0 &&
      trees.parkSites.length === 0 &&
      lampSites.length === 0 &&
      !trees.tileMask
    ) {
      return null
    }

    return {
      centerECEF,
      midGround,
      buildingGeo: bldg.geo,
      buildingCount: bldg.count,
      minimapBuildings: bldg.minimapBuildings || [],
      waterGeo: water.geo,
      waterShape: water.shape || null,
      roadGeo: roads.geo,
      roadSegCount: roads.segCount,
      minimapRoads: roads.minimapRoads || [],
      lampSites,
      treeGeo: trees.geo,
      treeCount: trees.count,
      treeSites: trees.treeSites,
      parkSites: trees.parkSites,
      tileMask: trees.tileMask,
    }
  }

  // --- Layer 1: AAA PBR 3D Buildings (OSM hex colour + stepped penthouse crowns) ---
  _buildBuildingsGeo(layer, t) {
    if (!layer || layer.length === 0) return { geo: null, count: 0, minimapBuildings: [] }

    const { tx, ty, basis, south, sampleElev, midGround, centerECEF, tileMeters } = t

    // Collect & prioritize tallest buildings first so skylines never clip out
    const features = []
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i)
      if (f.type !== 3) continue
      const props = f.properties
      if (props.hide_3d) continue
      const rawH = Number(props.render_height ?? props.height ?? 10)
      const baseH = Math.max(0, Number(props.render_min_height ?? props.min_height ?? 0))
      const height = Number.isFinite(rawH) && rawH > 0 ? clampJS(rawH, 5, 900) : 10
      if (height <= baseH + 1) continue
      // Skip thin disconnected elevated building:part slabs/skybridges (render_min_height > 3.5 m & thin span)
      // that float in mid-air across streets when OSM omits structural piers/columns!
      if (baseH > 3.5 && height - baseH < 16) continue
      features.push({ f, props, height, baseH })
    }
    if (features.length === 0) return { geo: null, count: 0, minimapBuildings: [] }
    features.sort((a, b) => b.height - a.height)

    const minimapBuildings = []

    const pos = []
    const nrm = []
    const col = []
    const meta = []
    const styleArr = []
    const unitDirs = []
    const localXZ = []
    const indices = []

    let vertCount = 0
    let buildingCount = 0

    const pushVert = (px, py, pz, nx, ny, nz, cr, cg, cb, hM, yLocal, surf, seed, styleIdx, ux, uy, uz, lx, lz) => {
      const id = vertCount++
      pos.push(px, py, pz)
      nrm.push(nx, ny, nz)
      col.push(cr, cg, cb)
      meta.push(hM, yLocal, surf, seed)
      styleArr.push(styleIdx)
      unitDirs.push(ux, uy, uz)
      localXZ.push(lx, lz)
      return id
    }

    const pickStyleIdx = (h, s, latDeg, lonDeg) => {
      const isEurope = lonDeg > -12 && lonDeg < 34 && latDeg > 35 && latDeg < 62
      if (h > 62) {
        if (s < 0.45) return 0 // Modern Blue-Silver Glass Curtain-Wall
        if (s < 0.75) return 1 // Dark Bronze / Obsidian Steel
        return 2 // Art-Deco Carved Limestone
      }
      if (h > 20) {
        if (isEurope) {
          if (s < 0.56) return 4 // European Haussmann Stone
          if (s < 0.8) return 3 // Brick / Brownstone
          return 2 // Limestone
        }
        if (s < 0.34) return 3 // Brick / Brownstone
        if (s < 0.58) return 2 // Art-Deco Limestone
        if (s < 0.8) return 0 // Glass Curtain-Wall
        return 1 // Dark Steel
      }
      if (isEurope) return s < 0.62 ? 4 : 3
      return s < 0.65 ? 3 : 4
    }

    const ecefToScene = (p) => [
      (p.x - centerECEF.x) * basis.east.x + (p.y - centerECEF.y) * basis.east.y + (p.z - centerECEF.z) * basis.east.z,
      (p.x - centerECEF.x) * basis.up.x + (p.y - centerECEF.y) * basis.up.y + (p.z - centerECEF.z) * basis.up.z,
      (p.x - centerECEF.x) * south.x + (p.y - centerECEF.y) * south.y + (p.z - centerECEF.z) * south.z,
    ]

    for (let fi = 0; fi < features.length; fi++) {
      if (vertCount > MAX_VERTS_PER_MESH - 24) break
      const { f, props, height, baseH } = features[fi]
      const extent = f.extent || 4096
      const polygons = classifyRings(f.loadGeometry())
      if (!polygons.length) continue

      const outer0 = polygons[0]?.[0]
      if (!outer0 || outer0.length < 3) continue
      let sumX = 0
      let sumY = 0
      for (let k = 0; k < outer0.length; k++) {
        sumX += outer0[k].x
        sumY += outer0[k].y
      }
      const cu = sumX / (outer0.length * extent)
      const cv = sumY / (outer0.length * extent)
      if (cu < -0.02 || cu > 1.02 || cv < -0.02 || cv > 1.02) continue

      const bLL = tileUVToLatLon(CITY_ZOOM, tx, ty, clampJS(cu, 0, 1), clampJS(cv, 0, 1))
      if (minimapBuildings.length < 48) {
        minimapBuildings.push({
          lat: bLL.latDeg,
          lon: bLL.lonDeg,
          h: Math.round(height),
        })
      }
      const centroidElev = Math.max(0, sampleElev ? sampleElev(bLL.latDeg, bLL.lonDeg) : midGround)
      let minGroundElev = centroidElev
      let maxGroundElev = centroidElev
      if (sampleElev) {
        let ringLen = outer0.length
        if (ringLen > 3 && outer0[0].x === outer0[ringLen - 1].x && outer0[0].y === outer0[ringLen - 1].y) {
          ringLen--
        }
        const stride = Math.max(1, Math.floor(ringLen / 8))
        for (let k = 0; k < ringLen; k += stride) {
          const vu = clampJS(outer0[k].x / extent, 0, 1)
          const vv = clampJS(outer0[k].y / extent, 0, 1)
          const vLL = tileUVToLatLon(CITY_ZOOM, tx, ty, vu, vv)
          const ve = Math.max(0, sampleElev(vLL.latDeg, vLL.lonDeg))
          if (ve < minGroundElev) minGroundElev = ve
          if (ve > maxGroundElev) maxGroundElev = ve
        }
      }
      // Roof sits at true street height (maxGroundElev); foundation always sinks 12m below lowest corner
      // (even for tall render_min_height upper tower parts whose lower podium may sit across a tile boundary)
      // so hillside buildings & stepped skyscraper setbacks NEVER float in mid-air!
      const roofBase = maxGroundElev
      const bottomElev = minGroundElev - 12.0
      const topElev = roofBase + height
      const yLocalBot = bottomElev - roofBase
      const yLocalTop = height
      const seed = hashSeed(tx * 13.7 + cu * 100, ty * 29.3 + cv * 100)
      const [cr, cg, cb] = pickBuildingColor(props, height, seed)
      const wallStyle = pickStyleIdx(height, seed, bLL.latDeg, bLL.lonDeg)
      const usePitchedRoof = height <= 17 && seed < 0.68 && polygons.length === 1 && polygons[0].length === 1
      const roofStyle = usePitchedRoof ? 7 : 6

      const cE = latLonAltToECEF(bLL.latDeg, bLL.lonDeg, roofBase)
      const cLen = Math.hypot(cE.x, cE.y, cE.z) || R_EARTH
      const ux = cE.x / cLen
      const uy = cE.y / cLen
      const uz = cE.z / cLen
      const upX = ux * basis.east.x + uy * basis.east.y + uz * basis.east.z
      const upY = ux * basis.up.x + uy * basis.up.y + uz * basis.up.z
      const upZ = ux * south.x + uy * south.y + uz * south.z

      for (let pi = 0; pi < polygons.length; pi++) {
        const rings = polygons[pi]
        const outer = rings[0]
        if (!outer || outer.length < 3) continue

        const flat2D = []
        const holeIndices = []
        const roofPts = []

        for (let ri = 0; ri < rings.length; ri++) {
          const ring = rings[ri]
          if (ring.length < 3) continue
          if (ri > 0) holeIndices.push(flat2D.length / 2)

          let len = ring.length
          if (len > 3 && ring[0].x === ring[len - 1].x && ring[0].y === ring[len - 1].y) {
            len--
          }
          if (len < 3) continue

          const ringTop = []
          const ringBot = []

          for (let k = 0; k < len; k++) {
            const u = ring[k].x / extent
            const v = ring[k].y / extent
            const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
            const bPt = ecefToScene(latLonAltToECEF(ll.latDeg, ll.lonDeg, bottomElev))
            const tPt = ecefToScene(latLonAltToECEF(ll.latDeg, ll.lonDeg, topElev))

            ringBot.push(bPt)
            ringTop.push(tPt)
            flat2D.push(u, v)
            roofPts.push([tPt[0], tPt[1], tPt[2], u * tileMeters, v * tileMeters])
          }

          // Extrude side walls with uniform metric perimeter distance for razor-sharp windows at any angle
          let perimM = 0
          for (let k = 0; k < len; k++) {
            if (vertCount + 4 > MAX_VERTS_PER_MESH) break
            const kn = (k + 1) % len
            const b0 = ringBot[k]
            const b1 = ringBot[kn]
            const t0 = ringTop[k]
            const t1 = ringTop[kn]

            const ex = b1[0] - b0[0]
            const ey = b1[1] - b0[1]
            const ez = b1[2] - b0[2]
            const edgeLen = Math.hypot(ex, ey, ez)
            const hx = t0[0] - b0[0]
            const hy = t0[1] - b0[1]
            const hz = t0[2] - b0[2]

            let nx = hy * ez - hz * ey
            let ny = hz * ex - hx * ez
            let nz = hx * ey - hy * ex
            const nLen = Math.hypot(nx, ny, nz) || 1
            nx /= nLen
            ny /= nLen
            nz /= nLen

            const u0 = perimM
            const u1 = perimM + edgeLen
            perimM = u1

            const v0 = pushVert(b0[0], b0[1], b0[2], nx, ny, nz, cr, cg, cb, height, yLocalBot, 0, seed, wallStyle, ux, uy, uz, u0, yLocalBot)
            const v1 = pushVert(b1[0], b1[1], b1[2], nx, ny, nz, cr, cg, cb, height, yLocalBot, 0, seed, wallStyle, ux, uy, uz, u1, yLocalBot)
            const v2 = pushVert(t1[0], t1[1], t1[2], nx, ny, nz, cr, cg, cb, height, yLocalTop, 0, seed, wallStyle, ux, uy, uz, u1, yLocalTop)
            const v3 = pushVert(t0[0], t0[1], t0[2], nx, ny, nz, cr, cg, cb, height, yLocalTop, 0, seed, wallStyle, ux, uy, uz, u0, yLocalTop)
            indices.push(v0, v2, v1, v0, v3, v2)
          }
        }

        // Roof: pitched/hip standing-seam roof on low-rise houses, or Earcut flat roof + HVAC units on commercial!
        let roofDone = false
        if (usePitchedRoof && pi === 0 && roofPts.length >= 4 && roofPts.length <= 10 && vertCount + roofPts.length * 3 <= MAX_VERTS_PER_MESH) {
          const peakH = 2.2 + seed * 2.4
          const peakPt = ecefToScene(latLonAltToECEF(bLL.latDeg, bLL.lonDeg, topElev + peakH))
          const pCount = roofPts.length
          for (let k = 0; k < pCount; k++) {
            const kn = (k + 1) % pCount
            const r0 = roofPts[k]
            const r1 = roofPts[kn]
            const e1x = r1[0] - r0[0], e1y = r1[1] - r0[1], e1z = r1[2] - r0[2]
            const e2x = peakPt[0] - r0[0], e2y = peakPt[1] - r0[1], e2z = peakPt[2] - r0[2]
            let fnx = e2y * e1z - e2z * e1y
            let fny = e2z * e1x - e2x * e1z
            let fnz = e2x * e1y - e2y * e1x
            const fLen = Math.hypot(fnx, fny, fnz) || 1
            fnx /= fLen; fny /= fLen; fnz /= fLen
            if (fnx * upX + fny * upY + fnz * upZ < 0) {
              fnx = -fnx; fny = -fny; fnz = -fnz
            }
            const a = pushVert(r0[0], r0[1], r0[2], fnx, fny, fnz, cr, cg, cb, height, yLocalTop, 1, seed, 7, ux, uy, uz, r0[3], r0[4])
            const b = pushVert(r1[0], r1[1], r1[2], fnx, fny, fnz, cr, cg, cb, height, yLocalTop, 1, seed, 7, ux, uy, uz, r1[3], r1[4])
            const c = pushVert(peakPt[0], peakPt[1], peakPt[2], fnx, fny, fnz, cr, cg, cb, height, yLocalTop + peakH, 1, seed, 7, ux, uy, uz, (r0[3] + r1[3]) * 0.5, (r0[4] + r1[4]) * 0.5 + peakH)
            indices.push(a, c, b)
          }
          roofDone = true
        }

        if (!roofDone && roofPts.length >= 3 && vertCount + roofPts.length <= MAX_VERTS_PER_MESH) {
          const tris = Earcut.triangulate(flat2D, holeIndices, 2)
          if (tris.length >= 3) {
            const baseIdx = vertCount
            for (let k = 0; k < roofPts.length; k++) {
              const rp = roofPts[k]
              pushVert(rp[0], rp[1], rp[2], upX, upY, upZ, cr, cg, cb, height, yLocalTop, 1, seed, roofStyle, ux, uy, uz, rp[3], rp[4])
            }
            for (let ti = 0; ti < tris.length; ti += 3) {
              indices.push(baseIdx + tris[ti], baseIdx + tris[ti + 2], baseIdx + tris[ti + 1])
            }
          }
        }

        // Rooftop HVAC / chiller mechanical box on medium buildings (16m..40m) so rooftops never look bare!
        if (pi === 0 && !usePitchedRoof && height > 16 && height <= 40 && vertCount + 24 <= MAX_VERTS_PER_MESH) {
          const { rvx, rvy, rvz, fvx, fvy, fvz } = buildRightHandedFrame(upX, upY, upZ)
          const rCenter = ecefToScene(latLonAltToECEF(bLL.latDeg, bLL.lonDeg, topElev - 0.1))
          const hw = 2.2 + seed * 1.8
          const hd = 1.8 + (1 - seed) * 1.6
          const hh = 1.8 + seed * 1.5
          const corners = [
            [-hw, -hd],
            [hw, -hd],
            [hw, hd],
            [-hw, hd],
          ]
          const hb = corners.map(([lx, lz]) => [
            rCenter[0] + rvx * lx + fvx * lz,
            rCenter[1] + rvy * lx + fvy * lz,
            rCenter[2] + rvz * lx + fvz * lz,
          ])
          const ht = corners.map(([lx, lz]) => [
            rCenter[0] + rvx * lx + fvx * lz + upX * hh,
            rCenter[1] + rvy * lx + fvy * lz + upY * hh,
            rCenter[2] + rvz * lx + fvz * lz + upZ * hh,
          ])
          for (let k = 0; k < 4; k++) {
            const kn = (k + 1) % 4
            const b0 = hb[k], b1 = hb[kn], t0 = ht[k], t1 = ht[kn]
            const ex = b1[0] - b0[0], ey = b1[1] - b0[1], ez = b1[2] - b0[2]
            let nx = upY * ez - upZ * ey, ny = upZ * ex - upX * ez, nz = upX * ey - upY * ex
            const nL = Math.hypot(nx, ny, nz) || 1
            nx /= nL; ny /= nL; nz /= nL
            const v0 = pushVert(b0[0], b0[1], b0[2], nx, ny, nz, cr, cg, cb, height, yLocalTop, 0.35, seed, 6, ux, uy, uz, 0, yLocalTop)
            const v1 = pushVert(b1[0], b1[1], b1[2], nx, ny, nz, cr, cg, cb, height, yLocalTop, 0.35, seed, 6, ux, uy, uz, hw * 2, yLocalTop)
            const v2 = pushVert(t1[0], t1[1], t1[2], nx, ny, nz, cr, cg, cb, height, yLocalTop + hh, 0.35, seed, 6, ux, uy, uz, hw * 2, yLocalTop + hh)
            const v3 = pushVert(t0[0], t0[1], t0[2], nx, ny, nz, cr, cg, cb, height, yLocalTop + hh, 0.35, seed, 6, ux, uy, uz, 0, yLocalTop + hh)
            indices.push(v0, v2, v1, v0, v3, v2)
          }
          const rt0 = pushVert(ht[0][0], ht[0][1], ht[0][2], upX, upY, upZ, cr, cg, cb, height, yLocalTop + hh, 1, seed, 6, ux, uy, uz, 0, 0)
          const rt1 = pushVert(ht[1][0], ht[1][1], ht[1][2], upX, upY, upZ, cr, cg, cb, height, yLocalTop + hh, 1, seed, 6, ux, uy, uz, hw * 2, 0)
          const rt2 = pushVert(ht[2][0], ht[2][1], ht[2][2], upX, upY, upZ, cr, cg, cb, height, yLocalTop + hh, 1, seed, 6, ux, uy, uz, hw * 2, hd * 2)
          const rt3 = pushVert(ht[3][0], ht[3][1], ht[3][2], upX, upY, upZ, cr, cg, cb, height, yLocalTop + hh, 1, seed, 6, ux, uy, uz, 0, hd * 2)
          indices.push(rt0, rt2, rt1, rt0, rt3, rt2)
        }

        // Stepped rooftop mechanical penthouse / crown block on towers > 40 m (inset 20%, +4..12 m tall)
        if (pi === 0 && height > 40) {
          let cLenRing = outer.length
          if (cLenRing > 3 && outer[0].x === outer[cLenRing - 1].x && outer[0].y === outer[cLenRing - 1].y) {
            cLenRing--
          }
          if (cLenRing >= 3 && cLenRing <= 36 && vertCount + cLenRing * 5 + 4 <= MAX_VERTS_PER_MESH) {
            // Compute centroid of this outer ring
            let rSumU = 0
            let rSumV = 0
            for (let k = 0; k < cLenRing; k++) {
              rSumU += outer[k].x / extent
              rSumV += outer[k].y / extent
            }
            const rcu = rSumU / cLenRing
            const rcv = rSumV / cLenRing

            const crownH = clampJS(4 + seed * 8, 4, 12)
            const crownBotElev = topElev - 0.15
            const crownTopElev = topElev + crownH
            const cBot = []
            const cTop = []
            const cFlat2D = []
            const cRoofPts = []

            for (let k = 0; k < cLenRing; k++) {
              const u = outer[k].x / extent
              const v = outer[k].y / extent
              // Inset 20% toward footprint centroid
              const pu = rcu + (u - rcu) * 0.8
              const pv = rcv + (v - rcv) * 0.8
              const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, pu, pv)
              const bPt = ecefToScene(latLonAltToECEF(ll.latDeg, ll.lonDeg, crownBotElev))
              const tPt = ecefToScene(latLonAltToECEF(ll.latDeg, ll.lonDeg, crownTopElev))
              cBot.push(bPt)
              cTop.push(tPt)
              cFlat2D.push(pu, pv)
              cRoofPts.push([tPt[0], tPt[1], tPt[2], pu * tileMeters, pv * tileMeters])
            }

            let cPerim = 0
            const baseWallH = yLocalTop
            for (let k = 0; k < cLenRing; k++) {
              if (vertCount + 4 > MAX_VERTS_PER_MESH) break
              const kn = (k + 1) % cLenRing
              const b0 = cBot[k]
              const b1 = cBot[kn]
              const t0 = cTop[k]
              const t1 = cTop[kn]

              const ex = b1[0] - b0[0]
              const ey = b1[1] - b0[1]
              const ez = b1[2] - b0[2]
              const edgeLen = Math.hypot(ex, ey, ez)
              const hx = t0[0] - b0[0]
              const hy = t0[1] - b0[1]
              const hz = t0[2] - b0[2]

              let nx = hy * ez - hz * ey
              let ny = hz * ex - hx * ez
              let nz = hx * ey - hy * ex
              const nLen = Math.hypot(nx, ny, nz) || 1
              nx /= nLen
              ny /= nLen
              nz /= nLen

              const u0 = cPerim
              const u1 = cPerim + edgeLen
              cPerim = u1

              const v0 = pushVert(b0[0], b0[1], b0[2], nx, ny, nz, cr, cg, cb, height, baseWallH, 0.35, seed, wallStyle, ux, uy, uz, u0, baseWallH)
              const v1 = pushVert(b1[0], b1[1], b1[2], nx, ny, nz, cr, cg, cb, height, baseWallH, 0.35, seed, wallStyle, ux, uy, uz, u1, baseWallH)
              const v2 = pushVert(t1[0], t1[1], t1[2], nx, ny, nz, cr, cg, cb, height, baseWallH + crownH, 0.35, seed, wallStyle, ux, uy, uz, u1, baseWallH + crownH)
              const v3 = pushVert(t0[0], t0[1], t0[2], nx, ny, nz, cr, cg, cb, height, baseWallH + crownH, 0.35, seed, wallStyle, ux, uy, uz, u0, baseWallH + crownH)
              indices.push(v0, v2, v1, v0, v3, v2)
            }

            if (cRoofPts.length >= 3 && vertCount + cRoofPts.length <= MAX_VERTS_PER_MESH) {
              const cTris = Earcut.triangulate(cFlat2D, [], 2)
              if (cTris.length >= 3) {
                const cBaseIdx = vertCount
                for (let k = 0; k < cRoofPts.length; k++) {
                  const rp = cRoofPts[k]
                  pushVert(rp[0], rp[1], rp[2], upX, upY, upZ, cr, cg, cb, height, baseWallH + crownH, 1, seed, 6, ux, uy, uz, rp[3], rp[4])
                }
                for (let ti = 0; ti < cTris.length; ti += 3) {
                  indices.push(cBaseIdx + cTris[ti], cBaseIdx + cTris[ti + 2], cBaseIdx + cTris[ti + 1])
                }
              }
            }
          }
        }
      }
      buildingCount++
    }

    if (indices.length === 0) return { geo: null, count: 0, minimapBuildings }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3))
    geo.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 4))
    geo.setAttribute('aStyle', new THREE.Float32BufferAttribute(styleArr, 1))
    geo.setAttribute('aUnitDir', new THREE.Float32BufferAttribute(unitDirs, 3))
    geo.setAttribute('aLocalXZ', new THREE.Float32BufferAttribute(localXZ, 2))
    geo.setIndex(
      vertCount > 65535
        ? new THREE.Uint32BufferAttribute(indices, 1)
        : new THREE.Uint16BufferAttribute(indices, 1),
    )
    return { geo, count: buildingCount, minimapBuildings }
  }

  // --- Layer 2: Real 3D Reflective Animated Water (`vt.layers['water']`) ---
  _buildWaterGeo(layer, t) {
    if (!layer || layer.length === 0) return { geo: null }

    const { tx, ty, basis, south, sampleElev, tideM, midGround, centerECEF, tileMeters } = t

    const pos = []
    const nrm = []
    const unitDirs = []
    const waterUV = []
    const waterClass = []
    const indices = []

    let vertCount = 0
    const tileOffU = (tx & 15) * tileMeters
    const tileOffV = (ty & 15) * tileMeters
    // Compact tile-uv rings kept for the lazily built Sierra shore field (never rasterized in Classic).
    const shapePolys = []

    for (let i = 0; i < layer.length; i++) {
      if (vertCount > MAX_VERTS_PER_MESH - 16) break
      const f = layer.feature(i)
      if (f.type !== 3) continue
      const props = f.properties
      if (props.intermittent === 1) continue

      const cls = props.class ?? ''
      // Let RealEarthQuadtree's per-pixel TSL ocean shader own all oceans, seas, bays, and straits
      // seamlessly across the entire globe (prevents L-shaped z14 city-tile water boundaries!).
      if (cls === 'ocean' || cls === 'sea' || cls === 'bay' || cls === 'strait') continue
      const isInlandPond = cls === 'pond' || cls === 'lake' || cls === 'swimming_pool' || cls === 'fountain' ? 1.0 : 0.0
      const waterKind = classifyWaterKind(cls)
      const extent = f.extent || 4096
      const polygons = classifyRings(f.loadGeometry())
      if (!polygons.length) continue

      for (let pi = 0; pi < polygons.length; pi++) {
        const rings = polygons[pi]
        const outer = rings[0]
        if (!outer || outer.length < 3) continue

        const flat2D = []
        const holeIndices = []
        const ringUVs = []
        const polyRings = []

        for (let ri = 0; ri < rings.length; ri++) {
          const ring = rings[ri]
          if (ring.length < 3) continue
          if (ri > 0) holeIndices.push(flat2D.length / 2)

          let len = ring.length
          if (len > 3 && ring[0].x === ring[len - 1].x && ring[0].y === ring[len - 1].y) {
            len--
          }
          if (len < 3) continue

          const ringFlat = new Float32Array(len * 2)
          for (let k = 0; k < len; k++) {
            const u = ring[k].x / extent
            const v = ring[k].y / extent
            flat2D.push(u, v)
            ringUVs.push([u, v])
            ringFlat[2 * k] = u
            ringFlat[2 * k + 1] = v
          }
          polyRings.push(ringFlat)
        }

        if (ringUVs.length < 3 || vertCount + ringUVs.length > MAX_VERTS_PER_MESH) continue
        const tris = Earcut.triangulate(flat2D, holeIndices, 2)
        if (tris.length < 3) continue
        shapePolys.push({ rings: polyRings, kind: waterKind })

        const baseIdx = vertCount
        for (let k = 0; k < ringUVs.length; k++) {
          const u = ringUVs[k][0]
          const v = ringUVs[k][1]
          const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
          const gElev = sampleElev ? sampleElev(ll.latDeg, ll.lonDeg) : midGround
          const waterAlt = Math.max(tideM, gElev) + 0.45
          const pE = latLonAltToECEF(ll.latDeg, ll.lonDeg, waterAlt)

          const px = (pE.x - centerECEF.x) * basis.east.x + (pE.y - centerECEF.y) * basis.east.y + (pE.z - centerECEF.z) * basis.east.z
          const py = (pE.x - centerECEF.x) * basis.up.x + (pE.y - centerECEF.y) * basis.up.y + (pE.z - centerECEF.z) * basis.up.z
          const pz = (pE.x - centerECEF.x) * south.x + (pE.y - centerECEF.y) * south.y + (pE.z - centerECEF.z) * south.z

          const rLen = Math.hypot(pE.x, pE.y, pE.z) || R_EARTH
          const ux = pE.x / rLen
          const uy = pE.y / rLen
          const uz = pE.z / rLen
          const nx = ux * basis.east.x + uy * basis.east.y + uz * basis.east.z
          const ny = ux * basis.up.x + uy * basis.up.y + uz * basis.up.z
          const nz = ux * south.x + uy * south.y + uz * south.z

          pos.push(px, py, pz)
          nrm.push(nx, ny, nz)
          unitDirs.push(ux, uy, uz)
          waterUV.push(tileOffU + u * tileMeters, tileOffV + v * tileMeters)
          waterClass.push(isInlandPond)
          vertCount++
        }

        // Reverse Earcut CW winding in (East, South) -> CCW facing +Up
        for (let ti = 0; ti < tris.length; ti += 3) {
          indices.push(baseIdx + tris[ti], baseIdx + tris[ti + 2], baseIdx + tris[ti + 1])
        }
      }
    }

    if (indices.length === 0) return { geo: null }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aUnitDir', new THREE.Float32BufferAttribute(unitDirs, 3))
    geo.setAttribute('aWaterUV', new THREE.Float32BufferAttribute(waterUV, 2))
    geo.setAttribute('aWaterClass', new THREE.Float32BufferAttribute(waterClass, 1))
    geo.setIndex(
      vertCount > 65535
        ? new THREE.Uint32BufferAttribute(indices, 1)
        : new THREE.Uint16BufferAttribute(indices, 1),
    )
    return { geo, shape: { polygons: shapePolys, tileOffU, tileOffV, tileMeters } }
  }

  // --- Layer 3: Real 3D Crisp Asphalt Roads, Raised Concrete Sidewalks, Stone Plazas & Bridge Parapets ---
  _buildRoadsGeo(layer, t) {
    if (!layer || layer.length === 0) return { geo: null, segCount: 0, minimapRoads: [] }

    const { tx, ty, basis, south, sampleElev, tideM, midGround, centerECEF, tileMeters } = t

    const pos = []
    const nrm = []
    const roadUV = []
    const roadClass = []
    const unitDirs = []
    const indices = []
    const minimapRoads = []

    let vertCount = 0
    let segCount = 0

    // Collect & prioritize line features (motorway -> primary -> secondary -> tertiary -> residential -> footpaths)
    // plus pedestrian plaza polygons (f.type === 3)
    const lineFeatures = []
    const plazaFeatures = []
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i)
      const props = f.properties || {}
      if (props.brunnel === 'tunnel') continue
      const cls = props.class
      if (f.type === 2) {
        const width = ROAD_WIDTHS[cls]
        if (!width) continue
        lineFeatures.push({
          f,
          props,
          cls,
          width,
          priority: ROAD_PRIORITIES[cls] ?? 20,
          origIdx: i,
        })
      } else if (f.type === 3 && (cls === 'pedestrian' || cls === 'footway' || cls === 'path')) {
        plazaFeatures.push({ f, props, cls })
      }
    }
    lineFeatures.sort((a, b) => a.priority - b.priority || a.origIdx - b.origIdx)

    // Helper: emit a mitered quad strip along pts[] with outward CCW winding (A0, B0, B1), (A0, B1, A1)
    // Cross product of (B - A) x Forward determines facing normal!
    const emitRibbonStrip = (pts, miters, tier, isBridge, surfType, getA, getB, getNormal, uA, uB) => {
      const baseIdx = vertCount
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k]
        const m = miters[k]
        const a = getA(p, m)
        const b = getB(p, m)
        const n = getNormal(p, m)

        pos.push(a[0], a[1], a[2])
        nrm.push(n[0], n[1], n[2])
        roadUV.push(uA, m.distAlong)
        roadClass.push(tier, isBridge, surfType)
        unitDirs.push(p.ux, p.uy, p.uz)

        pos.push(b[0], b[1], b[2])
        nrm.push(n[0], n[1], n[2])
        roadUV.push(uB, m.distAlong)
        roadClass.push(tier, isBridge, surfType)
        unitDirs.push(p.ux, p.uy, p.uz)

        vertCount += 2
      }
      for (let k = 0; k < pts.length - 1; k++) {
        const a0 = baseIdx + k * 2
        const b0 = a0 + 1
        const a1 = a0 + 2
        const b1 = a0 + 3
        indices.push(a0, b0, b1, a0, b1, a1)
        segCount++
      }
    }

    for (let fi = 0; fi < lineFeatures.length; fi++) {
      if (vertCount > MAX_VERTS_PER_MESH - 16) break
      const { f, props, cls, width } = lineFeatures[fi]

      const isBridge = props.brunnel === 'bridge' ? 1.0 : 0.0
      const isPaverStrip = PEDESTRIAN_PAVER_CLASSES.has(cls)
      const hasSidewalks = SIDEWALK_ROAD_CLASSES.has(cls)
      const mainSurfaceType = isPaverStrip ? 3.0 : 0.0
      const tier = ROAD_TIERS[cls] ?? 0.0
      const halfW = width * 0.5
      const extent = f.extent || 4096
      const lines = f.loadGeometry()

      for (let li = 0; li < lines.length; li++) {
        const line = lines[li]
        if (!line || line.length < 2) continue

        // Extract compact minimap polyline (motorway..residential prioritized first)
        if (minimapRoads.length < 96 && (!isPaverStrip || minimapRoads.length < 48)) {
          const stride = Math.max(1, Math.ceil((line.length - 1) / 8))
          const coords = []
          for (let k = 0; k < line.length; k += stride) {
            const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, line[k].x / extent, line[k].y / extent)
            coords.push([ll.latDeg, ll.lonDeg])
          }
          const lastIdx = line.length - 1
          if (lastIdx > 0 && lastIdx % stride !== 0) {
            const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, line[lastIdx].x / extent, line[lastIdx].y / extent)
            coords.push([ll.latDeg, ll.lonDeg])
          }
          if (coords.length >= 2) {
            minimapRoads.push({ coords, cls })
          }
        }

        // Subdivide segments longer than ROAD_SUBDIV_METERS along live DEM elevation profile
        // so asphalt & sidewalk ribbons hug hills smoothly without clipping through sloped terrain tiles!
        const subUVs = [[line[0].x / extent, line[0].y / extent]]
        for (let k = 1; k < line.length; k++) {
          const u0 = line[k - 1].x / extent
          const v0 = line[k - 1].y / extent
          const u1 = line[k].x / extent
          const v1 = line[k].y / extent
          const segMeters = Math.hypot((u1 - u0) * tileMeters, (v1 - v0) * tileMeters)
          if (segMeters > ROAD_SUBDIV_METERS) {
            const steps = Math.min(128, Math.ceil(segMeters / ROAD_SUBDIV_METERS))
            for (let s = 1; s <= steps; s++) {
              const frac = s / steps
              subUVs.push([u0 + (u1 - u0) * frac, v0 + (v1 - v0) * frac])
            }
          } else {
            subUVs.push([u1, v1])
          }
        }

        if (vertCount + subUVs.length * 2 > MAX_VERTS_PER_MESH) break

        // Convert subdivided polyline points to RTE scene-space points + outward normals
        const pts = []
        for (let k = 0; k < subUVs.length; k++) {
          const u = subUVs[k][0]
          const v = subUVs[k][1]
          const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
          const gElev = sampleElev ? sampleElev(ll.latDeg, ll.lonDeg) : midGround
          // Footpaths sit slightly below asphalt (0.35 vs 0.38) so crossings stay clean dark asphalt,
          // while still riding well proud of DEM terrain!
          const alt = isBridge > 0.5
            ? Math.max(tideM, gElev) + 2.15
            : Math.max(0, gElev) + (isPaverStrip ? 0.35 : 0.38)

          const pE = latLonAltToECEF(ll.latDeg, ll.lonDeg, alt)
          const px = (pE.x - centerECEF.x) * basis.east.x + (pE.y - centerECEF.y) * basis.east.y + (pE.z - centerECEF.z) * basis.east.z
          const py = (pE.x - centerECEF.x) * basis.up.x + (pE.y - centerECEF.y) * basis.up.y + (pE.z - centerECEF.z) * basis.up.z
          const pz = (pE.x - centerECEF.x) * south.x + (pE.y - centerECEF.y) * south.y + (pE.z - centerECEF.z) * south.z

          const rLen = Math.hypot(pE.x, pE.y, pE.z) || R_EARTH
          const ux = pE.x / rLen
          const uy = pE.y / rLen
          const uz = pE.z / rLen
          const upX = ux * basis.east.x + uy * basis.east.y + uz * basis.east.z
          const upY = ux * basis.up.x + uy * basis.up.y + uz * basis.up.z
          const upZ = ux * south.x + uy * south.y + uz * south.z

          // Skip duplicate consecutive points (< 0.2m apart)
          if (pts.length > 0) {
            const prev = pts[pts.length - 1]
            if (Math.hypot(px - prev.px, py - prev.py, pz - prev.pz) < 0.2) continue
          }
          pts.push({ px, py, pz, upX, upY, upZ, ux, uy, uz })
        }

        if (pts.length < 2) continue

        // Precompute per-segment right vectors in local tangent plane: right = normalize(tangent x up)
        const segRight = []
        const segLen = []
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k]
          const b = pts[k + 1]
          const dx = b.px - a.px
          const dy = b.py - a.py
          const dz = b.pz - a.pz
          const len = Math.hypot(dx, dy, dz) || 1
          const txV = dx / len
          const tyV = dy / len
          const tzV = dz / len
          let rx = tyV * a.upZ - tzV * a.upY
          let ry = tzV * a.upX - txV * a.upZ
          let rz = txV * a.upY - tyV * a.upX
          const rLen = Math.hypot(rx, ry, rz) || 1
          segRight.push([rx / rLen, ry / rLen, rz / rLen])
          segLen.push(len)
        }

        // Precompute per-vertex miter vectors and cumulative distance along road
        const miters = []
        let distAlong = 0
        for (let k = 0; k < pts.length; k++) {
          let rx = 0
          let ry = 0
          let rz = 0
          let invCosHalf = 1.0

          if (k === 0) {
            rx = segRight[0][0]
            ry = segRight[0][1]
            rz = segRight[0][2]
          } else if (k === pts.length - 1) {
            const last = segRight[segRight.length - 1]
            rx = last[0]
            ry = last[1]
            rz = last[2]
          } else {
            const r0 = segRight[k - 1]
            const r1 = segRight[k]
            let mx = r0[0] + r1[0]
            let my = r0[1] + r1[1]
            let mz = r0[2] + r1[2]
            const mLen = Math.hypot(mx, my, mz)
            if (mLen < 0.05) {
              rx = r1[0]
              ry = r1[1]
              rz = r1[2]
            } else {
              mx /= mLen
              my /= mLen
              mz /= mLen
              const cosHalf = Math.max(0.55, mx * r1[0] + my * r1[1] + mz * r1[2])
              rx = mx
              ry = my
              rz = mz
              invCosHalf = 1.0 / cosHalf
            }
          }
          if (k > 0) distAlong += segLen[k - 1]
          miters.push({ rx, ry, rz, invCosHalf, distAlong })
        }

        const upNormal = (p) => [p.upX, p.upY, p.upZ]
        const plusRightNormal = (_p, m) => [m.rx, m.ry, m.rz]
        const minusRightNormal = (_p, m) => [-m.rx, -m.ry, -m.rz]

        // 1) Main road carriageway (asphalt surfaceType=0) or pedestrian stone/paver strip (surfaceType=3)
        emitRibbonStrip(
          pts,
          miters,
          tier,
          isBridge,
          mainSurfaceType,
          (p, m) => {
            const s = halfW * m.invCosHalf
            return [p.px - m.rx * s, p.py - m.ry * s, p.pz - m.rz * s]
          },
          (p, m) => {
            const s = halfW * m.invCosHalf
            return [p.px + m.rx * s, p.py + m.ry * s, p.pz + m.rz * s]
          },
          upNormal,
          isPaverStrip ? 0.0 : -1.0,
          isPaverStrip ? width : 1.0,
        )

        // 2) Raised concrete/stone sidewalks (+0.14 m curb step, 2.2 m wide each side) on urban streets
        let outerSpanM = halfW
        let edgeBaseH = 0.0
        if (hasSidewalks && vertCount + pts.length * 12 <= MAX_VERTS_PER_MESH - 1500) {
          const curbInnerM = halfW
          const curbTopM = halfW + CURB_BEVEL_M
          const swOuterM = curbTopM + SIDEWALK_WIDTH_M
          const swSkirtDropM = -0.45
          outerSpanM = swOuterM
          edgeBaseH = CURB_HEIGHT_M

          // Left vertical curb riser (facing +Right toward street: A=Top, B=Bottom)
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            2.0,
            (p, m) => {
              const s = curbTopM * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * CURB_HEIGHT_M,
                p.py - m.ry * s + p.upY * CURB_HEIGHT_M,
                p.pz - m.rz * s + p.upZ * CURB_HEIGHT_M,
              ]
            },
            (p, m) => {
              const s = curbInnerM * m.invCosHalf
              return [p.px - m.rx * s, p.py - m.ry * s, p.pz - m.rz * s]
            },
            plusRightNormal,
            1.0,
            0.0,
          )

          // Left raised concrete sidewalk top (A=Outer Left, B=Inner Curb Top, facing +Up)
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            1.0,
            (p, m) => {
              const s = swOuterM * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * CURB_HEIGHT_M,
                p.py - m.ry * s + p.upY * CURB_HEIGHT_M,
                p.pz - m.rz * s + p.upZ * CURB_HEIGHT_M,
              ]
            },
            (p, m) => {
              const s = curbTopM * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * CURB_HEIGHT_M,
                p.py - m.ry * s + p.upY * CURB_HEIGHT_M,
                p.pz - m.rz * s + p.upZ * CURB_HEIGHT_M,
              ]
            },
            upNormal,
            1.0,
            0.0,
          )

          // Left outer foundation skirt (seals raised sidewalk flush into sloped DEM/plazas with zero under-curb gap!)
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            2.0,
            (p, m) => {
              const s = swOuterM * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * swSkirtDropM,
                p.py - m.ry * s + p.upY * swSkirtDropM,
                p.pz - m.rz * s + p.upZ * swSkirtDropM,
              ]
            },
            (p, m) => {
              const s = swOuterM * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * CURB_HEIGHT_M,
                p.py - m.ry * s + p.upY * CURB_HEIGHT_M,
                p.pz - m.rz * s + p.upZ * CURB_HEIGHT_M,
              ]
            },
            minusRightNormal,
            0.0,
            1.0,
          )

          // Right vertical curb riser (facing -Right toward street: A=Bottom, B=Top)
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            2.0,
            (p, m) => {
              const s = curbInnerM * m.invCosHalf
              return [p.px + m.rx * s, p.py + m.ry * s, p.pz + m.rz * s]
            },
            (p, m) => {
              const s = curbTopM * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * CURB_HEIGHT_M,
                p.py + m.ry * s + p.upY * CURB_HEIGHT_M,
                p.pz + m.rz * s + p.upZ * CURB_HEIGHT_M,
              ]
            },
            minusRightNormal,
            0.0,
            1.0,
          )

          // Right raised concrete sidewalk top (A=Inner Curb Top, B=Outer Right, facing +Up)
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            1.0,
            (p, m) => {
              const s = curbTopM * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * CURB_HEIGHT_M,
                p.py + m.ry * s + p.upY * CURB_HEIGHT_M,
                p.pz + m.rz * s + p.upZ * CURB_HEIGHT_M,
              ]
            },
            (p, m) => {
              const s = swOuterM * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * CURB_HEIGHT_M,
                p.py + m.ry * s + p.upY * CURB_HEIGHT_M,
                p.pz + m.rz * s + p.upZ * CURB_HEIGHT_M,
              ]
            },
            upNormal,
            0.0,
            1.0,
          )

          // Right outer foundation skirt (seals raised sidewalk flush into sloped DEM/plazas with zero under-curb gap!)
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            2.0,
            (p, m) => {
              const s = swOuterM * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * CURB_HEIGHT_M,
                p.py + m.ry * s + p.upY * CURB_HEIGHT_M,
                p.pz + m.rz * s + p.upZ * CURB_HEIGHT_M,
              ]
            },
            (p, m) => {
              const s = swOuterM * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * swSkirtDropM,
                p.py + m.ry * s + p.upY * swSkirtDropM,
                p.pz + m.rz * s + p.upZ * swSkirtDropM,
              ]
            },
            plusRightNormal,
            1.0,
            0.0,
          )
        }

        // 3) Bridge-deck concrete guardrails & parapets (+0.92 m tall barriers along both bridge edges!)
        if (isBridge > 0.5 && vertCount + pts.length * 12 <= MAX_VERTS_PER_MESH - 256) {
          const paraIn = outerSpanM
          const paraOut = outerSpanM + BRIDGE_PARAPET_WIDTH_M
          const paraBotH = edgeBaseH
          const paraTopH = edgeBaseH + BRIDGE_PARAPET_HEIGHT_M

          // Left parapet: inner face (+Right), top cap (+Up), outer face (-Right)
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            4.0,
            (p, m) => {
              const s = paraIn * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * paraTopH,
                p.py - m.ry * s + p.upY * paraTopH,
                p.pz - m.rz * s + p.upZ * paraTopH,
              ]
            },
            (p, m) => {
              const s = paraIn * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * paraBotH,
                p.py - m.ry * s + p.upY * paraBotH,
                p.pz - m.rz * s + p.upZ * paraBotH,
              ]
            },
            plusRightNormal,
            1.0,
            0.0,
          )
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            4.0,
            (p, m) => {
              const s = paraOut * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * paraTopH,
                p.py - m.ry * s + p.upY * paraTopH,
                p.pz - m.rz * s + p.upZ * paraTopH,
              ]
            },
            (p, m) => {
              const s = paraIn * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * paraTopH,
                p.py - m.ry * s + p.upY * paraTopH,
                p.pz - m.rz * s + p.upZ * paraTopH,
              ]
            },
            upNormal,
            1.0,
            1.0,
          )
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            4.0,
            (p, m) => {
              const s = paraOut * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * paraBotH,
                p.py - m.ry * s + p.upY * paraBotH,
                p.pz - m.rz * s + p.upZ * paraBotH,
              ]
            },
            (p, m) => {
              const s = paraOut * m.invCosHalf
              return [
                p.px - m.rx * s + p.upX * paraTopH,
                p.py - m.ry * s + p.upY * paraTopH,
                p.pz - m.rz * s + p.upZ * paraTopH,
              ]
            },
            minusRightNormal,
            0.0,
            1.0,
          )

          // Right parapet: inner face (-Right), top cap (+Up), outer face (+Right)
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            4.0,
            (p, m) => {
              const s = paraIn * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * paraBotH,
                p.py + m.ry * s + p.upY * paraBotH,
                p.pz + m.rz * s + p.upZ * paraBotH,
              ]
            },
            (p, m) => {
              const s = paraIn * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * paraTopH,
                p.py + m.ry * s + p.upY * paraTopH,
                p.pz + m.rz * s + p.upZ * paraTopH,
              ]
            },
            minusRightNormal,
            0.0,
            1.0,
          )
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            4.0,
            (p, m) => {
              const s = paraIn * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * paraTopH,
                p.py + m.ry * s + p.upY * paraTopH,
                p.pz + m.rz * s + p.upZ * paraTopH,
              ]
            },
            (p, m) => {
              const s = paraOut * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * paraTopH,
                p.py + m.ry * s + p.upY * paraTopH,
                p.pz + m.rz * s + p.upZ * paraTopH,
              ]
            },
            upNormal,
            1.0,
            1.0,
          )
          emitRibbonStrip(
            pts,
            miters,
            tier,
            isBridge,
            4.0,
            (p, m) => {
              const s = paraOut * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * paraTopH,
                p.py + m.ry * s + p.upY * paraTopH,
                p.pz + m.rz * s + p.upZ * paraTopH,
              ]
            },
            (p, m) => {
              const s = paraOut * m.invCosHalf
              return [
                p.px + m.rx * s + p.upX * paraBotH,
                p.py + m.ry * s + p.upY * paraBotH,
                p.pz + m.rz * s + p.upZ * paraBotH,
              ]
            },
            plusRightNormal,
            1.0,
            0.0,
          )
        }
      }
    }

    // 4) Pedestrian stone plazas (f.type === 3 polygon areas in OpenFreeMap transportation layer!)
    for (let pi = 0; pi < plazaFeatures.length; pi++) {
      if (vertCount > MAX_VERTS_PER_MESH - 16) break
      const { f } = plazaFeatures[pi]
      const extent = f.extent || 4096
      const polygons = classifyRings(f.loadGeometry())
      for (let g = 0; g < polygons.length; g++) {
        const rings = polygons[g]
        const outer = rings[0]
        if (!outer || outer.length < 3) continue
        const flat2D = []
        const holeIndices = []
        const ringUVs = []
        for (let ri = 0; ri < rings.length; ri++) {
          const ring = rings[ri]
          if (ring.length < 3) continue
          if (ri > 0) holeIndices.push(flat2D.length / 2)
          let len = ring.length
          if (len > 3 && ring[0].x === ring[len - 1].x && ring[0].y === ring[len - 1].y) len--
          if (len < 3) continue
          for (let k = 0; k < len; k++) {
            const u = ring[k].x / extent
            const v = ring[k].y / extent
            flat2D.push(u, v)
            ringUVs.push([u, v])
          }
        }
        if (ringUVs.length < 3 || vertCount + ringUVs.length > MAX_VERTS_PER_MESH) continue
        const tris = Earcut.triangulate(flat2D, holeIndices, 2)
        if (tris.length < 3) continue

        const baseIdx = vertCount
        for (let k = 0; k < ringUVs.length; k++) {
          const u = ringUVs[k][0]
          const v = ringUVs[k][1]
          const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
          const gElev = sampleElev ? sampleElev(ll.latDeg, ll.lonDeg) : midGround
          const pE = latLonAltToECEF(ll.latDeg, ll.lonDeg, Math.max(0, gElev) + 0.36)
          const px = (pE.x - centerECEF.x) * basis.east.x + (pE.y - centerECEF.y) * basis.east.y + (pE.z - centerECEF.z) * basis.east.z
          const py = (pE.x - centerECEF.x) * basis.up.x + (pE.y - centerECEF.y) * basis.up.y + (pE.z - centerECEF.z) * basis.up.z
          const pz = (pE.x - centerECEF.x) * south.x + (pE.y - centerECEF.y) * south.y + (pE.z - centerECEF.z) * south.z
          const rLen = Math.hypot(pE.x, pE.y, pE.z) || R_EARTH
          const ux = pE.x / rLen
          const uy = pE.y / rLen
          const uz = pE.z / rLen
          const nx = ux * basis.east.x + uy * basis.east.y + uz * basis.east.z
          const ny = ux * basis.up.x + uy * basis.up.y + uz * basis.up.z
          const nz = ux * south.x + uy * south.y + uz * south.z

          pos.push(px, py, pz)
          nrm.push(nx, ny, nz)
          roadUV.push(u * tileMeters, v * tileMeters)
          roadClass.push(0.0, 0.0, 3.0)
          unitDirs.push(ux, uy, uz)
          vertCount++
        }
        for (let ti = 0; ti < tris.length; ti += 3) {
          indices.push(baseIdx + tris[ti], baseIdx + tris[ti + 2], baseIdx + tris[ti + 1])
          segCount++
        }
      }
    }

    if (indices.length === 0) return { geo: null, segCount: 0, minimapRoads }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aRoadUV', new THREE.Float32BufferAttribute(roadUV, 2))
    geo.setAttribute('aRoadClass', new THREE.Float32BufferAttribute(roadClass, 3))
    geo.setAttribute('aUnitDir', new THREE.Float32BufferAttribute(unitDirs, 3))
    geo.setIndex(
      vertCount > 65535
        ? new THREE.Uint32BufferAttribute(indices, 1)
        : new THREE.Uint16BufferAttribute(indices, 1),
    )
    return { geo, segCount, minimapRoads }
  }

  // --- Layer 4: Real 3D Parks, Woodlands & Tile Exclusion Masks (`landcover` + `park` + `landuse` + `natural`, strictly clipped out of water, buildings & roads!) ---
  _buildTreesGeo(
    landcoverLayer,
    parkLayer,
    landuseLayer,
    naturalLayer,
    waterLayer,
    buildingLayer,
    transportationLayer,
    aerowayLayer,
    buildingCount,
    t,
  ) {
    const { tx, ty, basis, south, sampleElev, midGround, centerECEF, tileMeters, procTreesActive, realForestActive } = t
    const useProceduralForest = Boolean(realForestActive || procTreesActive)
    const invTileMeters = 1 / Math.max(100, tileMeters || 1500)

    // Helper: collect polygon rings + UV AABBs from any MVT layer
    const collectPolyLayer = (layer, out, filterFn) => {
      if (!layer || layer.length === 0) return
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i)
        if (f.type !== 3) continue
        const meta = filterFn ? filterFn(f.properties) : true
        if (!meta) continue
        const invExt = 1 / (f.extent || 4096)
        const classified = classifyRings(f.loadGeometry())
        for (let pi = 0; pi < classified.length; pi++) {
          const rings = classified[pi]
          const outer = rings[0]
          if (!outer || outer.length < 3) continue
          let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
          for (let k = 0; k < outer.length; k++) {
            const u = outer[k].x * invExt
            const v = outer[k].y * invExt
            if (u < minU) minU = u
            if (u > maxU) maxU = u
            if (v < minV) minV = v
            if (v > maxV) maxV = v
          }
          if (maxU < 0 || minU > 1 || maxV < 0 || minV > 1) continue
          if (typeof meta === 'object') {
            out.push({ rings, invExt, minU, maxU, minV, maxV, ...meta })
          } else {
            out.push({ rings, invExt, minU, maxU, minV, maxV })
          }
        }
      }
    }

    // 1) Qualifying Urban Park, Suburban Residential, Woodland, Forest, Farmland, Vineyard,
    //    Wetland, Meadow, Scrub, Grass, Cemetery & Recreation Ground polygons
    const polys = []
    collectPolyLayer(landcoverLayer, polys, (props) => {
      const cls = props.class ?? ''
      const sub = props.subclass ?? ''
      if (cls === 'wood' || cls === 'forest' || sub === 'wood' || sub === 'forest') {
        return { density: 1.0, kind: 'forest' }
      }
      if (cls === 'wetland' || sub === 'wetland' || sub === 'marsh' || sub === 'bog' || sub === 'reedbed') {
        return { density: 0.34, kind: 'wetland' }
      }
      if (sub === 'vineyard') {
        return { density: 0.28, kind: 'vineyard' }
      }
      if (sub === 'orchard') {
        return { density: 0.68, kind: 'farmland' }
      }
      if (cls === 'crop' || cls === 'farmland' || sub === 'farmland' || sub === 'crop' || sub === 'allotments') {
        return { density: sub === 'allotments' ? 0.36 : 0.24, kind: 'farmland' }
      }
      if (sub === 'park' || sub === 'garden' || sub === 'cemetery' || sub === 'recreation_ground') {
        return { density: sub === 'cemetery' ? 0.72 : 0.86, kind: 'park' }
      }
      if (cls === 'scrub' || sub === 'scrub' || sub === 'meadow' || sub === 'grassland' || sub === 'heath') {
        return { density: 0.44, kind: 'meadow' }
      }
      if (cls === 'grass' || sub === 'grass') {
        return { density: 0.52, kind: 'meadow' }
      }
      if (LANDCOVER_TREE_CLASSES.has(cls) || LANDCOVER_TREE_SUBCLASSES.has(sub)) {
        return { density: 0.56, kind: 'meadow' }
      }
      return null
    })
    collectPolyLayer(parkLayer, polys, () => ({ density: 0.82, kind: 'park' }))
    collectPolyLayer(landuseLayer, polys, (props) => {
      const cls = props.class ?? ''
      const sub = props.subclass ?? ''
      if (cls === 'forest' || cls === 'wood' || sub === 'forest' || sub === 'wood') {
        return { density: 0.96, kind: 'forest' }
      }
      if (cls === 'vineyard' || sub === 'vineyard') {
        return { density: 0.28, kind: 'vineyard' }
      }
      if (cls === 'orchard' || sub === 'orchard') {
        return { density: 0.68, kind: 'farmland' }
      }
      if (cls === 'farmland' || sub === 'farmland' || cls === 'allotments' || sub === 'allotments') {
        return { density: cls === 'allotments' || sub === 'allotments' ? 0.38 : 0.24, kind: 'farmland' }
      }
      if (cls === 'meadow' || sub === 'meadow' || cls === 'grass' || sub === 'grass' || cls === 'village_green' || sub === 'village_green') {
        return { density: 0.44, kind: 'meadow' }
      }
      if (cls === 'residential' || sub === 'residential') {
        // Suburban yards & tree-lined neighborhoods (strictly clipped out of buildings & roads!)
        return { density: 0.34, kind: 'park' }
      }
      if (LANDUSE_PARK_CLASSES.has(cls) || LANDUSE_PARK_CLASSES.has(sub)) {
        const dens =
          cls === 'cemetery' || sub === 'cemetery'
            ? 0.70
            : cls === 'recreation_ground' || sub === 'recreation_ground'
              ? 0.56
              : 0.78
        return { density: dens, kind: 'park' }
      }
      return null
    })
    collectPolyLayer(naturalLayer, polys, (props) => {
      const cls = props.class ?? ''
      const sub = props.subclass ?? ''
      if (cls === 'wood' || cls === 'forest' || sub === 'wood' || sub === 'forest') {
        return { density: 0.98, kind: 'forest' }
      }
      if (cls === 'wetland' || sub === 'wetland') {
        return { density: 0.34, kind: 'wetland' }
      }
      if (cls === 'meadow' || cls === 'grassland' || cls === 'scrub' || cls === 'heath') {
        return { density: 0.44, kind: 'meadow' }
      }
      if (NATURAL_TREE_CLASSES.has(cls) || NATURAL_TREE_CLASSES.has(sub)) {
        return { density: 0.58, kind: 'park' }
      }
      return null
    })

    // 2) Water exclusion polygons (rivers, lakes, bays, oceans, park ponds -> ZERO wet trees!)
    const waterPolys = []
    collectPolyLayer(waterLayer, waterPolys, null)

    // 3) Building footprint exclusion polygons (fast AABB + ring clip so ZERO trees poke through walls!)
    const buildingPolys = []
    if (buildingLayer && buildingLayer.length > 0) {
      const maxMaskBldgs = Math.min(buildingLayer.length, 900)
      for (let i = 0; i < maxMaskBldgs; i++) {
        const f = buildingLayer.feature(i)
        if (f.type !== 3) continue
        if (f.properties.hide_3d) continue
        const invExt = 1 / (f.extent || 4096)
        const rings = f.loadGeometry()
        const outer = rings[0]
        if (!outer || outer.length < 3) continue
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
        for (let k = 0; k < outer.length; k++) {
          const u = outer[k].x * invExt
          const v = outer[k].y * invExt
          if (u < minU) minU = u
          if (u > maxU) maxU = u
          if (v < minV) minV = v
          if (v > maxV) maxV = v
        }
        if (maxU < 0 || minU > 1 || maxV < 0 || minV > 1) continue
        // Small footprints use fast AABB; larger buildings keep exact outer ring
        const isLarge = (maxU - minU) > 0.03 || (maxV - minV) > 0.03
        buildingPolys.push(
          isLarge
            ? { rings: [outer], invExt, minU, maxU, minV, maxV, aabbOnly: false }
            : { minU, maxU, minV, maxV, aabbOnly: true },
        )
      }
    }

    // 4) Road / rail exclusion capsules [u0, v0, u1, v1, halfWUV] so ZERO trees spawn on asphalt!
    const roadSegs = []
    if (transportationLayer && transportationLayer.length > 0) {
      for (let i = 0; i < transportationLayer.length && roadSegs.length < 5000; i++) {
        const f = transportationLayer.feature(i)
        if (f.type !== 2) continue
        const props = f.properties
        if (props.brunnel === 'tunnel') continue
        const wM = ROAD_CLIP_WIDTHS[props.class]
        if (!wM) continue
        const halfWUV = (wM * 0.5 + 3.0) * invTileMeters
        const invExt = 1 / (f.extent || 4096)
        const lines = f.loadGeometry()
        for (let li = 0; li < lines.length; li++) {
          const line = lines[li]
          for (let k = 0; k < line.length - 1; k++) {
            roadSegs.push(
              line[k].x * invExt,
              line[k].y * invExt,
              line[k + 1].x * invExt,
              line[k + 1].y * invExt,
              halfWUV,
            )
          }
        }
      }
    }

    // 5) Paved urban / industrial / airport landuse exclusion polygons for wilderness forests
    const pavedPolys = []
    collectPolyLayer(landuseLayer, pavedPolys, (props) => {
      const cls = props.class ?? ''
      const sub = props.subclass ?? ''
      return PAVED_LANDUSE_CLASSES.has(cls) || PAVED_LANDUSE_CLASSES.has(sub)
    })
    collectPolyLayer(aerowayLayer, pavedPolys, null)

    const bldgMarginUV = 3.0 * invTileMeters
    const tileMask =
      waterPolys.length > 0 ||
      buildingPolys.length > 0 ||
      roadSegs.length > 0 ||
      pavedPolys.length > 0 ||
      polys.length > 0 ||
      buildingCount > 0
        ? {
            tx,
            ty,
            waterPolys,
            buildingPolys,
            roadSegs,
            pavedPolys,
            parkPolys: polys,
            buildingCount,
            bldgMarginUV,
            revision: 0,
          }
        : null

    if (polys.length === 0) return { geo: null, count: 0, treeSites: [], parkSites: [], tileMask }

    // Deterministically scatter organically clumped multi-species groves across a 36x36 jittered grid
    // traversed in uniform coprime order so Central Park, Hyde Park, Bois de Boulogne, Golden Gate Park
    // have rich groves, sunlit clearings & shoreline trees while strictly clipped out of water/roads/buildings!
    const GRID = 36
    const TOTAL_CELLS = GRID * GRID // 1296; gcd(257, 1296) = 1
    const maxTrees = useProceduralForest ? MAX_PROC_TREES_PER_TILE : MAX_TREES_PER_TILE
    const startOffset = ((tx * 73 + ty * 137) & 511) % TOTAL_CELLS
    const rawTreeSites = []
    const treeSites = []
    const parkSites = []
    const WATER_PROX_MARGIN = 0.028

    for (
      let step = 0;
      step < TOTAL_CELLS && (treeSites.length < maxTrees || parkSites.length < MAX_PARK_SITES_PER_TILE);
      step++
    ) {
      const cellIdx = (startOffset + step * 257) % TOTAL_CELLS
      const gx = cellIdx % GRID
      const gy = (cellIdx / GRID) | 0
      const jx = hashSeed(tx * 41.3 + gx * 1.73, ty * 19.7 + gy * 2.41)
      const jy = hashSeed(tx * 23.9 + gx * 3.17, ty * 53.1 + gy * 1.29)
      const u = (gx + 0.12 + jx * 0.76) / GRID
      const v = (gy + 0.12 + jy * 0.76) / GRID

      // Strict water polygon rejection & riparian shoreline proximity detection
      let inWater = false
      let nearWater = false
      for (let wi = 0; wi < waterPolys.length; wi++) {
        const wp = waterPolys[wi]
        if (
          u >= wp.minU - WATER_PROX_MARGIN &&
          u <= wp.maxU + WATER_PROX_MARGIN &&
          v >= wp.minV - WATER_PROX_MARGIN &&
          v <= wp.maxV + WATER_PROX_MARGIN
        ) {
          nearWater = true
        }
        if (u < wp.minU - 0.004 || u > wp.maxU + 0.004 || v < wp.minV - 0.004 || v > wp.maxV + 0.004) {
          continue
        }
        if (pointInRingUV(u, v, wp.rings[0], wp.invExt)) {
          let onIsland = false
          for (let ri = 1; ri < wp.rings.length; ri++) {
            if (pointInRingUV(u, v, wp.rings[ri], wp.invExt)) {
              onIsland = true
              break
            }
          }
          if (!onIsland) {
            inWater = true
            break
          }
        }
      }
      if (inWater) continue

      let bestDensity = 0
      let bestKind = 'park'
      for (let pi = 0; pi < polys.length; pi++) {
        const p = polys[pi]
        if (u < p.minU || u > p.maxU || v < p.minV || v > p.maxV) continue
        if (!pointInRingUV(u, v, p.rings[0], p.invExt)) continue

        // Exclude holes (e.g. lakes inside parks)
        let inHole = false
        for (let ri = 1; ri < p.rings.length; ri++) {
          if (pointInRingUV(u, v, p.rings[ri], p.invExt)) {
            inHole = true
            break
          }
        }
        if (!inHole && p.density > bestDensity) {
          bestDensity = p.density
          bestKind = p.kind
          if (bestDensity >= 0.99) break
        }
      }

      if (bestDensity <= 0) continue

      // Strictly reject park buildings (boathouses, museums, pavilions) and park roads!
      if (pointInAnyPolyUV(u, v, buildingPolys, bldgMarginUV)) continue
      if (pointNearAnyRoadUV(u, v, roadSegs)) continue

      const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
      const gElev = sampleElev ? sampleElev(ll.latDeg, ll.lonDeg) : midGround
      if (gElev < 0.35) continue
      const groundElev = gElev

      const seed = hashSeed(tx * 17.9 + u * 500, ty * 31.3 + v * 500)
      const seed2 = hashSeed(seed * 91.7 + gx * 3.1, gy * 13.3 + ty * 7.7)
      const seed3 = hashSeed(seed * 47.1 + gy * 5.3, gx * 29.7 + tx * 11.1)
      const densRoll = hashSeed(tx * 67.1 + gx * 5.1, ty * 89.3 + gy * 7.3)

      // Coherent organic grove clumping so parks have lush wooded groves + open sunlit lawns!
      const groveNoise = fbm2D((tx + u) * 5.5, (ty + v) * 5.5, 3, 2713)
      const isWetland = bestKind === 'wetland'
      const effectiveNearWater = nearWater || isWetland
      const clumpedDensity =
        bestKind === 'forest'
          ? clampJS(bestDensity * (0.65 + groveNoise * 0.55), 0, 1)
          : bestKind === 'farmland' || bestKind === 'vineyard'
            ? clampJS(bestDensity * (0.22 + groveNoise * 1.1), 0, 1)
            : clampJS(bestDensity * (0.28 + groveNoise * 0.95), 0, 1)

      let spawnedTree = false
      if (treeSites.length < maxTrees && densRoll <= clumpedDensity) {
        // Multi-species distribution across our 3 RealForestSystem archetypes:
        //   SPECIES_CONIFER   (0) = Alpine Conifer (Spruce / Pine)
        //   SPECIES_BROADLEAF (1) = Temperate Broadleaf (Oak / Maple)
        //   SPECIES_BIRCH     (2) = Park & Riparian Birch / Poplar
        const absLat = Math.abs(ll.latDeg)
        const standNoise = fbm2D((tx + u) * 9.0 + 3.1, (ty + v) * 9.0 - 5.7, 2, 4931)
        const groveRoll = clampJS(standNoise * 0.62 + seed2 * 0.38, 0, 0.9999)

        let speciesIdx = SPECIES_BROADLEAF
        if (groundElev > 520 || absLat > 55) {
          speciesIdx =
            groveRoll < 0.58 ? SPECIES_CONIFER : groveRoll < 0.86 ? SPECIES_BIRCH : SPECIES_BROADLEAF
        } else if (effectiveNearWater) {
          speciesIdx =
            groveRoll < 0.48 ? SPECIES_BIRCH : groveRoll < 0.86 ? SPECIES_BROADLEAF : SPECIES_CONIFER
        } else if (bestKind === 'forest') {
          speciesIdx =
            groveRoll < 0.38 ? SPECIES_CONIFER : groveRoll < 0.78 ? SPECIES_BROADLEAF : SPECIES_BIRCH
        } else {
          // Landmark urban parks, rural hedgerows, orchards & suburban streets
          speciesIdx =
            groveRoll < 0.52 ? SPECIES_BROADLEAF : groveRoll < 0.82 ? SPECIES_BIRCH : SPECIES_CONIFER
        }

        const scale = 0.72 + seed * 0.58
        const rotY = seed2 * TAU
        const ecef = latLonAltToECEF(ll.latDeg, ll.lonDeg, groundElev - 0.45)

        treeSites.push({
          latDeg: ll.latDeg,
          lonDeg: ll.lonDeg,
          groundElev,
          ecef,
          scale,
          rotY,
          speciesIdx,
          tint: seed3,
          nearWater: effectiveNearWater,
          layer: bestKind,
        })
        rawTreeSites.push({ u, v, seed, ll, groundElev })
        spawnedTree = true
      }

      // Collect park/meadow/farmland/vineyard/wetland flora sites for WeedsJS wildflowers, brambles & reeds
      if (parkSites.length < MAX_PARK_SITES_PER_TILE) {
        const wantsParkFlora =
          !spawnedTree ||
          effectiveNearWater ||
          bestKind === 'farmland' ||
          bestKind === 'vineyard' ||
          bestKind === 'meadow' ||
          seed3 < 0.38
        if (wantsParkFlora) {
          parkSites.push({
            latDeg: ll.latDeg,
            lonDeg: ll.lonDeg,
            groundElev,
            ecef: latLonAltToECEF(ll.latDeg, ll.lonDeg, groundElev - 0.04),
            kind: bestKind,
            nearWater: effectiveNearWater || (groundElev >= 0.05 && groundElev <= 4.5),
            scale: 0.95 + seed * 0.65,
            rotY: seed2 * TAU,
            tint: seed3,
            seed,
          })
        }
      }
    }

    if (treeSites.length === 0 && parkSites.length === 0) {
      return { geo: null, count: 0, treeSites, parkSites, tileMask }
    }

    // RealForestSystem (and/or ProcForest) owns Real-Earth 3D multi-species trees ->
    // completely skip the old primitive placeholder tree geometry!
    if (useProceduralForest || rawTreeSites.length === 0) {
      return { geo: null, count: treeSites.length, treeSites, parkSites, tileMask }
    }

    // Fallback primitive tree mesh only when ProcForest is unavailable
    const pos = []
    const nrm = []
    const col = []
    const treeMeta = []
    const unitDirs = []
    const indices = []

    let vertCount = 0
    let treeCount = 0

    const pushVert = (px, py, pz, nx, ny, nz, cr, cg, cb, isFol, h01, ux, uy, uz) => {
      const id = vertCount++
      pos.push(px, py, pz)
      nrm.push(nx, ny, nz)
      col.push(cr, cg, cb)
      treeMeta.push(isFol, h01)
      unitDirs.push(ux, uy, uz)
      return id
    }

    const TRUNK_SIDES = 5
    const CROWN_SIDES = 6

    for (let ti = 0; ti < rawTreeSites.length; ti++) {
      if (vertCount + 42 > MAX_VERTS_PER_MESH) break
      const { seed, ll, groundElev } = rawTreeSites[ti]

      // Sink base slightly below terrain so sloped hillside trees never float
      const pBase = latLonAltToECEF(ll.latDeg, ll.lonDeg, groundElev - 1.2)
      const bx = (pBase.x - centerECEF.x) * basis.east.x + (pBase.y - centerECEF.y) * basis.east.y + (pBase.z - centerECEF.z) * basis.east.z
      const by = (pBase.x - centerECEF.x) * basis.up.x + (pBase.y - centerECEF.y) * basis.up.y + (pBase.z - centerECEF.z) * basis.up.z
      const bz = (pBase.x - centerECEF.x) * south.x + (pBase.y - centerECEF.y) * south.y + (pBase.z - centerECEF.z) * south.z

      const rLen = Math.hypot(pBase.x, pBase.y, pBase.z) || R_EARTH
      const ux = pBase.x / rLen
      const uy = pBase.y / rLen
      const uz = pBase.z / rLen
      const upX = ux * basis.east.x + uy * basis.east.y + uz * basis.east.z
      const upY = ux * basis.up.x + uy * basis.up.y + uz * basis.up.z
      const upZ = ux * south.x + uy * south.y + uz * south.z
      const { rvx, rvy, rvz, fvx, fvy, fvz } = buildRightHandedFrame(upX, upY, upZ)

      const seed2 = hashSeed(seed * 91.7, ti * 13.3)
      const seed3 = hashSeed(seed * 47.1, ti * 29.7)
      const treeH = 8.0 + seed * 12.0 // 8–20 m tall!
      const rotOff = seed2 * TAU

      // Bark color
      const barkBright = 0.85 + seed3 * 0.3
      const br = 0.16 * barkBright
      const bg = 0.11 * barkBright
      const bb = 0.075 * barkBright

      // Canopy foliage color from emerald/olive/pine palette with per-tree variation
      const pal = TREE_FOLIAGE_PALETTE[Math.floor(seed2 * TREE_FOLIAGE_PALETTE.length) % TREE_FOLIAGE_PALETTE.length]
      const folBright = 0.82 + seed3 * 0.36
      const fr = clampJS(pal[0] * folBright, 0.03, 0.45)
      const fg = clampJS(pal[1] * folBright, 0.08, 0.55)
      const fb = clampJS(pal[2] * folBright, 0.03, 0.35)

      const addLocal = (lx, ly, lz) => [
        bx + rvx * lx + upX * ly + fvx * lz,
        by + rvy * lx + upY * ly + fvy * lz,
        bz + rvz * lx + upZ * ly + fvz * lz,
      ]

      // 1) Tapered dark-bark trunk (5-sided frustum)
      const trunkH = treeH * 0.46 + 1.2
      const rBot = clampJS(treeH * 0.042, 0.35, 0.85)
      const rTop = rBot * 0.48
      const trunkBotIds = []
      const trunkTopIds = []

      for (let k = 0; k < TRUNK_SIDES; k++) {
        const ang = rotOff + (k / TRUNK_SIDES) * TAU
        const ca = Math.cos(ang)
        const sa = Math.sin(ang)
        const nx = rvx * ca + fvx * sa
        const ny = rvy * ca + fvy * sa
        const nz = rvz * ca + fvz * sa
        const p0 = addLocal(ca * rBot, 0, sa * rBot)
        const p1 = addLocal(ca * rTop, trunkH, sa * rTop)
        trunkBotIds.push(pushVert(p0[0], p0[1], p0[2], nx, ny, nz, br, bg, bb, 0, 0, ux, uy, uz))
        trunkTopIds.push(pushVert(p1[0], p1[1], p1[2], nx, ny, nz, br, bg, bb, 0, 0.3, ux, uy, uz))
      }
      for (let k = 0; k < TRUNK_SIDES; k++) {
        const kn = (k + 1) % TRUNK_SIDES
        indices.push(trunkBotIds[k], trunkTopIds[k], trunkTopIds[kn])
        indices.push(trunkBotIds[k], trunkTopIds[kn], trunkBotIds[kn])
      }

      // Helper to add a stacked organic faceted canopy crown (skirt ring + belly ring + apex)
      const addCrownTier = (yBase, tierH, radius, angShift, h01Bot, h01Top, shadeMul) => {
        const skirtIds = []
        const bellyIds = []
        const rSkirt = radius * 0.72
        const yBelly = yBase + tierH * 0.34
        const yApex = yBase + tierH

        const cR = fr * shadeMul
        const cG = fg * shadeMul
        const cB = fb * shadeMul

        for (let k = 0; k < CROWN_SIDES; k++) {
          const ang = rotOff + angShift + (k / CROWN_SIDES) * TAU
          const wobble = 0.86 + hashSeed(seed * 31.1 + k * 7.7, yBase) * 0.28
          const ca = Math.cos(ang)
          const sa = Math.sin(ang)

          const rxS = rSkirt * wobble
          const rxB = radius * wobble
          const ps = addLocal(ca * rxS, yBase, sa * rxS)
          const pb = addLocal(ca * rxB, yBelly, sa * rxB)

          // Outward + slight downward normal on underside skirt; outward + upward on belly
          let nsx = rvx * ca + fvx * sa - upX * 0.35
          let nsy = rvy * ca + fvy * sa - upY * 0.35
          let nsz = rvz * ca + fvz * sa - upZ * 0.35
          const nsL = Math.hypot(nsx, nsy, nsz) || 1
          nsx /= nsL
          nsy /= nsL
          nsz /= nsL

          let nbx = rvx * ca + fvx * sa + upX * 0.42
          let nby = rvy * ca + fvy * sa + upY * 0.42
          let nbz = rvz * ca + fvz * sa + upZ * 0.42
          const nbL = Math.hypot(nbx, nby, nbz) || 1
          nbx /= nbL
          nby /= nbL
          nbz /= nbL

          skirtIds.push(pushVert(ps[0], ps[1], ps[2], nsx, nsy, nsz, cR, cG, cB, 1, h01Bot, ux, uy, uz))
          bellyIds.push(pushVert(pb[0], pb[1], pb[2], nbx, nby, nbz, cR, cG, cB, 1, (h01Bot + h01Top) * 0.5, ux, uy, uz))
        }

        const pApex = addLocal(0, yApex, 0)
        const apexId = pushVert(pApex[0], pApex[1], pApex[2], upX, upY, upZ, cR * 1.12, cG * 1.12, cB * 1.08, 1, h01Top, ux, uy, uz)

        // Underside ring -> belly ring -> apex (CCW outward)
        for (let k = 0; k < CROWN_SIDES; k++) {
          const kn = (k + 1) % CROWN_SIDES
          indices.push(skirtIds[k], bellyIds[k], bellyIds[kn])
          indices.push(skirtIds[k], bellyIds[kn], skirtIds[kn])
          indices.push(bellyIds[k], apexId, bellyIds[kn])
        }
      }

      // 2) Lower broad canopy crown + Upper sunlit crown
      const baseRadius = treeH * (0.26 + seed3 * 0.12)
      addCrownTier(1.2 + treeH * 0.30, treeH * 0.44, baseRadius, 0.0, 0.1, 0.65, 0.92)
      addCrownTier(1.2 + treeH * 0.56, treeH * 0.44, baseRadius * 0.72, Math.PI / CROWN_SIDES, 0.5, 1.0, 1.08)

      treeCount++
    }

    if (indices.length === 0) return { geo: null, count: treeSites.length, treeSites, parkSites, tileMask }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3))
    geo.setAttribute('aTreeMeta', new THREE.Float32BufferAttribute(treeMeta, 2))
    geo.setAttribute('aUnitDir', new THREE.Float32BufferAttribute(unitDirs, 3))
    geo.setIndex(
      vertCount > 65535
        ? new THREE.Uint32BufferAttribute(indices, 1)
        : new THREE.Uint16BufferAttribute(indices, 1),
    )
    return { geo, count: treeCount, treeSites, parkSites, tileMask }
  }

  // =========================================================================
  // 4. DISPOSAL, RENDER LOOP & TELEMETRY
  // =========================================================================

  _disposeTile(rec) {
    const meshes = ['buildingMesh', 'waterMesh', 'roadMesh', 'treeMesh']
    for (const field of meshes) {
      if (rec[field]) {
        rec[field].geometry.dispose()
        rec[field] = null
      }
    }
    if (rec.group) {
      this._group.remove(rec.group)
      rec.group = null
    }
    rec.sierraWater?.material.dispose()
    rec.sierraWater = null
    rec.shoreTex?.dispose()
    rec.shoreTex = null
    rec.waterShape = null
    rec.rawBytes = null
    rec.probeElevs = null
    rec.treeSites = null
    rec.parkSites = null
    rec.lampSites = null
    rec.minimapRoads = null
    rec.minimapBuildings = null
    rec.tileMask = null
  }

  _publishCityFloraSites(ws, readyTiles) {
    if (!ws.cities) {
      ws.cities = {
        treeSites: [],
        parkSites: [],
        tileMasks: new Map(),
        siteVersion: 0,
        maskVersion: 0,
        procTreesActive: false,
        realForestActive: false,
        minimapData: { version: 0, roads: [], buildings: [] },
      }
    }
    readyTiles.sort((a, b) => a.priority - b.priority)
    let sig = ''
    for (let i = 0; i < readyTiles.length; i++) {
      const r = readyTiles[i]
      sig += `${r.key}#${r.siteRevision};`
    }
    if (sig === this._lastActiveSiteKey) return sig
    this._lastActiveSiteKey = sig

    const treeSites = []
    const parkSites = []
    const minimapRoads = []
    const minimapBuildings = []
    const tileMasks = ws.cities.tileMasks instanceof Map ? ws.cities.tileMasks : new Map()
    tileMasks.clear()

    for (let i = 0; i < readyTiles.length; i++) {
      const r = readyTiles[i]
      if (r.treeSites && r.treeSites.length > 0) {
        for (let j = 0; j < r.treeSites.length; j++) treeSites.push(r.treeSites[j])
      }
      if (r.parkSites && r.parkSites.length > 0) {
        for (let j = 0; j < r.parkSites.length; j++) parkSites.push(r.parkSites[j])
      }
      if (r.minimapRoads && r.minimapRoads.length > 0 && minimapRoads.length < MAX_MINIMAP_ROADS) {
        for (let j = 0; j < r.minimapRoads.length && minimapRoads.length < MAX_MINIMAP_ROADS; j++) {
          minimapRoads.push(r.minimapRoads[j])
        }
      }
      if (r.minimapBuildings && r.minimapBuildings.length > 0) {
        for (let j = 0; j < r.minimapBuildings.length; j++) {
          minimapBuildings.push(r.minimapBuildings[j])
        }
      }
      if (r.tileMask) {
        r.tileMask.revision = r.siteRevision
        tileMasks.set(r.key, r.tileMask)
      }
    }

    if (minimapBuildings.length > MAX_MINIMAP_BUILDINGS) {
      minimapBuildings.sort((a, b) => b.h - a.h)
      minimapBuildings.length = MAX_MINIMAP_BUILDINGS
    }

    ws.cities.treeSites = treeSites
    ws.cities.parkSites = parkSites
    ws.cities.tileMasks = tileMasks
    ws.cities.siteVersion = (ws.cities.siteVersion ?? 0) + 1
    ws.cities.maskVersion = (ws.cities.maskVersion ?? 0) + 1
    ws.cities.minimapData = {
      version: ++this._minimapVersion,
      roads: minimapRoads,
      buildings: minimapBuildings,
    }
    return sig
  }

  _syncStreetlights(ws, activeReadyTiles, siteSig) {
    if (!this._lampPostMesh || !this._lampGlowMesh || !this._lampGroup) return

    const camECEF = ws.camera.ecef
    const dxA = camECEF.x - this._lampAnchorECEF.x
    const dyA = camECEF.y - this._lampAnchorECEF.y
    const dzA = camECEF.z - this._lampAnchorECEF.z
    const movedFar = dxA * dxA + dyA * dyA + dzA * dzA > LAMP_REBUILD_MOVE_M * LAMP_REBUILD_MOVE_M

    if (siteSig === this._lastLampSyncKey && !movedFar) return
    this._lastLampSyncKey = siteSig

    const maxDist2 = LAMP_MAX_DIST_M * LAMP_MAX_DIST_M
    const candidates = []

    for (let i = 0; i < activeReadyTiles.length; i++) {
      const list = activeReadyTiles[i].lampSites
      if (!list || list.length === 0) continue
      for (let j = 0; j < list.length; j++) {
        const st = list[j]
        const e = st.ecef
        const dx = e.x - camECEF.x
        const dy = e.y - camECEF.y
        const dz = e.z - camECEF.z
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 > maxDist2) continue
        candidates.push({ st, d2 })
      }
    }

    if (candidates.length === 0) {
      this._lampActiveCount = 0
      this._lampPostMesh.count = 0
      this._lampGlowMesh.count = 0
      this._lampGroup.visible = false
      return
    }

    if (candidates.length > LAMP_POOL_CAPACITY) {
      candidates.sort((a, b) => a.d2 - b.d2)
      candidates.length = LAMP_POOL_CAPACITY
    }

    this._lampAnchorECEF.x = camECEF.x
    this._lampAnchorECEF.y = camECEF.y
    this._lampAnchorECEF.z = camECEF.z

    const af = this.ctx.anchorFrame
    const tmpPos = this._tmpLampPos
    const tmpEast = this._tmpLampEast
    const tmpUp = this._tmpLampUp
    const tmpSouth = this._tmpLampSouth
    const postArr = this._lampPostMesh.instanceMatrix.array
    const glowArr = this._lampGlowMesh.instanceMatrix.array

    const count = candidates.length
    for (let i = 0; i < count; i++) {
      const st = candidates[i].st
      af.ecefToCameraRel(st.ecef, this._lampAnchorECEF, tmpPos)

      const enu = computeENUBasis(st.latDeg, st.lonDeg)
      af.ecefDirToScene(enu.east, tmpEast).normalize()
      af.ecefDirToScene(enu.up, tmpUp).normalize()
      af.ecefDirToScene({ x: -enu.north.x, y: -enu.north.y, z: -enu.north.z }, tmpSouth).normalize()

      const rotY = Number.isFinite(st.rotY) ? st.rotY : 0
      const c = Math.cos(rotY)
      const s = Math.sin(rotY)
      const o = i * 16

      // Column 0: rotated local East (+X = cantilever arm pointing over carriageway)
      const m0 = tmpEast.x * c - tmpSouth.x * s
      const m1 = tmpEast.y * c - tmpSouth.y * s
      const m2 = tmpEast.z * c - tmpSouth.z * s
      // Column 1: local curved-Earth Up (+Y = vertical pole shaft)
      const m4 = tmpUp.x
      const m5 = tmpUp.y
      const m6 = tmpUp.z
      // Column 2: rotated local South (+Z)
      const m8 = tmpEast.x * s + tmpSouth.x * c
      const m9 = tmpEast.y * s + tmpSouth.y * c
      const m10 = tmpEast.z * s + tmpSouth.z * c

      postArr[o + 0] = m0; postArr[o + 1] = m1; postArr[o + 2] = m2; postArr[o + 3] = 0
      postArr[o + 4] = m4; postArr[o + 5] = m5; postArr[o + 6] = m6; postArr[o + 7] = 0
      postArr[o + 8] = m8; postArr[o + 9] = m9; postArr[o + 10] = m10; postArr[o + 11] = 0
      postArr[o + 12] = tmpPos.x; postArr[o + 13] = tmpPos.y; postArr[o + 14] = tmpPos.z; postArr[o + 15] = 1

      glowArr[o + 0] = m0; glowArr[o + 1] = m1; glowArr[o + 2] = m2; glowArr[o + 3] = 0
      glowArr[o + 4] = m4; glowArr[o + 5] = m5; glowArr[o + 6] = m6; glowArr[o + 7] = 0
      glowArr[o + 8] = m8; glowArr[o + 9] = m9; glowArr[o + 10] = m10; glowArr[o + 11] = 0
      glowArr[o + 12] = tmpPos.x; glowArr[o + 13] = tmpPos.y; glowArr[o + 14] = tmpPos.z; glowArr[o + 15] = 1
    }

    this._lampActiveCount = count
    this._lampPostMesh.count = count
    this._lampGlowMesh.count = count
    this._lampPostMesh.instanceMatrix.needsUpdate = true
    this._lampGlowMesh.instanceMatrix.needsUpdate = true
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene

    this._frameCounter++
    const ws = worldState
    const showCities = ws.planet.mode === 'real-earth' && ws.toggles.cities && ws.camera.altitude < 22_000
    this._group.visible = showCities
    if (!showCities) {
      this._lampLod.hide()
      this._lampLod.signature = null
      if (this._lastActiveSiteKey !== '') {
        this._lastActiveSiteKey = ''
        this._lastLampSyncKey = ''
        this._lampActiveCount = 0
        if (this._lampGroup) this._lampGroup.visible = false
        if (ws.cities) {
          ws.cities.treeSites = []
          ws.cities.parkSites = []
          ws.cities.tileMasks?.clear?.()
          ws.cities.siteVersion = (ws.cities.siteVersion ?? 0) + 1
          ws.cities.maskVersion = (ws.cities.maskVersion ?? 0) + 1
          ws.cities.minimapData = {
            version: ++this._minimapVersion,
            roads: [],
            buildings: [],
          }
        }
      }
      this.stats.activeTiles = 0
      this.stats.buildingsRendered = 0
      this.stats.treesRendered = 0
      this.stats.roadSegsRendered = 0
      this.stats.waterTilesRendered = 0
      this.stats.streetlightsRendered = 0
      this.stats.streaming = this._inFlight
      return
    }

    const af = this.ctx.anchorFrame
    const s = ws.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()
    af.ecefDirToScene(s, this._uSunDirScene.value).normalize()
    this._uBasisEast.value.set(af.basis.east.x, af.basis.east.y, af.basis.east.z)
    this._uBasisUp.value.set(af.basis.up.x, af.basis.up.y, af.basis.up.z)
    this._uBasisSouth.value.set(af.south.x, af.south.y, af.south.z)
    this._uTime.value = ws.realElapsedSec ?? 0
    const sunElevationDeg = Number.isFinite(ws.astronomy?.sunElevationDeg)
      ? ws.astronomy.sunElevationDeg
      : 35
    const nightGlow = clampJS((5 - sunElevationDeg) / 10, 0, 1)
    this._uNightGlow.value = nightGlow

    if (this._forestSystem) {
      this._forestSystem.updateFrameParams({
        time: ws.realElapsedSec ?? 0,
        sunDirECEF: s,
        camAlt: ws.camera.altitude,
        camLatDeg: ws.camera.latDeg,
        camLonDeg: ws.camera.lonDeg,
        windVector: ws.weather?.windVector,
        windSpeedMs: ws.weather?.windSpeedMs,
        stormIndex: ws.weather?.stormIndex,
      })
    }

    const showWater = Boolean(ws.toggles.water)
    const sierraWater = showWater && ws.water?.style === 'sierra'
    if (sierraWater) getSierraWaterRuntime().update(ws)
    // Bank shallows & currents are sub-pixel from high up: rasterize fields below 4 km, nearest first
    const buildShores = sierraWater && ws.camera.altitude < SIERRA_SHORE_MAX_ALT_M
    let sierraShoresReady = 0
    let shoreCandidate = null
    let shoreCandidateD2 = Infinity
    const procTreesActive = Boolean(ws.cities?.realForestActive || ws.cities?.procTreesActive || this._forestSystem)

    const { tx: cx, ty: cy } = latLonToTileXY(ws.camera.latDeg, ws.camera.lonDeg, CITY_ZOOM)
    const n = 1 << CITY_ZOOM
    const wantedKeys = new Set()

    // Stream 3x3 ring (plus 4 cardinal tiles = 13-tile diamond) around camera at z = 14
    for (let dy = -2; dy <= 2; dy++) {
      const ty = cy + dy
      if (ty < 0 || ty >= n) continue
      for (let dx = -2; dx <= 2; dx++) {
        const d2 = dx * dx + dy * dy
        if (d2 > 4.5) continue
        const tx = ((cx + dx) % n + n) % n
        const rec = this._requestTile(tx, ty, d2)
        wantedKeys.add(rec.key)
      }
    }

    const camECEF = ws.camera.ecef
    const hasDemVersion = typeof ws.planet.demVersion === 'number'
    const curDemVersion = hasDemVersion ? ws.planet.demVersion : 0
    const periodicDemCheck = this._frameCounter % 12 === 0
    const activeReadyTiles = []
    let activeTiles = 0
    let buildings = 0
    let trees = 0
    let roadSegs = 0
    let waterTiles = 0
    let rebuiltThisFrame = 0

    for (const [key, rec] of this._tiles) {
      const isWanted = wantedKeys.has(key)

      // Auto-resnap cached tiles onto newly arrived high-res AWS Terrarium DEM (max 2 tiles/frame, 0 network calls!)
      if (isWanted && rec.status === 'ready' && rec.rawBytes && rebuiltThisFrame < 2) {
        const versionAdvanced = hasDemVersion && curDemVersion !== rec.builtDemVersion
        const shouldCheck = versionAdvanced || (periodicDemCheck && (rec.builtDemZoom < 13 || !hasDemVersion))
        if (shouldCheck) {
          const nowDem = this._sampleTileDemState(rec.tx, rec.ty, ws)
          let maxDelta = 0
          if (rec.probeElevs) {
            for (let pi = 0; pi < nowDem.probeElevs.length; pi++) {
              const d = Math.abs(nowDem.probeElevs[pi] - rec.probeElevs[pi])
              if (d > maxDelta) maxDelta = d
            }
          }

          let needsRebuild = false
          if (nowDem.hasZoomApi) {
            if (rec.builtDemZoom < 12 && nowDem.minZoom >= 12) {
              needsRebuild = true
            } else if (rec.builtDemZoom < 13 && nowDem.minZoom >= 13) {
              needsRebuild = true
            } else if (nowDem.minZoom > rec.builtDemZoom && maxDelta > 0.25) {
              needsRebuild = true
            } else if (maxDelta > 0.5) {
              needsRebuild = true
            }
          } else if (maxDelta > 0.35) {
            needsRebuild = true
          }

          if (needsRebuild) {
            const rebuilt = this._buildUnifiedTile(rec.rawBytes, rec.tx, rec.ty)
            if (rebuilt && rec.group) {
              this._attachBuiltGeometries(rec, rebuilt)
              rec.builtDemVersion = curDemVersion
              rec.builtDemZoom = nowDem.minZoom
              rec.probeElevs = nowDem.probeElevs
              rec.rebuiltWithDem = true
              rec.siteRevision = ++this._siteRevisionCounter
              if (nowDem.hasZoomApi && nowDem.minZoom >= 13) {
                rec.rawBytes = null
              }
              rebuiltThisFrame++
            }
          } else {
            rec.builtDemVersion = curDemVersion
            if (nowDem.hasZoomApi && nowDem.minZoom >= 13 && rec.builtDemZoom >= 13) {
              rec.rawBytes = null
            }
          }
        }
      }

      if (rec.group) {
        rec.group.visible = isWanted
        if (isWanted) {
          af.ecefToCameraRel(rec.centerECEF, camECEF, rec.group.position)
          if (rec.waterMesh) {
            rec.waterMesh.visible = showWater
            if (showWater) {
              this._syncTileWaterStyle(rec, sierraWater, ws)
              if (sierraWater && rec.shoreTex) {
                sierraShoresReady++
              } else if (buildShores && rec.waterShape && !rec.shoreFailed) {
                const adx = Math.abs(rec.tx - cx)
                const ddx = Math.min(adx, n - adx)
                const ddy = rec.ty - cy
                const d2 = ddx * ddx + ddy * ddy
                if (d2 < shoreCandidateD2) {
                  shoreCandidateD2 = d2
                  shoreCandidate = rec
                }
              }
            }
          }
          if (rec.treeMesh) {
            rec.treeMesh.visible = !procTreesActive
          }
          activeTiles++
          buildings += rec.buildingCount
          trees += rec.treeCount
          roadSegs += rec.roadSegCount
          if (rec.hasWater && showWater) waterTiles++
          if (rec.status === 'ready') activeReadyTiles.push(rec)
        }
      }

      // Evict stale tiles well outside current city window
      if (
        !isWanted &&
        rec.status !== 'loading' &&
        this._tiles.size > 40 &&
        rec.lastUsedFrame < this._frameCounter - 60
      ) {
        this._disposeTile(rec)
        this._tiles.delete(key)
      }
    }

    // At most one Sierra shore field per frame (a few ms of CPU), nearest water tile first
    if (shoreCandidate && this._ensureTileShoreField(shoreCandidate, ws) && shoreCandidate.shoreTex) {
      sierraShoresReady++
    }

    const siteSig = this._publishCityFloraSites(ws, activeReadyTiles)

    if (nightGlow > 0.005 && ws.camera.altitude < VIIRS_HANDOFF_M) {
      this._lampLod.sync(activeReadyTiles, siteSig)
      this._lampLod.update(af, camECEF, ws.camera.altitude, camera)
    } else {
      this._lampLod.hide()
    }

    // Retain the existing near-field model and shadow budget.
    const showLamps = ws.camera.altitude < LAMP_MAX_ALTITUDE_M
    if (this._lampGroup) {
      if (showLamps) {
        this._syncStreetlights(ws, activeReadyTiles, siteSig)
        if (this._lampActiveCount > 0) {
          af.ecefToCameraRel(this._lampAnchorECEF, camECEF, this._lampGroup.position)
          this._lampGroup.visible = true
          if (this._lampGlowMesh) {
            this._lampGlowMesh.visible = nightGlow > 0.005
          }
        } else {
          this._lampGroup.visible = false
        }
      } else {
        this._lampGroup.visible = false
      }
    }

    this._pumpQueue()

    this.stats.activeTiles = activeTiles
    this.stats.buildingsRendered = buildings
    this.stats.treesRendered = procTreesActive ? (ws.flora?.culling?.trees?.visible ?? trees) : trees
    this.stats.roadSegsRendered = roadSegs
    this.stats.waterTilesRendered = waterTiles
    this.stats.sierraShoresReady = sierraShoresReady
    this.stats.streetlightsRendered = showLamps ? this._lampActiveCount : 0
    this.stats.streaming = this._inFlight
  }

  getTelemetry() {
    const on = this.ctx?.worldState.planet.mode === 'real-earth' && this.ctx?.worldState.toggles.cities
    if (!on) {
      return {
        Status: 'Standby',
        Buildings: 0,
        '3D Trees': 0,
        'Road Segs': 0,
        'Water Tiles': 0,
      }
    }
    return {
      Source: 'OpenFreeMap MVT',
      'Active Tiles': `${this.stats.activeTiles} (z${CITY_ZOOM})`,
      Buildings: this.stats.buildingsRendered.toLocaleString(),
      '3D Trees': this.stats.treesRendered.toLocaleString(),
      'Road Segs': this.stats.roadSegsRendered.toLocaleString(),
      'Water Tiles': this.stats.waterTilesRendered,
      ...(this._lampLod?.mesh.visible ? {
        'Lamp glows (single / block / district)': [
          this._lampLod.stats.singles, this._lampLod.stats.blocks, this._lampLod.stats.districts,
        ].join(' / '),
      } : {}),
      ...(this.ctx?.worldState.water?.style === 'sierra' && this.ctx?.worldState.toggles.water
        ? { 'Sierra Shores': `${this.stats.sierraShoresReady}/${this.stats.waterTilesRendered}` }
        : {}),
      Streaming: this.stats.streaming > 0 ? `${this.stats.streaming} in-flight` : 'Ready',
    }
  }

  dispose() {
    for (const rec of this._tiles.values()) {
      this._disposeTile(rec)
    }
    this._tiles.clear()
    this._facadeAtlas?.dispose()
    this._buildingMat?.dispose()
    this._waterMat?.dispose()
    this._sierraFallbackShore?.dispose()
    this._roadMat?.dispose()
    this._treeMat?.dispose()
    this._lampLod?.dispose()
    this._lampPostGeo?.dispose()
    this._lampPostMat?.dispose()
    this._lampPostMesh?.dispose?.()
    this._lampGlowGeo?.dispose()
    this._lampGlowMat?.dispose()
    this._lampGlowMesh?.dispose?.()
    if (this._group) this.ctx?.scene.remove(this._group)
  }
}
