import { mountPoint } from './attachments.js'
import { sortLeafDraw } from './leaf-opacity.js'
import { leafWind } from './leaf-wind.js'
import { reducedLeafWriter } from './leaf-transforms.js'
import * as T from 'three'
import { isPatchMesh, cardLayouts } from './plants/catalog.js'
import { cardGeometry } from './grow.js'
import { createImpostor, impostorSystems } from './impostor.js'

// A reduced twig can lose its arch, or disappear altogether on Mobile.
// Keep sprays and sparse shrub flowers attached to the surviving fork.
function shootAnchors(wood, crown) {
  const paths = []
  const p = wood.attributes.position
  const a = new T.Vector3(),
    b = new T.Vector3(),
    point = new T.Vector3()
  function ring(out, path, row) {
    const { start, rows, cols, h } = path
    const base = start + Math.round((row * rows) / h) * (cols + 1)
    out.setScalar(0)
    for (let k = 0; k < cols; k++) out.add(point.fromBufferAttribute(p, base + k))
    return out.divideScalar(cols)
  }
  function at(i) {
    let id = crown.rigLinks[2 * i],
      t = crown.rigLinks[2 * i + 1]
    if (!paths[id]) {
      t = wood.rigLinks[id * 3 + 1]
      id = wood.rigLinks[id * 3]
    }
    const path = paths[id]
    if (!path) return
    const row = t * path.h
    return ring(a, path, Math.floor(row)).lerp(ring(b, path, Math.ceil(row)), row - Math.floor(row))
  }
  return { paths, at }
}

