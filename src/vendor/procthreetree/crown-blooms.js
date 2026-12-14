import { Color, Vector3 } from 'three'
import { fruitShape } from './plants/catalog.js'
import { surfaces } from './plants/surfaces.js'
import { treeBloom } from './tree-blooms.js'
import { gumBlossom } from './plants/australian-trees.js'

// Build a small solid or cupped head once. Local +Z follows the shoot, with
// its base at zero. The expensive macro versions stay on the nearest sprays.
function template(p, batch) {
  const brush = surfaces(batch, { height: 1, species: p.species })
  const base = new Vector3(),
    dir = new Vector3(0, 0, 1)
  const green = new Color(p.leaf),
    colour = new Color(p.tips)
  const form = p.shape
  if (
    fruitShape(form) ||
    form === 'cone' ||
    gumBlossom(p) ||
    (form === 'bloom' && p.species === 'Flame of the Forest')
  ) {
    treeBloom(brush, p, { base, dir, len: 1, green, tint: new Color(0xffffff), phase: 0 }, true)
    return
  }
  const { sin, cos, PI } = Math
  const turn = PI * (3 - Math.sqrt(5))
  const point = (r, a, z) => new Vector3(r * cos(a), r * sin(a), z)
  if (form === 'wattle') {
    brush.tube(base, point(0, 0, 0.87), 0.018, 0.008, green, 3)
    for (let i = 0; i < 7; i++)
      brush.bead(point(0.128, i * turn, 0.22 + i * 0.1), dir, 0.178, 0.16, colour, 4, 3)
    return
  }
  if (form === 'brush' || form === 'silk') {
    const pale = form === 'silk' ? new Color('#ffe2dd') : colour.clone().multiplyScalar(0.56)
    for (let i = 0; i < 20; i++) {
      const t = Math.sqrt((i + 0.5) / 20),
        a = i * turn
      const tip = point(0.57 * t, a, 0.99 - 0.44 * t * t)
      const side = point(0.016, a + PI / 2, 0)
      const k = batch.count
      for (const [pos, c, v] of [
        [base, pale, 0],
        [tip, colour, 1],
      ]) {
        for (const sign of [-1, 1])
          batch.vertex(
            pos.clone().addScaledVector(side, sign),
            dir,
            0.86 + sign * 0.08,
            0.53 + 0.19 * v,
            c,
          )
      }
      batch.quad(k, k + 1, k + 3, k + 2)
    }
    return
  }
  const pea = form === 'raceme' || form === 'redbud' || p.species === 'Desert Ironwood'
  const trumpet =
    p.species === 'Illawarra Flame Tree' ||
    p.species === 'Jacaranda' ||
    p.species === 'Golden Trumpet Tree' ||
    p.species === 'Handroanthus chrysanthus' ||
    p.species === 'Pink Trumpet Tree' ||
    form === 'rhododendron'
  const fire = form === 'firebush',
    magnolia = form === 'magnolia'
  if (form === 'bloom' && (p.species === 'Flowering Dogwood' || p.species === 'Kousa Dogwood')) {
    // With four bracts the generic kite edges touch, hiding all four gaps.
    // Keep the notched tips on the American species, even on distant shoots.
    const pointed = p.species === 'Kousa Dogwood'
    const center = point(0, 0, 0.2)
    const pollen = new Color(pointed ? '#adbf56' : '#dfc353')
    brush.tube(base, center, 0.019, 0.021, green, 3)
    brush.tube(center, point(0, 0, 0.307), 0.104, 0.078, pollen, 5)
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2
      const z = i % 2 ? 0.3 : 0.246
      const k = batch.count
      const edge = pointed ? 0.41 : 0.48
      batch.vertex(center, dir, 0.875, 0.52, colour)
      batch.vertex(point(0.313, a - edge, z), dir, 0.77, 0.646, colour)
      if (pointed) {
        batch.vertex(point(0.538, a, z + 0.068), dir, 0.875, 0.73, colour)
      } else {
        batch.vertex(point(0.48, a - 0.218, z + 0.059), dir, 0.815, 0.72, colour)
        batch.vertex(point(0.434, a, z + 0.035), dir, 0.875, 0.706, colour.clone().multiplyScalar(0.67))
        batch.vertex(point(0.48, a + 0.218, z + 0.058), dir, 0.934, 0.72, colour)
      }
      batch.vertex(point(0.313, a + edge, z + 0.032), dir, 0.98, 0.646, colour)
      batch.quad(k, k + 1, k + 2, k + 3)
      if (!pointed) batch.quad(k, k + 3, k + 4, k + 5)
    }
    return
  }
  const petals = pea ? 3 : fire ? 4 : magnolia ? 7 : 5
  const throat = fire ? 0.65 : trumpet ? 0.56 : 0.22
  const size = fire ? 0.25 : pea ? 0.4 : 0.49
  const tipHeight = fire ? 0.78 : trumpet ? 0.8 : pea ? 0.73 : magnolia ? 0.88 : 0.51
  const center = point(0, 0, throat)
  brush.tube(base, center, 0.018, fire ? 0.058 : 0.043, fire || trumpet ? colour : green, 3)
  const centreColour = colour.clone().lerp(new Color('#ffca56'), 0.25)
  for (let i = 0; i < petals; i++) {
    const a = (i * 2 * PI) / petals
    const reach = size * (pea && i ? 0.68 : 1) * (0.962 + 0.038 * cos(i * 26))
    const c = colour.clone().multiplyScalar(0.92 + 0.1 * sin(31 * i))
    if (i === 0 && p.species === 'Royal Poinciana') c.lerp(new Color('#fff2c4'), 0.72)
    const k = batch.count
    // A twisted kite with a raised edge gives each petal a distinct
    // silhouette from both the side and the open end.
    const edge = (PI / petals) * 1.06
    const z = tipHeight - 0.07
    batch.vertex(center, dir, 0.875, 0.52, centreColour)
    batch.vertex(point(reach * 0.69, a - edge, z), dir, 0.77, 0.65, c)
    batch.vertex(point(reach, a, tipHeight + 0.06 * sin(a * 3)), dir, 0.875, 0.73, c)
    batch.vertex(point(reach * 0.69, a + edge, z + 0.046), dir, 0.98, 0.65, c)
    batch.quad(k, k + 1, k + 2, k + 3)
  }
  if (!pea)
    brush.tube(center, point(0, 0, fire ? 1 : throat + 0.19), 0.052, 0.024, new Color('#ffbb42'), 3)
}

