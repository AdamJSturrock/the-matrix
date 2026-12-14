import * as THREE from 'three/webgpu'
import {
  Fn,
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
  max,
  mix,
  normalLocal,
  normalWorld,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  transformNormalToView,
  uniform,
  varying,
  vec3,
} from 'three/tsl'
import { PbfReader } from 'pbf'
import { VectorTile, classifyRings } from '@mapbox/vector-tile'
import { Earcut } from 'three/src/extras/Earcut.js'
import { Subsystem } from '../../core/Subsystem.js'
import { DEG2RAD, R_EARTH, TAU, clamp as clampJS, latLonAltToECEF } from '../../core/constants.js'

const CITY_ZOOM = 14
const MAX_MERC_LAT = 85.05112878
const MAX_VERTS_PER_MESH = 60_000
const MAX_TREES_PER_TILE = 350
const TILE_TEMPLATE =
  /^https:\/\/tiles\.openfreemap\.org\/planet\/[a-z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/i

const ROAD_WIDTHS = {
  motorway: 14,
  trunk: 11,
  primary: 11,
  secondary: 8,
  tertiary: 6,
}

const ROAD_TIERS = {
  tertiary: 0.0,
  secondary: 0.35,
  primary: 0.7,
  trunk: 0.78,
  motorway: 1.0,
}

const LANDCOVER_TREE_CLASSES = new Set(['wood', 'forest', 'grass'])
const LANDCOVER_TREE_SUBCLASSES = new Set(['park', 'wood', 'forest', 'garden'])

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
    this._buildingMat = null
    this._waterMat = null
    this._roadMat = null
    this._treeMat = null
    this._tiles = new Map() // key `${z}/${tx}/${ty}` -> record
    this._endpointPromise = null
    this._inFlight = 0
    this._maxConcurrent = 3
    this._queue = []
    this._frameCounter = 0

    this._uSunDirECEF = uniform(new THREE.Vector3(0.5, 0.4, 0.7))
    this._uSunDirScene = uniform(new THREE.Vector3(0.5, 0.6, 0.4))
    this._uTime = uniform(0)

    this.stats = {
      activeTiles: 0,
      buildingsRendered: 0,
      treesRendered: 0,
      roadSegsRendered: 0,
      waterTilesRendered: 0,
      streaming: 0,
    }
  }

  async init(ctx) {
    this.ctx = ctx
    this._group = new THREE.Group()
    this._group.name = 'RealCitySystemRoot'
    ctx.scene.add(this._group)

    this._buildingMat = this._createSharedBuildingMaterial()
    this._waterMat = this._createSharedWaterMaterial()
    this._roadMat = this._createSharedRoadMaterial()
    this._treeMat = this._createSharedTreeMaterial()
  }

  // =========================================================================
  // 1. SHARED TSL MATERIALS (4 total globally -> zero compile stalls!)
  // =========================================================================

  _createSharedBuildingMaterial() {
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.6,
      metalness: 0.24,
    })

    // aColor = linear RGB architectural color (from real OSM colour or height palette)
    // aMeta  = (buildingHeightM, localYAboveBaseM, surfaceType [0=wall, 0.35=crown, 1=roof], seed01)
    // aLocalXZ = (wallPerimeterMeters or roofLX, roofLZ)
    const vColor = varying(attribute('aColor', 'vec3'))
    const vMeta = varying(attribute('aMeta', 'vec4'))
    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))
    const vLocalXZ = varying(attribute('aLocalXZ', 'vec2'))

    mat.colorNode = Fn(() => {
      const hM = vMeta.x
      const yLocal = vMeta.y
      const surf = vMeta.z
      const seed = vMeta.w

      const isRoof = smoothstep(0.65, 0.9, surf)
      const isCrown = smoothstep(0.15, 0.3, surf).mul(float(1.0).sub(isRoof))
      const tallT = smoothstep(38.0, 105.0, hM)

      const dist = cameraPosition.sub(positionWorld).length()
      const detailFade = float(1.0).sub(smoothstep(800.0, 3600.0, dist))

      // Ground-contact ambient occlusion so buildings anchor cleanly onto streets
      const baseAO = mix(float(0.5), float(1.0), smoothstep(0.0, 20.0, yLocal))

      // Architectural window grid & dark mullions (uniform metric spacing along wall perimeter)
      const bayWidth = mix(float(3.4), float(3.1), tallT)
      const floorHeight = float(3.6)
      const winU = fract(vLocalXZ.x.div(bayWidth))
      const winV = fract(yLocal.div(floorHeight))

      const padU = mix(float(0.18), float(0.1), tallT)
      const padVBot = mix(float(0.24), float(0.14), tallT)
      const padVTop = mix(float(0.84), float(0.9), tallT)

      const rawPane = smoothstep(padU, padU.add(0.06), winU)
        .mul(smoothstep(float(1.0).sub(padU), float(1.0).sub(padU).sub(0.06), winU))
        .mul(smoothstep(padVBot, padVBot.add(0.07), winV))
        .mul(smoothstep(padVTop, padVTop.sub(0.07), winV))
      const paneMask = mix(mix(float(0.32), float(0.68), tallT), rawPane, detailFade)

      // Dark mullion frames & subtle floor spandrel bands
      const mullionFrame = smoothstep(0.06, 0.14, winU).mul(smoothstep(0.94, 0.86, winU))
      const spandrel = smoothstep(0.12, 0.24, winV)
      const frameCol = vColor.mul(mix(float(0.42), float(0.76), mullionFrame.mul(spandrel)))

      // Sky-Fresnel glass reflection: pow(1 - ndv, 3.5) * skyRefl
      const viewDir = normalize(cameraPosition.sub(positionWorld))
      const nW = normalize(normalWorld)
      const ndv = clamp(dot(nW, viewDir), 0.0, 1.0)
      const fresnel = pow(float(1.0).sub(ndv), 3.5)

      const ndl = dot(normalize(vUnitDir), normalize(this._uSunDirECEF))
      const dayMask = smoothstep(-0.1, 0.25, ndl)
      const sunsetMask = pow(clamp(float(1.0).sub(abs(ndl.sub(0.04)).div(0.22)), 0.0, 1.0), 2.0)

      const skyDay = mix(vec3(0.38, 0.62, 0.9), vec3(0.95, 0.62, 0.36), sunsetMask.mul(0.6))
      const skyRefl = mix(vec3(0.04, 0.07, 0.14), skyDay, dayMask)

      const glassBase = vColor.mul(mix(float(0.52), float(0.82), tallT))
      const reflStrength = mix(float(0.32), float(1.15), tallT)
      const paneCol = glassBase.add(skyRefl.mul(fresnel).mul(reflStrength))

      const mainFacade = mix(frameCol, paneCol, paneMask).mul(baseAO)

      // Rooftop mechanical crown walls: darker louvered aluminum/concrete screen
      const louver = smoothstep(0.25, 0.55, fract(yLocal.mul(1.6)))
      const crownCol = vColor.mul(0.46).mul(mix(float(0.75), float(1.08), louver))

      // Gravel / concrete / slate architectural roof
      const roofPattern = fract(sin(floor(vLocalXZ.x.div(6.0)).mul(19.1).add(floor(vLocalXZ.y.div(6.0)).mul(37.7))).mul(43758.5453))
      const roofSlate = mix(vec3(0.18, 0.2, 0.24), vec3(0.34, 0.33, 0.32), seed)
      const roofCol = mix(roofSlate, vColor.mul(0.42), float(0.22)).mul(mix(float(0.88), float(1.06), roofPattern))

      const wallOrCrown = mix(mainFacade, crownCol, isCrown)
      return mix(wallOrCrown, roofCol, isRoof)
    })()

    mat.roughnessNode = Fn(() => {
      const hM = vMeta.x
      const yLocal = vMeta.y
      const surf = vMeta.z
      const isRoof = smoothstep(0.65, 0.9, surf)
      const isCrown = smoothstep(0.15, 0.3, surf).mul(float(1.0).sub(isRoof))
      const tallT = smoothstep(38.0, 105.0, hM)

      const bayWidth = mix(float(3.4), float(3.1), tallT)
      const winU = fract(vLocalXZ.x.div(bayWidth))
      const winV = fract(yLocal.div(3.6))
      const paneMask = smoothstep(0.12, 0.2, winU)
        .mul(smoothstep(0.88, 0.8, winU))
        .mul(smoothstep(0.18, 0.26, winV))
        .mul(smoothstep(0.88, 0.8, winV))

      const masonryRough = mix(float(0.82), float(0.44), tallT)
      const glassRough = mix(float(0.34), float(0.14), tallT)
      const wallRough = mix(masonryRough, glassRough, paneMask)
      return mix(mix(wallRough, float(0.68), isCrown), float(0.88), isRoof)
    })()

    mat.metalnessNode = Fn(() => {
      const hM = vMeta.x
      const surf = vMeta.z
      const isRoof = smoothstep(0.65, 0.9, surf)
      const isCrown = smoothstep(0.15, 0.3, surf).mul(float(1.0).sub(isRoof))
      const tallT = smoothstep(38.0, 105.0, hM)
      const wallMetal = mix(float(0.08), float(0.58), tallT)
      return mix(mix(wallMetal, float(0.32), isCrown), float(0.08), isRoof)
    })()

    // Glowing warm & cool illuminated office/apartment windows at dusk & night!
    mat.emissiveNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const sunDir = normalize(this._uSunDirECEF)
      const ndl = dot(uDir, sunDir)
      const nightMask = smoothstep(0.14, -0.08, ndl)

      const hM = vMeta.x
      const yLocal = vMeta.y
      const surf = vMeta.z
      const seed = vMeta.w
      const mainWallMask = float(1.0).sub(smoothstep(0.15, 0.3, surf))
      const tallT = smoothstep(38.0, 105.0, hM)

      const bayWidth = mix(float(3.4), float(3.1), tallT)
      const floorIdx = floor(yLocal.div(3.6))
      const colIdx = floor(vLocalXZ.x.div(bayWidth))
      const winU = fract(vLocalXZ.x.div(bayWidth))
      const winV = fract(yLocal.div(3.6))

      const inPane = smoothstep(0.16, 0.24, winU)
        .mul(smoothstep(0.84, 0.76, winU))
        .mul(smoothstep(0.24, 0.33, winV))
        .mul(smoothstep(0.84, 0.74, winV))

      // Combine per-window & per-floor coherence so skyscrapers show authentic lit office suites
      const winHash = fract(sin(floorIdx.mul(17.3).add(colIdx.mul(31.7)).add(seed.mul(91.1))).mul(43758.5453))
      const floorHash = fract(sin(floorIdx.mul(23.7).add(seed.mul(57.3))).mul(43758.5453))
      const combined = mix(winHash, floorHash, tallT.mul(0.45))
      const isLit = smoothstep(0.44, 0.58, combined)

      const warmApt = vec3(1.0, 0.76, 0.38)
      const coolOffice = vec3(0.76, 0.89, 1.0)
      const winCol = mix(warmApt, coolOffice, clamp(fract(winHash.mul(7.3)).mul(0.65).add(tallT.mul(0.35)), 0.0, 1.0))

      // Subtle daytime skylight bounce so shadowed downtown canyons aren't crushed black
      const dayFill = vec3(0.045, 0.058, 0.075).mul(smoothstep(-0.1, 0.25, ndl))
      const nightWindows = winCol.mul(inPane).mul(isLit).mul(mainWallMask).mul(nightMask).mul(1.75)
      return dayFill.add(nightWindows)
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

    // aRoadUV    = (uAcross [-1..+1], distAlongMeters)
    // aRoadClass = (classTier [0..1], isBridge [0 or 1])
    const vRoadUV = varying(attribute('aRoadUV', 'vec2'))
    const vRoadClass = varying(attribute('aRoadClass', 'vec2'))
    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))

    mat.colorNode = Fn(() => {
      const u = vRoadUV.x
      const absU = abs(u)
      const dM = vRoadUV.y
      const tier = vRoadClass.x
      const isBridge = vRoadClass.y

      const dist = cameraPosition.sub(positionWorld).length()
      const markFade = float(1.0).sub(smoothstep(500.0, 2200.0, dist))
      const grainFade = float(1.0).sub(smoothstep(120.0, 900.0, dist))

      // Dark micro-textured charcoal asphalt + subtle tire tracks
      const grain = fract(sin(floor(u.mul(18.0)).mul(12.9898).add(floor(dM.mul(2.5)).mul(78.233))).mul(43758.5453))
      const asphaltBase = mix(vec3(0.072, 0.075, 0.082), vec3(0.115, 0.118, 0.126), grain.mul(grainFade).add(0.35))
      const tireWear = float(1.0).sub(smoothstep(0.18, 0.0, abs(absU.sub(0.44))).mul(0.14))
      let col = asphaltBase.mul(tireWear)

      // Subtle raised concrete curb / bridge parapet edge
      const curbMask = smoothstep(0.86, 0.94, absU)
      const curbCol = mix(vec3(0.28, 0.28, 0.27), vec3(0.42, 0.43, 0.44), isBridge)
      col = mix(col, curbCol, curbMask)

      // Crisp dashed center line (amber/gold on major roads, crisp white/amber on smaller roads)
      const isMajor = smoothstep(0.45, 0.65, tier)
      const dashCycle = fract(dM.div(9.0))
      const dashMask = smoothstep(0.28, 0.34, dashCycle).mul(smoothstep(0.84, 0.78, dashCycle))

      const centerBand = float(1.0).sub(smoothstep(0.025, 0.058, absU))
      const doubleCenter = float(1.0).sub(smoothstep(0.02, 0.045, abs(absU.sub(0.045))))
      const centerLine = mix(centerBand.mul(dashMask), doubleCenter, isMajor)
      const centerCol = mix(vec3(0.88, 0.86, 0.78), vec3(0.92, 0.68, 0.14), isMajor)
      col = mix(col, centerCol, centerLine.mul(markFade).mul(0.9))

      // Dashed white multi-lane stripes on motorways / trunks / primaries
      const laneStripe = float(1.0).sub(smoothstep(0.018, 0.042, abs(absU.sub(0.48)))).mul(dashMask).mul(isMajor)
      col = mix(col, vec3(0.86, 0.88, 0.9), laneStripe.mul(markFade).mul(0.75))

      // Crisp white shoulder edge lines on highways
      const edgeLine = smoothstep(0.78, 0.81, absU).mul(smoothstep(0.86, 0.83, absU)).mul(isMajor)
      col = mix(col, vec3(0.82, 0.84, 0.86), edgeLine.mul(markFade).mul(0.65))

      return col
    })()

    mat.emissiveNode = Fn(() => {
      // Subtle streetlight sheen on major arteries at night
      const ndl = dot(normalize(vUnitDir), normalize(this._uSunDirECEF))
      const nightMask = smoothstep(0.1, -0.08, ndl)
      const tier = vRoadClass.x
      const dM = vRoadUV.y
      const lampPulse = pow(sin(dM.mul(0.18)).mul(0.5).add(0.5), 3.0)
      return vec3(0.22, 0.15, 0.06).mul(lampPulse).mul(tier.mul(0.7).add(0.2)).mul(nightMask)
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
      bytes: null,
      midGround: 0,
      rebuiltWithDem: false,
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

      const built = this._buildUnifiedTile(bytes, rec.tx, rec.ty)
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
      rec.bytes = bytes
      rec.rebuiltWithDem = Math.abs(built.midGround) > 0.01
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

    rec.centerECEF = built.centerECEF
    rec.midGround = built.midGround
    rec.buildingCount = built.buildingCount
    rec.treeCount = built.treeCount
    rec.roadSegCount = built.roadSegCount
    rec.hasWater = Boolean(built.waterGeo)
  }

  // =========================================================================
  // 3. SINGLE-PASS 4-LAYER MVT RECONSTRUCTION ENGINE
  // =========================================================================

  _buildUnifiedTile(bytes, tx, ty) {
    const vt = new VectorTile(new PbfReader(new Uint8Array(bytes)))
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
      basis,
      south,
      sampleElev,
      tideM,
      midGround,
      centerECEF,
      tileMeters,
    }

    // Parse all 4 real OpenFreeMap vector layers from the same VectorTile in ONE pass!
    const bldg = this._buildBuildingsGeo(vt.layers['building'], ctxTile)
    const water = this._buildWaterGeo(vt.layers['water'], ctxTile)
    const roads = this._buildRoadsGeo(vt.layers['transportation'], ctxTile)
    const trees = this._buildTreesGeo(
      vt.layers['landcover'],
      vt.layers['park'],
      vt.layers['landuse'],
      vt.layers['water'],
      ctxTile,
    )

    if (!bldg.geo && !water.geo && !roads.geo && !trees.geo) {
      return null
    }

    return {
      centerECEF,
      midGround,
      buildingGeo: bldg.geo,
      buildingCount: bldg.count,
      waterGeo: water.geo,
      roadGeo: roads.geo,
      roadSegCount: roads.segCount,
      treeGeo: trees.geo,
      treeCount: trees.count,
    }
  }

  // --- Layer 1: AAA PBR 3D Buildings (OSM hex colour + stepped penthouse crowns) ---
  _buildBuildingsGeo(layer, t) {
    if (!layer || layer.length === 0) return { geo: null, count: 0 }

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
      features.push({ f, props, height, baseH })
    }
    if (features.length === 0) return { geo: null, count: 0 }
    features.sort((a, b) => b.height - a.height)

    const pos = []
    const nrm = []
    const col = []
    const meta = []
    const unitDirs = []
    const localXZ = []
    const indices = []

    let vertCount = 0
    let buildingCount = 0

    const pushVert = (px, py, pz, nx, ny, nz, cr, cg, cb, hM, yLocal, surf, seed, ux, uy, uz, lx, lz) => {
      const id = vertCount++
      pos.push(px, py, pz)
      nrm.push(nx, ny, nz)
      col.push(cr, cg, cb)
      meta.push(hM, yLocal, surf, seed)
      unitDirs.push(ux, uy, uz)
      localXZ.push(lx, lz)
      return id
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
      const groundElev = Math.max(0, sampleElev ? sampleElev(bLL.latDeg, bLL.lonDeg) : midGround)
      // Sink foundation 4m below terrain so hillside buildings NEVER float
      const bottomElev = groundElev + baseH - (baseH === 0 ? 4.0 : 0)
      const topElev = groundElev + height
      const seed = hashSeed(tx * 13.7 + cu * 100, ty * 29.3 + cv * 100)
      const [cr, cg, cb] = pickBuildingColor(props, height, seed)

      const cE = latLonAltToECEF(bLL.latDeg, bLL.lonDeg, groundElev)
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

            const wallH = height - baseH
            const v0 = pushVert(b0[0], b0[1], b0[2], nx, ny, nz, cr, cg, cb, height, 0, 0, seed, ux, uy, uz, u0, 0)
            const v1 = pushVert(b1[0], b1[1], b1[2], nx, ny, nz, cr, cg, cb, height, 0, 0, seed, ux, uy, uz, u1, 0)
            const v2 = pushVert(t1[0], t1[1], t1[2], nx, ny, nz, cr, cg, cb, height, wallH, 0, seed, ux, uy, uz, u1, wallH)
            const v3 = pushVert(t0[0], t0[1], t0[2], nx, ny, nz, cr, cg, cb, height, wallH, 0, seed, ux, uy, uz, u0, wallH)
            indices.push(v0, v2, v1, v0, v3, v2)
          }
        }

        // Triangulate main roof via Three.js Earcut
        if (roofPts.length >= 3 && vertCount + roofPts.length <= MAX_VERTS_PER_MESH) {
          const tris = Earcut.triangulate(flat2D, holeIndices, 2)
          if (tris.length >= 3) {
            const baseIdx = vertCount
            const wallH = height - baseH
            for (let k = 0; k < roofPts.length; k++) {
              const rp = roofPts[k]
              pushVert(rp[0], rp[1], rp[2], upX, upY, upZ, cr, cg, cb, height, wallH, 1, seed, ux, uy, uz, rp[3], rp[4])
            }
            for (let ti = 0; ti < tris.length; ti += 3) {
              indices.push(baseIdx + tris[ti], baseIdx + tris[ti + 2], baseIdx + tris[ti + 1])
            }
          }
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
            const baseWallH = height - baseH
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

              const v0 = pushVert(b0[0], b0[1], b0[2], nx, ny, nz, cr, cg, cb, height, baseWallH, 0.35, seed, ux, uy, uz, u0, baseWallH)
              const v1 = pushVert(b1[0], b1[1], b1[2], nx, ny, nz, cr, cg, cb, height, baseWallH, 0.35, seed, ux, uy, uz, u1, baseWallH)
              const v2 = pushVert(t1[0], t1[1], t1[2], nx, ny, nz, cr, cg, cb, height, baseWallH + crownH, 0.35, seed, ux, uy, uz, u1, baseWallH + crownH)
              const v3 = pushVert(t0[0], t0[1], t0[2], nx, ny, nz, cr, cg, cb, height, baseWallH + crownH, 0.35, seed, ux, uy, uz, u0, baseWallH + crownH)
              indices.push(v0, v2, v1, v0, v3, v2)
            }

            if (cRoofPts.length >= 3 && vertCount + cRoofPts.length <= MAX_VERTS_PER_MESH) {
              const cTris = Earcut.triangulate(cFlat2D, [], 2)
              if (cTris.length >= 3) {
                const cBaseIdx = vertCount
                for (let k = 0; k < cRoofPts.length; k++) {
                  const rp = cRoofPts[k]
                  pushVert(rp[0], rp[1], rp[2], upX, upY, upZ, cr, cg, cb, height, baseWallH + crownH, 1, seed, ux, uy, uz, rp[3], rp[4])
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

    if (indices.length === 0) return { geo: null, count: 0 }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3))
    geo.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 4))
    geo.setAttribute('aUnitDir', new THREE.Float32BufferAttribute(unitDirs, 3))
    geo.setAttribute('aLocalXZ', new THREE.Float32BufferAttribute(localXZ, 2))
    geo.setIndex(
      vertCount > 65535
        ? new THREE.Uint32BufferAttribute(indices, 1)
        : new THREE.Uint16BufferAttribute(indices, 1),
    )
    return { geo, count: buildingCount }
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

    for (let i = 0; i < layer.length; i++) {
      if (vertCount > MAX_VERTS_PER_MESH - 16) break
      const f = layer.feature(i)
      if (f.type !== 3) continue
      const props = f.properties
      if (props.intermittent === 1) continue

      const cls = props.class ?? ''
      const isInlandPond = cls === 'pond' || cls === 'lake' || cls === 'swimming_pool' || cls === 'fountain' ? 1.0 : 0.0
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

        for (let ri = 0; ri < rings.length; ri++) {
          const ring = rings[ri]
          if (ring.length < 3) continue
          if (ri > 0) holeIndices.push(flat2D.length / 2)

          let len = ring.length
          if (len > 3 && ring[0].x === ring[len - 1].x && ring[0].y === ring[len - 1].y) {
            len--
          }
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
    return { geo }
  }

  // --- Layer 3: Real 3D Crisp Asphalt Roads & Bridges (`vt.layers['transportation']`) ---
  _buildRoadsGeo(layer, t) {
    if (!layer || layer.length === 0) return { geo: null, segCount: 0 }

    const { tx, ty, basis, south, sampleElev, tideM, midGround, centerECEF } = t

    const pos = []
    const nrm = []
    const roadUV = []
    const roadClass = []
    const unitDirs = []
    const indices = []

    let vertCount = 0
    let segCount = 0

    for (let i = 0; i < layer.length; i++) {
      if (vertCount > MAX_VERTS_PER_MESH - 16) break
      const f = layer.feature(i)
      if (f.type !== 2) continue
      const props = f.properties
      const cls = props.class
      const width = ROAD_WIDTHS[cls]
      if (!width) continue
      if (props.brunnel === 'tunnel') continue

      const isBridge = props.brunnel === 'bridge' ? 1.0 : 0.0
      const tier = ROAD_TIERS[cls] ?? 0.0
      const halfW = width * 0.5
      const extent = f.extent || 4096
      const lines = f.loadGeometry()

      for (let li = 0; li < lines.length; li++) {
        const line = lines[li]
        if (!line || line.length < 2) continue
        if (vertCount + line.length * 2 > MAX_VERTS_PER_MESH) break

        // Convert polyline points to RTE scene-space points + outward normals
        const pts = []
        for (let k = 0; k < line.length; k++) {
          const u = line[k].x / extent
          const v = line[k].y / extent
          const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
          const gElev = sampleElev ? sampleElev(ll.latDeg, ll.lonDeg) : midGround
          const alt = isBridge > 0.5
            ? Math.max(tideM, gElev) + 2.15
            : Math.max(0, gElev) + 0.65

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

        const baseIdx = vertCount
        let distAlong = 0
        for (let k = 0; k < pts.length; k++) {
          const p = pts[k]
          let rx = 0
          let ry = 0
          let rz = 0
          let scale = halfW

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
              scale = halfW / cosHalf
            }
          }

          if (k > 0) distAlong += segLen[k - 1]

          // Left vertex (-1)
          pos.push(p.px - rx * scale, p.py - ry * scale, p.pz - rz * scale)
          nrm.push(p.upX, p.upY, p.upZ)
          roadUV.push(-1.0, distAlong)
          roadClass.push(tier, isBridge)
          unitDirs.push(p.ux, p.uy, p.uz)

          // Right vertex (+1)
          pos.push(p.px + rx * scale, p.py + ry * scale, p.pz + rz * scale)
          nrm.push(p.upX, p.upY, p.upZ)
          roadUV.push(1.0, distAlong)
          roadClass.push(tier, isBridge)
          unitDirs.push(p.ux, p.uy, p.uz)

          vertCount += 2
        }

        // Connect mitered quad strip facing +Up: (L0, R0, R1), (L0, R1, L1)
        for (let k = 0; k < pts.length - 1; k++) {
          const l0 = baseIdx + k * 2
          const r0 = l0 + 1
          const l1 = l0 + 2
          const r1 = l0 + 3
          indices.push(l0, r0, r1, l0, r1, l1)
          segCount++
        }
      }
    }

    if (indices.length === 0) return { geo: null, segCount: 0 }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aRoadUV', new THREE.Float32BufferAttribute(roadUV, 2))
    geo.setAttribute('aRoadClass', new THREE.Float32BufferAttribute(roadClass, 2))
    geo.setAttribute('aUnitDir', new THREE.Float32BufferAttribute(unitDirs, 3))
    geo.setIndex(
      vertCount > 65535
        ? new THREE.Uint32BufferAttribute(indices, 1)
        : new THREE.Uint16BufferAttribute(indices, 1),
    )
    return { geo, segCount }
  }

  // --- Layer 4: Real 3D Parks & Forests (`landcover` + `park`, clipped cleanly out of water!) ---
  _buildTreesGeo(landcoverLayer, parkLayer, landuseLayer, waterLayer, t) {
    const { tx, ty, basis, south, sampleElev, midGround, centerECEF } = t

    // Collect qualifying forest / wood / grass / park polygons with fast AABBs
    const polys = []
    const collectLayer = (layer, mode) => {
      if (!layer || layer.length === 0) return
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i)
        if (f.type !== 3) continue
        const props = f.properties
        const cls = props.class ?? ''
        const sub = props.subclass ?? ''

        let density = 0
        if (mode === 'landcover') {
          if (cls === 'wood' || cls === 'forest' || sub === 'wood' || sub === 'forest') {
            density = 1.0
          } else if (sub === 'park' || sub === 'garden') {
            density = 0.85
          } else if (cls === 'grass') {
            density = 0.52
          } else if (!LANDCOVER_TREE_CLASSES.has(cls) && !LANDCOVER_TREE_SUBCLASSES.has(sub)) {
            continue
          }
        } else if (mode === 'park') {
          density = 0.78
        } else if (mode === 'landuse') {
          if (cls === 'park' || sub === 'park' || sub === 'garden') {
            density = 0.72
          } else {
            continue
          }
        }
        if (density <= 0) continue

        const extent = f.extent || 4096
        const invExt = 1 / extent
        const classified = classifyRings(f.loadGeometry())
        for (let pi = 0; pi < classified.length; pi++) {
          const rings = classified[pi]
          const outer = rings[0]
          if (!outer || outer.length < 3) continue
          let minU = Infinity
          let maxU = -Infinity
          let minV = Infinity
          let maxV = -Infinity
          for (let k = 0; k < outer.length; k++) {
            const u = outer[k].x * invExt
            const v = outer[k].y * invExt
            if (u < minU) minU = u
            if (u > maxU) maxU = u
            if (v < minV) minV = v
            if (v > maxV) maxV = v
          }
          if (maxU < 0 || minU > 1 || maxV < 0 || minV > 1) continue
          polys.push({ rings, invExt, minU, maxU, minV, maxV, density })
        }
      }
    }

    collectLayer(landcoverLayer, 'landcover')
    collectLayer(parkLayer, 'park')
    collectLayer(landuseLayer, 'landuse')
    if (polys.length === 0) return { geo: null, count: 0 }

    // Collect water exclusion polygons so trees NEVER spawn inside rivers, bays, or park ponds!
    const waterPolys = []
    if (waterLayer && waterLayer.length > 0) {
      for (let i = 0; i < waterLayer.length; i++) {
        const f = waterLayer.feature(i)
        if (f.type !== 3) continue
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
          waterPolys.push({ rings, invExt, minU, maxU, minV, maxV })
        }
      }
    }

    // Deterministically scatter up to 520 trees per tile across a 32x32 jittered grid
    // traversed in uniform coprime order so parks & forests fill densely without spawning in water!
    const GRID = 32
    const TOTAL_CELLS = GRID * GRID // 1024; gcd(257, 1024) = 1
    const MAX_SCATTER = 520
    const startOffset = ((tx * 73 + ty * 137) & 511) % TOTAL_CELLS
    const treeSites = []

    for (let step = 0; step < TOTAL_CELLS && treeSites.length < MAX_SCATTER; step++) {
      const cellIdx = (startOffset + step * 257) % TOTAL_CELLS
      const gx = cellIdx % GRID
      const gy = (cellIdx / GRID) | 0
      const jx = hashSeed(tx * 41.3 + gx * 1.73, ty * 19.7 + gy * 2.41)
      const jy = hashSeed(tx * 23.9 + gx * 3.17, ty * 53.1 + gy * 1.29)
      const u = (gx + 0.14 + jx * 0.72) / GRID
      const v = (gy + 0.14 + jy * 0.72) / GRID

      // Reject points inside any river / bay / pond polygon
      let inWater = false
      for (let wi = 0; wi < waterPolys.length; wi++) {
        const wp = waterPolys[wi]
        if (u < wp.minU || u > wp.maxU || v < wp.minV || v > wp.maxV) continue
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
          if (bestDensity >= 0.99) break
        }
      }

      if (bestDensity <= 0) continue
      const densRoll = hashSeed(tx * 67.1 + gx * 5.1, ty * 89.3 + gy * 7.3)
      if (densRoll > bestDensity) continue

      const seed = hashSeed(tx * 17.9 + u * 500, ty * 31.3 + v * 500)
      treeSites.push({ u, v, seed })
    }

    if (treeSites.length === 0) return { geo: null, count: 0 }

    // Build ONE merged low-poly 3D layered tree mesh per tile:
    // Each tree = tapered 5-sided bark trunk + 2 stacked organic 6-sided faceted canopy crowns (38 verts/tree)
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

    for (let ti = 0; ti < treeSites.length; ti++) {
      if (vertCount + 42 > MAX_VERTS_PER_MESH) break
      const { u, v, seed } = treeSites[ti]
      const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
      const gElev = sampleElev ? sampleElev(ll.latDeg, ll.lonDeg) : midGround
      if (gElev < -0.5) continue
      const groundElev = Math.max(0, gElev)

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

    if (indices.length === 0) return { geo: null, count: 0 }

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
    return { geo, count: treeCount }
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
    rec.bytes = null
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    this._frameCounter++
    const ws = worldState
    const showCities = ws.planet.mode === 'real-earth' && ws.toggles.cities && ws.camera.altitude < 22_000
    this._group.visible = showCities
    if (!showCities) {
      this.stats.activeTiles = 0
      this.stats.buildingsRendered = 0
      this.stats.treesRendered = 0
      this.stats.roadSegsRendered = 0
      this.stats.waterTilesRendered = 0
      this.stats.streaming = this._inFlight
      return
    }

    const af = this.ctx.anchorFrame
    const s = ws.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()
    af.ecefDirToScene(s, this._uSunDirScene.value).normalize()
    this._uTime.value = ws.realElapsedSec ?? 0

    const showWater = Boolean(ws.toggles.water)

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
    const sampleElev = ws.planet.sampleRealElevation
    let activeTiles = 0
    let buildings = 0
    let trees = 0
    let roadSegs = 0
    let waterTiles = 0
    let rebuiltThisFrame = 0

    for (const [key, rec] of this._tiles) {
      const isWanted = wantedKeys.has(key)
      if (
        isWanted &&
        rec.status === 'ready' &&
        rec.bytes &&
        rebuiltThisFrame < 1 &&
        this._frameCounter % 20 === 0 &&
        sampleElev
      ) {
        const midLL = tileUVToLatLon(CITY_ZOOM, rec.tx, rec.ty, 0.5, 0.5)
        const nowGround = sampleElev(midLL.latDeg, midLL.lonDeg)
        if (Math.abs(nowGround - rec.midGround) > 4.0) {
          const rebuilt = this._buildUnifiedTile(rec.bytes, rec.tx, rec.ty)
          if (rebuilt && rec.group) {
            this._attachBuiltGeometries(rec, rebuilt)
            rec.rebuiltWithDem = true
            rebuiltThisFrame++
          }
        }
      }

      if (rec.group) {
        rec.group.visible = isWanted
        if (isWanted) {
          af.ecefToCameraRel(rec.centerECEF, camECEF, rec.group.position)
          if (rec.waterMesh) {
            rec.waterMesh.visible = showWater
          }
          activeTiles++
          buildings += rec.buildingCount
          trees += rec.treeCount
          roadSegs += rec.roadSegCount
          if (rec.hasWater && showWater) waterTiles++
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

    this._pumpQueue()

    this.stats.activeTiles = activeTiles
    this.stats.buildingsRendered = buildings
    this.stats.treesRendered = trees
    this.stats.roadSegsRendered = roadSegs
    this.stats.waterTilesRendered = waterTiles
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
      Streaming: this.stats.streaming > 0 ? `${this.stats.streaming} in-flight` : 'Ready',
    }
  }

  dispose() {
    for (const rec of this._tiles.values()) {
      this._disposeTile(rec)
    }
    this._tiles.clear()
    this._buildingMat?.dispose()
    this._waterMat?.dispose()
    this._roadMat?.dispose()
    this._treeMat?.dispose()
    if (this._group) this.ctx?.scene.remove(this._group)
  }
}