// Walk the growth grids twice. The planning pass counts exact triangles without
// allocating geometry. The second pass copies just the retained vertices.
function grids(tree, factor, emit, emitLeaf) {
  let triangles = 0,
    vertices = 0,
    leaves = 0
  function grid(start, rows, cols, h, w, scale = 1, support, translation) {
    emit?.(start, rows, cols, h, w, scale, support, translation)
    vertices += (h + 1) * (w + 1)
    triangles += 2 * h * w
  }
  const { lodGrids: wood, rigLinks, userData } = tree.children[0].geometry
  const crown = tree.children[1].geometry
  const anchors =
    emit && (crown.userData?.coniferShoots || crown.userData?.anchorShoots) && crown.rigLinks
      ? shootAnchors(tree.children[0].geometry, crown)
      : null
  const supports = emit && crown.userData?.epiphytes ? [] : null
  const step = Math.sqrt(factor)
  const distant = factor < 0.03
  // Two segments turn the crooked Polylepis forks into straight poles.
  const forkRows = tree.recipe.species?.startsWith('Polylepis') ? 6 : distant ? 2 : 3
  const minRows = [distant ? 5 : 9, forkRows]
  const minSides = distant ? [5, 3] : [8, 5]
  let start = 0
  for (let i = 0; i < wood.length; i += 3) {
    const rows = wood[i],
      cols = wood[i + 1],
      level = wood[i + 2]
    // Fine shoots disappear first. Preserve the main branch skeleton and
    // continue walking the original grid offsets even for omitted twigs.
    if (!distant || level < 3) {
      // The six rock charts share edges even where a row meets a column.
      const stone = tree.recipe.asset === 'rock'
      let h = Math.min(rows, Math.max(stone ? 2 : (minRows[level] ?? 1), Math.round(rows * step)))
      let w = stone ? h : Math.min(cols, Math.max(minSides[level] ?? 3, Math.round(cols * step)))
      if (tree.recipe.surfaceRoots && userData?.rootFocus && rigLinks[i] < 0) {
        // Preserve the ground seam, opposite crest and centre fork anchor.
        // Odd ring counts skip the fork on curved roots at low detail.
        h = level === 1 ? Math.max(6, h + (h % 2)) : Math.max(3, h)
        w = Math.max(4, w - (w % 2))
      }
      if (supports && level === 1) supports[i / 3] = { h, w }
      if (anchors) anchors.paths[i / 3] = { start, rows, cols, h }
      grid(start, rows, cols, h, w)
    }
    start += (rows + 1) * (cols + 1)
  }
  const bark = { triangles, vertices }
  vertices = triangles = 0
  const total =
    isPatchMesh(tree.recipe) && tree.stats.leaves ? cardLayouts[tree.recipe.planes] : tree.stats.leaves
  function patchesAt(offset, first, end, translation, host) {
    const patches = crown.lodGrids
    // Thin small details at mobile distances. Closed stems still need three sides,
    // and an arched blade or sphere needs a middle row to retain its silhouette.
    const sampling = factor < 0.009 ? 0.48 : factor < 0.065 ? 0.7 : 1
    for (let k = first; k < end; k += 3) {
      const rows = patches[k],
        cols = patches[k + 1],
        flags = patches[k + 2]
      if (!(flags & 4096) || factor >= 0.065) {
        const minRows = Math.max(2, Math.round(((flags >> 6) & 63) * sampling))
        const minCols = Math.max(flags & 8192 ? 3 : 1, Math.floor((flags & 63) * sampling))
        const h = Math.min(rows, Math.max(minRows, Math.round(rows * step)))
        const w = Math.min(cols, Math.max(minCols, Math.round(cols * step)))
        grid(offset, rows, cols, h, w, 1, undefined, translation)
        if (host) leaves++
      }
      offset += (rows + 1) * (cols + 1)
    }
  }
  if (tree.recipe.asset === 'nature') {
    patchesAt(0, 0, crown.lodGrids.length, null, true)
  } else if (tree.recipe.planes) {
    // A single card is already two triangles. Retain the cross at range
    // before dropping to a single plane in the lowest mobile level.
    const keep = Math.min(total, factor < 0.009 ? 1 : factor < 0.09 ? 2 : total)
    for (let i = 0; i < keep; i++) grid(i * 4, 1, 1, 1, 1)
    leaves = keep
  } else if (total) {
    const stride = crown.userData.bladeStride ?? crown.attributes.position.count / total
    const cols = stride === 294 ? 48 : stride === 873 ? 96 : 2
    const rows = stride / (cols + 1) - 1
    const fan = cols > 2
    // A thin palm leaflet occupies a single rank along the frond. Keeping
    // more pairs avoids compensating with oversized, isolated blades.
    const paired = crown.userData.pairedLeaflets
    // The Traveller’s Tree has one broad paddle at the end of each
    // stalk. Dropping blades here leaves a fan of bare petioles.
    const rosette = crown.userData.rosettes
    const keep =
      fan || crown.userData.keepBlades
        ? 1
        : Math.min(
            1,
            paired ? factor ** 0.27 * 1.65 : rosette ? factor ** 0.34 * 1.12 : factor ** 0.65 * 1.3,
          )
    const h = Math.max(fan ? 2 : 1, Math.round(rows * step))
    const w = fan ? Math.max(6, Math.round(cols * step)) : factor > 0.35 ? 2 : 1
    // Compensate projected area as sprays are thinned. Limit enlargement
    // at the last two levels to keep individual cards inside the crown.
    const scale = Math.min(rosette ? 1.24 : 2.52, keep ** -0.43)
    for (let i = 0; i < total; i++) {
      // Nested subsets preserve both seed layout and atlas quadrant choices.
      const sample = paired ? Math.floor(i / 2) : i
      // Sampling at the same angle as the rosette spiral keeps just
      // one wedge of each tuft. Use an independent sequence instead.
      if ((sample * (rosette ? 0.754877666 : 0.61803398875)) % 1 >= keep) continue
      const support = anchors?.at(i)
      grid(i * stride, rows, cols, h, w, scale, support)
      emitLeaf?.(i, scale, support)
      leaves++
    }
  }
  // Move each entire plant with its support when a branch loses bends.
  for (const site of crown.userData?.epiphytes ?? []) {
    const sampled = supports?.[site.branch],
      pos = tree.children[0].geometry.attributes.position
    const offset = sampled
      ? mountPoint(pos, site, sampled.h, sampled.w).sub(mountPoint(pos, site))
      : null
    patchesAt(site.first, site.gridStart, site.gridEnd, offset, false)
  }
  return {
    bark,
    leaf: { triangles, vertices },
    stats: { triangles: bark.triangles + triangles, leaves },
  }
}

