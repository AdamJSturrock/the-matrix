import { Vector3, Color } from 'three'
import { frame } from './surfaces.js'

const up = new Vector3(0, 1, 0)
const offset = (p, v, d) => p.clone().addScaledVector(v, d)
const { sin, cos, PI } = Math
const turn = PI * (3 - Math.sqrt(5))
const petals = { panel: 1, ripple: 0.055, flare: 0.44, rows: 7, cols: 4 }
const basal = new Set([
  'smoke',
  'candelabra',
  'primrose',
  'pasque',
  'snowdrop',
  'corona',
  'goblet',
  'reflex',
  'orchid',
  'ball',
  'lilyStar',
  'lilyGlobe',
  'starGlobe',
  'chalice',
  'cup',
])
export const basalLeaves = (form) => basal.has(form)
export function fieldLeaves({ blade, tube }, stem, { s, leaf, rng, form }, index) {
  if (form === 'periwinkle') {
    for (let i = 0; i < 6; i++) {
      const at = stem(0.11 + i * 0.15)
      for (const side of [0, PI]) {
        const a = index * turn + (i * PI) / 2 + side + 0.11 * rng()
        const ray = new Vector3(cos(a), 0, sin(a))
        const len = s.bladeLength * (0.9 + 0.18 * rng())
        blade(at, up, ray, len, s.bladeWidth, 0.052, 0.021, leaf, { shape: 0.7, flare: 0.27 })
        const vein = offset(at, ray, len * 0.73).addScaledVector(up, 0.054)
        tube(at, vein, 0.002, 0.001, leaf.clone().lerp(new Color('#ebeca9'), 0.64))
      }
    }
    return
  }
  if (form === 'oxalis') {
    for (let i = 0; i < 3; i++) {
      const a = index * turn + (i * 2 * PI) / 3
      const dir = new Vector3(cos(a), 0, sin(a))
      const point = offset(stem(0.03), dir, 0.176).addScaledVector(up, 0.19 + 0.18 * rng())
      tube(stem(0.03), point, 0.005, 0.003, leaf)
      for (let j = 0; j < 3; j++) {
        const ray = dir.clone().applyAxisAngle(up, (j * 2 * PI) / 3)
        blade(point, up, ray, s.bladeLength, s.bladeWidth, 0.052, 0.013, leaf, {
          notch: 0.32,
          shape: 0.57,
          flare: 1.07,
        })
      }
    }
    return
  }
  if (form === 'twin') return runner({ blade, tube }, stem, { leaf, rng }, index)
  const basal = basalLeaves(form)
  if (form === 'bunchberry' || form === 'mayflower' || form === 'dahlia') {
    // Six near-horizontal leaves just below the bunchberry bracts. On
    // mayflower only two broad leaves flank a much taller raceme.
    const berry = form === 'bunchberry',
      dahlia = form === 'dahlia'
    const count = berry ? 6 : dahlia ? 8 : 2
    for (let j = 0; j < count; j++) {
      const t = berry ? 0.83 : dahlia ? 0.09 + 0.185 * Math.floor(j / 2) : 0.37 + j * 0.37
      const a = index * turn + (berry ? (j * PI) / 3 : PI * j + 0.5 * PI * Math.floor(j / 2))
      const ray = new Vector3(cos(a), 0, sin(a))
      const reach = s.bladeLength * (0.91 + 0.18 * rng()) * (dahlia ? 1.32 - 0.74 * t : 1)
      const root = stem(t)
      const colour = leaf.clone().multiplyScalar(0.78 + 0.3 * rng())
      if (dahlia) {
        const end = offset(root, ray, reach).addScaledVector(up, reach * 0.31)
        tube(root, end, 0.003, 0.001, colour, 4)
        for (let i = 0; i < 3; i++)
          for (const side of [-1, 1]) {
            const base = root.clone().lerp(end, 0.23 + 0.29 * i)
            blade(
              base,
              up,
              ray.clone().applyAxisAngle(up, side * (1.14 - 0.29 * i)),
              reach * 0.49,
              s.bladeWidth * 0.64,
              0.012,
              0.014,
              colour,
              { teeth: 7, rows: 9 },
            )
          }
      } else
        blade(root, up, ray, reach, s.bladeWidth, reach * (berry ? 0.031 : 0.35), reach * 0.18, colour, {
          flare: berry ? 0.44 : -0.39,
          fold: 0.14,
        })
    }
    return
  }
  if (s.form === 'starGlobe' && s.stems && s.bladeWidth > 0.1) {
    // Paired basal blades with a short petiole on the woodland allium.
    for (let i = 0; i < 2; i++) {
      const a = index * turn + i * PI
      const dir = new Vector3(cos(a), 0, sin(a))
      const root = stem(0.021)
      const foot = offset(root, dir, 0.088).addScaledVector(up, 0.132)
      tube(root, foot, 0.007, 0.0044, leaf)
      blade(foot, up, dir, s.bladeLength * (0.69 + 0.29 * rng()), s.bladeWidth, 0.221, 0.142, leaf, {
        rows: 9,
        cols: 5,
        fold: 0.341,
      })
    }
    return
  }
  const whorl = form === 'whorl'
  const pairs =
    form === 'whorlTube' ||
    form === 'lip' ||
    form === 'gentian' ||
    form === 'dianthus' ||
    form === 'felicia'
  const dissected = [
    'star',
    'meadowRue',
    'buttercup',
    'swan',
    'flannel',
    'hat',
    'spur',
    'pasque',
    'smoke',
    'anemone',
  ].includes(form)
  const count = whorl ? 3 : form === 'snowdrop' ? 2 : basal ? 5 : pairs ? 10 : 7
  for (let i = 0; i < count; i++) {
    const a =
      index * turn +
      (whorl ? (2 * PI * i) / 3 : pairs ? PI * i + (PI / 2) * Math.floor(i / 2) : i * turn)
    const ray = new Vector3(cos(a), 0, sin(a))
    const point = stem(
      whorl ? 0.69 : basal ? 0.026 : pairs ? 0.12 + 0.15 * Math.floor(i / 2) : 0.06 + i * 0.109,
    )
    const l = s.bladeLength * (0.84 + 0.3 * rng()) * (basal || whorl ? 1 : 1 - 0.045 * i)
    const tint = leaf.clone().multiplyScalar(0.72 + 0.51 * rng())
    const strap = basal && s.bladeWidth < 0.056
    if (dissected) {
      for (let k = -2; k <= 2; k++) {
        const d = ray.clone().applyAxisAngle(up, k * 0.47)
        blade(
          point,
          up,
          d,
          l * (1 - 0.134 * Math.abs(k)),
          s.bladeWidth * 0.68,
          l * 0.22,
          l * 0.16,
          tint,
          { rows: 5, cols: 3, flare: 0.83 },
        )
      }
    } else {
      const spread = strap ? 0.23 + 0.45 * rng() : 1
      blade(
        point,
        up,
        ray,
        l * spread,
        s.bladeWidth,
        l * (strap ? 0.92 - 0.4 * spread : whorl ? 0.09 : 0.31),
        l * (strap ? 0.19 : 0.23),
        tint,
        {
          fold: strap ? 0.53 : 0.21,
          shape: strap ? 0.36 : 0.75,
          flare: form === 'ball' || form === 'primrose' ? 0.75 : 0,
          teeth: form === 'primrose' ? 9 : 0,
          rows: form === 'primrose' ? 25 : 8,
          ripple: 0.048,
          phase: a,
        },
      )
    }
  }
}

