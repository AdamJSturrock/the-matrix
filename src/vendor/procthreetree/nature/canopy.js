import { v, up, polar, shift, shade, mix, colour, turn, pi, tau, origin, clamp } from './brush.js'
const { sin, cos, abs, sqrt, max, round } = Math
export function bamboo(b) {
  const {
    sweep,
    blade,
    stem,
    base,
    accent,
    rng,
    random,
    close,
    varied,
    phase,
    m: { form: f, count, width: w },
  } = b
  const cane = f === 'cane',
    fountain = f === 'fountain'
  for (let j = 0; j < count; j++) {
    const a = phase + j * turn,
      h = j ? 0.72 + 0.31 * rng() : 1,
      r = w * (0.88 + 0.21 * rng()),
      n = round(h * (cane ? 12 : f === 'belly' ? 11 : fountain ? 15 : 24))
    const start = polar(a, sqrt(j / count) * (fountain ? 0.11 : cane ? 0.16 : 0.094))
    const arc = (fountain ? 0.32 : 0.095) * sqrt(j / count) * (0.5 + rng())
    const path = (t) =>
      shift(start, up, h * t)
        .addScaledVector(polar(a), arc * t ** 2 + 0.011 * sin(pi * t))
        .addScaledVector(polar(a + pi / 2), 0.009 * sin(t * 5))
    const c = varied(base)
    const radius = (t) => r * (1 - 0.49 * t * t)
    sweep(path, (t) => radius(t) * (f === 'belly' ? 1 + 0.56 * sin(t * n * pi) ** 2 : 1), c, {
      rows: n * (close ? 5 : 3),
      cols: close ? 12 : 8,
      minRows: n,
      minCols: 4,
      paint: (t, x) =>
        shade(
          f === 'striped' && cos(4 * x) > 0.7 ? accent : c,
          0.86 + 0.15 * t + 0.09 * cos(3 * x + 2 * t),
        ),
    })
    for (let k = 1; k < n; k++) {
      const t = k / n,
        at = path(t),
        ratio = radius(t)
      stem(
        path(t - 0.004),
        path(t + 0.003),
        ratio * 1.18,
        ratio * 1.07,
        mix(c, colour('#e9d69a'), 0.43),
        { cols: close ? 12 : 7 },
      )
      if (cane || t < (fountain ? 0.235 : 0.41 + 0.16 * cos(j * 7))) continue
      const dir = a + k * 2.96,
        reach = (0.116 + 0.124 * rng()) * (1 - 0.58 * t)
      const tip = shift(at, polar(dir), reach).addScaledVector(up, 0.061 + random() * 0.023)
      stem(at, tip, w * 0.23, w * 0.063, c, { cols: 4 })
      for (let q = 0; q < 8; q++) {
        const len = (0.061 + 0.05 * rng()) * (fountain ? 1.15 : f === 'giant' ? 0.76 : 1)
        blade(
          mix(at, tip, 0.16 + q * 0.119),
          dir + (q % 2 ? -0.76 : 0.76) + 0.36 * random(),
          len,
          len * (0.51 - q * 0.15),
          len * (fountain ? 0.151 : 0.126),
          accent,
          {
            arch: len * 0.19,
            fold: 0.23,
            curve: random() * len * 0.17,
            rows: close ? 6 : 4,
            cols: 2,
            fine: q % 2 === 1,
          },
        )
      }
    }
    const nLeaves = cane ? 15 : 7
    for (let i = 0; i < nLeaves; i++) {
      const t = i / nLeaves,
        len = (0.105 + 0.054 * rng()) * (cane ? 2 : 1)
      blade(
        path(0.86 + t * 0.14),
        i * turn + a,
        len * (1 - 0.81 * t),
        len * (t * 1.47 - 0.46),
        cane ? 0.015 : 0.011,
        accent,
        { arch: len * 0.47, twist: 0.74 * random(), power: 0.57, flare: -0.54 },
      )
    }
  }
}
export function tropical(b) {
  const {
    bead,
    blade,
    bloom,
    stem,
    sweep,
    base,
    accent,
    rng,
    random,
    phase,
    close,
    varied,
    m: { form: f, count, width: w },
  } = b
  const banana = f === 'banana',
    screw = f === 'pandanus',
    ti = f === 'ti',
    croton = f === 'croton',
    ginger = f === 'ginger'
  const rosette = ['vase', 'bromeliad', 'waterLettuce'].includes(f)
  const heart = ['ear', 'taro', 'caladium', 'monstera', 'anthurium'].includes(f)
  const stemHeight = banana ? 0.47 : screw ? 0.56 : ti ? 0.64 : croton ? 0.83 : ginger ? 0.21 : 0.0
  if (stemHeight) {
    sweep(
      (t) => v(0.046 * t * t, stemHeight * t, 0),
      (t) => (screw ? 0.068 : banana ? 0.056 : 0.021) * (1.28 - 0.49 * t),
      screw ? colour('#795e42') : base,
      {
        rows: 32,
        paint: (t, a, c) => shade(c, 0.89 + 0.138 * sin(73 * t + 3 * a) + 0.16 * sin(11 * a + t)),
      },
    )
    if (screw)
      for (let j = 0; j < 11; j++)
        stem(
          v(0, 0.11 + rng() * 0.18, 0),
          polar(j * turn, 0.21 + rng() * 0.19),
          0.029,
          0.013,
          colour('#83674d'),
        )
  }
  for (let i = 0; i < count; i++) {
    const a = i * turn + phase,
      t = (i + 0.37) / count,
      d = polar(a)
    const l = (0.89 + rng() * 0.21) * (1 - 0.3 * t ** 5)
    const start = v(
      0.046 * stemHeight * 1.5,
      stemHeight * (croton ? 0.12 + 0.88 * t : 0.77 + 0.23 * t),
      0,
    )
    const stalk =
      rosette || ti || screw
        ? 0
        : banana
          ? 0.13
          : croton
            ? 0.09
            : ginger
              ? 0.66
              : f === 'paradise'
                ? 0.59
                : 0.42
    const at = shift(start, d, stalk * (0.75 - 0.59 * t) * l).addScaledVector(
      up,
      stalk * (0.62 + 0.75 * t) * l,
    )
    if (stalk) stem(start, at, w * (banana ? 0.13 : 0.064), w * 0.046, varied(base))
    const len = l * (screw ? 0.59 : rosette ? 0.84 : croton ? 0.31 : banana ? 0.69 : 0.47)
    const rise = len * (1.52 * t - (rosette ? 0.28 : banana || screw ? 0.64 : 0.48))
    const c = varied(mix(base, accent, ti || croton ? 0.6 * rng() : f === 'caladium' ? 0.63 : 0))
    const opts = {
      flutter: b.p.mount && rosette,
      arch: len * (screw ? 0.46 : rosette ? 0.31 : 0.235),
      twist: random() * 0.39,
      fold: heart ? 0.21 : 0.33,
      curve: random() * 0.082,
      flare: heart ? -0.84 : 0.035,
      ripple: 0.074,
      power: heart ? 0.58 : 0.75,
      rows: close ? 24 : 14,
      cols: close ? 10 : 6,
      paint: (u, x, col) => {
        if (f === 'vase') return shade(col, 1 + 0.25 * max(0, cos(59 * u + sin(x * 6))) ** 3)
        if (f === 'prayer')
          return mix(col, accent, 0.57 * max(0, cos(44 * u - 3 * abs(x))) ** 2 * abs(x) ** 0.4)
        if (croton || f === 'caladium')
          return mix(
            col,
            croton ? accent : base,
            clamp(0.71 * abs(x) ** 4 + 0.49 * max(0, cos(46 * u - 5 * abs(x))) ** 8),
          )
        return col
      },
    }
    if (f === 'monstera' || f === 'split' || banana) {
      const cuts = f === 'monstera' ? 7 : f === 'split' ? 12 : 5
      // Split the margin into individual pinnae. Connected tissue along the rib
      // remains visible through the slits, even at lower levels of detail.
      const path = (u) =>
        shift(at, d, len * u).addScaledVector(up, rise * u + opts.arch * 4 * u * (1 - u))
      blade(at, d, len, rise, w * (banana ? 0.77 : 0.34), c, {
        ...opts,
        curve: 0,
        twist: 0,
        flare: 0,
        mid: path,
      })
      for (const sign of [-1, 1])
        for (let j = 0; j < cuts; j++) {
          const u = (j + 0.55 + 0.15 * random()) / (cuts + 0.35),
            side = polar(a + (sign * pi) / 2)
          const lobe = w * sin(pi * u) ** 0.54 * (1.12 - 0.28 * u)
          const point = path(u)
          const forward = len * (banana ? 0.08 : 0.1 + 0.14 * u)
          const start = shift(point, side, lobe * (f === 'monstera' && j % 3 !== 1 ? 0.4 : 0.12))
          blade(start, side, lobe * 0.84, -lobe * 0.25, (len / (2 * cuts)) * (banana ? 1.55 : 1.23), c, {
            mid: (q) =>
              shift(start, side, lobe * 0.81 * q)
                .addScaledVector(d, forward * q)
                .addScaledVector(up, (0.22 * q - 0.45 * q * q) * lobe),
            power: banana ? 0.21 : 0.54,
            fold: 0.15,
            cols: 4,
            rows: close ? 9 : 5,
            twist: 0.16 * random(),
            ripple: 0.08,
            tile: 2,
          })
          if (f === 'monstera' && j % 3 !== 1)
            stem(
              shift(point, side, lobe * 0.16),
              shift(start, side, lobe * 0.13),
              w * 0.06,
              w * 0.034,
              c,
            )
        }
    } else blade(at, d, len * (1 - 0.64 * t), rise, w * l, c, opts)
  }
  if (['paradise', 'ginger', 'bromeliad', 'vase', 'anthurium', 'peace'].includes(f)) {
    for (let i = 0; i < (rosette ? 1 : 4); i++) {
      const a = phase + i * turn,
        tip = polar(a, rosette ? 0 : 0.14 + i * 0.042, rosette ? 0.58 : 0.65 + rng() * 0.27)
      stem(origin, tip, rosette ? 0.028 : 0.009, 0.009, base)
      if (f === 'paradise') {
        blade(tip, a, 0.28, 0.045, 0.036, colour('#704a50'), { fold: 1.5 })
        for (let j = 0; j < 6; j++)
          blade(
            shift(tip, polar(a), j * 0.027),
            a + 0.14 * random(),
            0.035 + 0.023 * j,
            0.22 - 0.024 * j,
            0.024,
            j === 2 ? colour('#473ec7') : accent,
            { fold: 0.6 },
          )
      } else if (rosette || ginger) {
        bloom(tip, ginger ? 0.13 : 0.191, accent, 10, 4, 0.85, { point: 0.91, heart: colour('#a066da') })
      } else {
        blade(tip, a, 0.131, 0.19, 0.092, accent, { fold: 0.51, arch: -0.013, flare: -0.42 })
        stem(
          tip,
          shift(tip, polar(a), 0.062).addScaledVector(up, 0.149),
          0.015,
          0.009,
          colour('#efce67'),
          { cols: 12 },
        )
      }
    }
  }
}
export function climbers(b) {
  const {
    sweep,
    blade,
    bead,
    bloom,
    stem,
    phase,
    base,
    accent,
    rng,
    random,
    varied,
    m: { form: f, width: w, count },
  } = b
  const wood = colour('#735037')
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      h = i ? 0.68 + 0.32 * rng() : 1
    const path = (t) =>
      v(
        (i - (count - 1) * 0.5) * 0.068 + 0.077 * sin(9 * t + a) + 0.035 * cos(16 * t + 3 * a),
        t * h,
        0.077 * cos(7 * t + a) + 0.021 * sin(23 * t - a),
      )
    sweep(path, (t) => (f === 'liana' ? 0.014 : 0.006) * (1 - 0.73 * t), wood, { rows: 38, minRows: 12 })
    for (let j = 1; j < 24; j++) {
      const t = j / 24,
        at = path(t),
        dir = a + j * 2.93,
        len = w * (1.27 + rng()),
        tip = shift(at, polar(dir), len * 0.43).addScaledVector(up, len * 0.19)
      stem(at, tip, 0.0018, 0.001, base, { cols: 4 })
      if (f === 'wisteria' || f === 'liana') {
        const end = shift(tip, polar(dir), len * 1.72).addScaledVector(up, -len * 0.37)
        stem(tip, end, 0.002, 0.001, base)
        for (let q = 0; q < 7; q++)
          blade(mix(tip, end, q / 7), dir + (q % 2 ? -1 : 1), len * 0.66, -len * 0.23, w * 0.29, base, {
            cols: 2,
            rows: 5,
            fine: q % 3 === 0,
          })
      } else
        blade(tip, dir, len, -len * 0.84, w, f === 'pothos' ? mix(base, accent, rng() * 0.63) : base, {
          flare: -0.54,
          power: 0.54,
          ripple: 0.12,
          rows: 16,
          edge: (t, x) => (f === 'ivy' || f === 'grape' ? 0.82 + 0.21 * cos(14 * t + 0.38 * x) : 1),
        })
      if (t > 0.42 && j % 6 === 0) {
        if (f === 'climbingRose') bloom(tip, 0.038, accent, 9, 3, 0.51, { small: true })
        if (f === 'grape' || f === 'wisteria') {
          const len = f === 'grape' ? 0.115 : 0.241
          stem(tip, shift(tip, up, -len), 0.0025, 0.0012, base)
          for (let k = 0; k < 31; k++) {
            const pt = shift(tip, up, (-len * k) / 31).addScaledVector(
              polar(k * turn),
              0.026 * (1 - k / 34),
            )
            bead(pt, 0.015, f === 'grape' ? 0.017 : 0.024, varied(accent), {
              cols: 5,
              rows: 4,
              fine: k % 3 !== 0,
            })
          }
        }
      }
    }
  }
}
