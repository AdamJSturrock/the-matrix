import { up, origin, v, polar, shift, shade, mix, colour, turn, pi, clamp } from './brush.js'
const { sin, cos, abs, sqrt } = Math

// Orchids have bilateral flowers. Make the dorsal sepal, pair of lower
// sepals, lateral petals, lip and column in a frame facing away from the cane.
function orchid(b, at, angle, radius) {
  const {
    blade,
    bead,
    accent,
    m: { form },
    close,
    random,
  } = b
  const dancing = form === 'oncidium',
    moth = form === 'moth',
    corsage = form === 'cattleya' || form === 'purpurata'
  const r = radius * (1 + 0.12 * random())
  const axis = polar(angle, 1, 0.18 + 0.16 * random()).normalize()
  const right = polar(angle + pi / 2)
  const top = right.clone().cross(axis).normalize()
  const lip = colour(
    form === 'coccinea'
      ? '#fb641c'
      : form === 'purpurata'
        ? '#98215d'
        : moth
          ? '#ffc32c'
          : dancing
            ? '#ffdb28'
            : '#b30d69',
  )
  const throat = colour(dancing ? '#a53f19' : '#f9b638')
  for (let j = 0; j < 6; j++) {
    const lower = j === 5,
      sepal = j < 3
    const a = [0, -2.29, 2.29, -1.25, 1.25, pi][j]
    const direction = shift(top.clone().multiplyScalar(cos(a)), right, sin(a))
    const size = r * (lower ? (dancing ? 1.08 : corsage ? 0.9 : 0.48) : sepal ? 0.89 : 1)
    const width =
      size *
      (lower
        ? dancing
          ? 0.79
          : 0.61
        : sepal
          ? moth
            ? 0.34
            : 0.234
          : moth
            ? 0.618
            : corsage
              ? 0.59
              : 0.38)
    const start = shift(at, axis, j * 0.033 * r)
    blade(
      start,
      direction,
      size,
      lower ? 0.48 * r : 0.17 * r,
      width,
      lower ? lip : sepal ? shade(accent, 0.84) : accent,
      {
        axis,
        tile: 2,
        arch: lower ? 0.126 * r : 0.066 * r,
        flare: lower ? 1.43 : 0.61,
        fold: lower ? 0.82 : 0.15,
        power: lower ? 0.42 : 0.65,
        ripple: corsage ? 0.162 : 0.052,
        twist: random() * 0.19,
        rows: close ? 14 : 8,
        cols: close ? 8 : 4,
        minRows: 5,
        minCols: 4,
        edge: (t, x) => (lower ? 1 - 0.48 * sin(t * 2 * pi) * abs(x) : 1),
        paint: (t, x, c) =>
          lower
            ? mix(c, throat, clamp(1.35 - t * 2 - abs(x)))
            : shade(c, 1 - 0.39 * (1 - t) ** 2 + 0.073 * cos(16 * x)),
      },
    )
  }
  bead(shift(at, axis, r * 0.238), r * 0.123, r * 0.172, throat, { axis })
  bead(shift(at, axis, r * 0.373), r * 0.086, r * 0.114, colour('#fff3c2'), { axis, rows: 4, cols: 6 })
}
function orchids(b) {
  const {
    sweep,
    bead,
    blade,
    stem,
    base,
    accent,
    phase,
    random,
    rng,
    close,
    m: { form: f, width: w, count },
  } = b
  const moth = f === 'moth',
    cane = f === 'cooktown',
    dancing = f === 'oncidium'
  const cluster = moth ? 1 : dancing ? 5 : count
  for (let i = 0; i < cluster; i++) {
    const a = phase + i * turn,
      r = 0.148 * sqrt(i / cluster)
    const foot = polar(a, r)
    const h = moth ? 0.078 : cane ? 0.38 + 0.29 * rng() : dancing ? 0.145 : 0.273 + 0.074 * rng()
    const tip = polar(a, r + h * 0.32, h)
    if (cane) {
      sweep(
        (t) => mix(foot, tip, t),
        (t) => 0.022 * (0.75 + 0.39 * sin(pi * t) + 0.131 * cos(16 * pi * t)),
        b.varied(base),
        { rows: 32, cols: 8, minRows: 8 },
      )
    } else if (!moth) {
      const axis = tip.clone().sub(foot).normalize()
      bead(mix(foot, tip, 0.5), h * 0.243, h * 0.55, base, { axis, shape: (z) => 1 - 0.32 * z })
    }
    const blades = f === 'purpurata' || f === 'coccinea' ? 1 : moth ? 7 : cane ? 6 : dancing ? 4 : 2
    for (let j = 0; j < blades; j++) {
      const dir = a + j * pi + 0.237 * random()
      const len = (moth ? 0.362 : cane ? 0.224 : dancing ? 0.428 : 0.278) * (0.82 + 0.31 * rng())
      const start = mix(foot, tip, cane ? 0.31 + j * 0.125 : moth ? 0.02 + j * 0.16 : 0.91)
      blade(
        start,
        dir,
        len,
        len * (moth ? 0.13 * j - 0.19 : cane ? 0.32 : dancing ? 0.92 : 0.8),
        len * (moth ? 0.31 : cane ? 0.151 : dancing ? 0.066 : 0.244),
        base,
        {
          arch: len * 0.28,
          fold: 0.32,
          flare: 0.36,
          twist: 0.38 * random(),
          power: moth ? 0.48 : 0.67,
          flutter: b.p.mount || f === 'coccinea' || f === 'purpurata',
          rows: close ? 16 : 10,
        },
      )
    }
    for (let j = 0; j < (moth ? 8 : 3); j++) {
      const dir = a + j * turn
      sweep(
        (t) =>
          shift(foot, polar(dir + sin(t * 7 + i) * 0.24), t * 0.236).addScaledVector(
            up,
            0.064 * t * sin(t * pi),
          ),
        (t) => 0.012 * (1 - 0.87 * t),
        colour('#98ad89'),
        { rows: 10, cols: 5, minRows: 4 },
      )
    }
    const spikes = moth ? count : i < (dancing ? 4 : cane ? 4 : 3) ? 1 : 0
    for (let j = 0; j < spikes; j++) {
      const dir = a + pi * j + 0.31 * random()
      const reach = (moth ? 0.53 : dancing ? 0.31 : cane ? 0.27 : 0.21) * (0.93 + 0.19 * random())
      const rise = (moth ? 0.79 : dancing ? 0.86 : cane ? 0.38 : 0.33) * (0.94 + 0.16 * random())
      const path = (t) =>
        shift(tip, polar(dir), reach * t ** (moth ? 2.58 : 1.66)).addScaledVector(
          up,
          rise * t * (1 + (moth ? 0.64 : 0.19) * (1 - t)),
        )
      sweep(path, (t) => 0.0094 * (1 - 0.75 * t), shade(base, 0.69), { rows: 14, cols: 6, minRows: 6 })
      const levels = f === 'coccinea' ? 2 : moth ? 7 : dancing ? 8 : cane ? 5 : 3
      for (let k = 0; k < levels; k++) {
        const t = 0.39 + (0.59 * k) / (levels - 1),
          node = path(t)
        const facing = dir + (k % 2 ? 1 : -1) * (0.93 + 0.29 * random())
        const length = dancing ? 0.209 * (1 - 0.54 * t) : w * 0.72
        const end = shift(node, polar(facing), length).addScaledVector(up, 0.44 * length)
        stem(node, end, 0.004, 0.0023, base)
        if (k === levels - 1)
          bead(end, w * 0.24, w * 0.37, mix(base, accent, 0.56), { axis: polar(facing, 0.8, 0.6) })
        else if (dancing)
          for (let m = 0; m < 3; m++) {
            const root = mix(node, end, 0.33 + m * 0.33),
              d = facing + (m % 2 ? 1 : -1) * 1.14
            const pt = shift(root, polar(d), 0.041).addScaledVector(up, 0.024)
            stem(root, pt, 0.0025, 0.001, base)
            orchid(b, pt, d, w * 0.72)
          }
        else orchid(b, end, facing, w * (1 - 0.23 * t))
      }
    }
  }
}