// Loose umbels have visible pedicels. The primrose head is a tight sphere
// and the bergamot carries a whorl of long narrow tubes around its disk.
function globe({ blade, bead, tube }, base, out, r, colour, { s, form, leaf, core }) {
  const ball = form === 'ball',
    tuft = form === 'whorlTube',
    lily = form === 'lilyGlobe'
  const radius = r * (ball ? 0.89 : tuft ? 0.62 : 1.04)
  bead(base, up, r * 0.29, r * 0.25, tuft ? core : leaf)
  for (let i = 0; i < s.count; i++) {
    const t = (i + 0.5) / s.count,
      a = i * turn
    const y = 1 - (ball ? 1.89 : tuft ? 0.76 : 1.34) * t
    const radial = Math.sqrt(1 - y * y)
    const dir = new Vector3(radial * cos(a), y, radial * sin(a))
    const joint = offset(base, dir, radius * (tuft ? 0.69 : ball ? 0.73 : 0.83))
    tube(base, joint, r * 0.026, r * 0.013, tuft ? core : leaf, 4)
    const axis = dir
      .clone()
      .addScaledVector(up, tuft ? 0.62 : lily ? -0.24 : 0)
      .normalize()
    const mouth = offset(joint, axis, r * (tuft ? 0.74 : lily ? 0.43 : ball ? 0.17 : 0.25))
    tube(joint, mouth, 0.048 * r, r * (tuft ? 0.064 : 0.113), colour, 6)
    const around = frame(axis),
      n = tuft ? 2 : ball ? 5 : 6
    for (let j = 0; j < n; j++) {
      const dir = around((j * 2 * PI) / n + a)
      blade(
        mouth,
        axis,
        dir,
        r * (tuft ? 0.099 : ball ? 0.156 : lily ? 0.213 : 0.31),
        r * (tuft ? 0.047 : ball ? 0.08 : 0.071),
        r * (tuft ? 0.23 : lily ? 0.24 : 0.069),
        -r * 0.049,
        colour,
        { panel: 1, rows: 4, cols: 2, notch: ball ? 0.12 : 0 },
      )
    }
    bead(mouth, axis, r * 0.056, r * 0.066, core, 5, 3)
    if (tuft || lily) tube(mouth, offset(mouth, axis, 0.36 * r), r * 0.013, r * 0.006, core, 3)
  }
  return { point: base, view: out.clone().addScaledVector(up, 0.47).normalize(), radius: r * 1.78 }
}

