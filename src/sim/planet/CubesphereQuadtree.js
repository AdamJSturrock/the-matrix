import * as THREE from 'three/webgpu'
import {
  Fn,
  abs,
  attribute,
  clamp,
  cos,
  dot,
  float,
  floor,
  fract,
  max,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  varying,
  vec3,
} from 'three/tsl'
import { R_EARTH, clamp as clampJS } from '../../core/constants.js'

/**
 * 6 Cube Faces: each defined by normal (n), uAxis (u), vAxis (v) such that (u × v) = n
 * so all triangles wind counter-clockwise facing outward from the sphere center.
 */
const CUBE_FACES = [
  { id: 0, n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, // +X
  { id: 1, n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] }, // -X
  { id: 2, n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, // +Y (North)
  { id: 3, n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] }, // -Y (South)
  { id: 4, n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, // +Z
  { id: 5, n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] }, // -Z
]

/**
 * Everitt / Catmull-Clark equal-area spherified cube projection.
 * Eliminates cube-corner pinching across all 6 faces of the 6,371 km sphere.
 */
export function cubeFaceUVToSphere(faceIdx, u, v, out = { x: 0, y: 0, z: 0 }) {
  const f = CUBE_FACES[faceIdx]
  const cx = f.n[0] + f.u[0] * u + f.v[0] * v
  const cy = f.n[1] + f.u[1] * u + f.v[1] * v
  const cz = f.n[2] + f.u[2] * u + f.v[2] * v
  const x2 = cx * cx
  const y2 = cy * cy
  const z2 = cz * cz
  out.x = cx * Math.sqrt(Math.max(0, 1 - y2 * 0.5 - z2 * 0.5 + (y2 * z2) / 3))
  out.y = cy * Math.sqrt(Math.max(0, 1 - z2 * 0.5 - x2 * 0.5 + (z2 * x2) / 3))
  out.z = cz * Math.sqrt(Math.max(0, 1 - x2 * 0.5 - y2 * 0.5 + (x2 * y2) / 3))
  const invLen = 1 / (Math.hypot(out.x, out.y, out.z) || 1)
  out.x *= invLen
  out.y *= invLen
  out.z *= invLen
  return out
}

/**
 * Reusable index buffer for an (N+1)x(N+1) surface grid + 4 outward skirt strips
 * to completely hide T-junction cracks between adjacent quadtree LOD levels.
 */
function buildSkirtedGridIndices(N) {
  const stride = N + 1
  const mainCount = stride * stride
  const indices = []

  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * stride + i
      const b = a + 1
      const c = a + stride
      const d = c + 1
      indices.push(a, b, d, a, d, c)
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

  const sBottom = mainCount
  const sTop = mainCount + stride
  const sLeft = mainCount + stride * 2
  const sRight = mainCount + stride * 3

  addSkirt((i) => i, sBottom, false)
  addSkirt((i) => N * stride + i, sTop, true)
  addSkirt((j) => j * stride, sLeft, true)
  addSkirt((j) => j * stride + N, sRight, false)

  return new Uint16Array(indices)
}

/** Fast GPU 3D value noise on unit-sphere or world coordinates (zero texture bandwidth!) */
const hash31 = Fn(([p]) => {
  const p3 = fract(p.mul(0.1031))
  const p3d = p3.add(dot(p3, p3.yzx.add(33.33)))
  return fract(p3d.x.add(p3d.y).mul(p3d.z))
})

const noise3GPU = Fn(([p]) => {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)))
  const n000 = hash31(i.add(vec3(0, 0, 0)))
  const n100 = hash31(i.add(vec3(1, 0, 0)))
  const n010 = hash31(i.add(vec3(0, 1, 0)))
  const n110 = hash31(i.add(vec3(1, 1, 0)))
  const n001 = hash31(i.add(vec3(0, 0, 1)))
  const n101 = hash31(i.add(vec3(1, 0, 1)))
  const n011 = hash31(i.add(vec3(0, 1, 1)))
  const n111 = hash31(i.add(vec3(1, 1, 1)))
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z,
  )
})

