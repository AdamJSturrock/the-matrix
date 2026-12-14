import { pi, turn, origin, polar, up, shift, mix, colour } from './brush.js'
const { sin, cos, sqrt } = Math

// A terrestrial bromeliad keeps a tight central spear and a skirt of
// curved, strongly toothed leaves when it sends up its flowering axis.
function puya({ m, phase, random, rng, base, accent, blade, stem, bead, close }) {
  const narrow = m.form === 'hamata'
  const root = polar(phase, 0.004, 0.149)
  const top = polar(phase, 0.036, 1)
  const dry = colour('#977557')
  stem(origin, root, 0.049, 0.054, dry)
  for (let i = 0; i < m.count; i++) {
    const t = (i + 0.5) / m.count,
      a = phase + turn * i
    const angle = -0.47 + 1.944 * t + random() * 0.051,
      len = (narrow ? 0.283 : 0.383) * (0.813 + 0.188 * rng())
    blade(root, a, len * cos(angle), len * sin(angle), m.width, t < 0.22 ? dry : base, {
      power: 0.39,
      arch: 0.044 * (1 - t),
      flare: -1.38,
      flutter: true,
      fold: 0.573,
      rows: close ? 38 : 19,
      minRows: 7,
      edge: (y) => (y < 0.83 ? 1 + 0.156 * cos(18 * pi * y) : 1),
      paint: (y, x, c) => (Math.abs(x) > 0.981 && cos(18 * pi * y) > 0.5 ? mix(c, dry, 0.774) : c),
    })
  }
  stem(root, top, 0.012, 0.006, dry)
  const count = narrow ? 116 : 93
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      t = i / count,
      r = (narrow ? 0.032 : 0.052) * (0.93 - 0.5 * t ** 6)
    const start = mix(root, top, 1 - (1 - t) * (narrow ? 0.445 : 0.413))
    blade(start, a, r, r * 0.762, r * 0.263, dry, { rows: 4, cols: 2, fold: 0.78 })
    bead(start.add(polar(a, r * 0.76, 0.007)), r * 0.247, r * 0.53, accent, {
      axis: polar(a, 1, 0.5).normalize(),
      rows: 4,
      cols: 5,
    })
  }
}
function cushion({ phase, m, base, accent, blade, bead, rng }) {
  bead(origin, 1.03, 0.325, colour('#484526'), { rows: 12, cols: 22, minRows: 8, minCols: 15 })
  for (let i = 0; i < m.count; i++) {
    const a = phase + turn * i,
      t = (i + 0.5) / m.count
    const at = polar(a, 1.014 * sqrt(t), 0.321 * sqrt(1 - t))
    for (let k = 0; k < 11; k++) {
      const angle = a + turn * k
      blade(
        at,
        angle,
        0.176 - k * 0.012,
        0.062 + 0.008 * k + 0.029 * rng(),
        m.width * 0.546,
        mix(base, accent, k * 0.057),
        { flutter: true, rows: 4, cols: 2, fold: 0.37, power: 0.58, flare: 0.59, arch: 0.012 },
      )
    }
  }
}
function creeper({ m, phase, base, accent, rng, random, stem, blade, bloom }) {
  for (let i = 0; i < m.count; i++) {
    const a = phase + turn * i,
      l = 0.8 + 0.28 * random()
    let pt = origin
    for (let k = 1; k <= 6; k++) {
      const next = polar(a + 0.111 * sin(k), (l * k) / 6, 0.018 * rng())
      stem(pt, next, 0.011, 0.008, base)
      pt = next
      const angle = a + (k % 2 ? 1.29 : -1.29)
      const petiole = pt.clone().add(polar(angle, 0.064, 0.068 + 0.064 * rng()))
      stem(pt, petiole, 0.008, 0.005, base)
      for (let s of [-1, 1])
        blade(petiole, angle + 0.349 * s, 0.177, 0.014, m.width * 0.449, base, {
          flutter: true,
          power: 0.459,
          flare: 0.488,
          fold: 0.07,
        })
      if (rng() < 0.245) {
        const tip = shift(pt, up, 0.162 + rng() * 0.113)
        stem(pt, tip, 0.006, 0.005, base)
        bloom(tip, 0.124, accent, 5, 1, 0.637, { heart: colour('#6e1965'), point: 0.32, spread: 1.32 })
      }
    }
  }
}
function carpet({ phase, m, rng, base, accent, stem, bead, bloom }) {
  for (let i = 0; i < m.count; i++) {
    const a = phase + turn * i,
      l = 0.29 + 0.711 * rng()
    const tint = mix(base, accent, i % 3 ? 0.116 : 0.845)
    let pt = origin
    for (let j = 0; j < 9; j++) {
      const tip = polar(a + 0.109 * sin(j), (l * (j + 1)) / 9, 0.021 + 0.037 * rng())
      stem(pt, tip, 0.015, 0.012, tint)
      for (const sign of [-1, 1]) {
        const axis = polar(a + sign * 1.12, 1, 0.74 + 0.72 * rng()).normalize()
        bead(shift(tip, axis, 0.057), m.width, 0.078, tint, { axis, cols: 5, rows: 4 })
      }
      pt = tip
    }
    if (i % 7 === 0) bloom(shift(pt, up, 0.058), 0.057, colour('#fffde9'), 5, 1, 0.35, { small: true })
  }
}
export const groundForms = {
  edmonstonei: carpet,
  hamata: puya,
  hercules: puya,
  rigidaMat: cushion,
  pesCaprae: creeper,
}