export function epiphytes(b) {
  const {
    sweep,
    stem,
    blade,
    base,
    accent,
    phase,
    random,
    rng,
    close,
    m: { form: f, width: w, count },
  } = b
  const hanging = f === 'spanish',
    red = f === 'blush',
    quill = f === 'quill'
  if (!['spanish', 'xeric', 'blush', 'quill'].includes(f)) return orchids(b)
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      k = i / count
    if (hanging) {
      const h = 0.46 + 0.53 * rng(),
        loops = 5 + rng() * 6,
        root = b.p.mount ? origin : polar(a, sqrt(k) * 0.128, 1)
      const path = (t) =>
        shift(
          root,
          polar(a + loops * t),
          0.088 * t + 0.029 * sin(t * 21 + i) * (b.p.mount ? Math.min(1, 8 * t) : 1),
        ).addScaledVector(up, -h * t)
      sweep(path, (t) => 0.0049 * (1 - 0.79 * t), b.varied(base), { rows: 31, cols: 4, minRows: 11 })
      for (let j = 0; j < 24; j++) {
        const at = path(j / 24),
          d = a + j * turn
        blade(at, d, 0.071, -0.128, w, j % 3 ? base : accent, {
          mid: (t) => shift(at, polar(d + t * 4), 0.053 * sin(t * 2)).addScaledVector(up, -0.131 * t),
          flutter: b.p.mount,
          twist: 1.53,
          rows: 8,
          cols: 2,
        })
      }
      continue
    }
    const tint = red ? mix(base, accent, clamp((k - 0.22) * 1.9)) : b.varied(base)
    const length = (0.97 - 0.42 * k) * (0.9 + 0.19 * rng())
    if (quill || red) {
      blade(origin, a, length * (1 - 0.93 * k), length * (1.33 * k + 0.25), w, tint, {
        flutter: b.p.mount,
        arch: length * (0.46 - 0.31 * k),
        fold: 0.72,
        twist: 0.58 * random(),
        flare: -1.23,
        power: 0.46,
        curve: 0.157 * random(),
      })
    } else {
      const curl = (1 - k) * 4.53 + 0.61 + 0.56 * random()
      const arc = (t) => a + curl * t * t * 0.38
      const path = (t) =>
        shift(
          origin,
          polar(arc(t)),
          length * (0.16 * t + (0.84 * (1 - cos(curl * t))) / curl),
        ).addScaledVector(up, length * (0.09 * t + (1.22 * sin(t * curl)) / curl))
      blade(origin, a, 1, 1, w * (1.4 - 0.65 * k), tint, {
        mid: path,
        flutter: b.p.mount,
        twist: curl * 0.67,
        rows: close ? 30 : 18,
        minRows: 8,
        edge: (t) => 1.42 - t,
        power: 0.49,
        flare: -0.93,
        fold: 0.62,
        paint: (t, x, c) => mix(c, accent, 0.44 * abs(x) ** 5),
      })
    }
  }
  const violet = colour('#6737ab')
  if (quill) {
    stem(origin, up, 0.02, 0.008, base)
    for (let j = 0; j < 23; j++) {
      const t = j / 23,
        dir = phase + pi * j,
        at = v(0, 0.44 + t * 0.58, 0)
      blade(at, dir, 0.177 * (1 - 0.83 * t ** 3), 0.153, 0.086, accent, {
        fold: 0.87,
        twist: 0.49,
        axis: up,
        tile: 2,
        arch: -0.042,
      })
      if (j === 10 || j === 15 || j === 7) {
        const axis = polar(dir + 0.54, 0.93, 0.367).normalize()
        const pt = shift(at, axis, 0.174)
        stem(at, pt, 0.011, 0.007, violet)
        b.bloom(pt, 0.11, violet, 3, 1, 0.21, { axis, heart: colour('#ffedbf'), point: 0.55 })
      }
    }
  } else if (red)
    for (let i = 0; i < 4; i++) {
      const root = polar(i * turn, 0.065, 0.57),
        end = shift(root, up, 0.33 + i * 0.042)
      stem(root, end, 0.047, 0.036, violet, { rows: 6, cols: 10 })
      b.bloom(end, 0.061, violet, 3, 1, 0.23, { small: true })
    }
}