// Single hanging or side-facing flowers. Model the neck separately so a
// change in stem inclination does not flip the bloom toward the sky.
function pendant({ blade, tube, bead }, base, out, r, colour, { form, leaf, core }) {
  const spur = form === 'spur',
    cup = form === 'corona',
    back = form === 'reflex'
  const point = offset(base, out, r * 0.59).addScaledVector(up, cup ? 0 : -0.45 * r)
  const elbow = offset(base, out, 0.28 * r).addScaledVector(up, 0.14 * r)
  tube(base, elbow, 0.037 * r, 0.031 * r, leaf)
  tube(elbow, point, 0.031 * r, 0.029 * r, leaf)
  const axis = out
    .clone()
    .multiplyScalar(cup ? 1 : 0.29)
    .addScaledVector(up, cup ? -0.14 : -1)
    .normalize()
  const around = frame(axis)
  bead(point, axis, 0.14 * r, 0.19 * r, leaf)
  const n = cup ? 6 : spur || back ? 5 : 3
  for (let i = 0; i < n; i++) {
    const ray = around((2 * PI * i) / n)
    if (cup) {
      blade(point, axis, ray, r, 0.37 * r, 0.075 * r, -0.11 * r, colour, petals)
      // Overlap fluted lobes to leave a hollow corona.
      for (let j = 0; j < 2; j++) {
        const d = around((PI * (i * 2 + j)) / 6)
        blade(offset(point, d, r * 0.21), axis, d, 0.23 * r, 0.179 * r, 0.91 * r, 0.18 * r, core, {
          ...petals,
          shape: 0.12,
          ripple: 0.115,
          fold: 0.07,
        })
      }
    } else if (spur) {
      const root = offset(point, ray, 0.214 * r)
      tube(
        root,
        offset(root, ray, 0.174 * r).addScaledVector(axis, -0.91 * r),
        0.13 * r,
        0.036 * r,
        colour,
        7,
      )
      blade(point, axis, ray, 0.79 * r, 0.22 * r, 0.34 * r, 0.17 * r, colour, petals)
      blade(root, axis, ray, 0.14 * r, 0.146 * r, 0.47 * r, -0.04 * r, core, petals)
    } else if (back) {
      const foot = offset(point, ray, 0.12 * r)
      blade(foot, axis, ray, 0.32 * r, 0.177 * r, -1.12 * r, 0.18 * r, colour, {
        ...petals,
        fold: 0.57,
        phase: i,
      })
    } else {
      blade(point, axis, ray, 0.43 * r, 0.246 * r, 1.11 * r, -0.31 * r, colour, petals)
      const d = around((PI * (i * 2 + 1)) / 3)
      blade(point, axis, d, 0.21 * r, 0.133 * r, 0.73 * r, -0.11 * r, colour, petals)
      bead(
        offset(point, d, 0.202 * r).addScaledVector(axis, 0.669 * r),
        axis,
        0.062 * r,
        0.081 * r,
        core,
        6,
        3,
      )
    }
  }
  if (spur || cup)
    for (let i = 0; i < 11; i++) {
      const d = around(turn * i)
      const end = offset(point, axis, r * (spur ? 0.98 : 0.69)).addScaledVector(d, 0.139 * r)
      tube(point, end, 0.016 * r, 0.009 * r, core, 4)
      bead(end, axis, 0.025 * r, 0.057 * r, core, 5, 3)
    }
  return {
    point: offset(point, axis, r * (back ? -0.43 : spur ? 0 : 0.46)),
    view: out.clone().addScaledVector(up, -0.25).normalize(),
    radius: r * 1.42,
  }
}

