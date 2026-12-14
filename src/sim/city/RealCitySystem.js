import * as THREE from 'three/webgpu'
import {
  Fn,
  attribute,
  clamp,
  dot,
  float,
  floor,
  fract,
  mix,
  normalize,
  sin,
  smoothstep,
  uniform,
  varying,
  vec3,
} from 'three/tsl'
import { PbfReader } from 'pbf'
import { VectorTile, classifyRings } from '@mapbox/vector-tile'
import { Earcut } from 'three/src/extras/Earcut.js'
import { Subsystem } from '../../core/Subsystem.js'
import { DEG2RAD, R_EARTH, clamp as clampJS, latLonAltToECEF } from '../../core/constants.js'

const CITY_ZOOM = 14
const MAX_MERC_LAT = 85.05112878
const MAX_VERTS_PER_TILE = 62_000
const TILE_TEMPLATE =
  /^https:\/\/tiles\.openfreemap\.org\/planet\/[a-z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/i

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

/**
 * RealCitySystem — Live Global 3D Cities & Skyscrapers on the Curved 6,371 km Earth!
 *
 * Streams REAL OpenStreetMap building footprints & heights from OpenFreeMap (`z = 14` MVT `.pbf`,
 * zero API keys, inspired by `felixpy/tailfin` MIT) for ANY city on Earth (San Francisco, Manhattan,
 * Tokyo, London, Paris, Dubai, Sydney...) and extrudes them directly onto the real spherical Earth
 * at exact Float64 RTE coordinates with:
 *  - ONE single shared WebGPU TSL material for all city tiles globally (0.0 ms compile stall!)
 *  - Glass skyscraper / limestone / warm masonry facade styling + dark slate rooftops
 *  - Real-time glowing night office & apartment windows synchronized with the Sun!
 */
export class RealCitySystem extends Subsystem {
  constructor() {
    super({ id: 'cities', label: 'Live 3D Cities', priority: 32 })
    this._group = null
    this._material = null
    this._tiles = new Map() // key `${z}/${tx}/${ty}` -> record
    this._endpointPromise = null
    this._inFlight = 0
    this._maxConcurrent = 3
    this._queue = []
    this._frameCounter = 0

    this._uSunDirECEF = uniform(new THREE.Vector3(0.5, 0.4, 0.7))

    this.stats = {
      activeTiles: 0,
      buildingsRendered: 0,
      streaming: 0,
    }
  }

  async init(ctx) {
    this.ctx = ctx
    this._group = new THREE.Group()
    this._group.name = 'RealCitySystemRoot'
    ctx.scene.add(this._group)

    this._material = this._createSharedCityMaterial()
  }

  _createSharedCityMaterial() {
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.62,
      metalness: 0.22,
    })

    // aMeta = (buildingHeightM, localYAboveBaseM, surfaceType [0=wall,1=roof], seed01)
    const vMeta = varying(attribute('aMeta', 'vec4'))
    const vUnitDir = varying(attribute('aUnitDir', 'vec3'))
    const vLocalXZ = varying(attribute('aLocalXZ', 'vec2'))

    mat.colorNode = Fn(() => {
      const hM = vMeta.x
      const yLocal = vMeta.y
      const isRoof = vMeta.z
      const seed = vMeta.w

      // Glass towers (> 55m) vs warm limestone/brick/sandstone mid-rises with grounded base AO!
      const tallT = smoothstep(38.0, 125.0, hM)
      const warmStone = mix(vec3(0.48, 0.44, 0.39), vec3(0.68, 0.63, 0.56), seed)
      const coolGlass = mix(vec3(0.18, 0.28, 0.42), vec3(0.36, 0.48, 0.62), seed)
      const wallBase = mix(warmStone, coolGlass, tallT)

      // Ground-contact ambient occlusion so skyscrapers anchor sharply onto satellite streets!
      const baseAO = mix(float(0.58), float(1.0), smoothstep(0.0, 22.0, yLocal))

      // Subtle architectural floor-band striations
      const floorBand = smoothstep(0.16, 0.32, fract(yLocal.div(3.6)))
      const wallShaded = wallBase.mul(mix(float(0.72), float(1.05), floorBand)).mul(baseAO)

      // Subtle vertical curtain-wall mullions
      const colCoord = vLocalXZ.x.add(vLocalXZ.y)
      const mullion = smoothstep(0.08, 0.22, fract(colCoord.div(4.0)))
      const facade = wallShaded.mul(mix(float(0.8), float(1.03), mullion))

      // Darker architectural gravel / tar / concrete roofs
      const roofCol = mix(vec3(0.24, 0.26, 0.3), vec3(0.38, 0.37, 0.35), seed)
      return mix(facade, roofCol, isRoof)
    })()

    mat.roughnessNode = Fn(() => {
      const hM = vMeta.x
      const isRoof = vMeta.z
      const tallT = smoothstep(42.0, 145.0, hM)
      const wallRough = mix(float(0.78), float(0.26), tallT)
      return mix(wallRough, float(0.88), isRoof)
    })()

    mat.metalnessNode = Fn(() => {
      const hM = vMeta.x
      const isRoof = vMeta.z
      const tallT = smoothstep(42.0, 145.0, hM)
      return mix(tallT.mul(0.55), float(0.08), isRoof)
    })()

    // Glowing office & residential windows at dusk & night!
    mat.emissiveNode = Fn(() => {
      const uDir = normalize(vUnitDir)
      const sunDir = normalize(this._uSunDirECEF)
      const ndl = dot(uDir, sunDir)
      const nightMask = smoothstep(0.12, -0.08, ndl)

      const yLocal = vMeta.y
      const isRoof = vMeta.z
      const seed = vMeta.w
      const wallMask = float(1.0).sub(isRoof)

      const floorIdx = floor(yLocal.div(3.6))
      const winU = fract(vLocalXZ.x.add(vLocalXZ.y).div(3.8))
      const winV = fract(yLocal.div(3.6))
      const inPane = smoothstep(0.18, 0.25, winU)
        .mul(smoothstep(0.86, 0.78, winU))
        .mul(smoothstep(0.26, 0.35, winV))
        .mul(smoothstep(0.82, 0.72, winV))

      const winHash = fract(sin(floorIdx.mul(17.3).add(floor(vLocalXZ.x.add(vLocalXZ.y).div(3.8)).mul(31.7)).add(seed.mul(91.1))).mul(43758.5453))
      const isLit = smoothstep(0.42, 0.56, winHash)
      const winCol = mix(vec3(1.0, 0.78, 0.42), vec3(0.76, 0.88, 1.0), fract(winHash.mul(7.3)))

      // Subtle daytime skylight fill so city canyons aren't crushed black in shadows
      const dayFill = vec3(0.06, 0.075, 0.095).mul(smoothstep(-0.1, 0.25, ndl))
      const nightWindows = winCol.mul(inPane).mul(isLit).mul(wallMask).mul(nightMask).mul(1.65)
      return dayFill.add(nightWindows)
    })()

    return mat
  }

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
      mesh: null,
      buildingCount: 0,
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

      const built = this._buildCityTileMesh(bytes, rec.tx, rec.ty)
      if (!built || built.buildingCount === 0) {
        rec.status = 'empty'
        return
      }
      const mesh = new THREE.Mesh(built.geo, this._material)
      mesh.name = `RealCity_${rec.key}`
      mesh.frustumCulled = false
      mesh.visible = false
      this._group.add(mesh)

      rec.mesh = mesh
      rec.centerECEF = built.centerECEF
      rec.buildingCount = built.buildingCount
      rec.midGround = built.midGround
      rec.bytes = bytes
      rec.rebuiltWithDem = Math.abs(built.midGround) > 0.01
      rec.status = 'ready'
    } catch {
      rec.status = 'failed'
    } finally {
      this._inFlight--
    }
  }

  _buildCityTileMesh(bytes, tx, ty) {
    const vt = new VectorTile(new PbfReader(new Uint8Array(bytes)))
    const layer = vt.layers['building']
    if (!layer || layer.length === 0) return null

    const af = this.ctx.anchorFrame
    const basis = af.basis
    const south = af.south
    const sampleElev = this.ctx.worldState.planet.sampleRealElevation

    const midLL = tileUVToLatLon(CITY_ZOOM, tx, ty, 0.5, 0.5)
    const midGround = sampleElev ? sampleElev(midLL.latDeg, midLL.lonDeg) : 0
    const centerECEF = latLonAltToECEF(midLL.latDeg, midLL.lonDeg, midGround)

    // Collect & prioritize tallest/most prominent buildings first so skylines never clip out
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
      features.push({ f, height, baseH })
    }
    if (features.length === 0) return null
    features.sort((a, b) => b.height - a.height)

    const pos = []
    const nrm = []
    const meta = [] // (height, yLocal, surfaceType [0=wall,1=roof], seed)
    const unitDirs = []
    const localXZ = []
    const indices = []

    let vertCount = 0
    let buildingCount = 0

    const pushVert = (px, py, pz, nx, ny, nz, hM, yLocal, surf, seed, ux, uy, uz, lx, lz) => {
      const id = vertCount++
      pos.push(px, py, pz)
      nrm.push(nx, ny, nz)
      meta.push(hM, yLocal, surf, seed)
      unitDirs.push(ux, uy, uz)
      localXZ.push(lx, lz)
      return id
    }

    const n = 1 << CITY_ZOOM
    const tileMeters = ((2 * Math.PI * R_EARTH) / n) * Math.max(0.22, Math.cos(midLL.latDeg * DEG2RAD))

    for (let fi = 0; fi < features.length; fi++) {
      if (vertCount > MAX_VERTS_PER_TILE) break
      const { f, height, baseH } = features[fi]
      const extent = f.extent || 4096
      const polygons = classifyRings(f.loadGeometry())
      if (!polygons.length) continue

      // Compute centroid in tile UV for single fast ground elevation sample per building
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
      // Sink foundation 4m below terrain so hillside buildings NEVER float!
      const bottomElev = groundElev + baseH - (baseH === 0 ? 4.0 : 0)
      const topElev = groundElev + height
      const seed = hashSeed(tx * 13.7 + cu * 100, ty * 29.3 + cv * 100)

      // Local outward unit radial at building center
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

        // Convert ring points into scene-space RTE coordinates (bottom + top)
        const flat2D = []
        const holeIndices = []
        const roofPts = []

        for (let ri = 0; ri < rings.length; ri++) {
          const ring = rings[ri]
          if (ring.length < 3) continue
          if (ri > 0) holeIndices.push(flat2D.length / 2)

          // Strip closing duplicate vertex if identical
          let len = ring.length
          if (len > 3 && ring[0].x === ring[len - 1].x && ring[0].y === ring[len - 1].y) {
            len--
          }
          if (len < 3) continue

          const ringTop = []
          const ringBot = []
          const ringLX = []
          const ringLZ = []

          for (let k = 0; k < len; k++) {
            const u = ring[k].x / extent
            const v = ring[k].y / extent
            const ll = tileUVToLatLon(CITY_ZOOM, tx, ty, u, v)
            const pBot = latLonAltToECEF(ll.latDeg, ll.lonDeg, bottomElev)
            const pTop = latLonAltToECEF(ll.latDeg, ll.lonDeg, topElev)

            const bx = (pBot.x - centerECEF.x) * basis.east.x + (pBot.y - centerECEF.y) * basis.east.y + (pBot.z - centerECEF.z) * basis.east.z
            const by = (pBot.x - centerECEF.x) * basis.up.x + (pBot.y - centerECEF.y) * basis.up.y + (pBot.z - centerECEF.z) * basis.up.z
            const bz = (pBot.x - centerECEF.x) * south.x + (pBot.y - centerECEF.y) * south.y + (pBot.z - centerECEF.z) * south.z

            const txP = (pTop.x - centerECEF.x) * basis.east.x + (pTop.y - centerECEF.y) * basis.east.y + (pTop.z - centerECEF.z) * basis.east.z
            const tyP = (pTop.x - centerECEF.x) * basis.up.x + (pTop.y - centerECEF.y) * basis.up.y + (pTop.z - centerECEF.z) * basis.up.z
            const tzP = (pTop.x - centerECEF.x) * south.x + (pTop.y - centerECEF.y) * south.y + (pTop.z - centerECEF.z) * south.z

            const lx = u * tileMeters
            const lz = v * tileMeters

            ringBot.push([bx, by, bz])
            ringTop.push([txP, tyP, tzP])
            ringLX.push(lx)
            ringLZ.push(lz)

            flat2D.push(u, v)
            roofPts.push([txP, tyP, tzP, lx, lz])
          }

          // Extrude side walls with crisp per-face outward normals
          for (let k = 0; k < len; k++) {
            if (vertCount + 4 > MAX_VERTS_PER_TILE) break
            const kn = (k + 1) % len
            const b0 = ringBot[k]
            const b1 = ringBot[kn]
            const t0 = ringTop[k]
            const t1 = ringTop[kn]

            const ex = b1[0] - b0[0]
            const ey = b1[1] - b0[1]
            const ez = b1[2] - b0[2]
            const hx = t0[0] - b0[0]
            const hy = t0[1] - b0[1]
            const hz = t0[2] - b0[2]

            // Outward normal: up x edge (MVT outer rings wind CW in East/South -> up x edge points outward!)
            let nx = hy * ez - hz * ey
            let ny = hz * ex - hx * ez
            let nz = hx * ey - hy * ex
            const nLen = Math.hypot(nx, ny, nz) || 1
            nx /= nLen
            ny /= nLen
            nz /= nLen

            const v0 = pushVert(b0[0], b0[1], b0[2], nx, ny, nz, height, 0, 0, seed, ux, uy, uz, ringLX[k], ringLZ[k])
            const v1 = pushVert(b1[0], b1[1], b1[2], nx, ny, nz, height, 0, 0, seed, ux, uy, uz, ringLX[kn], ringLZ[kn])
            const v2 = pushVert(t1[0], t1[1], t1[2], nx, ny, nz, height, height - baseH, 0, seed, ux, uy, uz, ringLX[kn], ringLZ[kn])
            const v3 = pushVert(t0[0], t0[1], t0[2], nx, ny, nz, height, height - baseH, 0, seed, ux, uy, uz, ringLX[k], ringLZ[k])
            indices.push(v0, v2, v1, v0, v3, v2)
          }
        }

        // Triangulate flat roof polygon via Three.js built-in Earcut
        if (roofPts.length >= 3 && vertCount + roofPts.length <= MAX_VERTS_PER_TILE) {
          const tris = Earcut.triangulate(flat2D, holeIndices, 2)
          if (tris.length >= 3) {
            const baseIdx = vertCount
            for (let k = 0; k < roofPts.length; k++) {
              const rp = roofPts[k]
              pushVert(rp[0], rp[1], rp[2], upX, upY, upZ, height, height - baseH, 1, seed, ux, uy, uz, rp[3], rp[4])
            }
            // Earcut on (u=East, v=South) winds CW in right-handed (East, Up, South) -> reverse to CCW outward!
            for (let t = 0; t < tris.length; t += 3) {
              indices.push(baseIdx + tris[t], baseIdx + tris[t + 2], baseIdx + tris[t + 1])
            }
          }
        }
      }
      buildingCount++
    }

    if (indices.length === 0) return null

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 4))
    geo.setAttribute('aUnitDir', new THREE.Float32BufferAttribute(unitDirs, 3))
    geo.setAttribute('aLocalXZ', new THREE.Float32BufferAttribute(localXZ, 2))
    geo.setIndex(vertCount > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1))
    return { geo, centerECEF, buildingCount, midGround }
  }

  _disposeTile(rec) {
    if (rec.mesh) {
      this._group.remove(rec.mesh)
      rec.mesh.geometry.dispose()
      rec.mesh = null
    }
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
      this.stats.streaming = this._inFlight
      return
    }

    const s = ws.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()

    const { tx: cx, ty: cy } = latLonToTileXY(ws.camera.latDeg, ws.camera.lonDeg, CITY_ZOOM)
    const n = 1 << CITY_ZOOM
    const wantedKeys = new Set()

    // Stream 3x3 ring (plus 4 cardinal tiles = 13-tile diamond) around camera at z = 14!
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

    const af = this.ctx.anchorFrame
    const camECEF = ws.camera.ecef
    const sampleElev = ws.planet.sampleRealElevation
    let activeTiles = 0
    let buildings = 0
    let rebuiltThisFrame = 0

    for (const [key, rec] of this._tiles) {
      const isWanted = wantedKeys.has(key)
      if (isWanted && rec.status === 'ready' && rec.bytes && rebuiltThisFrame < 1 && this._frameCounter % 20 === 0 && sampleElev) {
        const midLL = tileUVToLatLon(CITY_ZOOM, rec.tx, rec.ty, 0.5, 0.5)
        const nowGround = sampleElev(midLL.latDeg, midLL.lonDeg)
        if (Math.abs(nowGround - rec.midGround) > 4.0) {
          const rebuilt = this._buildCityTileMesh(rec.bytes, rec.tx, rec.ty)
          if (rebuilt && rec.mesh) {
            rec.mesh.geometry.dispose()
            rec.mesh.geometry = rebuilt.geo
            rec.centerECEF = rebuilt.centerECEF
            rec.midGround = rebuilt.midGround
            rec.rebuiltWithDem = true
            rebuiltThisFrame++
          }
        }
      }
      if (rec.mesh) {
        rec.mesh.visible = isWanted
        if (isWanted) {
          af.ecefToCameraRel(rec.centerECEF, camECEF, rec.mesh.position)
          activeTiles++
          buildings += rec.buildingCount
        }
      }
      // Evict stale tiles well outside current city window
      if (!isWanted && rec.status !== 'loading' && this._tiles.size > 40 && rec.lastUsedFrame < this._frameCounter - 60) {
        this._disposeTile(rec)
        this._tiles.delete(key)
      }
    }

    this._pumpQueue()

    this.stats.activeTiles = activeTiles
    this.stats.buildingsRendered = buildings
    this.stats.streaming = this._inFlight
  }

  getTelemetry() {
    const on = this.ctx?.worldState.planet.mode === 'real-earth' && this.ctx?.worldState.toggles.cities
    if (!on) return { Status: 'Standby', Buildings: 0 }
    return {
      Source: 'OpenFreeMap MVT',
      'Active Tiles': `${this.stats.activeTiles} (z${CITY_ZOOM})`,
      Buildings: this.stats.buildingsRendered.toLocaleString(),
      Streaming: this.stats.streaming > 0 ? `${this.stats.streaming} in-flight` : 'Ready',
    }
  }

  dispose() {
    for (const rec of this._tiles.values()) {
      this._disposeTile(rec)
    }
    this._tiles.clear()
    this._material?.dispose()
    if (this._group) this.ctx?.scene.remove(this._group)
  }
}