// Expand the repeated prototype straight into the existing indexed canopy.
// No per-flower objects, extra materials or instancing extensions in exports.
export function appendBlossoms(crown, p, indices, shoot, Batch) {
  const local = new Batch(512)
  template(p, local)
  const g = local.geometry()
  g.computeVertexNormals()
  const normal = g.attributes.normal.array
  const pos = new Vector3(),
    n = new Vector3(),
    c = new Color()
  const map = (v, src, i, x, y, z) =>
    v
      .copy(x)
      .multiplyScalar(src[i])
      .addScaledVector(y, src[i + 1])
      .addScaledVector(z, src[i + 2])
  crown.reserve(crown.count + local.count * indices.length)
  for (const i of indices) {
    const { base, dir, side, axis, len, tint, phase } = shoot(i)
    const start = crown.count
    side.applyAxisAngle(dir, phase)
    axis.crossVectors(dir, side)
    for (let j = 0; j < local.count; j++) {
      map(pos, local.pos, 3 * j, side, axis, dir)
        .multiplyScalar(len)
        .add(base)
      map(n, normal, 3 * j, side, axis, dir)
      c.fromArray(local.tint, j * 3).multiply(tint)
      crown.vertex(pos, n, local.uv[2 * j], local.uv[2 * j + 1], c)
    }
    const offset = crown.triangles * 3
    for (let j = 0; j < local.triangles * 3; j++) crown.idx[offset + j] = start + local.idx[j]
    crown.triangles += local.triangles
  }
  g.dispose()
}
