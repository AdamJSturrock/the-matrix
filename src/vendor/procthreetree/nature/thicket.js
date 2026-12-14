import { pi, turn, origin, polar, up, shift, mix, shade, colour } from './brush.js'

const { sin, cos } = Math
const bone = colour('#c2ae93')

// A zigzag has an abrupt bend at every node. The short terminal forks
// of the silver thicket instead taper to a point and carry no leaves.
function thorns({ m, phase, base, accent, random, stem, blade, close }) {
  const silver = m.form === 'stenoclada'
  const comosa = m.form === 'comosa'
  const foot = shift(origin, up, silver ? 0.26 : comosa ? 0.34 : 0.087)
  stem(origin, foot, silver ? 0.084 : 0.044, 0.034, shade(base, 0.62), { cols: 10 })
  function split(start, a, span, r, depth) {
    const end = shift(
      start,
      polar(a, span * (0.53 + 0.4 * random()), span * ((comosa ? 0.41 : 0.72) + 0.31 * random())),
      1,
    )
    const joint = shift(mix(start, end, 0.52), polar(a + pi * 0.5), span * (silver ? 0.08 : 0.283))
    stem(start, joint, r, 0.76 * r, base, { cols: 5 })
    stem(joint, end, 0.76 * r, depth ? 0.58 * r : 0.0005, base, { cols: 5 })
    if (comosa) {
      stem(joint, shift(joint, polar(a - 1.3, 0.052, 0.025), 1), 0.005, 0.0001, bone, { cols: 4 })
      if (!depth) blade(end, a, 0.032, 0.01, 0.011, accent, { rows: 3, cols: 2 })
    } else if (!silver) {
      blade(joint, a + 1.5, 0.041, 0.014, 0.015, accent, { rows: 4, cols: 2, flare: 0.7 })
    } else if (depth <= 1) {
      stem(joint, shift(joint, polar(a + 1.9, 0.041, 0.032), 1), 0.007, 0.0002, accent, { cols: 4 })
    }
    if (depth) {
      split(end, a + 0.91 + 0.62 * random(), span * 0.77, 0.693 * r, depth - 1)
      split(joint, a - 1.54 + 0.38 * random(), span * 0.78, 0.652 * r, depth - 1)
    }
  }
  for (let i = 0; i < m.count; i++)
    split(
      mix(origin, foot, 1 - (0.49 * i) / m.count),
      phase + turn * i,
      m.width * (0.651 + 0.18 * random()),
      silver ? 0.035 : 0.018,
      close ? 5 : 4,
    )
}

