import { up, polar, shift, shade, mix, colour, turn, pi, tau, clamp } from './brush.js'
import { tuft } from './carpets.js'
const { sin, cos, abs, sqrt } = Math

function cup(b, root, a, r, h, nest) {
  const { patch, bead, accent, base, close, rng } = b
  const pt = shift(root, up, h * (nest ? 0.046 : 0.13))
  b.stem(root, pt, r * 0.25, r * 0.313, base)
  // Trace a closed section from the foot, over the rim and back to the bowl.
  const wall = nest ? 0.13 : 0.089
  patch(
    close ? 32 : 20,
    close ? 60 : 32,
    3,
    (u, t) => {
      const theta = tau * u
      const outside = t < 0.5,
        k = 1 - abs(2 * t - 1)
      const ripple = nest
        ? 0.039 * cos(19 * theta)
        : 0.081 * cos(5 * theta + a) + 0.044 * sin(11 * theta - a)
      const span =
        r * (0.006 + k ** 0.42 * (0.92 + 0.08 * k + ripple) * (outside ? 1 : 1 - wall * (1 - k) ** 0.3))
      const y = h * (0.69 * k ** (nest ? 1 : 1.63) + (outside ? 0 : 0.14 * (1 - k)) + 0.13 * ripple)
      const edge = mix(outside ? base : accent, colour('#f4d4ad'), k ** 15 * 0.73)
      const tint = shade(edge, 0.45 + 0.67 * k + (nest ? 0.12 * cos(19 * theta) : 0))
      return [shift(pt, polar(theta), span).addScaledVector(up, y + 0.072 * span * cos(a + theta)), tint]
    },
    { wrap: true, minRows: 8, minCols: 12 },
  )
  if (nest)
    for (let j = 0; j < 5; j++) {
      const loc = shift(pt, polar(j * turn), r * 0.26 * sqrt(j)).addScaledVector(
        up,
        h * (0.35 + 0.08 * rng()),
      )
      bead(loc, r * 0.235, h * 0.084, b.varied(colour('#aba691')), {
        axis: polar(j * turn, 0.37, 0.929).normalize(),
        cols: 9,
        rows: 5,
      })
    }
}
function shelf(b) {
  const {
    patch,
    phase,
    rng,
    random,
    close,
    base,
    accent,
    m: { count, width },
  } = b
  for (let j = 0; j < count; j++) {
    const a = phase + j * turn + 0.16 * random(),
      size = width * (0.71 + 0.35 * rng())
    const root = polar(a, 0.085, j * 0.052)
    patch(
      close ? 28 : 18,
      close ? 52 : 32,
      3,
      (u, t) => {
        const d = a + (u - 0.5) * 2.538
        const k = 1 - abs(2 * t - 1)
        const fold = 0.16 * sin(5 * d) + 0.041 * cos(21 * d + k)
        const at = shift(root, polar(d), size * (0.009 + k * (1 + fold)))
        at.y += size * (k * (0.19 + fold * 0.53) + 0.082 * sin(2 * pi * t))
        const c =
          t < 0.5 ? mix(base, accent, clamp(0.18 + 0.12 * cos(k * 31 + fold * 3) + k ** 6)) : accent
        return [at, shade(c, 0.5 + k * 0.57)]
      },
      { minRows: 6, minCols: 10 },
    )
  }
}
export function woodlandFungi(b) {
  const {
    blade,
    bead,
    sweep,
    phase,
    rng,
    random,
    base,
    accent,
    close,
    m: { form: f, count, width: w },
  } = b
  if (f === 'sulphur') return shelf(b)
  for (let i = 0; i < count; i++) {
    const a = phase + turn * i,
      q = sqrt(i / count),
      h = (1 - 0.34 * q) * (0.86 + 0.22 * rng()),
      r = w * h
    if (f === 'violet') {
      tuft(b, polar(a, 0.274 * q), a, h * 0.41, r, 4, q * 0.64, base)
    } else if (f === 'elfcup' || f === 'nest') {
      const nest = f === 'nest'
      cup(b, polar(a, w * sqrt(i) * 1.19), a, r, h * (nest ? 1 : 0.71), nest)
    } else if (f === 'earthstar') {
      const root = polar(a, q * 1.35)
      const middle = shift(root, up, r * 0.78)
      const lobes = 7 + i
      for (let j = 0; j < lobes; j++) {
        blade(middle, a + (j * tau) / lobes, r * 2.45, -r * 0.74, r * 0.78, base, {
          arch: r * 0.536,
          twist: random() * 0.37,
          rows: 14,
          cols: 6,
          fold: 0.31,
          ripple: 0.065,
          edge: (t) => 1.51 - t,
          paint: (t, x, c) => mix(c, accent, 0.56 * abs(x) ** 4),
        })
      }
      bead(shift(middle, up, r * 0.925), r, r * 0.898, accent, {
        cols: close ? 28 : 18,
        rows: close ? 21 : 14,
        shape: (z) => 1 - 0.16 * z,
        paint: (t, x, c) => shade(c, 0.71 + 0.32 * t + 0.064 * cos(x * 8)),
      })
      const top = shift(middle, up, r * 1.77)
      sweep(
        (t) => shift(top, up, r * t * 0.34),
        (t) => r * (0.374 - 0.213 * t),
        base,
        { rows: 6, cols: 19, tile: 3 },
      )
      bead(shift(top, up, r * 0.345), r * 0.142, r * 0.025, colour('#382b23'))
    } else if (f === 'mane') {
      const centre = polar(a, q * 0.475, 0.73 - 0.371 * q)
      bead(centre, r, r * 0.82, base, {
        rows: 12,
        cols: 18,
        shape: (z, x) => 1 + 0.068 * sin(x * 5 + z * 7),
      })
      for (let j = 0; j < 142; j++) {
        const y = (1.78 * j) / 142 - 1,
          d = j * turn
        const pt = shift(centre, polar(d), r * sqrt(1 - y * y) * 0.912).addScaledVector(up, 0.81 * y * r)
        const len = (0.62 + 0.36 * rng() - 0.32 * y) * r
        sweep(
          (t) => shift(pt, polar(d), len * 0.267 * sin(t * 1.74)).addScaledVector(up, -len * t),
          (t) => r * 0.116 * (1 - 0.972 * t * t),
          b.varied(accent, 0.17),
          { cols: close ? 7 : 4, rows: close ? 7 : 4, fine: j % 3 !== 0, tile: 2 },
        )
      }
    } else if (f === 'spindle') {
      const root = polar(a, q * 0.31),
        reach = 0.29 * q + 0.18 * rng()
      sweep(
        (t) => shift(root, polar(a + 0.36 * sin(5 * t + i)), t * reach).addScaledVector(up, h * t),
        (t) => r * (0.59 + 0.71 * sin(t * pi * 0.78)) * (1 - 0.984 * t ** 8),
        base,
        {
          rows: close ? 21 : 12,
          cols: close ? 9 : 6,
          minRows: 5,
          tile: 3,
          paint: (t) => mix(base, accent, t),
        },
      )
    } else {
      const root = polar(a, q * 0.71)
      const path = (t) =>
        shift(root, polar(a + 0.32 * sin(t * 3)), q * 0.26 * t).addScaledVector(up, h * 0.82 * t)
      sweep(path, (t) => r * (0.093 + 0.046 * sin(3 * t)), base, { rows: 9, cols: 8 })
      const tip = path(1)
      b.patch(
        close ? 24 : 16,
        close ? 72 : 36,
        3,
        (u, t) => {
          const d = u * tau,
            k = 1 - abs(2 * t - 1)
          const rim = 0.097 * cos(d * 5 + i) + 0.049 * sin(d * 11)
          const gills = t > 0.5 ? 0.054 * sin(d * 17) : 0
          const at = shift(tip, polar(d), r * (0.008 + k * (1 + rim)))
          at.y += r * (0.34 * k + 0.23 * sin(t * tau) + k * rim + gills)
          return [at, shade(t < 0.5 ? accent : base, 0.91 + 0.32 * k + gills * 4)]
        },
        { wrap: true, minRows: 6, minCols: 9 },
      )
    }
  }
}