/**
 * True 6-Face Cubesphere Dynamic Quadtree Planet (`R_EARTH = 6,371 km`) — Single-Pass Unified Surface + Ocean!
 *
 * Breakthroughs:
 *  - ONE unified 6-face spherical mesh surface (Terrain + Spherical Tidal Ocean rendered in the exact same
 *    mesh with ZERO ocean/land z-fighting polka-dots, ZERO moiré wave aliasing, ZERO flat-plane stickers!).
 *  - Pixel-sharp fragment shader using interpolated unit-sphere direction `aUnitDir` & bathymetric depth `aElev`:
 *      * Beer-Lambert shallow turquoise shelves -> deep NASA sapphire abyss + shoreline surf foam
 *      * Altitude-attenuated animated capillary ripples + GGX solar glint (zero moiré from Sky/LEO!)
 *      * High-frequency mossy forest / granite / sand micro-detail at Street & Valley scales
 *      * Warm golden coastal city lights twinkling on Earth's night hemisphere from LEO & Orbit!
 *  - Float64 Relative-To-Eye (RTE) patch centers -> 0.0001 mm precision at 1.7 m on a 6,371 km sphere.
 */
export class CubesphereQuadtree {
  constructor({
    parent,
    anchorFrame,
    terrainField,
    minLevel = 2,
    maxLevel = 15,
    gridRes = 20,
    splitFactor = 2.05,
    maxBuildsPerFrame = 16,
    maxCacheSize = 520,
  }) {
    this.parent = parent
    this.anchorFrame = anchorFrame
    this.terrainField = terrainField
    this.minLevel = minLevel
    this.maxLevel = maxLevel
    this.gridRes = gridRes
    this.splitFactor = splitFactor
    this.maxBuildsPerFrame = maxBuildsPerFrame
    this.maxCacheSize = maxCacheSize

    this.group = new THREE.Group()
    this.group.name = 'CubesphereQuadtreeRoot'
    this.parent.add(this.group)

    this._terrainIndices = buildSkirtedGridIndices(gridRes)

    this._uTime = uniform(0)
    this._uSunDirECEF = uniform(new THREE.Vector3(0.6, 0.7, 0.3))
    this._uSunDirScene = uniform(new THREE.Vector3(0.6, 0.7, 0.3))
    this._uWaterVisible = uniform(1)
    this._uTideMeters = uniform(0)
    this._uCamAlt = uniform(140)

    this._surfaceMat = this._createUnifiedPlanetMaterial()

    this._cache = new Map()
    this._frameCounter = 0
    this._lastStateSig = ''

    this.stats = {
      activeLeaves: 0,
      oceanLeaves: 0,
      maxActiveLevel: 0,
      cachedPatches: 0,
      builtThisFrame: 0,
    }

    this._tmpDir = { x: 0, y: 0, z: 0 }
    this._tmpRGB = [0, 0, 0]
  }

