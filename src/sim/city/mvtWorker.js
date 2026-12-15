import { PbfReader } from 'pbf'
import { VectorTile, classifyRings } from '@mapbox/vector-tile'
import earcut from 'three/src/extras/lib/earcut.js'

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
const LANDCOVER_TREE_SUBCLASSES = new Set([
  'park',
  'wood',
  'forest',
  'garden',
  'recreation_ground',
  'cemetery',
  'grass',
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
])

const OCEAN_WATER_CLASSES = new Set(['ocean', 'sea', 'bay', 'strait'])
const INLAND_POND_CLASSES = new Set(['pond', 'lake', 'swimming_pool', 'fountain'])

function clampVal(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

function normalizeBytes(bytes) {
  if (!bytes) return null
  if (bytes instanceof Uint8Array) return bytes
  if (ArrayBuffer.isView(bytes)) {
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }
  if (bytes instanceof ArrayBuffer) {
    return new Uint8Array(bytes)
  }
  return null
}

/**
 * Flatten classified rings (`[outer, ...holes]`) into normalized tile UV typed arrays
 * and pre-compute Earcut triangle indices (`Uint32Array`) off the main thread.
 */
function packClassifiedPolygon(rings, invExt, computeCrown = false) {
  const outer = rings[0]
  if (!outer || outer.length < 3) return null

  const flat2D = []
  const ringLengths = []
  const holeIndices = []

  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  let outerVertexCount = 0

  for (let ri = 0; ri < rings.length; ri++) {
    const ring = rings[ri]
    if (!ring || ring.length < 3) continue

    let len = ring.length
    if (len > 3 && ring[0].x === ring[len - 1].x && ring[0].y === ring[len - 1].y) {
      len--
    }
    if (len < 3) continue

    if (ri > 0) {
      holeIndices.push(flat2D.length >> 1)
    } else {
      outerVertexCount = len
    }

    ringLengths.push(len)
    for (let k = 0; k < len; k++) {
      const u = ring[k].x * invExt
      const v = ring[k].y * invExt
      flat2D.push(u, v)
      if (ri === 0) {
        if (u < minU) minU = u
        if (u > maxU) maxU = u
        if (v < minV) minV = v
        if (v > maxV) maxV = v
      }
    }
  }

  if (outerVertexCount < 3 || flat2D.length < 6) return null

  const tris = earcut(flat2D, holeIndices, 2)
  let crownIndices = null
  if (computeCrown && outerVertexCount >= 3 && outerVertexCount <= 36) {
    const outerFlat = flat2D.slice(0, outerVertexCount * 2)
    crownIndices = new Uint32Array(earcut(outerFlat, [], 2))
  }

  return {
    minU,
    maxU,
    minV,
    maxV,
    uvs: new Float32Array(flat2D),
    ringLengths: new Uint32Array(ringLengths),
    holeIndices: new Uint32Array(holeIndices),
    indices: new Uint32Array(tris),
    crownIndices,
  }
}

function parseBuildingsLayer(layer) {
  if (!layer || layer.length === 0) return []

  const rawFeatures = []
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    if (f.type !== 3) continue
    const props = f.properties
    if (props.hide_3d) continue
    const rawH = Number(props.render_height ?? props.height ?? 10)
    const baseH = Math.max(0, Number(props.render_min_height ?? props.min_height ?? 0))
    const height = Number.isFinite(rawH) && rawH > 0 ? clampVal(rawH, 5, 900) : 10
    if (height <= baseH + 1) continue
    rawFeatures.push({ f, props, height, baseH })
  }

  if (rawFeatures.length === 0) return []

  // Sort tallest first so skylines never clip when vertex budgets tighten
  rawFeatures.sort((a, b) => b.height - a.height)

  const buildings = []
  for (let fi = 0; fi < rawFeatures.length; fi++) {
    const { f, props, height, baseH } = rawFeatures[fi]
    const extent = f.extent || 4096
    const invExt = 1 / extent
    const classified = classifyRings(f.loadGeometry())
    if (!classified.length) continue

    const outer0 = classified[0]?.[0]
    if (!outer0 || outer0.length < 3) continue

    let sumX = 0
    let sumY = 0
    for (let k = 0; k < outer0.length; k++) {
      sumX += outer0[k].x
      sumY += outer0[k].y
    }
    const cu = (sumX / outer0.length) * invExt
    const cv = (sumY / outer0.length) * invExt
    if (cu < -0.02 || cu > 1.02 || cv < -0.02 || cv > 1.02) continue

    const polygons = []
    for (let pi = 0; pi < classified.length; pi++) {
      const packed = packClassifiedPolygon(classified[pi], invExt, pi === 0 && height > 40)
      if (!packed) continue
      polygons.push({
        uvs: packed.uvs,
        ringLengths: packed.ringLengths,
        holeIndices: packed.holeIndices,
        indices: packed.indices,
        crownIndices: packed.crownIndices,
      })
    }

    if (polygons.length === 0) continue

    buildings.push({
      height,
      baseH,
      cu,
      cv,
      colour: props.colour ?? props['building:colour'] ?? null,
      polygons,
    })
  }

  return buildings
}