function columns({ m, phase, base, accent, random, stem, blade, sweep, close }) {
  const curved = m.form === 'procera',
    upright = m.form === 'ascendens',
    small = m.form === 'montagnacii'
  const whip = m.form === 'dumosa',
    octopus = m.form === 'didierea',
    trailing = m.form === 'trollii'
  const top = shift(origin, up, octopus ? 0.45 : upright ? 0.342 : curved ? 0.173 : 0.056)
  if (!whip) stem(origin, top, octopus ? 0.076 : 0.044, 0.032, base, { cols: 12 })
  for (let i = 0; i < m.count; i++) {
    const a = phase + turn * i,
      q = (i + 0.18) / m.count
    const start = mix(origin, top, 1 - q * 0.42)
    const height = (1 - start.y) * (1 - q * (trailing ? 0.98 : whip ? 0.56 : 0.306) + random() * 0.11)
    const path = (t) =>
      shift(
        start,
        polar(a, m.width * (0.086 + q ** 0.54) * (curved || upright ? sin(1.64 * t) : t), height * t),
        1,
      )
        .addScaledVector(
          polar(a + pi / 2),
          sin(t * pi * (curved ? 2 : 1)) * q * (curved ? 0.048 : 0.087),
        )
        .addScaledVector(up, trailing || whip ? 0.148 * sin(t * pi) * q : 0)
    const radius = whip ? 0.009 : upright ? 0.033 : small ? 0.025 : 0.02
    const thickness = (t) => radius * (1.14 - 0.43 * t - 0.67 * t ** 16)
    sweep(path, thickness, base, {
      rows: 18,
      minRows: 6,
      cols: 9,
      minCols: 5,
      paint: (t, a, c) => shade(c, 0.81 + 0.17 * cos(5 * a + t * 12) + 0.23 * t),
    })
    if (whip) {
      for (let j = 0; j < 6; j++) {
        const root = path(0.27 + j * 0.105)
        sweep(
          (t) => shift(root, polar(a + j * turn, 0.14 * t, 0.28 * t - 0.19 * t * t), 1),
          (t) => 0.006 * (1 - t),
          base,
          { rows: 5, cols: 5 },
        )
      }
      continue
    }
    // Tiny paired blades alternate with ranks of spines. Keep their
    // spacing along the curved axis when the mesh is reduced.
    const n = close ? 64 : 45
    for (let j = 0; j < n; j++) {
      const t = 0.114 + (0.867 * j) / n,
        angle = a + j * (small ? 2.76 : turn)
      const root = shift(path(t), polar(angle), 0.85 * thickness(t))
      const point = shift(
        root,
        polar(angle, 1, 0.274 + random() * 0.33),
        octopus ? 0.061 : small ? 0.048 : 0.034,
      )
      stem(root, point, 0.0039, 0.00023, bone, { cols: 3, fine: true })
      if (t < (upright ? 0.26 : curved ? 0.153 : 0.09)) continue
      for (const sign of [-1, 1]) {
        const size =
          (octopus ? 0.089 : trailing ? 0.065 : small ? 0.031 : upright ? 0.042 : 0.04) *
          (1 + 0.186 * random())
        blade(
          root,
          angle + sign * 0.48,
          size * 0.721,
          size * (upright ? 0.42 : 0.87),
          size * (octopus || trailing ? 0.114 : 0.386),
          accent,
          {
            rows: 4,
            cols: 2,
            minRows: 2,
            arch: size * 0.135,
            flare: upright ? 0.81 : 0.39,
            power: 0.594,
            twist: sign * 0.6,
          },
        )
      }
    }
  }
}

