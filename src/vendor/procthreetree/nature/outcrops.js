import { turn, pi, origin, up, polar, mix, shift, colour, shade } from './brush.js'
const { sin, cos, abs } = Math

// Pendant bells are hollow at the mouth. The rim is scalloped into the
// separate petal tips, visible when looking up past the leaf rosette.
function bell(b, at, a, size, c, tilt, flare) {
  const direction = polar(a, cos(tilt), sin(tilt))
  b.sweep(
    (t) => shift(at, direction, t * size).addScaledVector(up, 0.27 * size * sin(pi * t)),
    (t) => size * (0.074 + 0.076 * sin(pi * t) + flare * t ** 5),
    c,
    {
      rows: 7,
      cols: 10,
      tile: 2,
      minRows: 4,
      minCols: 6,
      sculpt: (pt, o, t, x) => shift(pt, direction, size * 0.093 * sin(5 * x) * t ** 5),
      paint: (t, x, color) => shade(color, 0.78 + 0.44 * t + 0.065 * cos(5 * x)),
    },
  )
}
function aloe(b) {
  const { m, base, accent, phase, random, sweep, stem, blade } = b
  const tree = m.form === 'vaombe',
    branch = m.form === 'divaricata',
    head = m.form === 'capitata'
  const bristles = m.form === 'haworthioides',
    single = m.form === 'macroclada',
    snow = m.form === 'rauhii'
  const white = m.form === 'albiflora',
    narrow = white || m.form === 'bellatula'
  const heads = branch ? 3 : bristles ? 5 : 1
  const cream = colour('#e0dcb9'),
    bark = colour('#866342')
  for (let k = 0; k < heads; k++) {
    const at = polar(
      phase + k * turn,
      bristles && k ? 0.37 : branch ? 0.179 * k : 0.01,
      tree ? 0.638 : branch ? 0.59 - 0.089 * k : 0.052,
    )
    if (tree || branch) {
      sweep(
        (t) => mix(origin, at, t),
        (t) => (tree ? 0.061 : 0.042) * (1 + 0.17 * cos(53 * t) - 0.26 * t),
        bark,
        { rows: 36, minRows: 9, minCols: 6 },
      )
    } else stem(origin, at, 0.067, 0.049, base)
    const count = bristles ? Math.ceil(m.count * 0.58) : m.count
    for (let j = 0; j < count; j++) {
      const a = j * turn + phase + k * 2.41,
        q = (j + 0.4) / count
      const angle =
        (tree ? -1.32 : branch ? -0.865 : narrow ? -0.41 : -0.185) +
        q * (tree ? 2.88 : branch ? 2.33 : 1.59)
      const length = m.width * (1 - 0.38 * q ** 3 + 0.088 * random()) * (bristles && k ? 0.66 : 1)
      const width = length * (narrow ? 0.041 : snow ? 0.226 : tree ? 0.096 : 0.14)
      const offset = shift(at, up, -(1 - q) * (tree ? 0.151 : 0.045))
      const arch = length * (tree ? 0.213 : narrow ? 0.226 : 0.073) * (1 - q)
      const mid = (t) =>
        shift(
          offset,
          polar(a, length * t * cos(angle), length * t * sin(angle) + 4 * t * (1 - t) * arch),
          1,
        )
      const edge = (t, x) => 1 + (abs(x) > 0.85 ? 0.059 * cos(22 * pi * t) : 0)
      const c = tree && q < 0.19 ? bark : base
      blade(offset, a, length, 0, width, c, {
        mid,
        edge,
        rows: bristles ? 10 : 22,
        cols: bristles ? 4 : 8,
        minRows: 6,
        minCols: 4,
        power: 0.646,
        flare: -1.05,
        fold: 0.47,
        twist: 0.21 * random(),
        paint: (t, x, col) => {
          if (abs(x) > 0.93) return col.lerp(single || branch ? bark : cream, 0.65)
          if (
            (snow || narrow || bristles) &&
            sin(t * 49 + x * 13.7) * cos(x * 36 + t * 71) > (snow ? 0.24 : 0.67)
          )
            return col.lerp(cream, snow ? 0.87 : 0.67)
          return single ? col.lerp(bark, t ** 3 * (1 - q)) : col
        },
      })
      if (q > 0.87 || narrow) continue
      for (let side of [-1, 1]) {
        const dir = polar(a + (side * pi) / 2)
        for (let j = 2; j < 11; j++) {
          const t = j / 11,
            w = width * (0.012 + sin(pi * t) ** 0.646 * (1 - 1.05 * (t - 0.5)))
          const root = shift(mid(t), dir, 0.971 * w).addScaledVector(up, 0.43 * w)
          stem(
            root,
            shift(root, dir, length * (bristles ? 0.088 : 0.023)).addScaledVector(
              up,
              length * (bristles ? 0.112 : 0.017),
            ),
            length * 0.009,
            0.0002,
            bristles ? cream : bark,
            { cols: 3, fine: true },
          )
        }
      }
    }
    if (bristles) continue
    const top = shift(at, up, tree ? 0.188 : branch ? 0.17 : 0.425)
    stem(at, top, 0.017, 0.012, base)
    const number = tree ? 8 : branch ? 5 : head ? 3 : 1
    for (let i = 0; i < number; i++) {
      const a = phase + turn * i,
        span = (i === 0 ? 0.043 : 0.246) * (1 + random() * 0.126)
      const end = shift(
        top,
        polar(a, span, tree || branch ? 0.226 - 0.018 * i : 0.414 + 0.065 * random()),
        1,
      )
      const path = (t) => mix(top, end, t).addScaledVector(polar(a), span * 0.23 * sin(pi * t))
      sweep(path, (t) => 0.012 - 0.006 * t, base, { rows: 7, cols: 5 })
      const density = head ? 36 : single ? 62 : tree ? 27 : narrow ? 15 : 19
      for (let j = 0; j < density; j++) {
        const q = j / density
        const start = path(1 - (1 - q) * (head ? 0.186 : single ? 0.966 : 0.648))
        const tint = head ? colour('#ffcd32').lerp(accent, q) : accent
        bell(
          b,
          start,
          a + turn * j,
          tree || branch ? 0.043 : single ? 0.064 : head ? 0.073 : 0.084,
          tint,
          single ? 0.37 + q * 0.86 : head ? -1.25 + q * 1.41 : -1.07 + q ** 3 * 1.7,
          white ? 0.236 : narrow ? 0.165 : 0.081,
        )
      }
    }
  }
}

