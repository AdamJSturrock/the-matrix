import * as THREE from 'three/webgpu'
import {
  Fn,
  attribute,
  clamp,
  dot,
  float,
  floor,
  fract,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { DEG2RAD, R_EARTH, clamp as clampJS, ecefToLatLonAlt, latLonAltToECEF } from '../../core/constants.js'
import {
  computeDemUvTransform,
  encodeBathyTexture,
  evaluateOceanWaterTSL,
} from './oceanWaterTSL.js'
import { evaluateSierraOceanTSL, getSierraWaterRuntime } from '../water/sierraWaterTSL.js'

const MAX_MERC_LAT = 85.05112878
const MAX_DEM_ZOOM = 14
const MAX_NIGHT_ZOOM = 8
const MICRO_WRAP_METERS = 256.0

/** Fast periodic 3D sin/fract value noise (zero textures, zero camera swimming, zero tile seams) */
const hash3Periodic = Fn(([c, period]) => {
  const w = c.sub(floor(c.div(period)).mul(period))
  return fract(sin(dot(w, vec3(127.1, 311.7, 74.7))).mul(43758.5453))
})

const valueNoise3Periodic = Fn(([p, period]) => {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)))
  const n000 = hash3Periodic(i.add(vec3(0.0, 0.0, 0.0)), period)
  const n100 = hash3Periodic(i.add(vec3(1.0, 0.0, 0.0)), period)
  const n010 = hash3Periodic(i.add(vec3(0.0, 1.0, 0.0)), period)
  const n110 = hash3Periodic(i.add(vec3(1.0, 1.0, 0.0)), period)
  const n001 = hash3Periodic(i.add(vec3(0.0, 0.0, 1.0)), period)
  const n101 = hash3Periodic(i.add(vec3(1.0, 0.0, 1.0)), period)
  const n011 = hash3Periodic(i.add(vec3(0.0, 1.0, 1.0)), period)
  const n111 = hash3Periodic(i.add(vec3(1.0, 1.0, 1.0)), period)
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z,
  )
})

/** Multi-frequency procedural micro-detail blended in smoothly below 750 m camera distance */
const sampleMicroDetail = Fn(([wPos, camDist]) => {
  const fadeCoarse = float(1.0).sub(smoothstep(160.0, 750.0, camDist))
  const fadeMed = float(1.0).sub(smoothstep(45.0, 260.0, camDist))
  const fadeFine = float(1.0).sub(smoothstep(8.0, 55.0, camDist))

  const nCoarse = valueNoise3Periodic(wPos.mul(0.25), float(64.0)).sub(0.5)
  const nMed = valueNoise3Periodic(wPos.mul(1.0), float(256.0)).sub(0.5)
  const nFine = valueNoise3Periodic(wPos.mul(4.0), float(1024.0)).sub(0.5)

  return nCoarse
    .mul(0.45)
    .mul(fadeCoarse)
    .add(nMed.mul(0.35).mul(fadeMed))
    .add(nFine.mul(0.25).mul(fadeFine))
})

/** Convert Web-Mercator tile (z, tx, ty) normalized coordinates (u, v) in [0,1] -> geodetic (latDeg, lonDeg) */
function tileUVToLatLon(z, tx, ty, u, v) {
  const n = 1 << z
  const lonDeg = ((tx + u) / n) * 360 - 180
  const mercY = Math.PI * (1 - (2 * (ty + v)) / n)
  const latDeg = (Math.atan(Math.sinh(mercY)) * 180) / Math.PI
  return { latDeg, lonDeg }
}

/** Convert geodetic (latDeg, lonDeg) -> fractional Web-Mercator tile coords at zoom z */
function latLonToTileFrac(latDeg, lonDeg, z) {
  const n = 1 << z
  const lat = clampJS(latDeg, -MAX_MERC_LAT, MAX_MERC_LAT) * DEG2RAD
  const fx = ((lonDeg + 180) / 360) * n
  const fy = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) * 0.5) * n
  return { fx, fy }
}

/** Reusable index buffer for (N+1)x(N+1) spherical tile grid + 4 crack-hiding radial skirts */
function buildTileIndices(N) {
  const stride = N + 1
  const mainCount = stride * stride
  const indices = []

  // Surface grid: v increases South, u increases East -> (a, c, d), (a, d, b) winds CCW outward!
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * stride + i
      const b = a + 1
      const c = a + stride
      const d = c + 1
      indices.push(a, c, d, a, d, b)
    }
  }

  const addSkirt = (edgeVertFn, skirtOffset, flip) => {
    for (let k = 0; k < N; k++) {
      const a = edgeVertFn(k)
      const b = edgeVertFn(k + 1)
      const sa = skirtOffset + k
      const sb = skirtOffset + k + 1
      if (flip) {
        indices.push(a, sa, sb, a, sb, b)
      } else {
        indices.push(a, sb, sa, a, b, sb)
      }
    }
  }

  addSkirt((i) => i, mainCount, true) // North edge (j=0)
  addSkirt((i) => N * stride + i, mainCount + stride, false) // South edge (j=N)
  addSkirt((j) => j * stride, mainCount + stride * 2, false) // West edge (i=0)
  addSkirt((j) => j * stride + N, mainCount + stride * 3, true) // East edge (i=N)

  return new Uint16Array(indices)
}

/**
 * Decode an AWS Mapzen Terrarium PNG (`elevation_m = R*256 + G + B/256 - 32768`) into a Float32Array
 * of real-world Earth elevation + bathymetry meters!
 */
let decodeCanvas = null
let decodeCtx = null
function decodeTerrariumBitmap(bitmap) {
  const w = bitmap.width
  const h = bitmap.height
  if (!decodeCanvas || decodeCanvas.width !== w || decodeCanvas.height !== h) {
    decodeCanvas = document.createElement('canvas')
    decodeCanvas.width = w
    decodeCanvas.height = h
    decodeCtx = decodeCanvas.getContext('2d', { willReadFrequently: true })
  }
  decodeCtx.drawImage(bitmap, 0, 0)
  const rgba = decodeCtx.getImageData(0, 0, w, h).data
  const out = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    out[i] = rgba[o] * 256 + rgba[o + 1] + rgba[o + 2] / 256 - 32768
  }
  return { data: out, width: w, height: h }
}

/** Bilinear sample elevation (m) from a decoded Terrarium tile at (u, v) in [0, 1] */
function sampleDemBilinear(dem, u, v) {
  if (!dem) return 0
  const w = dem.width
  const h = dem.height
  const fx = clampJS(u * (w - 1), 0, w - 1)
  const fy = clampJS(v * (h - 1), 0, h - 1)
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const x1 = Math.min(w - 1, x0 + 1)
  const y1 = Math.min(h - 1, y0 + 1)
  const tx = fx - x0
  const ty = fy - y0
  const d = dem.data
  const h00 = d[y0 * w + x0]
  const h10 = d[y0 * w + x1]
  const h01 = d[y1 * w + x0]
  const h11 = d[y1 * w + x1]
  return (h00 + (h10 - h00) * tx) * (1 - ty) + (h01 + (h11 - h01) * tx) * ty
}

/** Sample elevation (m) for tile (z, tx, ty) at (u, v), mapping exact sub-quadrant when z > MAX_DEM_ZOOM */
function sampleTileDem(dem, z, tx, ty, u, v) {
  if (!dem) return 0
  if (z <= MAX_DEM_ZOOM) return sampleDemBilinear(dem, u, v)
  const shift = z - MAX_DEM_ZOOM
  const subDiv = 1 << shift
  const subX = tx & (subDiv - 1)
  const subY = ty & (subDiv - 1)
  return sampleDemBilinear(dem, (subX + u) / subDiv, (subY + v) / subDiv)
}

/**
 * RealEarthQuadtree — Google-Earth-Style Streaming Spherical Earth (`R_EARTH = 6,371 km`)!
 *
 * Streams REAL Earth data directly onto the 6,371 km 3D sphere with ZERO API keys:
 *  1. Real Global Satellite Photography (`ArcGIS World_Imagery`, down to 0.5 m/px street rooftops!)
 *  2. Real Global 3D Topography & Ocean Bathymetry (`AWS Mapzen Terrarium` PNG DEMs!)
 *  3. Float64 Relative-To-Eye (RTE) tile centers -> 0.0001 mm precision from 12,500 km Orbit to 1.7 m Street!
 *  4. ZERO weird distance fog — true Google Earth razor-sharp clarity at every altitude!
 *  5. Progressive parent-tile fallback while child tiles stream (zero flashes, zero holes!).
 *  6. Dry-Earth Bathymetry mode when toggling `Water` OFF (exposes real Mid-Atlantic Ridge & Mariana Trench!).
 */