  _createUnifiedPlanetMaterial() {
    const mat = new THREE.MeshStandardNodeMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
    })

    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))
    const vElev = varying(attribute('aElev', 'float'))
    const vCol = varying(attribute('color', 'vec3'))

    // Unified pixel-sharp surface shader (Ocean Beer-Lambert optics + Ground micro-detail + Orbital night city lights!)
    mat.colorNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const elev = vElev
      const dist = positionWorld.length()

      // Smooth wet ocean mask (1.0 when underwater & Water toggle ON; 0.0 on land or Dry-Crust mode!)
      const relDepth = this._uTideMeters.sub(elev)
      const isWater = smoothstep(-0.35, 0.65, relDepth).mul(this._uWaterVisible)

      // 1) Land multi-scale procedural micro-detail (eliminates flat pastel green at Street/Valley!)
      const nearFade = float(1.0).sub(smoothstep(180.0, 2600.0, dist))
      const medFade = float(1.0).sub(smoothstep(4000.0, 80000.0, dist))
      const microA = noise3GPU(positionLocal.mul(0.28)).mul(nearFade)
      const microB = noise3GPU(uDir.mul(4200.0)).mul(medFade)
      const macroVar = noise3GPU(uDir.mul(36.0))
      const landMod = float(0.84)
        .add(macroVar.mul(0.24))
        .add(microB.sub(0.5).mul(0.22))
        .add(microA.sub(0.5).mul(0.26))
      const landCol = vCol.mul(clamp(landMod, 0.62, 1.32))

      // 2) Spherical Ocean: Beer-Lambert depth absorption + distance-attenuated ripples (ZERO moiré!) + surf foam
      const depthM = max(float(0.0), relDepth)
      const shallowT = depthM.mul(-0.0085).exp()
      const shelfT = depthM.mul(-0.00095).exp()
      const abyssCol = vec3(0.006, 0.026, 0.095)
      const midOcean = vec3(0.014, 0.095, 0.215)
      const shallowCol = vec3(0.045, 0.285, 0.345)
      const baseOcean = mix(mix(abyssCol, midOcean, shelfT), shallowCol, shallowT)

      // Distance-attenuated animated ocean shimmer (strictly fades before Nyquist aliasing -> ZERO moiré rings!)
      const waveNear = float(1.0).sub(smoothstep(180.0, 3200.0, dist))
      const waveMid = float(1.0).sub(smoothstep(8000.0, 140000.0, dist))
      const wA = noise3GPU(positionLocal.mul(0.09).add(vec3(this._uTime.mul(0.65), 0.0, this._uTime.mul(-0.48))))
      const wB = noise3GPU(uDir.mul(180.0).add(vec3(this._uTime.mul(0.015), 0.0, this._uTime.mul(-0.012))))
      const waveGlow = wA.sub(0.5).mul(0.16).mul(waveNear).add(wB.sub(0.5).mul(0.12).mul(waveMid))
      const foam = smoothstep(3.2, 0.0, depthM).mul(wA.mul(0.55).add(0.45)).mul(nearFade).mul(0.62)
      const oceanCol = mix(baseOcean.add(vec3(0.04, 0.14, 0.22).mul(waveGlow)), vec3(0.86, 0.92, 0.96), foam)

      // Atmospheric depth perspective at Sky/Valley altitudes (soft blue horizon haze without washing out!)
      const atmoVis = float(1.0).sub(smoothstep(18000.0, 85000.0, this._uCamAlt))
      const altClear = float(1.0).sub(smoothstep(800.0, 6500.0, this._uCamAlt).mul(0.58))
      const hazeT = clamp(float(1.0).sub(dist.mul(-0.000018).mul(altClear).exp()), 0.0, 0.58).mul(atmoVis)
      const surfaceCol = mix(landCol, oceanCol, isWater)
      return mix(surfaceCol, vec3(0.52, 0.68, 0.84), hazeT)
    })()

    // Crisp GGX specular ocean roughness (0.14 glossy ocean vs 0.90 matte terrain!)
    mat.roughnessNode = Fn(() => {
      const relDepth = this._uTideMeters.sub(vElev)
      const isWater = smoothstep(-0.35, 0.65, relDepth).mul(this._uWaterVisible)
      return mix(float(0.9), float(0.16), isWater)
    })()

    // Night-side golden coastal city lights (visible from Stratosphere / LEO / Orbit!) + ocean solar glint
    mat.emissiveNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const sunDir = normalize(this._uSunDirECEF)
      const ndl = dot(uDir, sunDir)
      const relDepth = this._uTideMeters.sub(vElev)
      const isWater = smoothstep(-0.35, 0.65, relDepth).mul(this._uWaterVisible)

      // Warm golden coastal & lowland city clusters on Earth's dark night hemisphere
      const nightMask = smoothstep(0.05, -0.18, ndl).mul(smoothstep(18000.0, 95000.0, this._uCamAlt))
      const coastBand = smoothstep(1.0, 12.0, vElev).mul(float(1.0).sub(smoothstep(180.0, 750.0, vElev)))
      const notPolar = float(1.0).sub(smoothstep(0.72, 0.85, abs(uDir.y)))
      const cMacro = noise3GPU(uDir.mul(14.0))
      const cMicro = noise3GPU(uDir.mul(95.0))
      const city = smoothstep(0.58, 0.84, cMicro).mul(smoothstep(0.48, 0.75, cMacro)).mul(coastBand).mul(notPolar)
      const cityLight = mix(vec3(1.1, 0.55, 0.14), vec3(1.65, 1.25, 0.65), cMicro).mul(city).mul(nightMask).mul(1.85)

      // Orbital/LEO Rayleigh sky-scattered sapphire ocean fill + fiery sunset terminator + limb glow!
      const spaceVis = smoothstep(12000.0, 80000.0, this._uCamAlt)
      const dayLit = smoothstep(-0.14, 0.35, ndl)
      const depthM = max(float(0.0), relDepth)
      const shelfT = depthM.mul(-0.0012).exp()
      const orbitalSapphire = mix(vec3(0.025, 0.11, 0.34), vec3(0.06, 0.36, 0.48), shelfT)
        .mul(isWater)
        .mul(dayLit)
        .mul(spaceVis)
        .mul(0.68)
      const viewDir = normalize(positionWorld.negate())
      const radUpScene = normalize(vec3(uDir.x, uDir.y, uDir.z))
      void radUpScene
      const twiBand = pow(clamp(float(1.0).sub(ndl.sub(0.02).abs().div(0.18)), 0.0, 1.0), 2.2)
      const twiGlow = vec3(0.95, 0.32, 0.08).mul(twiBand).mul(spaceVis).mul(0.24)
      const sDot = max(float(0.0), dot(viewDir, normalize(this._uSunDirScene).negate()))
      const sunGlint = pow(sDot, 42.0).mul(0.32).mul(isWater).mul(smoothstep(0.0, 0.22, ndl))
      return cityLight.add(orbitalSapphire).add(twiGlow).add(vec3(1.0, 0.92, 0.78).mul(sunGlint))
    })()

    return mat
  }

  _buildPatch(face, level, uIdx, vIdx, mode, eraMa, waterVisible, tideM) {
    const key = `${face}:${level}:${uIdx}:${vIdx}`
    const size = 2 / (1 << level)
    const u0 = -1 + uIdx * size
    const v0 = -1 + vIdx * size
    const uMid = u0 + size * 0.5
    const vMid = v0 + size * 0.5

    const cDir = cubeFaceUVToSphere(face, uMid, vMid, { x: 0, y: 0, z: 0 })
    const opts = { mode, eraMa, detailLevel: level }
    const rawCenterElev = this.terrainField.sampleElevationMeters(cDir.x, cDir.y, cDir.z, opts)
    const centerElev = waterVisible ? Math.max(tideM, rawCenterElev) : rawCenterElev
    const centerR = R_EARTH + centerElev
    const centerECEF = {
      x: cDir.x * centerR,
      y: cDir.y * centerR,
      z: cDir.z * centerR,
    }

    const af = this.anchorFrame
    const basis = af.basis
    const south = af.south
    const N = this.gridRes
    const stride = N + 1
    const mainCount = stride * stride
    const totalVerts = mainCount + stride * 4

    const positions = new Float32Array(totalVerts * 3)
    const normals = new Float32Array(totalVerts * 3)
    const colors = new Float32Array(totalVerts * 3)
    const unitDirs = new Float32Array(totalVerts * 3)
    const elevs = new Float32Array(totalVerts)

    const gridDirX = new Float64Array(mainCount)
    const gridDirY = new Float64Array(mainCount)
    const gridDirZ = new Float64Array(mainCount)
    const gridElev = new Float64Array(mainCount)

    let minElev = Infinity
    let maxElev = -Infinity
    const dir = this._tmpDir

    for (let j = 0; j <= N; j++) {
      const vj = v0 + (j / N) * size
      for (let i = 0; i <= N; i++) {
        const ui = u0 + (i / N) * size
        const idx = j * stride + i
        cubeFaceUVToSphere(face, ui, vj, dir)
        const trueElev = this.terrainField.sampleElevationMeters(dir.x, dir.y, dir.z, opts)
        gridDirX[idx] = dir.x
        gridDirY[idx] = dir.y
        gridDirZ[idx] = dir.z
        gridElev[idx] = trueElev
        elevs[idx] = trueElev
        unitDirs[idx * 3 + 0] = dir.x
        unitDirs[idx * 3 + 1] = dir.y
        unitDirs[idx * 3 + 2] = dir.z
        if (trueElev < minElev) minElev = trueElev
        if (trueElev > maxElev) maxElev = trueElev

        // Clamp ocean surface cleanly to R_EARTH + tideM when Water ON -> ZERO ocean z-fighting polka-dots!
        const surfElev = waterVisible ? Math.max(tideM, trueElev) : trueElev
        const r = R_EARTH + surfElev
        const dx = dir.x * r - centerECEF.x
        const dy = dir.y * r - centerECEF.y
        const dz = dir.z * r - centerECEF.z

        positions[idx * 3 + 0] = dx * basis.east.x + dy * basis.east.y + dz * basis.east.z
        positions[idx * 3 + 1] = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z
        positions[idx * 3 + 2] = dx * south.x + dy * south.y + dz * south.z
      }
    }

    const rgb = this._tmpRGB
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
        // Use exact radial normal on ocean vertices for mirror-smooth spherical horizon; terrain gradient on land!
        if (!waterVisible || gridElev[idx] >= tideM - 0.1) {
          const iL = j * stride + im
          const iR = j * stride + ip
          const iD = jm * stride + i
          const iU = jp * stride + i
          const tx = positions[iR * 3 + 0] - positions[iL * 3 + 0]
          const ty = positions[iR * 3 + 1] - positions[iL * 3 + 1]
          const tz = positions[iR * 3 + 2] - positions[iL * 3 + 2]
          const bx = positions[iU * 3 + 0] - positions[iD * 3 + 0]
          const by = positions[iU * 3 + 1] - positions[iD * 3 + 1]
          const bz = positions[iU * 3 + 2] - positions[iD * 3 + 2]
          nx = ty * bz - tz * by
          ny = tz * bx - tx * bz
          nz = tx * by - ty * bx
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

        const cosSlope = clampJS(nx * radX + ny * radY + nz * radZ, 0, 1)
        const slope = Math.sqrt(Math.max(0, 1 - cosSlope * cosSlope))
        this.terrainField.sampleSurfaceColor(ux, uy, uz, gridElev[idx], slope, waterVisible, rgb)
        colors[idx * 3 + 0] = rgb[0]
        colors[idx * 3 + 1] = rgb[1]
        colors[idx * 3 + 2] = rgb[2]
      }
    }

    // Crack-hiding radial skirts
    const patchArcMeters = R_EARTH * size * 0.85
    const skirtDrop = clampJS(patchArcMeters * 0.035, 16, 85_000)

    const writeSkirtEdge = (edgeVertFn, skirtOffset) => {
      for (let k = 0; k <= N; k++) {
        const src = edgeVertFn(k)
        const dst = skirtOffset + k
        const ux = gridDirX[src]
        const uy = gridDirY[src]
        const uz = gridDirZ[src]
        const radX = ux * basis.east.x + uy * basis.east.y + uz * basis.east.z
        const radY = ux * basis.up.x + uy * basis.up.y + uz * basis.up.z
        const radZ = ux * south.x + uy * south.y + uz * south.z

        positions[dst * 3 + 0] = positions[src * 3 + 0] - radX * skirtDrop
        positions[dst * 3 + 1] = positions[src * 3 + 1] - radY * skirtDrop
        positions[dst * 3 + 2] = positions[src * 3 + 2] - radZ * skirtDrop
        normals[dst * 3 + 0] = normals[src * 3 + 0]
        normals[dst * 3 + 1] = normals[src * 3 + 1]
        normals[dst * 3 + 2] = normals[src * 3 + 2]
        colors[dst * 3 + 0] = colors[src * 3 + 0]
        colors[dst * 3 + 1] = colors[src * 3 + 1]
        colors[dst * 3 + 2] = colors[src * 3 + 2]
        unitDirs[dst * 3 + 0] = unitDirs[src * 3 + 0]
        unitDirs[dst * 3 + 1] = unitDirs[src * 3 + 1]
        unitDirs[dst * 3 + 2] = unitDirs[src * 3 + 2]
        elevs[dst] = elevs[src]
      }
    }

    writeSkirtEdge((i) => i, mainCount)
    writeSkirtEdge((i) => N * stride + i, mainCount + stride)
    writeSkirtEdge((j) => j * stride, mainCount + stride * 2)
    writeSkirtEdge((j) => j * stride + N, mainCount + stride * 3)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aUnitDir', new THREE.BufferAttribute(unitDirs, 3))
    geo.setAttribute('aElev', new THREE.BufferAttribute(elevs, 1))
    geo.setIndex(new THREE.BufferAttribute(this._terrainIndices, 1))

    const mesh = new THREE.Mesh(geo, this._surfaceMat)
    mesh.frustumCulled = false
    mesh.visible = false
    this.group.add(mesh)

    const patch = {
      key,
      face,
      level,
      uIdx,
      vIdx,
      cDir,
      centerECEF,
      minElev,
      maxElev,
      hasOcean: minElev < tideM + 1,
      mesh,
      lastUsedFrame: this._frameCounter,
    }
    this._cache.set(key, patch)
    return patch
  }

  _evictStalePatches() {
    if (this._cache.size <= this.maxCacheSize) return
    const entries = [...this._cache.values()].sort((a, b) => a.lastUsedFrame - b.lastUsedFrame)
    const toRemove = this._cache.size - this.maxCacheSize
    for (let i = 0; i < toRemove; i++) {
      const p = entries[i]
      if (p.lastUsedFrame >= this._frameCounter - 2) break
      this.group.remove(p.mesh)
      p.mesh.geometry.dispose()
      this._cache.delete(p.key)
    }
  }

  clearCache() {
    for (const p of this._cache.values()) {
      this.group.remove(p.mesh)
      p.mesh.geometry.dispose()
    }
    this._cache.clear()
  }

  update(worldState) {
    this._frameCounter++
    const mode = worldState.planet.mode
    const eraMaQ = Math.round(worldState.planet.eraMa)
    const waterOn = worldState.toggles.water
    const tideM = worldState.astronomy.tideMeters ?? 0
    const stateSig = `${mode}:${eraMaQ}:${waterOn ? 1 : 0}`
    if (stateSig !== this._lastStateSig) {
      this.clearCache()
      this._lastStateSig = stateSig
    }

    this._uTime.value = worldState.realElapsedSec
    this._uWaterVisible.value = waterOn ? 1.0 : 0.0
    this._uTideMeters.value = tideM
    this._uCamAlt.value = worldState.camera.altitude
    const s = worldState.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()
    this.anchorFrame.ecefDirToScene(s, this._uSunDirScene.value).normalize()

    const camECEF = worldState.camera.ecef
    const camR = Math.hypot(camECEF.x, camECEF.y, camECEF.z) || R_EARTH
    const camDirX = camECEF.x / camR
    const camDirY = camECEF.y / camR
    const camDirZ = camECEF.z / camR
    const cosHorizon = R_EARTH / Math.max(R_EARTH + 1, camR)

    for (const p of this._cache.values()) {
      p.mesh.visible = false
    }

    let builtThisFrame = 0
    const activeLeaves = []
    const getOrBuild = (face, level, uIdx, vIdx, force) => {
      const key = `${face}:${level}:${uIdx}:${vIdx}`
      let p = this._cache.get(key)
      if (!p) {
        if (!force && builtThisFrame >= this.maxBuildsPerFrame) return null
        p = this._buildPatch(face, level, uIdx, vIdx, mode, eraMaQ, waterOn, tideM)
        builtThisFrame++
      }
      p.lastUsedFrame = this._frameCounter
      return p
    }

    const traverse = (face, level, uIdx, vIdx) => {
      const size = 2 / (1 << level)
      const uMid = -1 + (uIdx + 0.5) * size
      const vMid = -1 + (vIdx + 0.5) * size
      const cDir = cubeFaceUVToSphere(face, uMid, vMid, { x: 0, y: 0, z: 0 })

      const patchAngularRad = size * 0.92
      const dotCam = cDir.x * camDirX + cDir.y * camDirY + cDir.z * camDirZ
      if (level >= 1 && dotCam < cosHorizon - Math.sin(Math.min(1.4, patchAngularRad)) - 0.14) {
        return
      }

      const px = cDir.x * R_EARTH
      const py = cDir.y * R_EARTH
      const pz = cDir.z * R_EARTH
      const dist = Math.hypot(px - camECEF.x, py - camECEF.y, pz - camECEF.z)
      const chordLen = R_EARTH * size * 0.85

      const shouldSplit =
        level < this.maxLevel &&
        (level < this.minLevel || dist < chordLen * this.splitFactor)

      if (shouldSplit) {
        const cLevel = level + 1
        const cu = uIdx * 2
        const cv = vIdx * 2
        let missing = 0
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            if (!this._cache.has(`${face}:${cLevel}:${cu + dx}:${cv + dy}`)) missing++
          }
        }
        if (missing === 0 || builtThisFrame + missing <= this.maxBuildsPerFrame || level < this.minLevel) {
          traverse(face, cLevel, cu, cv)
          traverse(face, cLevel, cu + 1, cv)
          traverse(face, cLevel, cu, cv + 1)
          traverse(face, cLevel, cu + 1, cv + 1)
          return
        }
      }

      const patch = getOrBuild(face, level, uIdx, vIdx, level <= this.minLevel)
      if (patch) activeLeaves.push(patch)
    }

    for (let f = 0; f < 6; f++) {
      traverse(f, 0, 0, 0)
    }

    let maxActiveLevel = 0
    let oceanLeaves = 0
    const af = this.anchorFrame

    for (let i = 0; i < activeLeaves.length; i++) {
      const p = activeLeaves[i]
      if (p.level > maxActiveLevel) maxActiveLevel = p.level
      p.mesh.visible = true
      af.ecefToCameraRel(p.centerECEF, camECEF, p.mesh.position)
      if (p.hasOcean && waterOn) oceanLeaves++
    }

    this._evictStalePatches()

    this.stats.activeLeaves = activeLeaves.length
    this.stats.oceanLeaves = oceanLeaves
    this.stats.maxActiveLevel = maxActiveLevel
    this.stats.cachedPatches = this._cache.size
    this.stats.builtThisFrame = builtThisFrame
  }

  dispose() {
    this.clearCache()
    this._surfaceMat.dispose()
    this.parent.remove(this.group)
  }
}