function parseRoadsLayer(layer) {
  if (!layer || layer.length === 0) return []

  const roads = []
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    if (f.type !== 2) continue
    const props = f.properties
    const cls = props.class
    const width = ROAD_WIDTHS[cls]
    if (!width) continue
    if (props.brunnel === 'tunnel') continue

    const tier = ROAD_TIERS[cls] ?? 0.0
    const isBridge = props.brunnel === 'bridge' ? 1 : 0
    const invExt = 1 / (f.extent || 4096)
    const rawLines = f.loadGeometry()
    const lines = []
    let minU = Infinity
    let maxU = -Infinity
    let minV = Infinity
    let maxV = -Infinity

    for (let li = 0; li < rawLines.length; li++) {
      const line = rawLines[li]
      if (!line || line.length < 2) continue
      const uvs = new Float32Array(line.length * 2)
      for (let k = 0; k < line.length; k++) {
        const u = line[k].x * invExt
        const v = line[k].y * invExt
        uvs[k * 2] = u
        uvs[k * 2 + 1] = v
        if (u < minU) minU = u
        if (u > maxU) maxU = u
        if (v < minV) minV = v
        if (v > maxV) maxV = v
      }
      lines.push(uvs)
    }

    if (lines.length === 0) continue
    roads.push({
      class: cls,
      width,
      tier,
      isBridge,
      minU,
      maxU,
      minV,
      maxV,
      lines,
    })
  }

  return roads
}

function parseWatersLayer(layer) {
  if (!layer || layer.length === 0) return []

  const waters = []
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    if (f.type !== 3) continue
    const props = f.properties
    if (props.intermittent === 1) continue

    const cls = props.class ?? ''
    const isOcean = OCEAN_WATER_CLASSES.has(cls)
    const isInlandPond = INLAND_POND_CLASSES.has(cls)
    const invExt = 1 / (f.extent || 4096)
    const classified = classifyRings(f.loadGeometry())
    if (!classified.length) continue

    for (let pi = 0; pi < classified.length; pi++) {
      const packed = packClassifiedPolygon(classified[pi], invExt, false)
      if (!packed) continue
      waters.push({
        class: cls,
        isOcean,
        isInlandPond,
        minU: packed.minU,
        maxU: packed.maxU,
        minV: packed.minV,
        maxV: packed.maxV,
        uvs: packed.uvs,
        ringLengths: packed.ringLengths,
        holeIndices: packed.holeIndices,
        indices: packed.indices,
      })
    }
  }

  return waters
}

function collectFloraLayer(layer, out, filterFn) {
  if (!layer || layer.length === 0) return

  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    if (f.type !== 3) continue
    const meta = filterFn ? filterFn(f.properties) : { density: 0.82, kind: 'park' }
    if (!meta) continue

    const invExt = 1 / (f.extent || 4096)
    const classified = classifyRings(f.loadGeometry())
    for (let pi = 0; pi < classified.length; pi++) {
      const packed = packClassifiedPolygon(classified[pi], invExt, false)
      if (!packed) continue
      if (packed.maxU < 0 || packed.minU > 1 || packed.maxV < 0 || packed.minV > 1) continue
      out.push({
        kind: meta.kind,
        density: meta.density,
        minU: packed.minU,
        maxU: packed.maxU,
        minV: packed.minV,
        maxV: packed.maxV,
        uvs: packed.uvs,
        ringLengths: packed.ringLengths,
        holeIndices: packed.holeIndices,
        indices: packed.indices,
      })
    }
  }
}