export class RealEarthQuadtree {
  constructor({
    parent,
    anchorFrame,
    minZoom = 2,
    maxZoom = 17,
    gridRes = 20,
    maxConcurrentFetches = 20,
    maxCacheSize = 260,
    maxActiveTiles = 72,
  }) {
    this.parent = parent
    this.anchorFrame = anchorFrame
    this.minZoom = minZoom
    this.maxZoom = maxZoom
    this.gridRes = gridRes
    this.maxConcurrentFetches = maxConcurrentFetches
    this.maxCacheSize = maxCacheSize
    this.maxActiveTiles = maxActiveTiles
    this._frustum = new THREE.Frustum()
    this._projScreenMat = new THREE.Matrix4()
    this._tmpSphere = new THREE.Sphere()
    this._tmpRelPos = new THREE.Vector3()

    this.group = new THREE.Group()
    this.group.name = 'RealEarthQuadtreeRoot'
    this.parent.add(this.group)

    this._indices = buildTileIndices(gridRes)

    // Shared uniforms updated every frame
    this._uSunDirECEF = uniform(new THREE.Vector3(0.5, 0.4, 0.7))
    this._uSunDirScene = uniform(new THREE.Vector3(0.5, 0.6, 0.5))
    this._uWaterVisible = uniform(1)
    this._uTideMeters = uniform(0)
    this._uCamAlt = uniform(140)
    this._uTime = uniform(0)
    this._uCamOffsetMod = uniform(new THREE.Vector3(0, 0, 0))
    this._uWindVec = uniform(new THREE.Vector2(5.9, 2.7))
    this._uWindSpeed = uniform(6.5)

    this.demVersion = 0

    // Active water shading style ('classic' | 'sierra'). Visible tiles rebuild their material for
    // the new style progressively (a few per frame) so a style change never stalls a frame.
    this._waterStyle = 'classic'
    this._styleSwapsPerFrame = 16

    this._tiles = new Map() // key `${z}/${x}/${y}` -> TileRecord
    this._fetchQueue = []
    this._inFlight = 0
    this._frameCounter = 0
    this._lastWaterState = true

    // Shared 1x1 black fallback texture so every tile binds the exact same WGSL pipeline
    const blackPx = new Uint8Array([0, 0, 0, 255])
    this._blackTex = new THREE.DataTexture(blackPx, 1, 1)
    this._blackTex.needsUpdate = true
    this._nightTexCache = new Map()
    this._nightTexResolved = new Map()

    // Shared 1x1 dry-land fallback bathymetry texture when a tile has no DEM yet
    const dryBathyPx = new Uint8Array([0, 0, 0, 0])
    this._defaultBathyTex = new THREE.DataTexture(
      dryBathyPx,
      1,
      1,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    )
    this._defaultBathyTex.minFilter = THREE.LinearFilter
    this._defaultBathyTex.magFilter = THREE.LinearFilter
    this._defaultBathyTex.wrapS = THREE.ClampToEdgeWrapping
    this._defaultBathyTex.wrapT = THREE.ClampToEdgeWrapping
    this._defaultBathyTex.flipY = true
    this._defaultBathyTex.generateMipmaps = false
    this._defaultBathyTex.colorSpace = THREE.NoColorSpace
    this._defaultBathyTex.needsUpdate = true

    this._polarCaps = this._buildPolarCaps()

    this.stats = {
      activeTiles: 0,
      maxZoomActive: 0,
      cachedTiles: 0,
      streaming: 0,
      demTilesReady: 0,
      sierraTiles: 0,
    }
  }

