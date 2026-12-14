import { organShape, customOrgan } from './designer.js'
import { Vector3 as V, Color } from 'three'
import { bladeContours } from './maps.js'
import { atlasColour, autumnMix } from './autumn.js'
import { foliageProfile } from './foliage.js'
import { meshConifer, coniferShoot } from './conifer.js'
import { surfaces } from './plants/surfaces.js'
import { appendBlossoms } from './crown-blooms.js'
import { treeBloom } from './tree-blooms.js'
import { floweringShape, fruitShape } from './plants/catalog.js'

const { sin, cos, PI, abs } = Math
const up = new V(0, 1, 0)
const view = new V(0.31, 0.42, 1).normalize()
const offset = (p, axis, distance) => p.clone().addScaledVector(axis, distance)

// The original grid stays at the front of the vertex buffer for LOD sampling.
// Only the index buffer changes for the selected sprays. This also avoids a
// second material, a second draw, or advancing either of the growth RNGs.
export function detailCanopy(p, crown, count, stride, Batch, regions = []) {
  const data = { bladeStride: stride }
  const form = organShape(p)
  const organRecipe = customOrgan(p) ? { ...p, shape: form, tips: p.organColour } : p
  const fan = stride !== 9,
    fruit = !customOrgan(p) && fruitShape(form),
    mixed = customOrgan(p) || fruit || floweringShape(form)
  const profile = foliageProfile(p)
  const season = autumnMix(p)
  const point = (i) => new V().fromArray(crown.pos, i * 3)
  const root = fan ? 48 : 1
  const tipOffset = stride - 1 - root
  const tileAt = (k) =>
    Math.floor(crown.uv[2 * (k + 1)] * 2) + 2 * Math.floor(crown.uv[2 * (k + 1) + 1] * 2)
  const candidates = [],
    organs = []
  const best = [null, null]
  const b = new V(),
    d = new V(),
    s = new V(),
    normal = new V()
  const edge = new V()
  const originalTris = crown.triangles / count
  for (let i = 0; i < count; i++) {
    const k = i * stride
    const tile = tileAt(k)
    const organ = Number(mixed && tile === 2)
    const base = k + root,
      tip = k + tipOffset
    b.fromArray(crown.pos, 3 * base)
    d.fromArray(crown.pos, 3 * tip).sub(b)
    if (fan) s.fromArray(crown.pos, 3 * (tip + 24)).sub(point(tip - 24))
    else s.fromArray(crown.pos, 3 * (k + 2)).sub(edge.fromArray(crown.pos, 3 * k))
    normal.crossVectors(s, d).normalize()
    const score = b.dot(view) + 0.55 * d.dot(view) + d.length() * 0.84 * abs(normal.dot(view))
    if (!best[organ] || score > best[organ].score) best[organ] = { i, score }
    if (!fan) candidates.push(i)
    if (organ) organs.push(i)
    if (organ && fruit) i++ // the two crossed fruit cards represent one fruit
  }
  function shoot(i) {
    const k = i * stride,
      start = k + root,
      end = k + tipOffset
    const base = point(start),
      dir = point(end).sub(base)
    const len = dir.length()
    dir.normalize()
    const side = fan
      ? point(end + 24).sub(point(end - 24))
      : point(k + 2).sub(edge.fromArray(crown.pos, 3 * k))
    const width = side.length() * 0.5
    const axis = side.clone().cross(dir).normalize()
    side.crossVectors(dir, axis)
    const tile = tileAt(k)
    const tint = new Color().fromArray(crown.tint, start * 3)
    const green = new Color(p.leaf)
    if (!mixed) green.lerp(new Color(p.tips), 0.29)
    if (season && !(mixed && tile === 2)) atlasColour(green, season)
    green.multiply(tint)
    return {
      base,
      dir,
      side,
      axis,
      len,
      width,
      tint,
      green,
      tile,
      phase: i * 2.39996,
      organ: mixed && tile === 2,
    }
  }
  function focus(item, start, size) {
    const { base, dir, len, width, axis, organ } = item
    const center = offset(base, dir, len * (fan ? 0.48 : 0.52))
    // View a corolla through the open end. A side view reveals the length
    // of a firebush style, a wattle raceme or a fruit's supporting stem.
    const lateral = fruit || ['firebush', 'wattle', 'raceme', 'silk'].includes(p.shape)
    const direction = organ
      ? axis
          .clone()
          .multiplyScalar(lateral ? 1 : 0.36)
          .addScaledVector(dir, lateral ? 0.28 : 1)
          .normalize()
      : view
          .clone()
          .addScaledVector(axis, axis.dot(view) > 0 ? 2.65 : -2.65)
          .normalize()
    const radius = fan ? Math.max(len, width * 1.5) : Math.max(0.554 * len, 1.03 * width)
    const name = organ ? 'organ' : 'leaf'
    data[name + 'Focus'] = [...center, radius, ...direction]
    data[name + 'Range'] = [start, size]
  }
  if (fan) {
    const i = best[0].i
    focus(shoot(i), i * originalTris * 3, originalTris * 3)
    return data
  }
  const detail = new Batch(16384)
  const brush = surfaces(detail, { height: 1, species: p.species })
  const selected = new Set()
  const costsByType = []
  const shoots = []
  const conifer = profile.spruce || profile.pine || profile.branchlet
  const plan = (tile) => (shoots[tile] ??= coniferShoot(p, profile, tile))
  const rows = 16
  let contours
  function add(i, inspect = false) {
    // The inserted 3D organ retains its source blade's skin weights.
    regions.push(crown.count + detail.count, i)
    const item = shoot(i),
      start = detail.triangles * 3
    const { base, dir, len, green } = item
    if (item.organ) treeBloom(brush, organRecipe, item)
    else if (conifer) meshConifer(detail, brush, plan(item.tile), item)
    else if (profile.pairs || profile.scales) spray(brush, p, profile, item)
    else if (profile.fingers || p.shape === 'raceme') fingers(brush, profile, item)
    else {
      contours ??= bladeContours(p, rows)
      lamina(detail, item, contours[item.tile], profile, p)
      const redStem = ['Silver Birch', 'Red Maple', 'Snow Gum', 'Red Mangrove'].includes(p.species)
      const petiole = redStem ? green.clone().lerp(new Color('#a74a31'), 0.7) : green
      brush.tube(
        base,
        offset(base, dir, len * (profile.petiole ? profile.petiole + 0.035 : 0.115)),
        len * 0.008,
        len * 0.005,
        petiole,
        5,
      )
    }
    costsByType[Number(item.organ)] = detail.triangles - start / 3
    selected.add(i)
    if (item.organ && fruit) selected.add(i + 1)
    if (inspect) focus(item, start, detail.triangles * 3 - start)
  }
  // Refine neighbours of the inspection points, then distribute the
  // remaining detail among the outer tips in all directions.
  const centres = best.filter(Boolean).map(({ i }) => {
    add(i, true)
    return point(i * stride + 1)
  })
  const costs = new Float32Array(count)
  const origin = new V(0, p.height * 0.63, 0)
  const range = (p.leafSize * p.height * 0.24) ** 2
  for (const i of candidates) {
    b.fromArray(crown.pos, (i * stride + 1) * 3)
    let near = b.distanceToSquared(centres[0])
    if (centres[1]) near = Math.min(near, b.distanceToSquared(centres[1]))
    costs[i] = near < range ? near : range + p.height ** 2 / (1 + b.distanceToSquared(origin))
  }
  candidates.sort((a, b) => costs[a] - costs[b])
  for (const i of candidates) {
    if (selected.has(i)) continue
    // Branch and needle counts vary by tile. A smaller variant may still fit.
    const tile = tileAt(i * stride)
    const type = Number(mixed && tile === 2)
    const cost = !type && conifer ? plan(tile).triangles : costsByType[type]
    if (detail.triangles + cost > 64000) {
      if (conifer) continue
      break
    }
    add(i)
  }
  // All remaining fruit and blossom cards are LOD sources only. Keep
  // their anchors so lower LODs and exports use the same seeded layout.
  // Keep excess designer organs on their existing cards instead of multiplying
  // an unbounded number of solid meshes at high density.
  const remaining = organs.filter((i) => !selected.has(i)).slice(0, customOrgan(p) ? 256 : Infinity)
  for (const i of remaining) {
    selected.add(i)
    if (fruit) selected.add(i + 1)
  }
  let dst = 0
  const step = 3 * originalTris
  for (let i = 0; i < count; i++)
    if (!selected.has(i)) {
      if (dst < i * step) crown.idx.copyWithin(dst, i * step, (i + 1) * step)
      dst += step
    }
  for (const key of ['leafRange', 'organRange']) if (data[key]) data[key][0] += dst
  const g = detail.geometry()
  g.computeVertexNormals()
  const u = detail.uv,
    vertex = crown.count,
    color = new Color()
  for (let i = 0; i < detail.count; i++)
    crown.vertex(
      b.fromArray(detail.pos, 3 * i),
      normal.fromBufferAttribute(g.attributes.normal, i),
      u[2 * i],
      u[2 * i + 1],
      color.fromArray(detail.tint, 3 * i),
    )
  for (let i = 0; i < detail.triangles * 3; i++) crown.idx[dst++] = vertex + detail.idx[i]
  crown.triangles = dst / 3
  data.detailTriangles = detail.triangles
  data.refinedCards = selected.size
  if (organs.length) {
    data.organCount = organs.length
    if (remaining.length) {
      const start = crown.count
      appendBlossoms(crown, organRecipe, remaining, shoot, Batch)
      const size = (crown.count - start) / remaining.length
      remaining.forEach((card, i) => regions.push(start + size * i, card))
    }
    data.organTriangles = crown.triangles - dst / 3
  }
  g.dispose()
  return data
}

