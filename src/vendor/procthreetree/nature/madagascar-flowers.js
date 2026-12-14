import { up, polar, shift, mix, shade, colour, turn, pi, origin } from './brush.js'
const { sin, cos, abs } = Math
const ivory = colour('#fffbea'),
  pollen = colour('#f6b82e')

// One dorsal sepal, two lateral sepals, two petals, a lip and a column.
// The nectar spur originates behind the lip and curves down under gravity.
function star(b, at, a, r, spur) {
  const { m, blade, bead, sweep, accent } = b
  const erect = m.form === 'eburneum',
    warm = m.form === 'viguieri',
    small = m.form === 'citrata',
    broad = m.form === 'magdalenae'
  const axis = polar(a, 1, small ? -0.23 : 0.171).normalize()
  const side = polar(a + pi / 2),
    vertical = side.clone().cross(axis)
  for (let i = 0; i < 6; i++) {
    const lip = i === 5
    const angle = [0, -2.39, 2.39, -1.24, 1.24, pi][i] + (erect ? pi : 0)
    const dir = shift(vertical.clone().multiplyScalar(cos(angle)), side, sin(angle))
    const width = lip
      ? small
        ? 0.35
        : 0.466
      : warm
        ? 0.077
        : small
          ? 0.304
          : broad && i >= 3
            ? 0.418
            : erect
              ? 0.108
              : 0.149
    const span = lip && (erect || warm) ? 0.854 : i > 2 ? 0.79 : 1
    blade(
      at,
      dir,
      r * span,
      r * (lip ? 0.483 : i > 2 ? 0.124 : -0.121),
      r * width,
      lip ? ivory : accent,
      {
        axis,
        power: lip || small ? 0.582 : 1.16,
        flare: lip ? 0.71 : small ? 0.37 : -0.31,
        arch: r * (lip ? -0.13 : 0.11),
        fold: lip ? 0.514 : 0.157,
        twist: lip ? 0 : 0.191 * sin(angle),
        tile: 2,
        flutter: true,
        paint: (t, x, c) => (lip ? c.lerp(warm ? accent : pollen, (1 - t) ** 5) : c),
      },
    )
  }
  bead(shift(at, axis, 0.143 * r), 0.107 * r, 0.179 * r, ivory, { axis, rows: 6, cols: 8 })
  sweep(
    (t) =>
      shift(at, axis, -r * 0.521 * sin(pi * t))
        .addScaledVector(side, spur * 0.139 * sin(5.92 * t))
        .addScaledVector(up, -spur * t ** 1.28),
    (t) => r * (0.063 - 0.041 * t),
    mix(accent, ivory, 0.61),
    { rows: 16, cols: 5, minRows: 7, tile: 2 },
  )
}
function orchids(b) {
  const { m, phase, base, random, stem, sweep, blade } = b
  const tiny = m.form === 'citrata',
    chain = tiny || m.form === 'fastuosa' || m.form === 'articulata'
  const fan = m.form === 'leonis',
    erect = m.form === 'eburneum',
    low = m.form === 'magdalenae'
  const n = fan ? 7 : chain ? 6 : erect ? 15 : 11
  const top = shift(origin, up, chain ? 0.101 : fan || low ? 0.22 : 0.556)
  stem(origin, top, 0.031, 0.023, base)
  for (let i = 0; i < n; i++) {
    const q = i / n,
      at = mix(origin, top, 0.126 + 0.874 * q)
    const angle =
      phase +
      (i % 2) * pi +
      0.265 * random() +
      0.24 * sin(i * 0.7) +
      (erect || m.form === 'articulata' ? 1.09 : 0)
    const len = (chain ? 0.381 : fan ? 0.424 : 0.562) * (1 - 0.48 * q * q + 0.11 * random())
    blade(
      at,
      angle,
      len,
      len * (q * (fan ? 1.67 : 1.14) - (chain ? 0.437 : 0.235)),
      len * (chain ? 0.302 : fan ? 0.231 : 0.142),
      base,
      {
        flare: fan ? -0.448 : chain ? 0.43 : 0.107,
        arch: len * (fan ? 0.36 : 0.244),
        fold: 0.39,
        twist: 0.266 * random(),
        power: fan ? 0.759 : 0.326,
        flutter: true,
        rows: 14,
        minRows: 9,
        minCols: 5,
      },
    )
  }
  for (let j = 0; j < (tiny ? 3 : chain || erect ? 2 : 1); j++) {
    const a = phase + 1.19 + j * 2.32 + (low ? 1.786 : 0)
    const start = mix(origin, top, chain ? 0.402 : 0.758)
    const reach = tiny ? 0.26 : chain ? 0.433 : fan ? 0.353 : erect ? 0.494 : 0.479
    const rise = tiny ? -0.697 : chain ? -0.45 : low ? -0.083 : erect ? 0.551 : 0.19
    const path = (t) =>
      shift(start, polar(a, reach * t ** 0.786 + 0.121 * sin(pi * t), rise * t + 0.181 * sin(pi * t)), 1)
    sweep(path, (t) => 0.014 - 0.008 * t, base, { rows: 15, cols: 6, minRows: 7 })
    for (let i = 0; i < m.count; i++) {
      const t = 1 - (i / m.count) * (chain ? 0.873 : erect ? 0.734 : 0.486)
      const facing = a + (i % 2 ? 1 : -1) * ((tiny ? 0.735 : 0.518) + 0.204 * random())
      const centre = shift(path(t), polar(facing, 0.052, 0.016), 1)
      stem(path(t), centre, 0.006, 0.008, base)
      const spur =
        m.form === 'sesquipedale'
          ? 0.578
          : m.form === 'articulata'
            ? 0.297
            : tiny
              ? 0.053
              : fan
                ? 0.296
                : erect
                  ? 0.104
                  : 0.214
      star(b, centre, facing, m.width * (1 + 0.072 * random()), spur)
    }
  }
}
function polka({ m, phase, stem, blade, accent, base, random }) {
  for (let k = 0; k < m.count; k++) {
    const a = phase + k * turn,
      end = polar(a, (0.423 * k) / m.count, 0.733 - (0.42 * k) / m.count)
    stem(origin, end, 0.012, 0.007, base)
    for (let j = 0; j < 6; j++) {
      const at = mix(origin, end, 0.143 + 0.17 * j)
      const len = m.width * (1 + 0.18 * random())
      for (const s of [0, pi])
        blade(at, a + s + (j * pi) / 2, len, len * (0.11 + 0.12 * j), len * 0.318, base, {
          flutter: true,
          rows: 19,
          cols: 20,
          minRows: 12,
          minCols: 13,
          arch: 0.048,
          twist: 0.37 * random(),
          paint: (t, x, c) =>
            abs(x) < 0.065
              ? c
              : c.lerp(
                  accent,
                  cos(t * 33 + 5 * x + sin(x * 13)) * sin(x * 14 + t * 12) + 0.32 * sin(x * 17 + t * 7) >
                    0.225
                    ? 0.93
                    : 0.06,
                ),
        })
    }
  }
}
function euphorbia({ m, phase, base, accent, stem, sweep, bead, blade, random }) {
  const jewel = m.form === 'leuconeura',
    pink = m.form === 'lophogona',
    spiny = m.form === 'milii'
  const count = jewel ? 1 : pink ? 3 : m.count
  const wood = colour(jewel || pink ? '#866950' : spiny ? '#725344' : '#713f2b')
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn
    const path = (t) =>
      polar(
        a,
        (i / count) * (spiny ? 0.558 : 0.423) * t + 0.038 * sin(t * 5.64),
        t * (0.826 - (0.29 * i) / count + 0.061 * sin(i * 11)),
      )
    const r = jewel ? 0.053 : pink ? 0.031 : spiny ? 0.021 : 0.013
    sweep(path, (t) => r * (1 - 0.61 * t ** 11), wood, {
      rows: 21,
      cols: 10,
      minRows: 6,
      minCols: jewel ? 10 : 5,
      sculpt: (pt, o, t, a) => mix(o, pt, 1 + 0.163 * cos(5 * a + 0.89 * t) + 0.064 * sin(37 * t)),
      paint: (t, a, c) => shade(c, 0.95 + 0.24 * cos(5 * a) + 0.14 * cos(63 * t)),
    })
    if (spiny || jewel || pink) {
      for (let j = 0; j < 32; j++) {
        const t = j / 34,
          d = polar(a + j * turn, 1, 0.38)
        const pt = shift(path(t), d, r * 0.73)
        stem(pt, shift(pt, d, spiny ? 0.065 : 0.026), 0.006, 0.00019, wood, { fine: true, cols: 4 })
      }
    }
    const n = jewel || pink ? m.count : spiny ? 11 : 17
    for (let j = 0; j < n; j++) {
      const t = j / n,
        angle = a + (spiny || pink || jewel ? j * turn : (j % 2) * pi + pi * 0.5 * Math.floor(j / 2))
      const q = jewel ? 0.45 : pink ? 0.611 : spiny ? 0.67 : 0.29
      const root = path(q + (1 - q) * (spiny || pink || jewel ? t : (2 * Math.floor(j / 2)) / n))
      const len = m.width * (1 + 0.14 * random() - 0.33 * t ** 4)
      const pt = shift(root, polar(angle, len * 0.239, len * (0.51 * t - 0.16)), 1)
      stem(root, pt, 0.006, 0.004, jewel ? wood : base)
      blade(
        pt,
        angle,
        len,
        len * (t * 1.318 - 0.517),
        len * (jewel ? 0.184 : pink ? 0.162 : 0.296),
        base,
        {
          rows: jewel ? 22 : 10,
          cols: jewel ? 12 : 6,
          power: 0.677,
          flare: 0.589,
          arch: 0.172 * len,
          paint: (t, x, c) =>
            jewel && (abs(x) < 0.068 || cos((t - abs(x) * 0.186) * pi * 16) > 0.86)
              ? c.lerp(accent, 0.776 - 0.5 * abs(x))
              : c,
        },
      )
    }
    if (jewel) continue
    for (let j = 0; j < (pink ? 12 : 5); j++) {
      const angle = a + turn * j
      const end = shift(path(0.972), polar(angle, 0.065 + 0.036 * random(), 0.059 + 0.047 * random()), 1)
      stem(path(0.972), end, 0.005, 0.004, base)
      const axis = polar(angle, 0.69, 0.738).normalize()
      for (let sign of [-1, 1]) {
        const pt = shift(end, polar(angle + pi * 0.5), sign * 0.024)
        bead(pt, 0.035, 0.006, accent, { axis, rows: 4, cols: 10, tile: 2, minCols: 7 })
      }
      bead(shift(end, axis, 0.006), 0.012, 0.012, pollen, { rows: 4, cols: 6 })
    }
  }
}

export const flowerForms = {
  sesquipedale: orchids,
  eburneum: orchids,
  leonis: orchids,
  magdalenae: orchids,
  citrata: orchids,
  articulata: orchids,
  fastuosa: orchids,
  viguieri: orchids,
  hypoestes: polka,
  milii: euphorbia,
  leuconeura: euphorbia,
  lophogona: euphorbia,
  geroldii: euphorbia,
}