function parseFloraPolys(layers) {
  const floraPolys = []

  collectFloraLayer(layers['landcover'], floraPolys, (props) => {
    const cls = props.class ?? ''
    const sub = props.subclass ?? ''
    if (cls === 'wood' || cls === 'forest' || sub === 'wood' || sub === 'forest') {
      return { density: 1.0, kind: 'forest' }
    }
    if (sub === 'park' || sub === 'garden' || sub === 'cemetery' || sub === 'recreation_ground') {
      return { density: sub === 'cemetery' ? 0.72 : 0.86, kind: 'park' }
    }
    if (cls === 'grass') {
      return { density: 0.54, kind: 'park' }
    }
    if (LANDCOVER_TREE_CLASSES.has(cls) || LANDCOVER_TREE_SUBCLASSES.has(sub)) {
      return { density: 0.65, kind: 'park' }
    }
    return null
  })

  collectFloraLayer(layers['park'], floraPolys, () => ({ density: 0.82, kind: 'park' }))

  collectFloraLayer(layers['landuse'], floraPolys, (props) => {
    const cls = props.class ?? ''
    const sub = props.subclass ?? ''
    if (cls === 'forest' || cls === 'wood' || sub === 'forest' || sub === 'wood') {
      return { density: 0.96, kind: 'forest' }
    }
    if (LANDUSE_PARK_CLASSES.has(cls) || LANDUSE_PARK_CLASSES.has(sub)) {
      const density =
        cls === 'cemetery' || sub === 'cemetery'
          ? 0.7
          : cls === 'recreation_ground' || sub === 'recreation_ground'
            ? 0.56
            : 0.78
      return { density, kind: 'park' }
    }
    return null
  })

  collectFloraLayer(layers['natural'], floraPolys, (props) => {
    const cls = props.class ?? ''
    const sub = props.subclass ?? ''
    if (cls === 'wood' || cls === 'forest' || sub === 'wood' || sub === 'forest') {
      return { density: 0.98, kind: 'forest' }
    }
    if (NATURAL_TREE_CLASSES.has(cls) || NATURAL_TREE_CLASSES.has(sub)) {
      return { density: 0.55, kind: 'park' }
    }
    return null
  })

  return floraPolys
}

/**
 * Decode an OpenFreeMap Mapbox Vector Tile (`.pbf`) into compact, pre-triangulated
 * structured layers `{ tx, ty, buildings, roads, waters, floraPolys }`.
 * Pure ES module with zero DOM or Three.js core dependencies.
 */
export function parseMvtTile(bytes, tx = 0, ty = 0) {
  const u8 = normalizeBytes(bytes)
  if (!u8 || u8.byteLength === 0) {
    return {
      tx,
      ty,
      buildings: [],
      roads: [],
      waters: [],
      floraPolys: [],
    }
  }

  const vt = new VectorTile(new PbfReader(u8))
  const layers = vt.layers || {}

  return {
    tx,
    ty,
    buildings: parseBuildingsLayer(layers['building']),
    roads: parseRoadsLayer(layers['transportation']),
    waters: parseWatersLayer(layers['water']),
    floraPolys: parseFloraPolys(layers),
  }
}

/**
 * Collect unique underlying ArrayBuffers from a parsed tile payload for zero-copy
 * `postMessage` transfer back to the main thread.
 */
export function collectTransferables(payload) {
  const buffers = new Set()
  const add = (arr) => {
    if (arr && arr.buffer instanceof ArrayBuffer && arr.buffer.byteLength > 0) {
      buffers.add(arr.buffer)
    }
  }

  for (let i = 0; i < payload.buildings.length; i++) {
    const polys = payload.buildings[i].polygons
    for (let j = 0; j < polys.length; j++) {
      const p = polys[j]
      add(p.uvs)
      add(p.ringLengths)
      add(p.holeIndices)
      add(p.indices)
      add(p.crownIndices)
    }
  }

  for (let i = 0; i < payload.roads.length; i++) {
    const lines = payload.roads[i].lines
    for (let j = 0; j < lines.length; j++) {
      add(lines[j])
    }
  }

  for (let i = 0; i < payload.waters.length; i++) {
    const w = payload.waters[i]
    add(w.uvs)
    add(w.ringLengths)
    add(w.holeIndices)
    add(w.indices)
  }

  for (let i = 0; i < payload.floraPolys.length; i++) {
    const fp = payload.floraPolys[i]
    add(fp.uvs)
    add(fp.ringLengths)
    add(fp.holeIndices)
    add(fp.indices)
  }

  return Array.from(buffers)
}

const IS_WORKER_SCOPE =
  typeof WorkerGlobalScope !== 'undefined' &&
  typeof self !== 'undefined' &&
  self instanceof WorkerGlobalScope

if (IS_WORKER_SCOPE) {
  self.onmessage = (event) => {
    const { id, buffer, tx, ty } = event.data || {}
    try {
      const result = parseMvtTile(buffer, tx, ty)
      const transfer = collectTransferables(result)
      self.postMessage({ id, ok: true, result }, transfer)
    } catch (err) {
      self.postMessage({
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
}
