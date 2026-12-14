import { Vector3, Quaternion } from 'three'
import { naturePresets } from './nature/catalog.js'
import { growNature } from './nature/geometry.js'
import { random } from './rules.js'

const up = new Vector3(0, 1, 0)
const orchids = [
  'Cattleya maxima',
  'Dracula vampira',
  'Brassia caudata',
  'Miltoniopsis vexillaria',
  'Lycaste macrophylla',
  'Brassia arcuigera',
  'Gongora quinquenervis',
  'Epidendrum nocturnum',
  'Epidendrum medusae',
]
const bromeliads = [
  'Guzmania conifera',
  'Tillandsia tectorum',
  'Guzmania sanguinea',
  'Pink Quill',
  'Guzmania monostachia',
  'Ball Moss',
  'Tillandsia complanata',
  'Aechmea chantinii',
]
const sets = {
  Orchids: orchids,
  Bromeliads: bromeliads,
  Moss: ['Cushion Moss'],
  Mixed: [...bromeliads, ...orchids, 'Cushion Moss', 'Mistletoe Cactus', 'Asplenium serratum'],
}

// Interpolate the branch rings that actually survive the reducer. A planted
// root follows the sampled branch, including when a curved limb loses rows.
export function mountPoint(pos, site, h = site.rows, w = site.cols) {
  const { start, rows, cols, row } = site
  const t = (row * h) / rows
  function ring(i) {
    const first = start + Math.round((i * rows) / h) * (cols + 1)
    const centre = new Vector3(),
      top = new Vector3(),
      v = new Vector3()
    top.y = -Infinity
    for (let k = 0; k < w; k++) {
      v.fromBufferAttribute(pos, first + Math.round((k * cols) / w))
      centre.add(v)
      if (v.y > top.y) top.copy(v)
    }
    return centre.divideScalar(w).lerp(top, 0.77)
  }
  return ring(Math.floor(t)).lerp(ring(Math.ceil(t)), t % 1)
}

function sites(p, wood) {
  const {
    lodGrids: grids,
    rigLinks: links,
    attributes: { position: pos },
  } = wood
  const { minHeight, maxAngle, density } = p.epiphytes
  const rng = random(p.seed + 49873),
    candidates = []
  let start = 0
  for (let k = 0; k < grids.length; k += 3) {
    const rows = grids[k],
      cols = grids[k + 1],
      level = grids[k + 2]
    const first = start
    start += (rows + 1) * (cols + 1)
    if (level !== 1 || links[k] < 0) continue
    const extra = links[k + 2]
    function centre(row) {
      const pt = new Vector3(),
        v = new Vector3()
      for (let i = 0; i < cols; i++) pt.add(v.fromBufferAttribute(pos, first + row * (cols + 1) + i))
      return pt.divideScalar(cols)
    }
    const eligible = []
    for (let row = extra + 2; row < rows - 1; row++) {
      const t = (row - extra) / (rows - extra)
      if (t < 0.17 || t > 0.79) continue
      const axis = centre(row + 1).sub(centre(row - 1))
      if (axis.lengthSq() < 1e-9) continue
      const angle = (Math.asin(Math.abs(axis.normalize().y)) * 180) / Math.PI
      const site = { branch: k / 3, start: first, rows, cols, row, t, angle }
      const root = mountPoint(pos, site)
      if (angle <= maxAngle && root.y >= p.height * minHeight)
        eligible.push({ ...site, root: root.toArray(), azimuth: Math.atan2(axis.z, axis.x) })
    }
    const rank = rng(),
      pick = rng()
    if (eligible.length) candidates.push({ ...eligible[Math.floor(eligible.length * pick)], rank })
  }
  const picked = []
  for (const candidate of candidates.sort((a, b) => a.rank - b.rank)) {
    if (picked.length >= Math.round(12 * density)) break
    const pt = new Vector3().fromArray(candidate.root)
    if (
      picked.some(
        (s) => pt.distanceTo(new Vector3().fromArray(s.root)) < Math.min(0.39, p.height * 0.055),
      )
    )
      continue
    picked.push(candidate)
  }
  return picked
}

// Append nature grids after the host blades and their optional close-up
// surfaces. The two original materials, leaf IDs and woody rig stay intact.
export function attachPlants(p, wood, batch, Batch, rootForks = 0) {
  const { species, scale } = p.epiphytes
  const choices = Object.hasOwn(sets, species) ? sets[species] : [species]
  const grids = [],
    mounts = []
  const base = batch.count
  for (let i = 0; i < base; i++) batch.uv[2 * i + 1] *= 0.875
  const pool = sites(p, wood)
  for (const site of pool) {
    const seed = (p.seed + Math.imul(site.branch - rootForks + 1, 27449)) % 1000000
    const rng = random(seed)
    const name = choices[Math.floor(rng() * choices.length)]
    const plant = naturePresets[name]
    const height = Math.min(p.height * 0.149, plant.height * scale * (0.88 + 0.23 * rng()))
    const recipe = { ...plant, height, seed, mount: true, detail: 'balanced' }
    const { foliage: g } = growNature(recipe, new Batch(2048), random(seed))
    const at = new Vector3().fromArray(site.root)
    const yaw = new Quaternion().setFromAxisAngle(up, -site.azimuth + Math.PI * (rng() - 0.5))
    const { position, normal, uv, color } = g.attributes
    const v = new Vector3(),
      n = new Vector3(),
      c = new Vector3()
    const first = batch.count
    batch.reserve(first + position.count)
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyQuaternion(yaw).add(at)
      n.fromBufferAttribute(normal, i).applyQuaternion(yaw)
      batch.vertex(v, n, uv.getX(i), 0.887 + 0.101 * uv.getY(i), c.fromBufferAttribute(color, i))
    }
    for (let i = 0; i < g.index.count; i++) batch.idx[batch.triangles * 3 + i] = first + g.index.array[i]
    batch.triangles += g.index.count / 3
    mounts.push({
      ...site,
      species: name,
      height,
      first,
      end: batch.count,
      gridStart: grids.length,
      gridEnd: grids.length + g.lodGrids.length,
    })
    for (const x of g.lodGrids) grids.push(x)
    g.dispose()
  }
  return { base, mounts, grids: Uint16Array.from(grids) }
}