function raceme({ blade, bead, tube }, base, out, r, colour, { form, leaf, core, s }) {
  const orchid = form === 'orchid',
    lip = form === 'lip'
  const n = orchid ? 5 : lip || form === 'mayflower' ? s.count : 7
  let last = base
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n
    const point = offset(base, up, 0.324 * t).addScaledVector(out, orchid ? 0.138 * t * t : 0.034 * t)
    tube(last, point, 0.0036, 0.0017, leaf, 5)
    last = point
    const bearing = orchid ? (i % 2 ? 1 : -1) * 0.81 : i * turn
    const dir = out.clone().applyAxisAngle(up, bearing)
    const axis = dir
      .clone()
      .addScaledVector(up, orchid ? -0.22 : 0.43)
      .normalize()
    const l = r * (1.16 - 0.35 * t)
    const root = offset(point, axis, l * (lip ? 0.84 : 1.14))
    tube(point, root, l * 0.046, l * (lip ? 0.123 : 0.036), lip ? colour : leaf, 5)
    if (i === n - 1) {
      bead(root, axis, l * 0.18, l * 0.31, colour)
      continue
    }
    const side = dir.clone().cross(up)
    const top = side.clone().cross(axis)
    const count = form === 'mayflower' ? 4 : lip || orchid ? 5 : 6
    for (let k = 0; k < count; k++) {
      const a = lip ? [-0.94, 0, 0.94, 2.68, -2.68][k] : (k * PI * 2) / count + (orchid ? PI : 0)
      const ray = top.clone().multiplyScalar(-cos(a)).addScaledVector(side, sin(a))
      blade(
        root,
        axis,
        ray,
        l * (lip ? 0.69 : 0.87),
        l * (orchid ? 0.267 : lip ? 0.142 : k % 2 ? 0.19 : 0.117),
        l * (lip ? 0.36 : 0.19),
        -0.123 * l,
        colour,
        petals,
      )
    }
    if (orchid)
      blade(root, axis, top.negate(), 0.55 * l, 0.248 * l, 0.66 * l, -0.19 * l, core, {
        ...petals,
        ripple: 0.19,
        fold: 0.68,
      })
    else
      for (let k = 0; k < 3; k++) {
        const end = offset(root, axis, 0.52 * l)
          .addScaledVector(side, 0.09 * l * (k - 1))
          .addScaledVector(up, lip ? 0.28 * l : 0)
        tube(root, end, 0.023 * l, 0.014 * l, core, 4)
        bead(end, axis, 0.049 * l, 0.13 * l, core, 5, 3)
      }
  }
  return {
    point: offset(base, up, 0.16).addScaledVector(out, orchid ? 0.087 : 0),
    radius: 0.237,
    view: out,
  }
}
// Two or three flower stalks curve out of one node. Build the lower
// corolla as overlapping lobes so the projected and solid heads agree.
function nodding({ tube, blade, bead }, base, out, r, colour, { form, leaf, core }) {
  const twin = form === 'twin'
  const count = twin ? 2 : 3
  let focus
  for (let i = 0; i < count; i++) {
    const ray = out.clone().applyAxisAngle(up, (i * 2 * PI) / count)
    const arch = offset(base, ray, 1.09 * r).addScaledVector(up, 1.04 * r)
    const joint = offset(base, ray, 1.52 * r).addScaledVector(up, 0.64 * r)
    const stalk = twin ? leaf : colour
    tube(base, arch, r * 0.057, r * 0.039, stalk, 5)
    tube(arch, joint, r * 0.039, r * 0.031, stalk, 5)
    const axis = ray.clone().multiplyScalar(0.36).sub(up).normalize()
    const around = frame(axis)
    bead(joint, axis, 0.233 * r, 0.28 * r, stalk)
    for (let j = 0; j < 5; j++) {
      const lateral = around((2 * PI * j) / 5)
      blade(joint, axis, lateral, r * (twin ? 0.67 : 0.36), r * 0.315, r * 1.28, -r * 0.095, colour, {
        ...petals,
        shape: 0.34,
        flare: 0.71,
      })
      blade(joint, axis, lateral, r * 0.52, r * 0.102, r * 0.46, 0.071 * r, stalk, petals)
      const start = offset(joint, axis, 0.86 * r)
      tube(
        start,
        offset(start, lateral, 0.29 * r).addScaledVector(axis, 0.367 * r),
        0.03 * r,
        0.016 * r,
        core,
        4,
      )
    }
    focus ??= { point: offset(joint, axis, 0.68 * r), radius: 2.1 * r, view: axis }
  }
  return focus
}

