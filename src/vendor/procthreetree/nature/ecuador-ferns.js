import { polar, origin, turn, pi, colour, mix, shade } from './brush.js'
const { sin, cos, abs, sqrt } = Math
function fern({ m, phase, random, rng, base, accent, blade, sweep, stem, bead }) {
  const { form: f, count, width } = m
  const tall = f === 'caracasana',
    tree = tall || f === 'arborea'
  const low = f === 'lophosoria',
    red = f === 'brasiliense',
    fans = f === 'macrophyllum',
    whole = f === 'serratum'
  const trunk = polar(phase, 0.023, tall ? 0.976 : tree ? 0.693 : low ? 0.188 : 0.056)
  if (tree) {
    const bark = colour('#563a28')
    sweep(
      (t) => mix(origin, trunk, t),
      (t) => 0.028 + 0.008 * t ** 4,
      bark,
      { rows: 18, cols: 12 },
    )
    for (let i = 0; i < 122; i++) {
      const pos = mix(origin, trunk, i / 122).add(polar(phase + turn * i, 0.028))
      bead(pos, 0.008, 0.023, accent, { rows: 4, cols: 5, depth: 0.693, fine: true })
    }
    // Croziers unfurl on the upper side of a young stalk.
    for (let i = 0; i < 3; i++) {
      const a = phase + i * turn,
        r = 0.146 + 0.03 * random()
      const end = trunk.clone().add(polar(a, 0.07, r))
      stem(trunk, end, 0.008, 0.005, accent)
      sweep(
        (t) =>
          end.clone().add(polar(a, 0.029 * (1 - (1 - t) * cos(8 * t)), 0.029 * (1 - t) * sin(8 * t))),
        0.004,
        accent,
        { rows: 18, minRows: 9 },
      )
    }
  } else if (!whole) stem(origin, trunk, 0.039, 0.031, base)
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      t = (i + 0.5) / count
    const theta = (tree ? -0.625 : low ? -0.274 : 0.056) + t * (tree ? 1.826 : low ? 1.44 : 1.389)
    const length = (tall ? 0.424 : tree ? 0.563 : low ? 0.827 : 0.796) * (0.91 + 0.14 * rng())
    if (whole) {
      blade(origin, a, length * cos(theta), length * sin(theta), width, base, {
        flutter: true,
        arch: 0.161,
        twist: random() * 0.428,
        power: 0.548,
        ripple: 0.157,
        flare: 0.482,
        rows: 27,
        cols: 8,
        paint: (t, x, c) =>
          abs(x) < 0.04 ? mix(c, accent, 0.568) : shade(c, 1 + 0.17 * sin(98 * t - 6 * abs(x))),
      })
      continue
    }
    const path = (s) =>
      trunk
        .clone()
        .add(polar(a, length * s * cos(theta), length * (s * sin(theta) + 0.769 * s * (1 - s))))
    const young = (red && t > 0.812) || (fans && t > 0.887)
    const c = young ? accent : base
    sweep(path, (s) => 0.006 - 0.0049 * s, tree ? accent : fans ? colour('#342619') : c, {
      rows: 17,
      cols: 5,
      minRows: 7,
    })
    const pairs = fans ? 7 : tree || low ? 19 : 28
    for (let j = 0; j < pairs; j++)
      for (const side of [-1, 1]) {
        const u = (j + 0.48 + 0.236 * side) / pairs,
          s = 0.201 + 0.796 * u
        const dir = polar(a + side * (1.418 - 0.555 * u))
        const l = width * (fans ? 0.864 : 1.05) * sqrt(1 - u ** 1.87) * (low ? 1.31 - 0.54 * u : 1)
        const origin = path(s)
        blade(origin, dir, l, (fans ? -0.257 : -0.127) * l, fans ? 0.063 : red ? 0.018 : 0.021, c, {
          flutter: true,
          rows: tree || low ? 19 : 6,
          cols: 2,
          arch: l * 0.197,
          fold: 0.245,
          power: fans ? 0.48 : 0.711,
          flare: fans ? 0.62 : 0.039,
          minRows: tree || low ? 7 : 3,
          edge: (s, x) =>
            fans ? 1 + 0.35 * x * sin(s * pi) : red ? 1 : 0.823 + 0.293 * cos(18 * pi * s),
          paint: (t, x, c) => shade(c, 1 + 0.18 * cos(18 * pi * t) - 0.09 * abs(x)),
        })
      }
  }
}
export const fernForms = {
  caracasana: fern,
  arborea: fern,
  lophosoria: fern,
  brasiliense: fern,
  macrophyllum: fern,
  serratum: fern,
}