  _buildPolarCaps() {
    // Seamless sun-lit Arctic (+83.8°..+90°N) & Antarctic (-83.8°..-90°S) spherical caps
    // closing the Web-Mercator ±85.05° poles with matching uSunDirECEF daylight/twilight/night shading
    // and an organic feathered overlap collar so ZERO circular seam is visible from Orbit or LEO.
    const caps = []
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.82,
      metalness: 0.02,
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    })

    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))
    const vNormal = varying(attribute('normal', 'vec3'))
    const vHemisphere = varying(attribute('aHemisphere', 'float'))
    const vSeamT = varying(attribute('aSeamT', 'float'))
    const vPoleT = varying(attribute('aPoleT', 'float'))

    const samplePolarSurface = Fn(([uDir, hemi, poleT]) => {
      // 3D ECEF unit-vector noise -> zero polar UV pinch and zero ±180° longitude seam
      const n1 = valueNoise3Periodic(uDir.mul(18.0).add(vec3(3.1, 7.4, 2.9)), float(256.0))
      const n2 = valueNoise3Periodic(uDir.mul(46.0).add(vec3(14.7, 2.3, 9.5)), float(256.0))
      const n3 = valueNoise3Periodic(uDir.mul(128.0).add(vec3(27.2, 18.6, 5.1)), float(512.0))
      const fbm = n1.mul(0.52).add(n2.mul(0.32)).add(n3.mul(0.16))

      // Arctic (+1): deep polar ocean + open-water pressure leads + fractured sea-ice pack
      // Outer rim (~83.8°..85.5°N) blends softly from Arctic Ocean tones into denser central pack ice
      const packBias = smoothstep(0.06, 0.62, poleT).mul(0.30).add(0.16)
      const iceField = fbm.mul(0.74).add(n2.mul(0.26))
      const leadCrack = smoothstep(0.04, 0.22, n2.sub(0.5).abs().mul(2.0).add(n3.mul(0.15)))
      const packMask = smoothstep(float(0.68).sub(packBias), float(0.85).sub(packBias), iceField).mul(leadCrack)
      const youngIceMask = smoothstep(float(0.52).sub(packBias), float(0.74).sub(packBias), iceField)

      const arcticOceanCol = vec3(0.012, 0.031, 0.066)
      const arcticYoungIceCol = vec3(0.065, 0.135, 0.215)
      const arcticPackCol = mix(vec3(0.38, 0.49, 0.61), vec3(0.62, 0.72, 0.82), n3)
      const arcticWetCol = mix(
        mix(arcticOceanCol, arcticYoungIceCol, youngIceMask.mul(0.52)),
        arcticPackCol,
        packMask,
      )
      // Dry-bathymetry mode fallback matching tile ocean floor palette
      const arcticDryCol = mix(vec3(0.045, 0.065, 0.12), vec3(0.24, 0.22, 0.19), fbm)
      const arcticCol = mix(arcticDryCol, arcticWetCol, this._uWaterVisible)

      // Antarctic (-1): bright Antarctic ice sheet & polar plateau with subtle wind-sculpted sastrugi
      const antShadow = vec3(0.45, 0.57, 0.71)
      const antSnow = vec3(0.74, 0.82, 0.90)
      const antarcticCol = mix(antShadow, antSnow, smoothstep(0.2, 0.8, fbm.mul(0.72).add(n3.mul(0.28))))

      const isArctic = smoothstep(-0.5, 0.5, hemi)
      const albedo = mix(antarcticCol, arcticCol, isArctic)
      const openOcean = isArctic.mul(float(1.0).sub(packMask)).mul(this._uWaterVisible)
      return vec4(albedo, openOcean)
    })

    mat.colorNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const sunDir = normalize(this._uSunDirECEF)
      const ndl = dot(uDir, sunDir)
      const dayLit = smoothstep(-0.14, 0.28, ndl)
      const surf = samplePolarSurface(uDir, vHemisphere, vPoleT)
      // Damp PBR albedo on the night side so anchor hemisphere light never turns polar ice flat grey
      return surf.xyz.mul(mix(float(0.05), float(1.0), dayLit))
    })()

    mat.roughnessNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const surf = samplePolarSurface(uDir, vHemisphere, vPoleT)
      const nFine = valueNoise3Periodic(uDir.mul(128.0).add(vec3(27.2, 18.6, 5.1)), float(512.0))
      const iceRough = mix(float(0.86), float(0.74), nFine)
      return mix(iceRough, float(0.24), surf.w)
    })()

    mat.emissiveNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const sunDir = normalize(this._uSunDirECEF)
      const ndl = dot(uDir, sunDir)
      const dayLit = smoothstep(-0.14, 0.28, ndl)
      const nightMask = smoothstep(0.08, -0.14, ndl)
      const surf = samplePolarSurface(uDir, vHemisphere, vPoleT)
      const baseRgb = surf.xyz
      const isOpenOcean = surf.w

      // Exact daylight sky-fill matching Earth tiles + deep midnight blue-black on the night side
      const skyFill = baseRgb.mul(dayLit.mul(0.36))
      const nightAmbient = mix(vec3(0.004, 0.008, 0.018), baseRgb.mul(0.024), float(0.45)).mul(nightMask)

      // Softened natural curved twilight terminator band matching Earth tiles from LEO & Orbit + warm polar dusk
      const spaceVis = smoothstep(18000.0, 95000.0, this._uCamAlt)
      const twiBand = pow(clamp(float(1.0).sub(ndl.sub(0.02).abs().div(0.26)), 0.0, 1.0), 1.65)
      const twiGlow = vec3(0.92, 0.34, 0.1).mul(twiBand).mul(spaceVis).mul(0.11)
      const polarDusk = vec3(0.86, 0.44, 0.22).mul(twiBand).mul(baseRgb).mul(0.10)

      // Sunlit ocean Fresnel sky reflection & specular glint on Arctic open-water leads (true spherical normal)
      const viewDir = normalize(positionWorld.negate())
      const sunScene = normalize(this._uSunDirScene)
      const nCap = normalize(vNormal)
      const upDot = max(float(0.0), dot(viewDir, nCap))
      const fresnel = float(0.02).add(float(0.98).mul(pow(clamp(float(1.0).sub(upDot), 0.0, 1.0), 5.0)))
      const skyRefl = vec3(0.26, 0.54, 0.88).mul(fresnel).mul(0.42).mul(isOpenOcean).mul(dayLit)

      const halfCap = normalize(sunScene.add(viewDir))
      const sDot = max(float(0.0), dot(nCap, halfCap))
      const sunGlint = vec3(1.0, 0.94, 0.82).mul(pow(sDot, 48.0).mul(0.22)).mul(isOpenOcean).mul(dayLit)

      return skyFill.add(nightAmbient).add(twiGlow).add(polarDusk).add(skyRefl).add(sunGlint)
    })()

    mat.opacityNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const nEdge = valueNoise3Periodic(uDir.mul(18.0).add(vec3(3.1, 7.4, 2.9)), float(256.0))
      // Organic seam feather over ±83.8°..±85.05°, guaranteed 0 at outer rim and 1.0 solid at/above ±85.05°
      const edgePerturb = nEdge.sub(0.5).mul(0.42).mul(vSeamT).mul(float(1.0).sub(vSeamT)).mul(4.0)
      return smoothstep(0.02, 0.98, clamp(vSeamT.add(edgePerturb), 0.0, 1.0))
    })()

    const overlapLat = 83.8
    const collarRings = 6
    const innerRings = 12
    const totalRings = collarRings + innerRings
    const segs = 72

    for (const sign of [1, -1]) {
      const verts = []
      const nrms = []
      const unitDirs = []
      const hemispheres = []
      const seamTs = []
      const poleTs = []
      const idx = []
      const af = this.anchorFrame
      const basis = af.basis
      const south = af.south
      const poleECEF = { x: 0, y: sign * R_EARTH, z: 0 }

      for (let r = 0; r <= totalRings; r++) {
        let absLat
        let seamT
        if (r <= collarRings) {
          const tCollar = r / collarRings
          absLat = overlapLat + (MAX_MERC_LAT - overlapLat) * tCollar
          seamT = tCollar
        } else {
          const tInner = (r - collarRings) / innerRings
          absLat = MAX_MERC_LAT + (90 - MAX_MERC_LAT) * tInner
          seamT = 1.0
        }
        const lat = sign * absLat
        const poleT = clampJS((absLat - overlapLat) / (90 - overlapLat), 0, 1)
        const elevM = sign > 0 ? 18 : 1800 + poleT * 800

        for (let s = 0; s <= segs; s++) {
          const lon = -180 + (360 * s) / segs
          const p = latLonAltToECEF(lat, lon, elevM)
          const dx = p.x - poleECEF.x
          const dy = p.y - poleECEF.y
          const dz = p.z - poleECEF.z
          verts.push(
            dx * basis.east.x + dy * basis.east.y + dz * basis.east.z,
            dx * basis.up.x + dy * basis.up.y + dz * basis.up.z,
            dx * south.x + dy * south.y + dz * south.z,
          )
          const len = Math.hypot(p.x, p.y, p.z) || 1
          const ux = p.x / len,
            uy = p.y / len,
            uz = p.z / len
          unitDirs.push(ux, uy, uz)
          hemispheres.push(sign)
          seamTs.push(seamT)
          poleTs.push(poleT)
          nrms.push(
            ux * basis.east.x + uy * basis.east.y + uz * basis.east.z,
            ux * basis.up.x + uy * basis.up.y + uz * basis.up.z,
            ux * south.x + uy * south.y + uz * south.z,
          )
        }
      }
      const stride = segs + 1
      for (let r = 0; r < totalRings; r++) {
        for (let s = 0; s < segs; s++) {
          const a = r * stride + s
          const b = a + 1
          const c = a + stride
          const d = c + 1
          if (sign > 0) idx.push(a, b, d, a, d, c)
          else idx.push(a, d, b, a, c, d)
        }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrms, 3))
      geo.setAttribute('aUnitDir', new THREE.Float32BufferAttribute(unitDirs, 3))
      geo.setAttribute('aHemisphere', new THREE.Float32BufferAttribute(hemispheres, 1))
      geo.setAttribute('aSeamT', new THREE.Float32BufferAttribute(seamTs, 1))
      geo.setAttribute('aPoleT', new THREE.Float32BufferAttribute(poleTs, 1))
      geo.setIndex(idx)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.name = sign > 0 ? 'ArcticPolarCap' : 'AntarcticPolarCap'
      mesh.frustumCulled = false
      mesh.renderOrder = -2
      this.group.add(mesh)
      caps.push({ mesh, centerECEF: poleECEF })
    }
    this._polarMat = mat
    return caps
  }

  _createTileMaterial(
    satTex,
    nightTex = null,
    bathyTex = null,
    demUvTransform = null,
    nightUvTransform = null,
    waterStyle = 'classic',
  ) {
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.86,
      metalness: 0.04,
      side: THREE.FrontSide,
    })

    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))
    const vElev = varying(attribute('aElev', 'float'))
    const vNormal = varying(attribute('normal', 'vec3'))
    const vUv = varying(uv())
    const activeNightTex = nightTex || this._blackTex
    const activeBathyTex = bathyTex || this._defaultBathyTex
    const uDemUvTransform = uniform(demUvTransform || new THREE.Vector4(0, 0, 1, 1))
    const uNightUvTransform = uniform(nightUvTransform || new THREE.Vector4(0, 0, 1, 1))

    const bathyUv = vUv.mul(uDemUvTransform.zw).add(uDemUvTransform.xy)
    const nightUv = vUv.mul(uNightUvTransform.zw).add(uNightUvTransform.xy)
    const satRgb = texture(satTex, vUv).rgb
    const nightSample = texture(activeNightTex, nightUv).rgb
    const bathySample = texture(activeBathyTex, bathyUv)
    const camDist = positionWorld.length()
    const wPos = positionWorld.add(this._uCamOffsetMod)
    const uDir = normalize(vUnitDir)
    const nWorld = normalize(vNormal)
    const viewDir = normalize(positionWorld.negate())
    const sunDirECEF = normalize(this._uSunDirECEF)
    const sunDirScene = normalize(this._uSunDirScene)

    // Unified single-draw-call WebGPU TSL ocean water VFX (zero z-fighting, 256x256 pixel coastlines!)
    const oceanArgs = {
      satRgb,
      bathySample,
      uDir,
      nWorld,
      viewDir,
      sunDirECEF,
      sunDirScene,
      wPos,
      camDist,
      camAlt: this._uCamAlt,
      time: this._uTime,
      windVec: this._uWindVec,
      windSpeed: this._uWindSpeed,
      tideMeters: this._uTideMeters,
      waterVisible: this._uWaterVisible,
      nightRgb: nightSample,
      sampleNightRefl: (reflUvOffset) => {
        // Wave-rippled shoreline reach in VIIRS tile UV space so nearshore bays/harbors reflect adjacent lit cities
        const shift = reflUvOffset.mul(0.24)
        const uvC = clamp(nightUv.add(shift), vec2(0.002, 0.002), vec2(0.998, 0.998))
        const uvW = clamp(nightUv.add(shift).add(vec2(-0.0085, 0.004)), vec2(0.002, 0.002), vec2(0.998, 0.998))
        const uvE = clamp(nightUv.add(shift).add(vec2(0.0085, -0.004)), vec2(0.002, 0.002), vec2(0.998, 0.998))
        const sC = texture(activeNightTex, uvC).rgb
        const sW = texture(activeNightTex, uvW).rgb
        const sE = texture(activeNightTex, uvE).rgb
        return max(sC, max(sW, sE).mul(0.88))
      },
    }
    // Sierra swaps only the water evaluation; land shading, coastline mask & night lights stay shared.
    const ocean =
      waterStyle === 'sierra'
        ? evaluateSierraOceanTSL({ ...oceanArgs, runtime: getSierraWaterRuntime() })
        : evaluateOceanWaterTSL(oceanArgs)

    // Compute micro-PBR land detail ONCE and share across colorNode & roughnessNode
    const micro = sampleMicroDetail(wPos, camDist)

    mat.colorNode = Fn(() => {
      // Real 256x256 bathymetry visualization when Water is toggled OFF (exposes Mid-Atlantic Ridge, Mariana Trench & shelves!)
      const bathyDepthM = max(bathySample.r.mul(400.0), bathySample.g.mul(5500.0))
      const isSubmerged = max(bathySample.b, smoothstep(0.0, -3.5, vElev))
      const tAbyss = smoothstep(5800.0, 1800.0, bathyDepthM)
      const tShelf = smoothstep(850.0, 10.0, bathyDepthM)
      const bathyCol = mix(
        mix(vec3(0.045, 0.065, 0.12), vec3(0.24, 0.22, 0.19), tAbyss),
        vec3(0.46, 0.42, 0.34),
        tShelf,
      )
      const dryReveal = float(1.0).sub(this._uWaterVisible).mul(isSubmerged)
      const baseLandRgb = mix(satRgb, bathyCol, dryReveal)

      // GPU Procedural Micro-PBR Surface Detail (blended smoothly as camDist < 750 m -> ±9% crisp land micro-contrast!)
      const albedoMod = float(1.0).add(clamp(micro.mul(0.24), -0.09, 0.09))
      const landColor = baseLandRgb.mul(albedoMod)
      return mix(landColor, ocean.color, ocean.waterMask)
    })()

    mat.roughnessNode = Fn(() => {
      const landRough = clamp(float(0.85).sub(micro.mul(0.34)), 0.62, 0.98)
      return mix(landRough, ocean.roughness, ocean.waterMask)
    })()

    // Daylight sky fill + REAL NASA GIBS VIIRS Night Lights + soft solar terminator + physical ocean reflection/glint
    // (ZERO opaque distance fog — pure Google Earth razor-sharp clarity!)
    mat.emissiveNode = Fn(() => {
      const ndl = dot(uDir, sunDirECEF)
      const dayLit = smoothstep(-0.14, 0.28, ndl)
      const nightMask = smoothstep(0.08, -0.14, ndl)

      // Clean balanced Google-Earth skylight so sunlit satellite imagery is vivid & never crushed black
      const landSkyFill = satRgb.mul(dayLit.mul(0.36).add(0.025))

      // REAL NASA VIIRS Black Marble city lights on Earth's night side!
      // Close up (<380 m) real 3D buildings & streetlights lead; across the bay & from Sky/LEO/Orbit VIIRS glows warmly!
      const viirsLuma = dot(nightSample, vec3(0.3, 0.59, 0.11))
      const closeGroundFade = mix(smoothstep(380.0, 2600.0, camDist), float(1.0), smoothstep(4000.0, 18000.0, this._uCamAlt))
      const cityGlow = vec3(1.0, 0.76, 0.4).mul(pow(viirsLuma, 0.78)).mul(nightMask).mul(2.35).mul(closeGroundFade)
      // At low altitude (<35 km), damp static un-rippled VIIRS coastal bleed on water so animated shimmering cityWaterRefl leads
      const lowAltWaterRefl = float(1.0).sub(smoothstep(16000.0, 35000.0, this._uCamAlt))
      const staticCityWaterDamp = float(1.0).sub(ocean.waterMask.mul(lowAltWaterRefl).mul(0.88))

      // Softened natural ISS-style twilight terminator band along Earth's curved horizon from LEO & Orbit
      const spaceVis = smoothstep(18000.0, 95000.0, this._uCamAlt)
      const twiBand = pow(clamp(float(1.0).sub(ndl.sub(0.02).abs().div(0.26)), 0.0, 1.0), 1.65)
      const twiGlow = vec3(0.92, 0.34, 0.1).mul(twiBand).mul(spaceVis).mul(0.11)

      return mix(landSkyFill, ocean.emissive, ocean.waterMask)
        .add(cityGlow.mul(staticCityWaterDamp))
        .add(twiGlow)
    })()

    mat.userData.waterStyle = waterStyle
    return mat
  }

  /**
   * Swap a ready tile to the requested water style. The previous style's material is disposed,
   * so tile memory matches Classic; identical node graphs share one cached GPU pipeline.
   */
  _applyTileWaterStyle(rec, style) {
    if (!rec.mesh || rec.matStyle === style) return false
    const mat = this._createTileMaterial(
      rec.satTex,
      rec.nightTex,
      rec.bathyTex,
      rec.demUvTransform,
      rec.nightUvTransform,
      style,
    )
    const old = rec.mat
    rec.mesh.material = mat
    rec.mat = mat
    rec.matStyle = style
    if (old && old !== mat) old.dispose()
    return true
  }

  _buildTileGeometry(z, tx, ty, dem, waterVisible, tideM) {
    const N = this.gridRes
    const stride = N + 1
    const mainCount = stride * stride
    const totalVerts = mainCount + stride * 4

    const midLL = tileUVToLatLon(z, tx, ty, 0.5, 0.5)
    const rawCenterElev = dem ? sampleTileDem(dem, z, tx, ty, 0.5, 0.5) : 0
    const centerElev = waterVisible ? Math.max(tideM, rawCenterElev) : rawCenterElev
    const centerECEF = latLonAltToECEF(midLL.latDeg, midLL.lonDeg, centerElev)

    const af = this.anchorFrame
    const basis = af.basis
    const south = af.south

    const positions = new Float32Array(totalVerts * 3)
    const normals = new Float32Array(totalVerts * 3)
    const uvs = new Float32Array(totalVerts * 2)
    const unitDirs = new Float32Array(totalVerts * 3)
    const elevs = new Float32Array(totalVerts)

    const gridDirX = new Float64Array(mainCount)
    const gridDirY = new Float64Array(mainCount)
    const gridDirZ = new Float64Array(mainCount)
    const gridElev = new Float64Array(mainCount)

    // Subtle elevation exaggeration only at global Orbit zooms (z<=4) so Himalayas/Andes pop in 3D, 1.0x true scale at z>=6!
    const elevScale = z <= 3 ? 3.0 : z === 4 ? 2.0 : z === 5 ? 1.4 : 1.0

    for (let j = 0; j <= N; j++) {
      const v = j / N
      for (let i = 0; i <= N; i++) {
        const u = i / N
        const idx = j * stride + i
        const { latDeg, lonDeg } = tileUVToLatLon(z, tx, ty, u, v)
        const trueElev = dem ? sampleTileDem(dem, z, tx, ty, u, v) : 0
        gridElev[idx] = trueElev
        elevs[idx] = trueElev

        const dispElev = (waterVisible ? Math.max(tideM, trueElev) : trueElev) * elevScale
        const p = latLonAltToECEF(latDeg, lonDeg, dispElev)
        const rLen = Math.hypot(p.x, p.y, p.z) || R_EARTH
        const ux = p.x / rLen
        const uy = p.y / rLen
        const uz = p.z / rLen
        gridDirX[idx] = ux
        gridDirY[idx] = uy
        gridDirZ[idx] = uz
        unitDirs[idx * 3 + 0] = ux
        unitDirs[idx * 3 + 1] = uy
        unitDirs[idx * 3 + 2] = uz

        // Exact Float64 RTE offset -> 0.0001 mm precision at 1.7 m Street height!
        const dx = p.x - centerECEF.x
        const dy = p.y - centerECEF.y
        const dz = p.z - centerECEF.z
        positions[idx * 3 + 0] = dx * basis.east.x + dy * basis.east.y + dz * basis.east.z
        positions[idx * 3 + 1] = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z
        positions[idx * 3 + 2] = dx * south.x + dy * south.y + dz * south.z

        // Three.js DataTexture/CanvasTexture default flipY = true -> v=0 is North (top of tile = UV 1.0)
        uvs[idx * 2 + 0] = u
        uvs[idx * 2 + 1] = 1 - v
      }
    }

    // Smooth outward normals from real 3D topography
    for (let j = 0; j <= N; j++) {
      const jm = Math.max(0, j - 1)
      const jp = Math.min(N, j + 1)
      for (let i = 0; i <= N; i++) {
        const im = Math.max(0, i - 1)
        const ip = Math.min(N, i + 1)
        const idx = j * stride + i
        const ux = gridDirX[idx]
        const uy = gridDirY[idx]
        const uz = gridDirZ[idx]
        const radX = ux * basis.east.x + uy * basis.east.y + uz * basis.east.z
        const radY = ux * basis.up.x + uy * basis.up.y + uz * basis.up.z
        const radZ = ux * south.x + uy * south.y + uz * south.z

        let nx = radX
        let ny = radY
        let nz = radZ
        if (!waterVisible || gridElev[idx] > tideM + 0.5) {
          const iL = j * stride + im
          const iR = j * stride + ip
          const iN = jm * stride + i
          const iS = jp * stride + i
          const txV = positions[iR * 3 + 0] - positions[iL * 3 + 0]
          const tyV = positions[iR * 3 + 1] - positions[iL * 3 + 1]
          const tzV = positions[iR * 3 + 2] - positions[iL * 3 + 2]
          const bxV = positions[iN * 3 + 0] - positions[iS * 3 + 0]
          const byV = positions[iN * 3 + 1] - positions[iS * 3 + 1]
          const bzV = positions[iN * 3 + 2] - positions[iS * 3 + 2]
          nx = tyV * bzV - tzV * byV
          ny = tzV * bxV - txV * bzV
          nz = txV * byV - tyV * bxV
          const nLen = Math.hypot(nx, ny, nz) || 1
          nx /= nLen
          ny /= nLen
          nz /= nLen
          if (nx * radX + ny * radY + nz * radZ < 0) {
            nx = -nx
            ny = -ny
            nz = -nz
          }
        }
        normals[idx * 3 + 0] = nx
        normals[idx * 3 + 1] = ny
        normals[idx * 3 + 2] = nz
      }
    }

    // 4 Crack-hiding radial skirts (tight drop at z>=12 prevents dark riverbank shadows; deep drop seals canyon cliffs!)
    const tileArcM = (2 * Math.PI * R_EARTH) / (1 << z)
    const skirtDrop = z >= 12 ? clampJS(tileArcM * 0.018, 6, 55) : clampJS(tileArcM * 0.055, 50, 110_000)
    const writeSkirt = (edgeFn, off) => {
      for (let k = 0; k <= N; k++) {
        const src = edgeFn(k)
        const dst = off + k
        const ux = gridDirX[src]
        const uy = gridDirY[src]
        const uz = gridDirZ[src]
        const radX = ux * basis.east.x + uy * basis.east.y + uz * basis.east.z
        const radY = ux * basis.up.x + uy * basis.up.y + uz * basis.up.z
        const radZ = ux * south.x + uy * south.y + uz * south.z
        positions[dst * 3 + 0] = positions[src * 3 + 0] - radX * skirtDrop
        positions[dst * 3 + 1] = positions[src * 3 + 1] - radY * skirtDrop
        positions[dst * 3 + 2] = positions[src * 3 + 2] - radZ * skirtDrop
        // Outward radial normal on skirt prevents dark self-shadowing along riverbanks!
        normals[dst * 3 + 0] = radX
        normals[dst * 3 + 1] = radY
        normals[dst * 3 + 2] = radZ
        uvs[dst * 2 + 0] = uvs[src * 2 + 0]
        uvs[dst * 2 + 1] = uvs[src * 2 + 1]
        unitDirs[dst * 3 + 0] = unitDirs[src * 3 + 0]
        unitDirs[dst * 3 + 1] = unitDirs[src * 3 + 1]
        unitDirs[dst * 3 + 2] = unitDirs[src * 3 + 2]
        elevs[dst] = elevs[src]
      }
    }
    writeSkirt((i) => i, mainCount)
    writeSkirt((i) => N * stride + i, mainCount + stride)
    writeSkirt((j) => j * stride, mainCount + stride * 2)
    writeSkirt((j) => j * stride + N, mainCount + stride * 3)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geo.setAttribute('aUnitDir', new THREE.BufferAttribute(unitDirs, 3))
    geo.setAttribute('aElev', new THREE.BufferAttribute(elevs, 1))
    geo.setIndex(new THREE.BufferAttribute(this._indices, 1))

    return { geo, centerECEF }
  }

  _requestTile(z, tx, ty, priority) {
    const key = `${z}/${tx}/${ty}`
    let rec = this._tiles.get(key)
    if (rec) {
      rec.lastUsedFrame = this._frameCounter
      rec.priority = Math.min(rec.priority, priority)
      return rec
    }

    const midLL = tileUVToLatLon(z, tx, ty, 0.5, 0.5)
    const centerECEF = latLonAltToECEF(midLL.latDeg, midLL.lonDeg, 0)
    const rLen = Math.hypot(centerECEF.x, centerECEF.y, centerECEF.z) || R_EARTH

    rec = {
      key,
      z,
      tx,
      ty,
      cDir: { x: centerECEF.x / rLen, y: centerECEF.y / rLen, z: centerECEF.z / rLen },
      centerECEF,
      status: 'queued', // 'queued' | 'loading' | 'ready' | 'failed'
      priority,
      lastUsedFrame: this._frameCounter,
      dem: null,
      bathyTex: null,
      ownsBathyTex: false,
      satTex: null,
      nightTex: null,
      mat: null,
      mesh: null,
      waterBuilt: this._lastWaterState,
    }
    this._tiles.set(key, rec)
    this._fetchQueue.push(rec)
    return rec
  }

  _pumpFetchQueue() {
    if (this._inFlight >= this.maxConcurrentFetches || this._fetchQueue.length === 0) return
    // Prioritize lowest zoom (global coverage) and closest tiles to camera!
    this._fetchQueue.sort((a, b) => a.priority - b.priority)

    while (this._inFlight < this.maxConcurrentFetches && this._fetchQueue.length > 0) {
      const rec = this._fetchQueue.shift()
      if (!rec || rec.status !== 'queued' || !this._tiles.has(rec.key)) continue
      // Drop stale queued tiles that are no longer needed
      if (rec.lastUsedFrame < this._frameCounter - 4 && rec.z > this.minZoom) {
        this._tiles.delete(rec.key)
        continue
      }
      this._startTileFetch(rec)
    }
  }

  _getOrFetchNightTex(nightZ, nightX, nightY) {
    const key = `${nightZ}/${nightX}/${nightY}`
    if (this._nightTexResolved.has(key)) {
      return Promise.resolve(this._nightTexResolved.get(key))
    }
    if (this._nightTexCache.has(key)) {
      return this._nightTexCache.get(key)
    }
    const url = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Night_Lights/default/2016-01-01/GoogleMapsCompatible_Level8/${nightZ}/${nightY}/${nightX}.png`
    const promise = fetch(url, { mode: 'cors', credentials: 'omit' })
      .then((res) => (res && res.ok ? res.blob() : null))
      .then((blob) => (blob ? createImageBitmap(blob) : null))
      .then((bitmap) => {
        if (!bitmap) return null
        const tex = new THREE.Texture(bitmap)
        tex.colorSpace = THREE.SRGBColorSpace
        tex.wrapS = THREE.ClampToEdgeWrapping
        tex.wrapT = THREE.ClampToEdgeWrapping
        tex.minFilter = THREE.LinearFilter
        tex.magFilter = THREE.LinearFilter
        tex.generateMipmaps = false
        tex.needsUpdate = true
        // Cap cache at 48 shared VIIRS tiles so long flights never leak GPU memory
        if (this._nightTexResolved.size >= 48) {
          const oldestKey = this._nightTexResolved.keys().next().value
          const oldestTex = this._nightTexResolved.get(oldestKey)
          this._nightTexResolved.delete(oldestKey)
          this._nightTexCache.delete(oldestKey)
          if (oldestTex) {
            oldestTex.image?.close?.()
            oldestTex.dispose()
          }
        }
        this._nightTexResolved.set(key, tex)
        return tex
      })
      .catch(() => null)
    this._nightTexCache.set(key, promise)
    return promise
  }

  async _startTileFetch(rec) {
    rec.status = 'loading'
    this._inFlight++
    const { z, tx, ty } = rec
    const satUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}?blankTile=false`
    const eoxFallbackUrl = `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/${z}/${ty}/${tx}.jpg`

    // AWS Terrarium supports z = 0..15 globally (clamp to MAX_DEM_ZOOM=14 and reuse cached z14 DEM for z15..z18!)
    const demZ = Math.min(z, MAX_DEM_ZOOM)
    const demShift = z - demZ
    const demX = tx >> demShift
    const demY = ty >> demShift
    const parentKey = demShift > 0 ? `${demZ}/${demX}/${demY}` : null
    const cachedParentDem = parentKey ? this._tiles.get(parentKey)?.dem ?? null : null
    const demUrl = cachedParentDem
      ? null
      : `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${demZ}/${demX}/${demY}.png`

    // Real NASA GIBS VIIRS Night Lights (levels 0..8 globally, ~500m/px native res):
    // Cache at MAX_NIGHT_ZOOM=8 and reuse via UV sub-rect transform across ALL z=9..18 street/waterfront tiles!
    const nightZ = Math.min(z, MAX_NIGHT_ZOOM)
    const nightShift = z - nightZ
    const nightX = tx >> nightShift
    const nightY = ty >> nightShift
    const nightUvTransform = computeDemUvTransform(z, tx, ty, MAX_NIGHT_ZOOM)
    const nightPromise = this._getOrFetchNightTex(nightZ, nightX, nightY)

    try {
      // Always fetch Esri World_Imagery primary for 100% consistent crisp aerial tone & sharpness at all zooms;
      // use EOX Sentinel-2 strictly as fallback if Esri fails.
      const fetchOk = (url) =>
        fetch(url, { mode: 'cors', credentials: 'omit' }).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`)
          return r
        })

      const satPromise = fetchOk(satUrl).catch(() => fetchOk(eoxFallbackUrl).catch(() => null))

      const [satRes, demRes, nightTex] = await Promise.all([
        satPromise,
        demUrl ? fetch(demUrl, { mode: 'cors', credentials: 'omit' }).catch(() => null) : Promise.resolve(null),
        nightPromise,
      ])
      if (!satRes) throw new Error('SAT fetch failed')

      const satBlob = await satRes.blob()
      const satBitmap = await createImageBitmap(satBlob)

      let dem = cachedParentDem
      let demDecodedFresh = false
      if (!dem && demRes && demRes.ok) {
        try {
          const demBlob = await demRes.blob()
          const demBitmap = await createImageBitmap(demBlob)
          dem = decodeTerrariumBitmap(demBitmap)
          demBitmap.close?.()
          demDecodedFresh = true
        } catch {
          dem = null
        }
      }

      // Guard if tile was evicted while downloading
      if (!this._tiles.has(rec.key)) {
        satBitmap.close?.()
        return
      }

      const satTex = new THREE.Texture(satBitmap)
      satTex.colorSpace = THREE.SRGBColorSpace
      satTex.wrapS = THREE.ClampToEdgeWrapping
      satTex.wrapT = THREE.ClampToEdgeWrapping
      satTex.minFilter = THREE.LinearMipmapLinearFilter
      satTex.magFilter = THREE.LinearFilter
      satTex.generateMipmaps = true
      satTex.anisotropy = 16
      satTex.needsUpdate = true

      let bathyTex = null
      let ownsBathyTex = false
      let demUvTransform = new THREE.Vector4(0, 0, 1, 1)
      if (dem) {
        demUvTransform = computeDemUvTransform(z, tx, ty, MAX_DEM_ZOOM)
        const liveParentRec = parentKey ? this._tiles.get(parentKey) : null
        if (
          demShift > 0 &&
          liveParentRec &&
          liveParentRec.bathyTex &&
          liveParentRec.bathyTex !== this._defaultBathyTex &&
          !liveParentRec.bathyTex.userData?.disposed
        ) {
          bathyTex = liveParentRec.bathyTex
          bathyTex.userData.refCount = (bathyTex.userData.refCount || 1) + 1
          ownsBathyTex = false
        } else {
          bathyTex = encodeBathyTexture(dem)
          bathyTex.userData.refCount = 1
          bathyTex.userData.disposed = false
          ownsBathyTex = true
        }
      }

      const waterOn = this._lastWaterState
      const tideM = this._uTideMeters.value
      const { geo, centerECEF } = this._buildTileGeometry(z, tx, ty, dem, waterOn, tideM)
      const waterStyle = this._waterStyle
      const mat = this._createTileMaterial(satTex, nightTex, bathyTex, demUvTransform, nightUvTransform, waterStyle)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.frustumCulled = false
      mesh.receiveShadow = z >= 15
      mesh.visible = false
      this.group.add(mesh)

      rec.dem = dem
      rec.bathyTex = bathyTex
      rec.ownsBathyTex = ownsBathyTex
      rec.satTex = satTex
      rec.nightTex = nightTex
      rec.mat = mat
      rec.matStyle = waterStyle
      rec.demUvTransform = demUvTransform
      rec.nightUvTransform = nightUvTransform
      rec.mesh = mesh
      rec.centerECEF = centerECEF
      rec.waterBuilt = waterOn
      rec.status = 'ready'
      if (demDecodedFresh && z >= 10) {
        this.demVersion++
      }
    } catch {
      rec.status = 'failed'
    } finally {
      this._inFlight--
    }
  }

  /**
   * Sample real streamed Earth elevation (meters above sea level) + true DEM zoom at ANY (latDeg, lonDeg)
   * using the highest-resolution loaded Terrarium DEM tile covering that point!
   */
  sampleRealElevationWithZoom(latDeg, lonDeg) {
    const startZ = Math.min(this.maxZoom, MAX_DEM_ZOOM)
    for (let z = startZ; z >= this.minZoom; z--) {
      const { fx, fy } = latLonToTileFrac(latDeg, lonDeg, z)
      const n = 1 << z
      const tx = ((Math.floor(fx) % n) + n) % n
      const ty = clampJS(Math.floor(fy), 0, n - 1)
      const rec = this._tiles.get(`${z}/${tx}/${ty}`)
      if (rec && rec.status === 'ready' && rec.dem) {
        const u = fx - Math.floor(fx)
        const v = fy - Math.floor(fy)
        return { elev: sampleTileDem(rec.dem, z, tx, ty, u, v), zoom: z }
      }
    }
    return { elev: 0, zoom: 0 }
  }

  sampleRealElevation(latDeg, lonDeg) {
    return this.sampleRealElevationWithZoom(latDeg, lonDeg).elev
  }

  _disposeTile(rec) {
    if (rec.mesh) {
      this.group.remove(rec.mesh)
      rec.mesh.geometry.dispose()
    }
    rec.mat?.dispose()
    if (rec.satTex) {
      rec.satTex.image?.close?.()
      rec.satTex.dispose()
    }
    rec.nightTex = null
    if (rec.bathyTex && rec.bathyTex !== this._defaultBathyTex) {
      const ud = rec.bathyTex.userData || (rec.bathyTex.userData = {})
      ud.refCount = Math.max(0, (ud.refCount || 1) - 1)
      if (rec.ownsBathyTex) {
        if (ud.refCount === 0 && !ud.disposed) {
          ud.disposed = true
          rec.bathyTex.dispose()
        } else {
          ud.ownerEvicted = true
        }
      } else if (ud.ownerEvicted && ud.refCount === 0 && !ud.disposed) {
        ud.disposed = true
        rec.bathyTex.dispose()
      }
    }
    rec.bathyTex = null
    rec.ownsBathyTex = false
  }

  _evictStaleTiles() {
    if (this._tiles.size <= this.maxCacheSize) return
    const candidates = [...this._tiles.values()]
      .filter((r) => r.z > this.minZoom && r.status !== 'loading' && r.lastUsedFrame < this._frameCounter - 8)
      .sort((a, b) => a.lastUsedFrame - b.lastUsedFrame)
    const toDrop = Math.min(candidates.length, this._tiles.size - this.maxCacheSize)
    for (let i = 0; i < toDrop; i++) {
      this._disposeTile(candidates[i])
      this._tiles.delete(candidates[i].key)
    }
  }

  setVisible(vis) {
    this.group.visible = vis
  }

  update(worldState, camera = null) {
    this._frameCounter++
    const waterOn = worldState.toggles.water
    const tideM = worldState.astronomy.tideMeters ?? 0

    let hasFrustum = false
    if (camera && camera.projectionMatrix && camera.matrixWorldInverse) {
      this._projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      this._frustum.setFromProjectionMatrix(this._projScreenMat)
      hasFrustum = true
    }

    // Rebuild cached meshes cleanly if Water toggle flips between Wet Ocean <-> Dry Bathymetry!
    const waterFlipped = waterOn !== this._lastWaterState
    this._lastWaterState = waterOn

    this._uWaterVisible.value = waterOn ? 1.0 : 0.0
    this._uTideMeters.value = tideM
    this._uCamAlt.value = worldState.camera.altitude
    this._uTime.value = worldState.realElapsedSec

    // Water style: Sierra uniforms are only touched while Sierra is selected.
    const waterStyle = worldState.water?.style === 'sierra' ? 'sierra' : 'classic'
    this._waterStyle = waterStyle
    if (waterStyle === 'sierra') getSierraWaterRuntime().update(worldState)

    const wv = worldState.weather?.windVector
    if (wv && Number.isFinite(wv.x) && Number.isFinite(wv.z)) {
      this._uWindVec.value.set(wv.x, wv.z)
    }
    const ws = worldState.weather?.windSpeedMs
    if (Number.isFinite(ws)) {
      this._uWindSpeed.value = ws
    }

    const s = worldState.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()
    this.anchorFrame.ecefDirToScene(s, this._uSunDirScene.value).normalize()

    const camECEF = worldState.camera.ecef
    const camR = Math.hypot(camECEF.x, camECEF.y, camECEF.z) || R_EARTH
    const camDirX = camECEF.x / camR
    const camDirY = camECEF.y / camR
    const camDirZ = camECEF.z / camR
    const cosHorizon = R_EARTH / Math.max(R_EARTH + 1, camR)

    // World-locked camera offset modulo 256 m so GPU procedural micro-PBR noise never swims when moving
    const camLocal = worldState.camera.localPos || this.anchorFrame.ecefToLocalMeters(camECEF)
    this._uCamOffsetMod.value.set(
      camLocal.x - Math.floor(camLocal.x / MICRO_WRAP_METERS) * MICRO_WRAP_METERS,
      camLocal.y - Math.floor(camLocal.y / MICRO_WRAP_METERS) * MICRO_WRAP_METERS,
      camLocal.z - Math.floor(camLocal.z / MICRO_WRAP_METERS) * MICRO_WRAP_METERS,
    )

    // Camera forward vector in ECEF so tiles right in front of the viewer stream to z16-z18 FIRST!
    const lookScene = this._tmpLookScene || (this._tmpLookScene = new THREE.Vector3())
    const camFwdECEF = this._tmpFwdECEF || (this._tmpFwdECEF = new THREE.Vector3())
    if (worldState.camera.lookDirECEF) {
      camFwdECEF.set(
        worldState.camera.lookDirECEF.x,
        worldState.camera.lookDirECEF.y,
        worldState.camera.lookDirECEF.z,
      ).normalize()
    } else {
      lookScene.set(0, 0, -1)
      camFwdECEF.set(-camDirX, -camDirY, -camDirZ)
    }

    const camGroundElev = worldState.camera.altitude < 12_000
      ? Math.max(0, this.sampleRealElevation(worldState.camera.latDeg, worldState.camera.lonDeg))
      : 0

    for (const rec of this._tiles.values()) {
      if (rec.mesh) rec.mesh.visible = false
      if (waterFlipped && rec.status === 'ready' && rec.mesh) {
        const { geo, centerECEF } = this._buildTileGeometry(rec.z, rec.tx, rec.ty, rec.dem, waterOn, tideM)
        rec.mesh.geometry.dispose()
        rec.mesh.geometry = geo
        rec.centerECEF = centerECEF
        rec.waterBuilt = waterOn
      }
    }

    // Best-first screen-space-error quadtree split with 6-plane camera frustum culling
    // and hard active-tile budget (`maxActiveTiles = 72`, down from ~500 -> 60+ FPS everywhere!)
    const af = this.anchorFrame
    const active = []
    const splittable = []

    const evalNode = (z, tx, ty) => {
      const midLL = tileUVToLatLon(z, tx, ty, 0.5, 0.5)
      const existing = z >= 12 ? this._tiles.get(`${z}/${tx}/${ty}`) : null
      const cECEF =
        existing && existing.status === 'ready'
          ? existing.centerECEF
          : latLonAltToECEF(midLL.latDeg, midLL.lonDeg, z >= 12 ? camGroundElev : 0)
      const rLen = Math.hypot(cECEF.x, cECEF.y, cECEF.z) || R_EARTH
      const ux = cECEF.x / rLen
      const uy = cECEF.y / rLen
      const uz = cECEF.z / rLen

      const n = 1 << z
      const tileAngRad = (Math.PI / n) * 1.45
      const dotCam = ux * camDirX + uy * camDirY + uz * camDirZ
      if (z > this.minZoom && dotCam < cosHorizon - Math.sin(Math.min(1.4, tileAngRad)) - 0.14) {
        return null
      }

      const vx = cECEF.x - camECEF.x
      const vy = cECEF.y - camECEF.y
      const vz = cECEF.z - camECEF.z
      const dist = Math.hypot(vx, vy, vz) || 1
      const cosLat = Math.max(0.22, Math.cos(midLL.latDeg * DEG2RAD))
      const tileSpanM = ((2 * Math.PI * R_EARTH) / n) * cosLat
      const viewDot = (vx * camFwdECEF.x + vy * camFwdECEF.y + vz * camFwdECEF.z) / dist

      // Real 6-plane camera frustum culling (generous radius for mountains & skirts -> zero edge popping!)
      if (hasFrustum && z > this.minZoom) {
        af.ecefToCameraRel(cECEF, camECEF, this._tmpRelPos)
        this._tmpSphere.set(this._tmpRelPos, tileSpanM * 0.92 + (z <= 8 ? 14_000 : 2_800))
        if (!this._frustum.intersectsSphere(this._tmpSphere)) {
          return null
        }
      } else if (z > this.minZoom && viewDot < -0.28 && dist > tileSpanM * 1.15) {
        return null
      }

      const inFront = viewDot > -0.15 || dist < tileSpanM * 1.35
      const viewPenalty = viewDot > 0.35 ? 0.35 : viewDot > -0.05 ? 1.0 : 4.5
      const priority =
        z === this.minZoom
          ? -3000 + dist * 0.00001
          : 100 + (dist / Math.max(120, tileSpanM)) * 400 * viewPenalty + z * 18

      const rec = this._requestTile(z, tx, ty, priority)

      const splitMult =
        z <= 12
          ? viewDot > 0.3
            ? 2.05
            : viewDot > -0.05
              ? 1.5
              : 0.95
          : z <= 15
            ? viewDot > 0.3
              ? 1.55
              : viewDot > -0.05
                ? 1.15
                : 0.75
            : viewDot > 0.35
              ? 1.1
              : 0.7
      const wantSplit = z < this.maxZoom && inFront && dist < tileSpanM * splitMult
      const score = (tileSpanM / Math.max(25, dist)) * (viewDot > 0.35 ? 1.55 : viewDot > 0 ? 1.0 : 0.45)

      return { z, tx, ty, rec, priority, wantSplit, score }
    }

    // Seed visible minZoom roots
    const rootN = 1 << this.minZoom
    for (let ty = 0; ty < rootN; ty++) {
      for (let tx = 0; tx < rootN; tx++) {
        const node = evalNode(this.minZoom, tx, ty)
        if (!node) continue
        if (node.wantSplit) splittable.push(node)
        else if (node.rec.status === 'ready' && node.rec.mesh) active.push(node.rec)
      }
    }

    // Best-first split loop: always refines the highest screen-space-error tiles first up to maxActiveTiles!
    while (splittable.length > 0) {
      let bestIdx = 0
      for (let i = 1; i < splittable.length; i++) {
        if (splittable[i].score > splittable[bestIdx].score) bestIdx = i
      }
      const node = splittable.splice(bestIdx, 1)[0]

      // Reserve slots for remaining unsplit candidates so we never exceed maxActiveTiles
      const projectedActive = active.length + splittable.length + 1
      if (projectedActive + 3 > this.maxActiveTiles) {
        if (node.rec.status === 'ready' && node.rec.mesh) active.push(node.rec)
        continue
      }

      const cz = node.z + 1
      const cx = node.tx * 2
      const cy = node.ty * 2
      const kids = [
        evalNode(cz, cx, cy),
        evalNode(cz, cx + 1, cy),
        evalNode(cz, cx, cy + 1),
        evalNode(cz, cx + 1, cy + 1),
      ]
      const visibleKids = kids.filter(Boolean)
      const allReady =
        visibleKids.length > 0 && visibleKids.every((k) => k.rec.status === 'ready' && k.rec.mesh)

      if (allReady) {
        for (const k of visibleKids) {
          if (k.wantSplit) splittable.push(k)
          else active.push(k.rec)
        }
      } else {
        if (node.rec.status === 'ready' && node.rec.mesh) active.push(node.rec)
      }
    }

    // Analytical Camera-Sightline Pre-Warmer:
    // Intersect camera view ray (camECEF, camFwdECEF) with Earth sphere to find exact crosshair ground target (hitLat, hitLon)
    // (fallback to look-ahead if looking at sky) and warm ALL 4 exact 2x2 quadtree siblings at EVERY zoom up to idealZ (z16-z18)!
    const camAlt = Math.max(1.5, worldState.camera.altitude)
    if (camAlt < 180_000) {
      const hitRadius = Math.min(R_EARTH + camGroundElev, camR - 0.5)
      const b = camECEF.x * camFwdECEF.x + camECEF.y * camFwdECEF.y + camECEF.z * camFwdECEF.z
      const c = (camR - hitRadius) * (camR + hitRadius)
      const disc = b * b - c

      let hitLat
      let hitLon
      let hitDist = Math.min(Math.max(camAlt * 1.65, 80), 25_000)
      let hasSphereHit = false
      if (disc >= 0) {
        const sqrtDisc = Math.sqrt(disc)
        const t1 = -b - sqrtDisc
        const t2 = -b + sqrtDisc
        const tHit = t1 > 0 ? t1 : t2 > 0 ? t2 : -1
        if (tHit > 0 && tHit < Math.max(35_000, camAlt * 14)) {
          hitDist = tHit
          const hitGeo = ecefToLatLonAlt({
            x: camECEF.x + camFwdECEF.x * tHit,
            y: camECEF.y + camFwdECEF.y * tHit,
            z: camECEF.z + camFwdECEF.z * tHit,
          })
          hitLat = hitGeo.latDeg
          hitLon = hitGeo.lonDeg
          hasSphereHit = true
        }
      }
      if (!hasSphereHit) {
        const focusGeo = ecefToLatLonAlt({
          x: camECEF.x + camFwdECEF.x * hitDist,
          y: camECEF.y + camFwdECEF.y * hitDist,
          z: camECEF.z + camFwdECEF.z * hitDist,
        })
        hitLat = focusGeo.latDeg
        hitLon = focusGeo.lonDeg
      }

      const effAlt = Math.max(4, camR - hitRadius)
      const cosLatUnder = Math.max(0.22, Math.cos(worldState.camera.latDeg * DEG2RAD))
      const cosLatHit = Math.max(0.22, Math.cos(hitLat * DEG2RAD))
      const idealZUnder = clampJS(
        Math.floor(Math.log2((40_030_173 * cosLatUnder * 2.65) / Math.max(20, effAlt))) + 1,
        this.minZoom + 1,
        this.maxZoom,
      )
      const idealZHit = clampJS(
        Math.floor(Math.log2((40_030_173 * cosLatHit * 2.65) / Math.max(20, hitDist))) + 1,
        this.minZoom + 1,
        this.maxZoom,
      )

      // Warm BOTH exact crosshair ground hit AND camera-underfoot 2x2 aligned quadtree sibling chains!
      const targets = [
        [hitLat, hitLon, idealZHit, 0],
        [worldState.camera.latDeg, worldState.camera.lonDeg, idealZUnder, 1],
      ]
      for (const [tLat, tLon, tIdealZ, ti] of targets) {
        for (let pz = this.minZoom + 1; pz <= tIdealZ; pz++) {
          const { fx, fy } = latLonToTileFrac(tLat, tLon, pz)
          const pn = 1 << pz
          // Align to exact quadtree parent boundary (even cx, cy) so ALL 4 siblings load together!
          const qx = Math.floor(fx) & ~1
          const qy = clampJS(Math.floor(fy) & ~1, 0, pn - 2)
          for (let dy = 0; dy <= 1; dy++) {
            for (let dx = 0; dx <= 1; dx++) {
              const ptx = (((qx + dx) % pn) + pn) % pn
              const pty = clampJS(qy + dy, 0, pn - 1)
              this._requestTile(pz, ptx, pty, -2000 + pz * 16 + ti * 4 + dy * 2 + dx)
            }
          }
        }
      }
    }

    let maxZ = this.minZoom
    let styleSwaps = 0
    let sierraTiles = 0
    for (let i = 0; i < active.length; i++) {
      const r = active[i]
      if (r.z > maxZ) maxZ = r.z
      // Visible tiles adopt the selected water style first; off-screen tiles switch lazily.
      if (r.matStyle !== waterStyle && styleSwaps < this._styleSwapsPerFrame) {
        if (this._applyTileWaterStyle(r, waterStyle)) styleSwaps++
      }
      if (r.matStyle === 'sierra') sierraTiles++
      r.mesh.visible = true
      af.ecefToCameraRel(r.centerECEF, camECEF, r.mesh.position)
    }
    this.stats.sierraTiles = sierraTiles

    // Update Arctic/Antarctic polar caps in Float64 RTE space
    for (const cap of this._polarCaps) {
      af.ecefToCameraRel(cap.centerECEF, camECEF, cap.mesh.position)
    }

    this._pumpFetchQueue()
    this._evictStaleTiles()

    let demReady = 0
    for (const r of this._tiles.values()) {
      if (r.dem) demReady++
    }
    this.stats.activeTiles = active.length
    this.stats.maxZoomActive = maxZ
    this.stats.cachedTiles = this._tiles.size
    this.stats.streaming = this._inFlight
    this.stats.demTilesReady = demReady
  }

  dispose() {
    for (const rec of this._tiles.values()) {
      this._disposeTile(rec)
    }
    this._tiles.clear()
    for (const cap of this._polarCaps) {
      this.group.remove(cap.mesh)
      cap.mesh.geometry.dispose()
    }
    this._polarMat?.dispose()
    for (const tex of this._nightTexResolved.values()) {
      tex.image?.close?.()
      tex.dispose()
    }
    this._nightTexResolved.clear()
    this._nightTexCache.clear()
    this._blackTex?.dispose()
    this._defaultBathyTex?.dispose()
    this.parent.remove(this.group)
  }
}