// Runners hug the ground before each pair of Twinflower bells rises.
// The leaf nodes grow directly on the stem used for the near mesh and atlas.
function runner({ blade, tube }, stem, { leaf, rng }, index) {
  const root = stem(0)
  const origin = root.clone().multiplyScalar(0.14)
  origin.y = 0.008
  root.y = 0.008
  tube(origin, root, 0.009, 0.006, leaf)
  for (let j = 0; j < 6; j++) {
    const base = origin.clone().lerp(root, j / 6)
    const dir = new Vector3(root.z, 0.0, -root.x).normalize()
    for (const side of [-1, 1])
      blade(
        base,
        up,
        dir.clone().multiplyScalar(side),
        0.086 + rng() * 0.025,
        0.046,
        0.034,
        0.019,
        leaf,
        { shape: 0.44, teeth: 4 },
      )
  }
  for (let j = 0; j < 3; j++) {
    const angle = index * turn + j * PI * 0.5
    for (const side of [-1, 1])
      blade(
        stem(0.065 + 0.077 * j),
        up,
        new Vector3(cos(angle) * side, 0, sin(angle) * side),
        0.135 - j * 0.019,
        0.056,
        0.026,
        0.029,
        leaf,
        { shape: 0.49, teeth: 5 },
      )
  }
}
// The branches of a Japanese primrose start together at each node.
// The final whorl carries fewer, more upright flowers than the basal one.
function candelabra({ tube, blade, bead }, base, out, r, colour, { leaf, core, s }) {
  let last = base
  for (let tier = 0; tier < 3; tier++) {
    const node = offset(base, up, tier * 0.156)
    if (tier) tube(last, node, 0.0059, 0.0041, leaf)
    last = node
    const count = 8 - tier
    for (let i = 0; i < count; i++) {
      const dir = out.clone().applyAxisAngle(up, turn * tier + (2 * PI * i) / count)
      const axis = offset(dir, up, 0.32 + 0.48 * tier).normalize()
      const bud = offset(node, axis, 0.097 - 0.017 * tier)
      tube(node, bud, 0.0029, 0.0022, leaf, 4)
      const centre = offset(bud, axis, r * 0.64)
      tube(bud, centre, r * 0.081, r * 0.22, colour)
      const around = frame(axis)
      for (let k = 0; k < s.count; k++)
        blade(centre, axis, around((2 * PI * k) / s.count), r, r * 0.53, r * 0.19, -r * 0.064, colour, {
          ...petals,
          notch: 0.12,
        })
      bead(centre, axis, r * 0.21, r * 0.154, core, 6, 3)
    }
  }
}

// Gentian buds share a short terminal shoot. The five lobes flare out of
// the top of each folded corolla, with a lighter surface inside the tube.
function gentian({ tube, blade, bead }, base, out, r, colour, { leaf, core, s }) {
  for (let j = 0; j < 3; j++) {
    const axis = out
      .clone()
      .applyAxisAngle(up, j * turn)
      .multiplyScalar(j === 0 ? 0.12 : 0.72)
      .add(up)
      .normalize()
    const foot = offset(base, axis, r * 0.35)
    tube(base, foot, r * 0.12, r * 0.23, leaf)
    const neck = offset(foot, axis, r * (j === 0 ? 1.68 : 1.22))
    tube(foot, neck, r * 0.22, r * 0.49, colour, 10)
    const around = frame(axis)
    bead(neck, axis, r * 0.44, r * 0.081, core, 8, 3)
    for (let i = 0; i < s.count; i++) {
      const ray = around((2 * PI * i) / s.count)
      blade(
        offset(neck, ray, 0.115 * r),
        axis,
        ray,
        r * 0.728,
        r * 0.369,
        r * 0.596,
        r * 0.082,
        colour,
        { ...petals, shape: 0.88, flare: -0.26 },
      )
    }
  }
}

