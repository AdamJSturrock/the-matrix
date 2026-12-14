import { colour, mix, origin, polar, shade, shift, turn, up, v } from './brush.js'

const { cos, sin, sqrt } = Math

// Espeletia grandiflora retains its old leaves down the stem. Build the
// overlapping skirt, live rosette and flowering axes as separate surfaces.
export function frailejon(b) {
  const { base, accent, m, phase, rng, random, varied, blade, stem, sweep, bloom, bead, close } = b
  const stalk = colour('#aaa589'),
    dry = colour('#392e2b'),
    heart = colour('#593414')
  const center = v(
    0.035 * random(),
    (m.form === 'pycnophylla' ? 1.164 : 0.376) + 0.035 * random(),
    0.031 * random(),
  )
  const axis = (t) => mix(origin, center, t)
  sweep(axis, (t) => 0.073 + 0.023 * t, dry, { rows: 10, cols: 12 })
  const skirt = m.form === 'pycnophylla' ? 343 : 195
  for (let i = 0; i < skirt; i++) {
    const t = 0.12 + (0.88 * i) / skirt
    const a = phase + i * turn
    const start = shift(axis(t), polar(a), 0.056 + 0.022 * t)
    const rise = -Math.min(start.y, 0.087 + 0.148 * rng())
    blade(
      start,
      a,
      0.034 + 0.113 * rng() + 0.137 * t ** 9,
      rise,
      m.width * (0.47 + 0.62 * rng()),
      varied(mix(dry, stalk, 0.025 + 0.35 * rng()), 0.49),
      {
        rows: close ? 10 : 5,
        cols: close ? 4 : 2,
        fold: 0.43,
        twist: random() * 0.62,
        curve: random() * 0.033,
        arch: 0.007 + 0.049 * t ** 3,
        ripple: 0.31,
        power: 0.77,
      },
    )
  }
  for (let i = 0; i < m.count; i++) {
    const t = (i + 0.5) / m.count
    const a = phase + i * turn + 0.09 * random()
    const tilt = 1.54 - t * 2.16 + 0.15 * random()
    const length = (0.33 + 0.146 * sin(2.86 * t)) * (0.86 + 0.24 * rng())
    const start = shift(center, up, (0.5 - t) * 0.073)
    const tint = mix(base, colour('#d3d5c7'), 0.06 + 0.54 * rng())
    blade(start, a, length * cos(tilt), length * sin(tilt), m.width * (0.72 + 0.53 * rng()), tint, {
      flutter: true,
      flare: 0.63,
      power: 0.66,
      fold: 0.42,
      arch: 0.032 * t,
      twist: 0.39 * random(),
      curve: 0.037 * random(),
      ripple: 0.053,
      paint: (s, x, c) => shade(c, 1 + 0.2 * Math.abs(x) ** 5 + 0.15 * Math.cos(x * 13) ** 16),
    })
  }
  const stems = 4 + Math.floor(2 * rng())
  for (let i = 0; i < stems; i++) {
    const a = phase + i * turn + 0.17 * random()
    const reach = 0.165 + 0.207 * rng()
    const height = 0.451 + 0.186 * rng()
    const path = (t) => shift(center, up, height * t).add(polar(a, reach * t * (1.36 - 0.36 * t)))
    sweep(path, (t) => 0.0055 - 0.0026 * t, stalk, { rows: 9, cols: 6 })
    for (let j = 0; j < 6; j++) {
      const from = path(1 - j * 0.058)
      const dir = a + j * turn
      const end = shift(from, up, 0.035 + j * 0.008).add(polar(dir, j ? 0.043 + rng() * 0.04 : 0))
      stem(from, end, 0.0032, 0.0023, stalk)
      const facing = polar(dir, 0.8, 0.47 + 0.62 * rng()).normalize()
      const radius = 0.022 + 0.008 * rng()
      const head = varied(accent)
      bloom(end, radius, head, close ? 15 : 10, 1, 0.21, { axis: facing, heart, small: !close })
      bead(shift(end, facing, radius * 0.13), radius * 0.48, radius * 0.22, heart, {
        axis: facing,
        rows: 4,
        cols: 8,
      })
    }
  }
}

// Chusquea tessellata forms a thicket of fine canes. Leave lower internodes
// exposed, concentrating the short, stiff leaves in fans at the upper nodes.
export function paramoBamboo(b) {
  const { base, accent, m, phase, rng, random, varied, blade, stem, sweep, close } = b
  const straw = colour('#9b774c')
  for (let i = 0; i < m.count; i++) {
    const edge = sqrt(i / m.count)
    const a = phase + i * turn
    const foot = polar(a, 0.191 * edge)
    const h = 0.96 + random() * 0.14 - edge * 0.317
    const reach = (0.17 + rng() * 0.16) * edge
    const path = (t) =>
      shift(foot, up, h * t)
        .add(polar(a, reach * t ** 1.32))
        .add(polar(a + 1.57, 0.024 * sin(6 * t)))
    const tint = varied(mix(straw, base, 0.1 + 0.52 * rng()))
    const width = m.width * (0.88 + 0.34 * rng())
    const nodes = 10
    sweep(path, (t) => width * (1 - 0.52 * t), tint, {
      rows: nodes * 2,
      minRows: nodes,
      cols: close ? 8 : 5,
    })
    for (let j = 1; j <= nodes; j++) {
      const t = j / nodes
      const start = path(t)
      if (j < nodes)
        stem(start, path(t + 0.009), width * (1.37 - 0.6 * t), width, shade(straw, 1.24), {
          cols: 5,
          fine: true,
        })
      if (j < 2 || (j < 5 && rng() < 0.18)) continue
      const dir = a + j * turn + 0.26 * random()
      const end = shift(start, up, 0.063 + 0.088 * rng()).add(polar(dir, 0.038 + 0.08 * rng()))
      stem(start, end, width * 0.65, 0.0016, tint, { cols: 4 })
      const leaf = varied(mix(base, accent, 0.13 + 0.66 * rng()))
      for (let k = 0; k < 8; k++) {
        const loc = mix(start, end, 0.16 + 0.114 * k)
        const side = dir + (k % 2 ? 1 : -1) * (0.36 + rng() * 1.14)
        const reach = 0.028 + 0.052 * rng()
        const old = rng() < (k < 2 ? 0.53 : 0.12)
        blade(
          loc,
          side,
          reach,
          (old ? 0.024 : 0.102) + 0.048 * rng(),
          0.0042 + rng() * 0.0048,
          old ? straw : leaf,
          {
            flutter: !old,
            arch: 0.011,
            fold: 0.34,
            curve: 0.014 * random(),
            rows: close ? 7 : 4,
            cols: close ? 4 : 2,
            minRows: 2,
            minCols: 1,
            twist: 0.28 * random(),
            power: 0.8,
          },
        )
      }
    }
    // A minority of the culms carry a narrow, dark terminal panicle.
    if (i % 5 === 2) {
      const tip = path(1)
      const spike = colour('#553a28')
      const axis = polar(a, 0.028 + 0.061 * edge, 0.155)
      stem(tip, tip.clone().add(axis), 0.0025, 0.0004, spike)
      for (let k = 0; k < 23; k++) {
        const t = 0.17 + k * 0.035
        const start = shift(tip, axis, t)
        blade(start, a + k * turn, 0.018 * (1 - t), 0.022, 0.0029, varied(spike), {
          rows: 3,
          cols: 2,
          minRows: 2,
          minCols: 1,
          fold: 0.6,
          fine: true,
        })
      }
    }
  }
}