// Preserve the painted margin (including serrations) on a corrugated,
// twisted blade. Follow the displaced midrib of curved gums and willows.
function lamina(batch, item, outline, profile, p) {
  const { base, dir, side, axis, len, width, tint, tile, phase } = item
  const rows = outline.length - 1,
    cols = 6
  const stiff = ['sword', 'succulent', 'scale'].includes(p.shape)
  const fold = stiff ? 0.52 : p.shape === 'frond' ? 0.38 : 0.22
  const curve = (profile.bend ?? 0) * (tile % 2 ? 1 : -1)
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      [left, right] = outline[j]
    const mid = -sin(PI * t) * (curve + 0.035 * sin(t * 4 + tile * 3))
    const arch = -p.leafCurl * t * t + sin(t * PI) * (stiff ? 0.028 : 0.085 + 0.032 * sin(phase))
    for (let k = 0; k <= cols; k++) {
      const x = (k * 2) / cols - 1
      const u = mid + abs(x) * ((x < 0 ? left : right) - mid)
      const edge = u - mid
      const lift =
        (fold + p.leafFold) * abs(edge) +
        p.leafCup * edge ** 2 +
        p.leafTwist * edge * t +
        edge * ((t - 0.4) * 0.32 * cos(phase) + 0.048 * sin(17 * t + phase))
      const pleat = 0.014 * sin(t * (profile.ribs ?? 9) * PI * 2 - abs(edge) * 7) * edge ** 2
      const pos = offset(base, dir, t * len)
        .addScaledVector(side, width * u)
        .addScaledVector(axis, len * arch + width * (lift + pleat))
      batch.vertex(
        pos,
        axis,
        ((tile % 2) + 0.5 + 0.495 * u) * 0.5,
        ((tile >> 1) + 0.005 + 0.99 * t) * 0.5,
        tint,
      )
      if (k && j) {
        const q = batch.count - 1
        batch.quad(q - cols - 2, q - cols - 1, q, q - 1)
      }
    }
  }
}