// Each airy panicle branches from the main axis before dividing into
// short pedicels. Keep the four sepals and visible stamens individually.
function meadowRue({ tube, bead, blade }, base, out, r, colour, { leaf, core, s }) {
  const top = offset(base, up, 0.328)
  tube(base, top, 0.0038, 0.0016, leaf)
  for (let i = 0; i < 8; i++) {
    const node = base.clone().lerp(top, i / 8)
    const dir = out.clone().applyAxisAngle(up, i * turn)
    const arm = offset(node, dir, 0.135 - i * 0.013).addScaledVector(up, 0.079)
    tube(node, arm, 0.0017, 0.0011, leaf, 4)
    for (let j = 0; j < 3; j++) {
      const ray = dir.clone().applyAxisAngle(up, j * turn)
      const centre = offset(arm, ray, 0.046).addScaledVector(up, 0.012 + 0.023 * j)
      const axis = offset(ray, up, 0.18 + 0.29 * j).normalize()
      tube(arm, centre, 0.0011, 0.00069, leaf, 4)
      const around = frame(axis)
      for (let k = 0; k < s.count; k++) {
        const d = around((2 * PI * k) / s.count)
        blade(centre, axis, d, r, r * 0.45, r * 0.31, -r * 0.16, colour, { ...petals, rows: 4, cols: 3 })
        const end = offset(centre, axis, r * 0.63).addScaledVector(d, r * 0.28)
        tube(centre, end, r * 0.042, r * 0.032, core, 3)
        bead(end, axis, r * 0.084, r * 0.113, core, 4, 2)
      }
    }
  }
}

// A flared tube supports five overlapping lobes. Red petunia has
// pointed lobes and the anthers project beyond the rim.
function petunia({ tube, blade, bead }, base, out, r, colour, { core, p }) {
  const red = p.species === 'Red Petunia'
  const axis = out.clone().multiplyScalar(0.863).add(up).normalize()
  const around = frame(axis)
  const throat = offset(base, axis, r * (p.species === 'White Petunia' ? 1.35 : 0.78))
  tube(base, throat, r * 0.079, r * 0.233, colour, 10)
  bead(throat, axis, r * 0.237, r * 0.059, core)
  for (let i = 0; i < 5; i++) {
    const ray = around((i * 2 * PI) / 5)
    blade(throat, axis, ray, r, r * (red ? 0.364 : 0.531), r * 0.386, -r * 0.122, colour, {
      ...petals,
      shape: red ? 0.91 : 0.55,
      flare: red ? -0.19 : 0.39,
    })
    if (red) {
      const tip = offset(throat, axis, r * 0.611).addScaledVector(ray, r * 0.108)
      tube(throat, tip, 0.002, 0.001, core, 4)
      bead(tip, axis, r * 0.039, r * 0.067, core)
    }
  }
  return { point: throat, view: axis, radius: r * 1.33 }
}

function verbena({ tube, bead, blade }, base, out, r, colour, { leaf, core }) {
  const around = frame(up)
  for (let i = 0; i < 4; i++) {
    const tip = offset(base, around(i * turn), i ? 0.088 : 0).addScaledVector(up, i ? 0.095 : 0.129)
    tube(base, tip, 0.003, 0.002, leaf, 5)
    for (let j = 0; j < 12; j++) {
      const d = around(j * turn)
      const end = offset(tip, d, r * 0.91 * Math.sqrt(j / 12)).addScaledVector(up, r * (1 - 0.031 * j))
      tube(tip, end, r * 0.103, r * 0.147, colour, 4)
      bead(end, up, r * 0.124, r * 0.074, core, 5, 3)
      for (let k = 0; k < 5; k++)
        blade(end, up, around((k * 2 * PI) / 5), r * 0.241, r * 0.103, r * 0.039, 0, colour, {
          panel: 1,
          rows: 3,
          cols: 2,
        })
    }
  }
  return { point: offset(base, up, 0.134), view: out.clone().add(up).normalize(), radius: 0.153 }
}

export const fieldHeads = {
  petunia,
  verbena,
  meadowRue,
  candelabra,
  gentian,
  mayflower: raceme,
  twin: nodding,
  smoke: nodding,
  lip: raceme,
  orchid: raceme,
  lilyStar: raceme,
  starGlobe: globe,
  lilyGlobe: globe,
  whorlTube: globe,
  ball: globe,
  spur: pendant,
  snowdrop: pendant,
  reflex: pendant,
  corona: pendant,
}