// Mirror the samples about the centre so reverse-oriented edges choose
// the same vertex at half-step ties.
function gridIndex(i, total, steps) {
  return i * 2 > steps
    ? total - Math.round(((steps - i) * total) / steps)
    : Math.round((i * total) / steps)
}
function writer(source, counts, stone = false) {
  const g = new T.BufferGeometry()
  const attr = Object.entries(source.attributes).map(([key, a]) => {
    const out = new a.array.constructor(counts.vertices * a.itemSize)
    g.setAttribute(key, new T.BufferAttribute(out, a.itemSize, a.normalized))
    return [a.array, out, a.itemSize]
  })
  const pos = g.attributes.position.array,
    src = source.attributes.position.array
  const Index = counts.vertices < 65535 ? Uint16Array : Uint32Array
  const idx = new Index(counts.triangles * 3)
  g.setIndex(new T.BufferAttribute(idx, 1))
  let cursor = 0,
    vertex = 0
  function write(start, rows, cols, h, w, scale, support, translation) {
    const anchor = (start + 1) * 3
    for (let y = 0; y <= h; y++) {
      const row = start + (stone ? gridIndex(y, rows, h) : Math.round((y * rows) / h)) * (cols + 1)
      for (let x = 0; x <= w; x++) {
        const pick = row + (stone ? gridIndex(x, cols, w) : Math.round((x * cols) / w))
        const id = vertex++
        for (let j = 0; j < attr.length; j++) {
          const [input, output, n] = attr[j]
          for (let k = 0; k < n; k++) output[id * n + k] = input[pick * n + k]
        }
        if (translation) for (let k = 0; k < 3; k++) pos[id * 3 + k] += translation.getComponent(k)
        if (scale !== 1 || support)
          for (let k = 0; k < 3; k++) {
            const base = src[anchor + k]
            pos[id * 3 + k] = base + (pos[id * 3 + k] - base) * scale
            if (support) pos[id * 3 + k] += (support.getComponent(k) - base) * (1 - (0.35 * y) / h)
          }
        if (x && y) {
          const a = id - w - 2
          idx[cursor++] = a
          idx[cursor++] = a + 1
          idx[cursor++] = id
          idx[cursor++] = a
          idx[cursor++] = id
          idx[cursor++] = id - 1
        }
      }
    }
  }
  return { g, write, full: () => vertex === counts.vertices }
}

// The caller owns only the new geometry. All levels share source PBR textures,
// materials and wind uniforms, including the branch collar shader.
export function createMeshLOD(tree, factor) {
  if (!(Number.isFinite(factor) && factor > 0 && factor < 1)) throw RangeError('Invalid mesh detail')
  const counts = grids(tree, factor)
  const bark = writer(tree.children[0].geometry, counts.bark, tree.recipe.asset === 'rock')
  // Detailed petals are not a regular card grid. Reconstruct the patch
  // from its seed and use the cutouts in the same material.
  const cards = isPatchMesh(tree.recipe) ? cardGeometry(tree.recipe) : null
  if (cards) leafWind(cards.foliage, cards.leaves, tree.recipe)
  const leaf = writer(cards?.foliage ?? tree.children[1].geometry, counts.leaf)
  const frames = tree.children[1].geometry.leafFrames
  const emitLeaf = frames && reducedLeafWriter(frames, leaf.g, counts.stats.leaves)
  grids(tree, factor, (...args) => (bark.full() ? leaf : bark).write(...args), emitLeaf)
  cards?.foliage.dispose()
  cards?.wood.dispose()
  const group = new T.Group()
  group.name = tree.name
  group.stats = counts.stats
  group.recipe = tree.recipe
  group.parameters = tree.parameters
  group.maps = tree.maps
  for (const [i, { g }] of [bark, leaf].entries()) {
    const copy = tree.children[i].clone(false)
    copy.geometry = g
    if (i === 1) sortLeafDraw(copy)
    copy.customDepthMaterial = tree.children[i].customDepthMaterial
    copy.customDistanceMaterial = tree.children[i].customDistanceMaterial
    group.add(copy)
  }
  group.dispose = () => {
    bark.g.dispose()
    leaf.g.dispose()
  }
  return group
}

const profiles = { full: [1, null], game: [0.12, 0.012], mobile: [0.028, 0.003] }
export function validateLODOptions({
  profile = 'full',
  count = 3,
  system = 'depth',
  thresholds,
  hysteresis = 8,
} = {}) {
  if (!Number.isInteger(count) || count < 1 || count > 6) throw RangeError('Choose 1–6 mesh levels')
  if (system !== 'none' && !impostorSystems.includes(system)) throw RangeError('Invalid impostor system')
  if (!Number.isFinite(hysteresis) || hysteresis < 0 || hysteresis > 30)
    throw RangeError('Invalid hysteresis')
  if (typeof profile !== 'string' || !Object.hasOwn(profiles, profile))
    throw RangeError('Unknown LOD profile')
  if (thresholds === undefined) return
  const switches = count - 1 + Number(system !== 'none')
  if (
    !Array.isArray(thresholds) ||
    thresholds.length !== switches ||
    thresholds.some((v, i) => !Number.isFinite(v) || v < 1 || v > (i ? thresholds[i - 1] - 1 : 100))
  )
    throw RangeError('Use descending screen heights from 100% to 1%, at least 1% apart')
}

