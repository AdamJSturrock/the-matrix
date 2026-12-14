import { v, up, polar, shift, shade, mix, colour, turn, pi, tau, origin, clamp } from './brush.js'
const { sin, cos, abs, sqrt, max } = Math
export function fungi(b) {
  const {
    sweep,
    patch,
    bead,
    stem,
    base,
    accent,
    rng,
    random,
    phase,
    close,
    varied,
    m: { form: f, count, width: w },
  } = b
  const bracket = f === 'shelf' || f === 'oyster'
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      h = i ? 0.52 + 0.41 * rng() : 1,
      r = w * h
    const foot = polar(a, sqrt(i) * w * 0.99)
    const capColour = varied(accent)
    if (bracket) {
      const center = v(0.038 * random(), i * 0.048, 0)
      const facing = a * 0.7
      const loc = (u, t, side) => {
        const ang = facing + (u - 0.5) * 2.44,
          flute = 1 + 0.055 * sin(17 * ang + 2 * t) + 0.031 * sin(33 * ang)
        return shift(center, polar(ang), (0.012 + 0.96 * t) * flute * r).addScaledVector(
          up,
          r * (0.18 * t + 0.071 * sin(6 * ang) * t + side * (0.08 - 0.07 * t)),
        )
      }
      for (const side of [-1, 1])
        patch(
          close ? 15 : 10,
          close ? 36 : 22,
          3,
          (u, t) => {
            const x = t + 0.022 * sin(u * 21 + t)
            const c =
              side < 0
                ? base
                : f === 'shelf'
                  ? mix(capColour, base, clamp(0.43 + 0.33 * cos(x * 33) + 0.17 * sin(57 * x) + x ** 14))
                  : mix(capColour, base, t ** 6)
            return [loc(u, t, side), shade(c, 0.58 + 0.55 * t)]
          },
          { minRows: 3, minCols: 8 },
        )
      continue
    }
    const tall = f === 'morel' || f === 'ink' || f === 'puff'
    const shaft = f === 'puff' ? 0.34 : tall ? 0.51 : f === 'bolete' ? 0.57 : 0.76
    const path = (t) =>
      shift(foot, polar(a), h * (0.09 * t + 0.046 * sin(t * pi))).addScaledVector(up, t * h * shaft)
    const at = path(1),
      thick = (f === 'bolete' || f === 'puff' ? 0.169 : f === 'ink' ? 0.037 : 0.078) * h
    sweep(path, (t) => thick * (1.25 - 0.58 * t + 0.16 * cos(t * 6)), base, {
      cols: close ? 14 : 8,
      rows: 9,
      tile: 0,
      minRows: 4,
    })
    if (f === 'agaric')
      sweep(
        (t) => path(0.62 + 0.17 * t),
        (t) => thick * (2.06 - 1.22 * t),
        base,
        { rows: 4, cols: 14, sculpt: (pt, o, t, x) => shift(pt, up, 0.017 * h * sin(8 * x) * (1 - t)) },
      )
    if (tall) {
      const length = f === 'puff' ? 0.38 : 0.29
      bead(shift(at, up, h * length * 0.79), r, h * length, f === 'puff' ? base : capColour, {
        rows: close ? 30 : 17,
        cols: close ? 40 : 24,
        shape: (z, x) =>
          f === 'morel'
            ? 1 - 0.19 * z + 0.089 * sin(13 * x + z * 5) * cos(z * 13)
            : f === 'ink'
              ? 1 - 0.32 * z + 0.043 * sin(27 * x)
              : 1 + 0.1 * z,
        paint: (t, x, c) =>
          f === 'ink' ? mix(colour('#2a2630'), c, clamp(t * 4)) : shade(c, 0.72 + 0.42 * t),
      })
      continue
    }
    const funnel = f === 'chanterelle',
      bolete = f === 'bolete'
    function cap(t, a, underside) {
      const flute = 0.68 * sin(a * 6 + i) + 0.32 * cos(a * 13 - 2 * t)
      const radius = r * (0.003 + 0.997 * t) * (1 + (funnel ? 0.13 : 0.035) * flute)
      const z = funnel ? 0.21 * t ** 1.5 : (bolete ? 0.38 : 0.31) * sqrt(max(0, 1 - t * t))
      const gill = underside ? 0.024 * sin(a * 52) : 0
      const y =
        (underside ? (funnel ? 0.33 * t ** 1.7 - 0.12 : -0.043 * (1 - t)) + gill * (1 - t) : z) +
        (0.016 + (funnel ? 0.066 : 0.012) * t) * flute * t
      return shift(at, polar(a), radius).addScaledVector(up, h * y)
    }
    for (const underside of [false, true]) {
      patch(
        close ? 19 : 12,
        close ? 64 : 32,
        3,
        (u, t) => {
          const theta = u * tau,
            light = underside
              ? 0.61 + 0.26 * t + 0.085 * cos(theta * 37)
              : 1.14 - 0.27 * t + 0.06 * sin(theta * 6)
          return [
            cap(t, theta, underside),
            shade(underside ? base : mix(capColour, base, t ** 23 * 0.5), light),
          ]
        },
        { wrap: true, minRows: 5, minCols: 10 },
      )
    }
    if (f === 'agaric')
      for (let k = 0; k < 43; k++) {
        const t = sqrt((k + 0.28) / 44) * 0.96,
          pt = cap(t, turn * k, false)
        bead(pt, r * (0.038 + 0.039 * rng()), h * 0.022, base, { cols: 6, rows: 3, fine: true })
      }
  }
}
export function timber(b) {
  const {
    patch,
    sweep,
    stem,
    base,
    accent,
    bead,
    phase,
    rng,
    random,
    close,
    varied,
    m: { form: f, count, width: w },
  } = b
  const log = ['log', 'hollow', 'mossLog'].includes(f),
    root = f === 'roots',
    rough = f === 'shattered'
  const axis = log ? v(1, 0, 0.13).normalize() : up,
    across = log ? v(-0.13, 0, 1).normalize() : v(1, 0, 0)
  const other = axis.clone().cross(across)
  const radius = log ? 0.43 : root ? 0.21 : w,
    length = log ? w : root ? 0.24 : 1
  const start = log ? v(-w / 2, radius, 0) : root ? v(0, 0.54, 0) : origin
  const edge = (a, t) =>
    radius *
    (1 +
      0.046 * sin(7 * a + 2 * t) +
      0.032 * sin(15 * a) +
      0.017 * cos(41 * a + t) +
      (!log ? 0.41 * (1 - t) ** 4 : 0))
  function ring(a, t, s = 1) {
    const tear = rough ? 0.37 : log ? 0.09 : 0.012
    const end = length * t + tear * (sin(9 * a) + 0.48 * cos(21 * a)) * t ** 9 * s
    return shift(start, axis, end)
      .addScaledVector(across, edge(a, t) * s * cos(a))
      .addScaledVector(other, edge(a, t) * s * sin(a))
  }
  if (!root) {
    patch(
      close ? 30 : 17,
      close ? 80 : 44,
      0,
      (u, t) => {
        const a = u * tau
        return [
          ring(a, t),
          shade(base, 0.93 + 0.142 * sin(19 * a + 4 * t) + 0.094 * sin(37 * a - 6 * t)),
        ]
      },
      { wrap: true, minRows: 5, minCols: 14 },
    )
    const inner = f === 'hollow' ? 0.656 : 0.006
    if (f === 'hollow')
      patch(
        11,
        36,
        0,
        (u, t) => [ring(tau * u, t, inner), shade(base, 0.34 + 0.45 * abs(2 * t - 1) ** 4)],
        { wrap: true, minRows: 4, minCols: 10 },
      )
    for (const t of [0, 1])
      patch(
        close ? 28 : 17,
        close ? 80 : 44,
        3,
        (u, y) => {
          const r = inner + (1 - inner) * y,
            a = u * tau
          const c = f === 'mossLog' ? colour('#ab8964') : accent
          return [
            ring(a, t, r),
            shade(
              mix(c, base, r ** 13),
              0.81 + 0.132 * sin(87 * r + sin(5 * a) * r) + 0.082 * sin(33 * r),
            ),
          ]
        },
        { wrap: true, minRows: 5, minCols: 14 },
      )
  }
  for (let i = 0; i < count; i++) {
    const a = i * turn + phase,
      t = log ? 0.11 + 0.78 * rng() : 0.1
    const pt = root ? start : ring(a, t, 0.66)
    const end = root
      ? v(cos(a) * (0.53 + 0.48 * rng()), 0.56 + 0.51 * sin(a), 0.5 * random())
      : log
        ? shift(pt, polar(a), 0.23 * random()).addScaledVector(up, 0.18 + 0.56 * rng())
        : polar(a, radius * (1.55 + rng()), 0.02)
    const path = (u) =>
      mix(pt, end, u)
        .addScaledVector(across, 0.053 * sin(u * 8) * u)
        .addScaledVector(up, (root ? 0.087 : 0.06) * sin(u * pi))
    sweep(path, (u) => radius * (root ? 0.56 : 0.28) * (1.03 - 0.96 * u), varied(base), {
      rows: 11,
      minRows: 4,
    })
    if (root || log)
      for (let k = 0; k < 3; k++) {
        const fork = path(0.48 + 0.17 * k)
        stem(
          fork,
          shift(fork, polar(a + k * turn), 0.23).addScaledVector(up, 0.22 * random()),
          0.031,
          0.003,
          base,
        )
      }
  }
  if (f === 'mossLog')
    for (let i = 0; i < 130; i++) {
      const pt = ring(-pi / 2 + random() * 0.72, rng())
      bead(pt, 0.073 + 0.09 * rng(), 0.046, varied(accent), { cols: 7, rows: 4, fine: i % 3 !== 0 })
    }
}
export function litter(b) {
  const {
    bead,
    blade,
    stem,
    phase,
    rng,
    random,
    base,
    accent,
    close,
    varied,
    m: { form: f, count, width: w },
  } = b
  for (let i = 0; i < count; i++) {
    const a = i * turn + phase,
      dir = rng() * tau
    const pt = polar(
      a,
      (f === 'cones' ? 1.27 : w) * sqrt(i / count) * (0.78 + 0.22 * rng()),
      rng() * 0.074,
    )
    const c = varied(mix(base, accent, rng())),
      l = 0.65 + rng() * 0.44
    if (f === 'cones' || f === 'husks' || f === 'acorns') {
      const cone = f === 'cones'
      const axis = polar(dir, i % 2 ? 0.94 : 0.45, i % 2 ? 0.341 : 0.89).normalize()
      const tip = shift(pt, axis, l)
      stem(pt, tip, 0.15, 0.086, base)
      if (f === 'acorns') {
        bead(shift(pt, axis, 0.54 * l), 0.31, 0.449 * l, base, { axis })
        bead(shift(pt, axis, 0.25 * l), 0.351, 0.212 * l, accent, {
          axis,
          shape: (z, a) => 1 + 0.028 * cos(26 * a + 54 * z),
        })
      } else {
        const n = cone ? 71 : 6
        for (let k = 0; k < n; k++) {
          const t = k / n,
            side = axis.clone().cross(up).normalize(),
            d = side
              .clone()
              .multiplyScalar(cos(k * turn))
              .addScaledVector(axis.clone().cross(side), sin(k * turn))
          blade(
            mix(pt, tip, cone ? t * 0.94 : 0.1),
            d,
            (cone ? 0.244 : 0.51) * (0.54 + 0.46 * sin((t + 0.2) * pi * 0.85)),
            cone ? 0.21 : 0.63,
            cone ? 0.068 : 0.23,
            varied(mix(base, accent, 0.15 + t * 0.53)),
            { axis, power: 0.5, flare: 0.71, fold: 0.57, cols: 4, rows: 5, tile: 2 },
          )
        }
      }
    } else if (f === 'twigs' || f === 'needles') {
      const r = f === 'twigs' ? 0.047 : 0.012,
        tip = shift(pt, polar(dir), l * 2.15).addScaledVector(up, r * random())
      stem(pt, tip, r, r * 0.24, c, { cols: 5, fine: f === 'needles' && i % 3 === 0 })
      if (f === 'twigs')
        for (let j = 0; j < 3; j++) {
          const fork = mix(pt, tip, 0.31 + 0.22 * j)
          stem(
            fork,
            shift(fork, polar(dir + random()), l * 0.73).addScaledVector(up, rng() * 0.31),
            r * 0.61,
            r * 0.1,
            base,
            { fine: j === 1 },
          )
        }
    } else if (f === 'ribbons') {
      blade(pt, dir, l * 2.8, 0.053, 0.188, c, {
        power: 0.27,
        tile: 0,
        arch: 0.14,
        twist: random() * 4,
        curve: 1.2 * random(),
        ripple: 0.23,
      })
    } else {
      const maple = f === 'mapleLitter'
      stem(pt, shift(pt, polar(dir), -0.31), 0.018, 0.009, base)
      for (let k = 0; k < (maple ? 5 : 1); k++) {
        blade(
          pt,
          dir + (maple ? (k - 2) * 0.72 : 0),
          l * (maple ? 1 - 0.13 * abs(k - 2) : 1.57),
          0.082 * random(),
          maple ? 0.25 : 0.49,
          c,
          {
            rows: close ? 26 : 17,
            edge: (t, x) => 0.78 + 0.207 * cos((maple ? 28 : 33) * t + 0.86 * x),
            arch: 0.115,
            twist: random() * 0.64,
            ripple: 0.097,
          },
        )
      }
    }
  }
}
export function moss(b) {
  const {
    bead,
    stem,
    blade,
    phase,
    rng,
    random,
    base,
    accent,
    close,
    varied,
    m: { form: f, count, width: w },
  } = b
  for (let i = 0; i < count; i++) {
    const a = i * turn + phase,
      r = 0.55 + 0.44 * rng(),
      pt = polar(a, w * sqrt(i / count), 0.086 * rng())
    bead(pt, r, r * 0.57, varied(base), {
      rows: 10,
      cols: 14,
      shape: (z, a) => 1 + 0.079 * cos(a * 9 + z * 8),
    })
    for (let k = 0; k < 96; k++) {
      const q = Math.sqrt(k / 97),
        p = shift(pt, polar(k * turn), r * q).addScaledVector(up, r * 0.56 * sqrt(1 - q * q))
      const h = 0.084 + rng() * 0.108
      blade(p, k * turn, 0.088, h, 0.047, varied(mix(base, accent, rng())), {
        cols: 2,
        rows: 4,
        fine: k % 5 !== 0,
      })
      if (f === 'haircap' && k % 13 === 0) {
        const tip = shift(p, polar(k), 0.18 * random()).addScaledVector(up, 0.51 + rng() * 0.42)
        stem(p, tip, 0.008, 0.004, colour('#974731'))
        bead(tip, 0.032, 0.061, colour('#c58b45'), { cols: 5, rows: 4 })
      }
    }
  }
}