function kalanchoe(b) {
  const { m, base, accent, random, phase, stem, blade, bloom } = b
  const felt = m.form === 'beharensis',
    panda = m.form === 'tomentosa',
    mother = m.form === 'daigremontiana',
    tubes = m.form === 'delagoensis'
  const walking = m.form === 'synsepala',
    katy = m.form === 'blossfeldiana',
    scallops = m.form === 'fedtschenkoi',
    copper = m.form === 'orgyalis'
  const clusters = mother || tubes ? 1 : katy || scallops ? 6 : walking || copper ? 3 : 4
  for (let k = 0; k < clusters; k++) {
    const a = phase + k * turn
    const root = walking && k ? polar(a, 0.71, 0.052) : origin
    if (walking && k) stem(origin, root, 0.014, 0.008, base)
    const h =
      (walking ? 0.086 : katy ? 0.249 : felt ? 0.874 : 0.594) *
      (1 - (0.477 * k) / clusters + 0.086 * random())
    const spread = walking ? 0 : (k / clusters) ** 0.66 * (felt ? 0.409 : 0.329)
    const end = shift(root, polar(a, spread, h), 1)
    stem(root, end, felt ? 0.044 : 0.018, felt ? 0.018 : 0.009, felt ? colour('#916e49') : base)
    for (let j = 0; j < m.count; j++) {
      const q = (j + 0.7) / m.count,
        t = felt ? 0.537 + 0.463 * q : 0.082 + 0.918 * q
      const start = mix(root, end, t)
      const n = tubes ? 3 : 2
      for (let i = 0; i < n; i++) {
        const az = a + pi * ((i * 2) / n + j * (tubes ? 1 / 3 : 0.5)) + 0.138 * random()
        const size = m.width * (1 - 0.396 * q ** 3 + 0.071 * random()) * (walking && k ? 0.46 : 1)
        const width = size * (tubes ? 0.053 : panda ? 0.223 : mother ? 0.238 : felt ? 0.463 : 0.401)
        const rise = size * (0.012 + q * (panda ? 0.843 : 0.53) + 0.078 * random())
        const arch = size * (mother ? 0.15 : tubes ? 0.026 : 0.093)
        const side = polar(az + pi / 2)
        const curve = (t) => shift(start, polar(az, t * size, t * rise + 4 * arch * t * (1 - t)), 1)
        const tooth = (t) =>
          (felt ? 0.15 : walking || scallops ? 0.089 : mother ? 0.067 : 0.039) *
          cos((felt ? 9 : 16) * pi * t)
        const flare = mother || felt ? -0.714 : tubes ? 0 : 0.871
        const tint = copper ? mix(base, accent, q ** 1.56) : base
        blade(start, az, size, rise, width, tint, {
          rows: 24,
          cols: 8,
          minRows: 8,
          minCols: 6,
          mid: curve,
          edge: (t) => 1 + tooth(t),
          fold: mother ? 0.514 : 0.243,
          power: tubes ? 0.147 : 0.57,
          flare,
          ripple: felt ? 0.273 : 0.041,
          paint: (t, x, col) => {
            if (tubes && cos(23 * t - 4 * x) * sin(35 * t + 11 * x) > 0.35) return shade(col, 0.28)
            if (panda && t > 0.53 && (abs(x) > 0.91 || t > 0.91))
              return col.lerp(accent, 0.61 + 0.33 * cos(12 * pi * t))
            if ((walking || scallops) && abs(x) > 0.91) return col.lerp(accent, 0.86)
            return col
          },
        })
        if (mother || tubes) {
          for (let s of [-1, 1]) {
            for (let r = tubes ? 14 : 3; r < 16; r++) {
              const t = r / 16
              const w =
                width *
                (0.012 + sin(pi * t) ** (tubes ? 0.147 : 0.57) * (1 + flare * (t - 0.5))) *
                (1 + tooth(t))
              const pt = shift(curve(t), side, s * w).addScaledVector(up, w * (mother ? 0.514 : 0.243))
              for (let z = 0; z < 3; z++)
                blade(pt, az + z * turn, size * 0.046, size * 0.066, size * 0.027, z ? base : accent, {
                  rows: 3,
                  cols: 2,
                  minRows: 2,
                  flare: 0.9,
                })
            }
          }
        }
      }
    }
    if (!katy && !scallops) continue
    const centre = shift(end, polar(a, 0.076, katy ? 0.192 : 0.244), 1)
    stem(end, centre, 0.013, 0.008, base)
    for (let j = 0; j < (katy ? 19 : 11); j++) {
      const angle = a + turn * j,
        r = 0.033 * Math.sqrt(j)
      const pt = shift(centre, polar(angle, r, 0.092 - 0.5 * r), 1)
      stem(centre, pt, 0.005, 0.008, base)
      if (katy)
        bloom(pt, 0.038, accent, 4, 1, 0.188, { small: true, axis: polar(angle, r * 4, 1).normalize() })
      else bell(b, pt, angle, 0.078, accent, -1.12, 0.227)
    }
  }
}
export const outcropForms = {
  vaombe: aloe,
  macroclada: aloe,
  capitata: aloe,
  haworthioides: aloe,
  bellatula: aloe,
  rauhii: aloe,
  albiflora: aloe,
  divaricata: aloe,
  beharensis: kalanchoe,
  tomentosa: kalanchoe,
  daigremontiana: kalanchoe,
  delagoensis: kalanchoe,
  fedtschenkoi: kalanchoe,
  blossfeldiana: kalanchoe,
  synsepala: kalanchoe,
  orgyalis: kalanchoe,
}