export function planTreeLODs(
  tree,
  { profile = 'full', count = 3, system = 'depth', thresholds, hysteresis = 8 } = {},
) {
  validateLODOptions({ profile, count, system, thresholds, hysteresis })
  const [first, floor] = profiles[profile]
  const switches = count - 1 + Number(system !== 'none')
  const complexity = T.MathUtils.clamp((tree.stats.triangles / 100000) ** 0.22, 0.7, 1.35)
  if (thresholds === undefined) {
    const near = 58 * complexity,
      far = system === 'none' ? 9 : 6
    thresholds = Array.from({ length: switches }, (_, i) =>
      Math.round(
        switches === 1
          ? (count === 1 ? 13 : 35) * complexity
          : near * (far / near) ** (i / (switches - 1)),
      ),
    )
  }
  const levels = [{ level: 0, factor: first, ...(first === 1 ? tree.stats : grids(tree, first).stats) }]
  const last = floor ?? T.MathUtils.clamp(0.052 / complexity, 0.025, 0.09)
  for (let i = 1; i < count; i++) {
    const factor = first * (last / first) ** (i / Math.max(first === 1 ? 2 : 1, count - 1))
    levels.push({ level: i, below: thresholds[i - 1], factor, ...grids(tree, factor).stats })
  }
  if (system !== 'none')
    levels.push({ level: count, below: thresholds.at(-1), impostor: system, triangles: 2 })
  return { count, profile, system, hysteresis, thresholds: [...thresholds], levels }
}

export function selectTreeLOD(plan, percent, previous = 0) {
  let i = previous
  while (i < plan.thresholds.length && percent < plan.thresholds[i]) i++
  while (i > 0 && percent >= plan.thresholds[i - 1] * (1 + plan.hysteresis / 100)) i--
  return i
}

// Screen-height selection uses view-space depth, so zoom and orthographic
// projections have the same semantics. Call after updating the camera.
export function createTreeLODChain(tree, atlas, options = {}) {
  const plan = planTreeLODs(tree, { system: atlas?.system ?? (atlas ? 'depth' : 'none'), ...options })
  if (plan.system !== 'none' && (!atlas || (atlas.system ?? 'depth') !== plan.system))
    throw Error('Bake a matching atlas for this LOD chain')
  const group = new T.Group()
  const centre = tree.bounds.getCenter(new T.Vector3()),
    view = new T.Vector3()
  const height = tree.bounds.max.y - tree.bounds.min.y
  const source = tree.visible
  group.plan = plan
  for (const level of plan.levels) {
    const mesh = level.impostor
      ? createImpostor(atlas, { castShadow: options.castShadow })
      : level.factor === 1
        ? tree
        : createMeshLOD(tree, level.factor)
    mesh.visible = level.level === 0
    group.add(mesh)
  }
  if (group.children[0] !== tree) tree.visible = false
  group.currentLevel = 0
  group.showLevel = (i) => {
    if (!Number.isInteger(i) || !plan.levels[i]) throw RangeError('Invalid LOD level')
    group.children[group.currentLevel].visible = false
    group.children[i].visible = true
    group.currentLevel = i
    return i
  }
  group.update = (camera) => {
    group.updateWorldMatrix(true, false)
    camera.updateWorldMatrix(true, false)
    view.copy(centre).applyMatrix4(group.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    const scale = Math.hypot(...group.matrixWorld.elements.slice(4, 7))
    const depth = camera.isOrthographicCamera ? 1 : Math.max(0.0001, -view.z)
    const size = (height * scale * 50 * camera.projectionMatrix.elements[5]) / depth
    return group.showLevel(selectTreeLOD(plan, size, group.currentLevel))
  }
  group.dispose = () => {
    for (const child of group.children) if (child !== tree) child.dispose()
    group.clear()
    tree.visible = source
  }
  return group
}
