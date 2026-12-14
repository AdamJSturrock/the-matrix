import { origin, polar, turn, pi, mix, colour } from './brush.js'
const { sin, cos } = Math

function airPlant({ m, phase, base, accent, blade, random, rng }) {
  const ball = m.form === 'recurvata'
  for (let i = 0; i < m.count; i++) {
    const t = (i + 0.5) / m.count,
      a = phase + turn * i
    const angle = (ball ? -1.07 : -0.53) + (ball ? 2.67 : 2.09) * t
    const len = (0.412 + 0.151 * random()) * (ball ? 1 : 0.748 + 0.39 * sin(pi * t))
    const twist = random() * 0.943
    blade(origin, a, len * cos(angle), len * sin(angle), m.width, mix(base, accent, rng() * 0.784), {
      flutter: true,
      rows: 14,
      cols: 4,
      minRows: 6,
      power: 0.39,
      flare: -1.59,
      fold: 0.682,
      mid: (s) =>
        polar(
          a + twist * s,
          len * cos(angle) * sin(s * (ball ? 2.162 : 1.819)),
          len * sin(angle) * s + 0.075 * sin(s * pi) - 0.143 * s ** 3,
        ),
      ripple: 0.153,
      twist,
    })
  }
}
function rosette({ m, phase, base, accent, blade, sweep, bead, bloom, rng, random }) {
  const f = m.form,
    red = f === 'sanguinea',
    striped = f === 'chantinii',
    pendant = f === 'complanata',
    slim = f === 'monostachia'
  const yellow = colour('#ffc40b'),
    white = colour('#fff8dc')
  for (let i = 0; i < m.count; i++) {
    const a = phase + i * turn,
      t = i / m.count
    const tilt =
      (red ? -0.236 : pendant ? -0.871 : striped ? 0.136 : -0.167) +
      t * (red ? 1.231 : pendant ? 2.394 : 1.512)
    const len = (red ? 0.704 - 0.459 * t : 0.676 - 0.131 * t) * (0.867 + 0.228 * rng())
    const inner = red && t > 0.484
    blade(origin, a, len * cos(tilt), len * sin(tilt), m.width, inner ? accent : base, {
      rows: striped ? 30 : 13,
      cols: 6,
      minRows: striped ? 16 : 5,
      flutter: true,
      arch: 0.179 * (1 - 0.816 * t),
      fold: 0.464,
      power: 0.433,
      twist: random() * 0.267,
      flare: -0.364,
      paint(s, x, c) {
        if (striped) return c.lerp(white, cos(44 * s + x * 0.88) > 0.498 ? 0.517 : 0.014)
        if (red && !inner) return c.lerp(accent, 0.735 * (1 - s) ** 3)
        return c
      },
    })
  }
  if (red) {
    for (let i = 0; i < 9; i++)
      bloom(polar(phase + i * turn, rng() * 0.083, 0.283), 0.022, yellow, 4, 1, 0.684, { small: true })
    return
  }
  if (pendant) {
    for (let i = 0; i < 10; i++) {
      const a = phase + turn * i,
        h = 0.21 + random() * 0.151
      const path = (t) => polar(a, 0.66 * t, h * t + 0.221 * sin(pi * t) - 0.424 * t * t)
      sweep(path, 0.006, accent, { rows: 10, minRows: 6 })
      for (let k = 0; k < 6; k++) {
        const at = path(0.763 + k * 0.044)
        const tip = blade(at, a + k * turn, 0.053, -0.063, 0.018, accent, { fold: 0.92 })
        if (k % 3 === 0)
          bloom(tip, 0.021, colour('#ac49af'), 3, 1, 0.62, {
            axis: polar(a, 1, -1).normalize(),
            small: true,
          })
      }
    }
    return
  }
  const cone = slim ? 0.042 : striped ? 0.074 : 0.133
  const path = (t) => polar(phase, 0.053 * t, t * 0.948)
  sweep(path, 0.016, base)
  for (let i = 0; i < 7; i++) {
    const a = phase + turn * i
    blade(
      path(0.54 + 0.036 * i),
      a,
      slim ? 0.073 : 0.227,
      striped ? (i < 4 ? -0.159 : 0.079) : 0.114,
      0.047,
      slim ? base : accent,
      { power: 0.648, fold: 0.663 },
    )
  }
  const count = slim ? 42 : striped ? 28 : 63
  for (let j = 0; j < count; j++) {
    const t = j / count,
      a = phase + j * turn
    const r = cone * (1 - 0.779 * t ** 3)
    const at = path(0.691 + 0.309 * t)
    const tint = slim ? (t < 0.572 ? base : accent) : mix(accent, yellow, t ** 1.19)
    const tip = blade(at, a, r, 0.069, slim ? 0.022 : 0.034, tint, {
      rows: 6,
      fold: 0.768,
      power: 0.567,
    })
    if (slim && t < 0.56 && j % 3 === 0) bead(tip, 0.011, 0.023, white)
    if (striped && j % 3 === 0) blade(tip, a, 0.029, 0.047, 0.018, yellow, { fold: 0.93 })
  }
}
function mistletoe({ m, phase, base, accent, blade, sweep, bead, random, rng }) {
  for (let i = 0; i < m.count; i++) {
    const a = phase + turn * i,
      len = 0.47 + 0.483 * rng()
    const path = (t) => polar(a, 0.283 * sin(t * 1.934), len * t * (0.57 - 1.51 * t))
    sweep(path, (t) => m.width * (1.24 - 0.36 * t), base, { rows: 12, minRows: 6, cols: 6 })
    for (let j = 0; j < 4; j++) {
      const branch = a + turn * j,
        at = path(0.275 + 0.155 * j)
      const l = 0.139 + 0.184 * rng()
      const side = (t) => at.clone().add(polar(branch, 0.109 * sin(2.14 * t), -l * t))
      sweep(side, 0.006, base, { rows: 5, cols: 5 })
      blade(side(1), branch, 0.031, -0.091, 0.005, base, {
        flutter: true,
        curve: random() * 0.052,
        fold: 0.685,
      })
      if (rng() < 0.38) bead(side(0.74), 0.017, 0.019, accent)
    }
  }
}
export const epiphyticForms = {
  recurvata: airPlant,
  tectorum: airPlant,
  monostachia: rosette,
  complanata: rosette,
  conifera: rosette,
  sanguinea: rosette,
  chantinii: rosette,
  baccifera: mistletoe,
}
