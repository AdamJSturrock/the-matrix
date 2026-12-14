import { v, origin, up, polar, shift, shade, mix, colour, turn, pi, tau, clamp } from './brush.js'
import { bamboo } from './canopy.js'
const { sin, cos, abs, sqrt, max } = Math
// Head structure: radius, petal count, whorls, cup depth, petal shape, spread.
const heads = {
  tulip: [0.105, 6, 2, 1.72, 0.48, 0.63],
  rose: [0.098, 9, 4, 0.58, 0.47, 1],
  dahlia: [0.151, 16, 5, 0.27, 0.82, 1],
  peony: [0.183, 13, 5, 0.65, 0.42, 1],
  marigold: [0.115, 11, 4, 0.42, 0.31, 1],
  avens: [0.174, 8, 1, 0.19, 0.48, 1],
  saxifrage: [0.128, 5, 1, 0.31, 0.55, 1],
  dandelion: [0.13, 27, 3, 0.16, 0.46, 1],
  bindweed: [0.146, 5, 1, 0.92, 0.39, 1],
}
export function herbs(b) {
  const {
    sweep,
    stem,
    bead,
    blade,
    bloom,
    base,
    accent,
    phase,
    close,
    rng,
    random,
    varied,
    m: { form: f, count, width: w },
  } = b
  if (f === 'grasstree') {
    sweep(
      (t) => v(0.031 * sin(3 * t), 0.518 * t, 0),
      (t) => 0.099 + 0.011 * sin(12 * t),
      colour('#40332b'),
      { rows: 29, cols: 24 },
    )
    const at = v(0, 0.51, 0)
    for (let i = 0; i < count; i++) {
      const t = i / count
      blade(
        at,
        i * turn,
        0.43 * (1 - 0.76 * t),
        0.55 * t - 0.238,
        w,
        t < 0.16 ? colour('#a48a58') : base,
        { arch: 0.158, curve: random() * 0.06, cols: 2, rows: 8, fine: i % 3 !== 0 },
      )
    }
    stem(at, up, 0.009, 0.007, base)
    stem(up, v(0, 1.53, 0), 0.017, 0.014, accent, { cols: 12 })
    return
  }
  const shrubby = ['arctic', 'saltbush', 'emu', 'crowberry'].includes(f)
  const rosette = ['dandelion', 'tulip', 'dock', 'cottonGrass', 'saxifrage', 'avens'].includes(f)
  const creeping = ['arctic', 'crowberry', 'bindweed', 'desertPea', 'clover'].includes(f)
  for (let i = 0; i < count; i++) {
    const a = phase + turn * i,
      h = (0.58 + 0.42 * rng()) * (creeping ? 0.39 : 1),
      r = sqrt(i / count)
    const foot = polar(a, r * (shrubby ? 0.14 : 0.24))
    const path = (t) =>
      polar(
        a + 0.15 * sin(6 * t + i),
        r * (0.23 + t * (creeping ? 0.82 : shrubby ? 0.59 : 0.25)),
        h * t + 0.037 * sin(t * pi * 2),
      )
    const top = path(1)
    if (f !== 'cottonGrass')
      sweep(
        path,
        (t) => (shrubby ? 0.014 : 0.007) * (1.07 - 0.58 * t),
        shrubby ? colour('#765539') : base,
        { rows: 8, cols: 5 },
      )
    else stem(foot, top, 0.005, 0.002, base)
    if (f === 'clover') {
      for (let j = 0; j < 3; j++)
        blade(top, a + (j * tau) / 3, 0.119, 0.025, 0.072, base, {
          power: 0.49,
          flare: 0.72,
          paint: (t, x, c) => shade(c, 1 + 0.89 * max(0, cos((t - 0.23 * abs(x) - 0.51) * 12)) ** 6),
        })
      if (i % 3 === 0) {
        const tip = shift(top, up, 0.185)
        stem(top, tip, 0.006, 0.003, base)
        for (let k = 0; k < 31; k++) {
          const d = polar(k * turn, sqrt(1 - (k / 16 - 1) ** 2), k / 16 - 1)
          bead(shift(tip, d, 0.07), 0.023, 0.044, mix(accent, colour('#ca8195'), rng() * 0.45), {
            axis: d,
            cols: 5,
            rows: 3,
          })
        }
      }
      continue
    }
    const n = rosette ? (f === 'tulip' ? 3 : 6) : shrubby ? 22 : f === 'lavender' ? 11 : 9
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n,
        dir = k * turn + a,
        len = w * (rosette ? 4.9 : shrubby ? 2.47 : 3.19) * (0.78 + 0.45 * rng())
      const pt = path(rosette ? 0.028 * k : 0.13 + 0.852 * t)
      const serrated = ['thistle', 'nettle', 'dandelion', 'rose', 'marigold'].includes(f)
      const incline = f === 'tulip' || f === 'cottonGrass'
      const opts = {
        arch: len * 0.28,
        twist: 0.42 * random(),
        fold: f === 'tulip' ? 0.66 : 0.23,
        power: 0.66,
        rows: serrated ? 17 : close ? 9 : 5,
        cols: shrubby ? 2 : 4,
        flare: f === 'dandelion' ? 0.89 : 0.0,
        edge: serrated
          ? (u, x) =>
              0.83 +
              (f === 'nettle' || f === 'rose' ? 0.12 : 0.32) * cos((f === 'nettle' ? 46 : 29) * u + x)
          : undefined,
        fine: shrubby && k % 3 === 1,
      }
      if (f === 'cottonGrass')
        blade(pt, dir, 0.13 + 0.24 * rng(), 0.32 + rng() * 0.41, w, base, { ...opts, arch: 0.13 })
      else if (f === 'desertPea') {
        const end = shift(pt, polar(dir), 0.196)
        stem(pt, end, 0.004, 0.002, base)
        for (let j = 0; j < 7; j++)
          blade(mix(pt, end, j / 7), dir + (j % 2 ? -1 : 1), 0.075, 0.029, 0.023, base, {
            cols: 2,
            rows: 4,
          })
      } else
        blade(
          pt,
          dir,
          len,
          incline ? 0.29 + rng() * 0.41 : len * (0.13 + 0.59 * random()),
          w,
          base,
          opts,
        )
      if (f === 'crowberry' && k % 5 === 0) bead(pt, 0.046, 0.041, accent)
      if (f === 'emu' && k % 5 === 1) {
        const end = shift(pt, polar(dir), 0.11)
        stem(pt, end, 0.012, 0.024, accent)
        bloom(end, 0.038, accent, 5, 1, 0.51, { axis: polar(dir), small: true })
      }
    }
    if ((f === 'dandelion' && i % 3 === 1) || f === 'cottonGrass') {
      const ball = f === 'dandelion',
        n = close ? 90 : 47
      bead(top, 0.032, 0.041, colour('#cebd84'))
      for (let k = 0; k < n; k++) {
        const y = ball ? (2 * (k + 0.5)) / n - 1 : rng(),
          d = polar(k * turn, sqrt(1 - y * y), y)
        const tip = shift(top, d, ball ? 0.141 : 0.061).addScaledVector(up, ball ? 0 : 0.077 * rng())
        stem(top, tip, 0.0013, 0.0009, colour('#ddcca3'), { cols: 3, fine: k % 3 !== 0 })
        bead(tip, ball ? 0.011 : 0.016, ball ? 0.012 : 0.044, colour('#fcf5e0'), {
          axis: ball ? d : up,
          rows: 3,
          cols: 4,
          fine: k % 3 !== 0,
        })
      }
    } else if (heads[f]) {
      const [radius, n, layers, cup, point, spread] = heads[f]
      bloom(top, radius * max(0.77, h), varied(accent), n, layers, cup, {
        point,
        spread,
        axis: polar(a, 0.22, 0.975).normalize(),
      })
    } else if (['dock', 'lavender', 'nettle', 'arctic'].includes(f)) {
      const spike = f === 'dock',
        n = spike ? 39 : f === 'arctic' ? 13 : 22
      for (let k = 0; k < n; k++) {
        const width = (spike ? 0.037 : 0.021) * (1 - (0.58 * k) / n)
        bead(
          shift(path(0.72 + (0.28 * k) / n), polar(k * turn), width),
          width * 0.73,
          width * 1.28,
          varied(accent),
          { rows: 3, cols: 5, fine: k % 2 === 0 },
        )
      }
    } else if (f === 'thistle') {
      bead(top, 0.073, 0.092, base, { shape: (z, x) => 1 + 0.12 * cos(12 * x + z * 8) })
      for (let j = 0; j < 68; j++) {
        const tip = shift(top, polar(j * turn), 0.066 * sqrt(j / 68)).addScaledVector(up, 0.067)
        stem(tip, shift(tip, up, 0.074 + 0.023 * rng()), 0.005, 0.002, varied(accent), {
          cols: 3,
          fine: j % 2 === 0,
        })
      }
    } else if (f === 'desertPea') {
      for (let k = 0; k < 4; k++) {
        const tip = shift(top, polar((k * pi) / 2), 0.077)
        blade(tip, (k * pi) / 2, 0.082, 0.219, 0.061, accent, { fold: 0.78, arch: -0.029 })
        bead(tip, 0.042, 0.055, colour('#281321'))
      }
    }
  }
}
export function plantations(b) {
  const {
    bead,
    blade,
    bloom,
    stem,
    phase,
    base,
    accent,
    rng,
    random,
    varied,
    m: { form: f, count, width: w },
  } = b
  if (f === 'cane') return bamboo(b)
  const tea = f === 'tea',
    tobacco = f === 'tobacco',
    cotton = f === 'cotton',
    coffee = f === 'coffee',
    cocoa = f === 'cocoa'
  const bark = tobacco ? base : colour('#705342')
  stem(origin, up, cocoa ? 0.043 : 0.022, 0.005, bark, { cols: 12 })
  for (let i = 0; i < count; i++) {
    const a = i * turn + phase,
      t = (i + 0.5) / count
    if (tobacco) {
      blade(
        shift(origin, up, 0.07 + 0.78 * t),
        a,
        0.38 - 0.19 * t,
        0.19 * t - 0.079,
        w * (1 - 0.51 * t),
        base,
        { ripple: 0.16, arch: 0.15, twist: 0.31 * random() },
      )
      if (i < 9) {
        const pt = polar(a, 0.058, 1 + 0.085 * rng())
        stem(up, pt, 0.004, 0.009, base)
        bloom(pt, 0.036, accent, 5, 1, 0.57, { small: true })
      }
      continue
    }
    const start = shift(origin, up, tea ? 0.031 : (cocoa ? 0.38 : 0.126) + t * (cocoa ? 0.54 : 0.722))
    const end = polar(
      a,
      (tea ? 0.57 : cotton ? 0.34 : 0.486) * (1 - 0.58 * t ** 3),
      tea ? 0.81 + 0.14 * rng() : start.y + 0.106 + 0.131 * rng(),
    )
    stem(start, end, tea ? 0.016 : 0.012, 0.003, bark)
    for (let j = 1; j <= 9; j++) {
      const p = mix(start, end, j / 9)
      for (const sign of [1, -1]) {
        const ang = a + sign * (1.16 - (0.48 * j) / 9)
        blade(
          p,
          ang,
          w * (cotton ? 1.62 : 3.4),
          tea ? 0.12 : -0.083 + 0.05 * random(),
          w,
          tea ? mix(base, accent, (j / 9) ** 4 * 0.67) : base,
          {
            arch: 0.082,
            ripple: coffee ? 0.116 : 0.057,
            rows: cotton ? 13 : 7,
            edge: cotton ? (u) => 0.83 + 0.17 * sin(15 * u) : undefined,
          },
        )
        if (coffee && j < 8)
          for (let k = 0; k < 3; k++) {
            const berry = shift(p, polar(ang + k), 0.021).addScaledVector(up, 0.011 * random())
            bead(berry, 0.014, 0.016, rng() < 0.74 ? accent : base, { cols: 6, rows: 4 })
          }
      }
    }
    if (cocoa) {
      const pod = polar(a, 0.074, 0.23 + i * 0.056)
      stem(shift(origin, up, pod.y + 0.043), pod, 0.006, 0.005, bark)
      bead(pod, 0.037, 0.082, varied(accent), {
        axis: polar(a, 0.34, -0.94).normalize(),
        cols: 24,
        rows: 11,
        shape: (z, x) => (1 + 0.119 * cos(10 * x)) * (1 + 0.19 * z),
      })
    }
    if (cotton) {
      bloom(end, 0.084, base, 4, 1, 0.41, { small: true })
      for (let k = 0; k < 4; k++)
        bead(
          shift(end, polar(k * turn), 0.039).addScaledVector(up, 0.038),
          0.044,
          0.055,
          varied(accent),
          { shape: (z, x) => 1 + 0.081 * cos(7 * x + 9 * z) },
        )
    }
  }
}
export function landscaping(b) {
  const {
    sweep,
    bead,
    stem,
    blade,
    base,
    accent,
    varied,
    rng,
    random,
    phase,
    close,
    m: { form: f, count, width: w },
  } = b
  if (f === 'lawn') {
    const n = close ? 48 : 34
    b.patch(n, n, 1, (u, t) => [
      v(w * (2 * u - 1), 0, w * (2 * t - 1)),
      shade(base, 0.62 + 0.1 * sin(u * 6 * pi)),
    ])
    for (let x = 0; x < n; x++)
      for (let y = 0; y < n; y++) {
        const pt = v(w * ((2 * (x + rng())) / n - 1), 0, w * ((2 * (y + rng())) / n - 1))
        const a = (Math.floor((x * 6) / n) % 2 ? pi : 0) + random() * 0.68
        blade(
          pt,
          a,
          0.38,
          0.69 + 0.24 * rng(),
          0.087,
          varied(mix(base, accent, (Math.floor((x * 6) / n) % 2 ? 0.31 : 0.02) + rng() * 0.29)),
          { arch: 0.14, cols: 2, rows: 4, fine: y % 3 !== 0 },
        )
      }
    return
  }
  const hedge = f === 'hedge',
    ball = f === 'ball'
  const path = (t) =>
    ball ? v(0, 0.66, 0) : polar(phase + tau * 3.35 * t, w * (1 - 0.89 * t), 0.16 + 0.79 * t)
  if (!hedge) stem(origin, shift(origin, up, ball ? 0.64 : 0.93), 0.036, 0.018, colour('#654734'))
  if (hedge) {
    for (let k = 0; k < count; k++) {
      const c = v(w * ((2 * k) / (count - 1) - 1) * 0.79, 0.49, 0)
      b.patch(
        14,
        28,
        1,
        (u, t) => {
          const square = (x) => Math.sign(x) * abs(x) ** 0.24
          const x = square(cos(tau * u)),
            z = square(sin(tau * u)),
            r = square(sin(pi * t))
          return [
            c.clone().add(v(0.269 * r * x, -0.475 * square(cos(pi * t)), 0.326 * r * z)),
            shade(base, 0.59 + 0.34 * t),
          ]
        },
        { wrap: true, minRows: 5, minCols: 8 },
      )
    }
  } else if (ball) bead(path(0), w, w, shade(base, 0.82), { rows: 24, cols: 36 })
  else
    sweep(path, (t) => 0.108 - 0.055 * t, shade(base, 0.86), {
      rows: 95,
      cols: 15,
      minRows: 33,
      minCols: 6,
    })
  for (let j = 0; j < (close ? 1680 : 980); j++) {
    const t = rng(),
      a = turn * j,
      y = random(),
      d = polar(a, sqrt(1 - y * y), y)
    let pt
    if (hedge) {
      const side = j % 5
      pt =
        side === 0
          ? v(w * random(), 0.958, 0.32 * random())
          : side === 1
            ? v(Math.sign(y) * w, t, 0.323 * random())
            : v(w * random(), t, Math.sign(y) * 0.319)
    } else pt = shift(path(t), d, ball ? w : 0.114 - 0.059 * t)
    blade(
      pt,
      a,
      hedge ? 0.069 : 0.036,
      0.036 * random(),
      hedge ? 0.032 : 0.018,
      varied(mix(base, accent, 0.43 * rng())),
      { rows: 3, cols: 2, arch: 0.018, fine: j % 4 !== 0 },
    )
  }
}