function pachypodium(b) {
  const { m, phase, base, accent, stem, sweep, bead, blade, bloom, random } = b
  const column = m.form === 'geayi',
    tall = column || m.form === 'lamerei' || m.form === 'rutenbergianum'
  const flat = m.form === 'brevicaule',
    dense = m.form === 'densiflorum',
    red = m.form === 'baronii'
  const grey = colour(flat ? '#b5b0a2' : column ? '#a09186' : red ? '#918168' : '#978d7a')
  const height = column ? 0.91 : tall ? 0.57 : flat ? 0.109 : red ? 0.327 : 0.241
  const radius = column ? 0.057 : tall ? 0.076 : flat ? 0.391 : red ? 0.096 : 0.241
  const axis = (t) => polar(phase, tall ? 0.025 * sin(pi * t) ** 2 : 0, height * t)
  if (flat)
    bead(axis(0.59), radius, 0.099, grey, {
      depth: 0.96,
      rows: 10,
      cols: 22,
      minRows: 8,
      minCols: 16,
      shape: (z, a) => 1 + 0.078 * cos(6 * a + z),
    })
  else
    sweep(axis, (t) => radius * (1.1 - 0.51 * t + 0.157 * sin(t * pi) - 0.58 * t ** 12), grey, {
      rows: 22,
      cols: 17,
      minRows: 9,
      minCols: 11,
      sculpt: (pt, o, t, a) => mix(o, pt, 1 + 0.05 * cos(6 * a + 2 * t) + 0.028 * sin(14 * a + 39 * t)),
    })
  function prickles(path, size, n) {
    for (let i = 0; i < n; i++) {
      const t = 0.068 + (0.91 * i) / n,
        angle = phase + i * turn
      const pt = shift(path(t), polar(angle), size * (1 - 0.38 * t))
      for (const sign of [-1, 1])
        stem(pt, shift(pt, polar(angle + sign * 0.41, 0.024, 0.015), 1), 0.0048, 0.00018, bone, {
          cols: 4,
          fine: true,
        })
    }
  }
  if (!flat) prickles(axis, radius, tall ? 123 : 57)
  for (let i = 0; i < m.count; i++) {
    const a = phase + turn * i,
      q = (i + 0.15) / m.count
    const s = axis(0.975 - q * 0.41)
    const w = column ? 0 : flat ? 0.32 * (0.26 + q * 0.78) : m.width * (0.17 + 0.841 * q ** 0.59)
    const h = column ? 0.031 : flat ? 0.11 : (dense ? 0.534 : 0.382) * (1 - 0.67 * q + 0.22 * random())
    const path = (t) => shift(s, polar(a, w * (0.72 * t + 0.28 * sin(t * pi * 0.72)), h * t), 1)
    const r = flat ? 0.14 : tall ? 0.033 : red ? 0.027 : 0.053
    const end = flat ? shift(path(0.83), up, 0.078) : path(1)
    if (flat)
      bead(path(0.83), r, 0.083, grey, { depth: 0.92, rows: 8, cols: 12, minRows: 7, minCols: 10 })
    else {
      sweep(path, (t) => r * (1.36 - 0.84 * t + 0.046 * sin(44 * t)), grey, {
        rows: 14,
        cols: 8,
        minRows: 4,
      })
      prickles(path, r, tall ? 37 : 19)
    }
    const count = column ? 48 : tall ? 26 : dense ? 7 : 11
    for (let j = 0; j < count; j++) {
      const u = j / count,
        angle = a + j * turn,
        span = (tall ? 0.17 : flat ? 0.088 : 0.117) * (1 + 0.24 * random())
      const tilt = -0.51 + u * 1.85
      blade(
        end,
        angle,
        span * cos(tilt),
        span * sin(tilt),
        span * (column ? 0.052 : tall ? 0.096 : red ? 0.24 : 0.179),
        base,
        {
          arch: 0.19 * span,
          power: 0.594,
          twist: 0.331 * random(),
          flare: column ? 0 : 0.59,
          paint: (t, x, c) =>
            Math.abs(x) < 0.061 ? c.lerp(column ? colour('#c9967d') : bone, 0.455) : c,
        },
      )
    }
    if (column || (!red && i % 3 === 1)) continue
    const spike = shift(
      end,
      polar(a + 0.512, 0.069, tall ? 0.076 : flat ? 0.11 : red ? 0.252 : 0.293 + 0.11 * random()),
      1,
    )
    stem(end, spike, 0.007, 0.004, base)
    for (let j = 0; j < (flat ? 1 : red ? 4 : 3); j++) {
      const dir = polar(a + j * turn, 0.83, 0.66).normalize()
      const hub = shift(spike, dir, 0.052)
      stem(spike, hub, 0.007, 0.013, accent)
      bloom(hub, tall ? 0.031 : flat ? 0.072 : 0.052, accent, 5, 1, 0.36, {
        axis: dir,
        small: true,
        heart: colour(red ? '#fff4d4' : '#efaf27'),
      })
    }
  }
}
export const thicketForms = {
  stenoclada: thorns,
  decarya: thorns,
  comosa: thorns,
  procera: columns,
  ascendens: columns,
  montagnacii: columns,
  dumosa: columns,
  didierea: columns,
  trollii: columns,
  lamerei: pachypodium,
  geayi: pachypodium,
  rutenbergianum: pachypodium,
  rosulatum: pachypodium,
  brevicaule: pachypodium,
  densiflorum: pachypodium,
  horombense: pachypodium,
  baronii: pachypodium,
}