function fingers(
  { tube, blade },
  { fingers: count = 3, fingerWidth = 1 },
  { base, dir, side, axis, len, green, phase },
) {
  const joint = offset(base, dir, 0.26 * len)
  tube(base, joint, 0.011 * len, 0.006 * len, green)
  for (let k = 0; k < count; k++) {
    const f = (k / (count - 1)) * 2 - 1,
      angle = f * (count === 3 ? 1.04 : 1.36)
    const ray = dir.clone().multiplyScalar(cos(angle)).addScaledVector(side, sin(angle))
    blade(
      joint,
      axis,
      ray,
      len * (0.72 - 0.22 * f * f),
      ((len * 0.48) / Math.sqrt(count)) * 0.65 * fingerWidth,
      0.085 * len * sin(k + phase),
      len * 0.058,
      green,
      { flare: 0.23, phase: k + phase, ripple: 0.045 },
    )
  }
}

function spray({ tube, blade, bead }, p, profile, { base, dir, side, axis, len, width, green, phase }) {
  const { scales, tuft = 1, pinnae, terminal } = profile
  const conifer = p.shape === 'needle' || p.shape === 'pine'
  const fern = p.shape === 'fern'
  const dense = conifer && !scales && tuft === 1
  const pairs = dense ? Math.round(profile.pairs * 1.36) : (profile.pairs ?? (profile.rows ?? 7) - 2)
  const flat = [
    'English Yew',
    'Dawn Redwood',
    'Bald Cypress',
    'Coast Redwood',
    'Siberian Fir',
    'Douglas Fir',
  ].includes(p.species)
  const end = profile.bifoliate ? 0.35 : conifer ? 0.92 : terminal ? 0.68 : 0.81
  const bud = p.shape === 'pine' || p.species.endsWith('Spruce') || p.species === 'Douglas Fir'
  const twig = bud ? green.clone().lerp(new Color('#7b492a'), 0.75) : green
  const tip = offset(base, dir, end * len)
  tube(base, tip, len * (conifer ? 0.016 : 0.009), 0.004 * len, twig)
  if (bud) {
    // The terminal bud and overlapping scales sit between the last needles.
    bead(tip, dir, 0.026 * len, 0.048 * len, twig)
    for (let j = 0; j < 7; j++) {
      const radial = side.clone().applyAxisAngle(dir, j * 2.4)
      blade(
        offset(tip, dir, len * (j * 0.006 - 0.05)),
        radial,
        dir,
        0.065 * len,
        0.016 * len,
        0.027 * len,
        0.009 * len,
        twig,
        { rows: 4, cols: 2 },
      )
    }
  }
  if (terminal)
    blade(
      offset(base, dir, end * len),
      axis,
      dir,
      0.31 * len,
      0.085 * len,
      0.018 * len,
      0.025 * len,
      green,
    )
  for (let i = 0; i < pairs; i++)
    for (const sign of [-1, 1]) {
      const f = pairs === 1 ? 0.4 : i / (pairs - 1),
        t =
          (pairs === 1 ? 0.34 : 0.115 + (end - 0.128) * f) +
          (profile.blade
            ? ((profile.stagger ?? 0) * 0.5 * (end - 0.128)) / Math.max(1, pairs - 1)
            : 0.009) *
            sign
      const root = offset(base, dir, t * len)
      const span = width * (1 - 0.32 * f * f) * (0.92 + 0.05 * sin(i * 33 + phase))
      const radial = side.clone().multiplyScalar(sign)
      if (conifer && !flat && !scales) radial.applyAxisAngle(dir, i * 2.4 + phase)
      if (conifer && !scales) {
        for (let j = 0; j < tuft; j++) {
          const a = (2 * PI * j) / tuft + phase + i
          const reach = span * (1 + 0.19 * sin(a) * Number(tuft > 1))
          const ray = radial.clone().applyAxisAngle(dir, (tuft > 1 ? 0.49 : 0.1) * cos(a))
          const rise = Math.min((1 - t) * len, len * profile.rise * (1 + 0.32 * cos(a)))
          const normal = flat ? axis : dir.clone().cross(ray).normalize()
          const needle = ray.multiplyScalar(reach).addScaledVector(dir, rise)
          if (p.species === 'Mexican Weeping Pine') needle.addScaledVector(up, -len * 0.32)
          const l = needle.length()
          blade(
            root,
            normal,
            needle.normalize(),
            l,
            len * (flat ? 0.012 : dense ? 0.013 : 0.0095),
            len * 0.021 * sin(a),
            len * 0.018,
            green.clone().multiplyScalar(0.87 + 0.31 * f + 0.13 * sin(a * 43)),
            { rows: 4, cols: 2, shape: 0.27, fold: 0.52 },
          )
        }
        continue
      }
      const ray = radial
        .multiplyScalar(span)
        .addScaledVector(dir, len * (profile.rise ?? (fern ? 0.083 : 0.145)) * (1 - 0.55 * f))
      const length = ray.length()
      ray.normalize()
      if (pinnae || scales) {
        tube(root, offset(root, ray, length), len * (scales ? 0.018 : 0.0045), len * 0.003, green, 4)
        const number = pinnae || 7
        const across = axis.clone().cross(ray)
        for (let j = 0; j < number; j++)
          for (const face of [-1, 1]) {
            const q = j / number,
              bud = offset(root, ray, q * length)
            const outward = across
              .clone()
              .multiplyScalar(face)
              .addScaledVector(ray, scales ? 1.8 : 0.62 + 0.1 * sin(j + phase))
              .normalize()
            const l = (scales ? 0.145 : 0.24 / pairs ** 0.68) * len * (1 - 0.4 * q * q)
            blade(
              bud,
              axis,
              outward,
              l,
              length * (scales ? 0.047 : 0.37 / number),
              l * 0.12 * sin(j + phase),
              0.08 * l,
              green,
              { rows: 3, cols: 2, shape: scales ? 0.98 : 0.5 },
            )
          }
      } else {
        const half = profile.bifoliate
          ? 0.246 * len
          : fern
            ? (len * 0.35) / pairs
            : Math.min(0.103 * len, (len * (profile.leafletWidth ?? 0.32)) / pairs)
        blade(root, axis, ray, length, half, span * 0.14 * sin(i + phase), 0.08 * span, green, {
          rows: profile.tooth && profile.blade ? 24 : fern ? 6 : 9,
          teeth: profile.tooth && profile.blade ? 8 : 0,
          cols: 4,
          phase: i,
          ripple: fern ? 0.13 : 0.046,
          shape: fern ? 0.52 : 0.72,
        })
      }
    }
}
